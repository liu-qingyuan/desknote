// Local provider for the installed Windows Qwen or macOS MLX engine.
// One resident model serves both capture streams; audio never enters a network client.
const { SubscriptionEngine } = require('../../utils/subscription-core');

const workers = new Map();
const BYTES_PER_SECOND = 32000; // mono PCM16, 16 kHz
const FRAME_BYTES = 640; // 20 ms, independent of capture packet boundaries

function resolveLocalConfig(config) {
    const enginePath = (config.localAsrEnginePath || '').trim();
    const modelsDir = (config.localAsrModelsDir || '').trim();
    const language = ['Chinese', 'English'].includes(config.localAsrLanguage) ? config.localAsrLanguage : '';
    const thresholdDb = Number(config.localAsrThresholdDb);
    return { enginePath, modelsDir, language, thresholdDb: Number.isFinite(thresholdDb) ? Math.max(-65, Math.min(-25, thresholdDb)) : -45 };
}

function pcm16kToWav(pcm) {
    const wav = Buffer.alloc(44 + pcm.length);
    wav.write('RIFF', 0);
    wav.writeUInt32LE(wav.length - 8, 4);
    wav.write('WAVEfmt ', 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(16000, 24);
    wav.writeUInt32LE(BYTES_PER_SECOND, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write('data', 36);
    wav.writeUInt32LE(pcm.length, 40);
    pcm.copy(wav, 44);
    return wav;
}

class LocalWorker {
    constructor(config, key) {
        this.config = config;
        this.key = key;
        this.users = new Set();
        this.queue = [];
        this.pending = null;
        this.dead = false;
        this.idleTimer = null;
        this.engine = new SubscriptionEngine({
            modelDirectory: config.modelsDir || undefined,
            asrExecutable: config.enginePath || undefined,
            answerMode: 'none',
        });
        this.ready = this.engine.start().then(() => {
            if (this.dead) return;
            this.initialized = true;
            console.log('[LocalASR] model ready:', this.engine.windowsAsr?.backend || 'MLX');
            this.pump();
        }).catch(error => this.fail(error));
    }

    add(client) { clearTimeout(this.idleTimer); this.users.add(client); }
    remove(client) {
        this.users.delete(client);
        this.cancel(client);
        if (!this.users.size) {
            this.idleTimer = setTimeout(() => this.shutdown(), 20000);
            this.idleTimer.unref();
        }
    }
    cancel(client, segment) {
        this.queue = this.queue.filter(job => {
            if (job.client !== client || (segment && (job.segment !== segment || job.final))) return true;
            job.resolve(null);
            return false;
        });
    }
    transcribe(client, segment, pcm, final, wav = null) {
        if (this.dead) return Promise.reject(new Error('本地识别进程不可用，请重新开始。'));
        if (final) this.cancel(client, segment);
        if (!final && (this.queue.length || this.pending)) return Promise.resolve(null);
        if (this.queue.length >= 8 || this.queue.reduce((sum, job) => sum + job.pcm.length, 0) + pcm.length > BYTES_PER_SECOND * 45) {
            return Promise.reject(new Error('本地识别处理积压，请关闭其他占用显卡的程序后重试。'));
        }
        return new Promise((resolve, reject) => {
            this.queue.push({ client, segment, pcm, final, wav, resolve, reject });
            this.pump();
        });
    }
    pump() {
        if (this.dead || !this.initialized || this.pending || !this.queue.length) return;
        const finalIndex = this.queue.findIndex(job => job.final);
        const [job] = this.queue.splice(finalIndex < 0 ? 0 : finalIndex, 1);
        this.pending = job;
        this.engine.transcribe(job.wav || pcm16kToWav(job.pcm), job.client.config.language || 'auto').then(
            text => job.resolve({ text }),
            error => job.reject(error)
        ).finally(() => {
            this.pending = null;
            this.pump();
        });
    }
    fail(error) {
        if (this.dead) return;
        const pending = this.pending;
        this.pending = null;
        if (pending) pending.reject(error);
        for (const job of this.queue.splice(0)) job.reject(error);
        const users = [...this.users];
        this.shutdown();
        for (const client of users) client.fail(error);
    }
    shutdown() {
        if (this.dead) return;
        this.dead = true;
        clearTimeout(this.initTimer);
        clearTimeout(this.idleTimer);
        if (workers.get(this.key) === this) workers.delete(this.key);
        this.engine.stop();
    }
}

function createLocalAsr(options = {}) {
    const config = resolveLocalConfig(options.config || require('../storage').getConfig());
    const silenceMs = Math.max(200, Math.min(6000, Number(options.maxSentenceSilenceMs) || 1200));
    const key = JSON.stringify([config.enginePath, config.modelsDir]);
    let worker = null;
    let state = 'idle';
    let closed = false;
    let remainder = Buffer.alloc(0);
    let preRoll = [];
    let segment = null;
    const notifyState = next => { state = next; if (options.onState) options.onState(next); };
    const client = {
        config,
        // Pipeline's cloud watchdog must not prematurely commit a revised local preview.
        managesSentenceBoundary: true,
        fail(error) {
            if (closed || state === 'failed') return;
            notifyState('failed');
            closed = true;
            segment = null;
            preRoll = [];
            remainder = Buffer.alloc(0);
            if (worker) worker.remove(client);
            if (options.onError) options.onError(error);
        },
        start() {
            if (closed || state !== 'idle') return;
            notifyState('connecting');
            worker = workers.get(key);
            if (!worker || worker.dead) {
                worker = new LocalWorker(config, key);
                if (!worker.dead) workers.set(key, worker);
            }
            worker.add(client);
            worker.ready.then(() => { if (!closed) notifyState('ready'); }).catch(error => client.fail(error));
        },
        sendAudio(pcm) {
            if (closed || !worker || !pcm || !pcm.length) return;
            remainder = Buffer.concat([remainder, pcm]);
            while (remainder.length >= FRAME_BYTES) {
                const frame = Buffer.from(remainder.subarray(0, FRAME_BYTES));
                remainder = remainder.subarray(FRAME_BYTES);
                consumeFrame(frame);
            }
        },
        // close discards pending recognition so it cannot leak into a later session.
        finish() {
            if (closed) return;
            closed = true;
            segment = null;
            preRoll = [];
            remainder = Buffer.alloc(0);
            if (worker) worker.remove(client);
            notifyState('closed');
        },
    };
    client.close = client.finish;

    function consumeFrame(frame) {
        let sum = 0;
        for (let i = 0; i < frame.length; i += 2) { const sample = frame.readInt16LE(i) / 32768; sum += sample * sample; }
        const db = 10 * Math.log10(sum / (frame.length / 2) + 1e-12);
        const voiced = db >= config.thresholdDb;
        if (!segment) {
            preRoll.push(frame);
            if (preRoll.length > 15) preRoll.shift();
            if (!voiced) return;
            segment = { chunks: preRoll, bytes: preRoll.length * FRAME_BYTES, voicedMs: 20, quietMs: 0,
                lastPreviewBytes: 0, finalQueued: false, previewText: '' };
            preRoll = [];
            return;
        }
        segment.chunks.push(frame);
        segment.bytes += frame.length;
        segment.voicedMs += voiced ? 20 : 0;
        segment.quietMs = voiced ? 0 : segment.quietMs + 20;
        if (segment.quietMs >= silenceMs || segment.bytes >= BYTES_PER_SECOND * 20) {
            const finished = segment;
            segment = null;
            finished.finalQueued = true;
            if (finished.voicedMs >= 100) recognize(finished, true);
            return;
        }
        // Updated whole-utterance previews; they are replaced, never appended as finals.
        if (segment.voicedMs >= 100 && segment.bytes >= BYTES_PER_SECOND * 1.2 && segment.bytes - segment.lastPreviewBytes >= BYTES_PER_SECOND * 1.2) {
            segment.lastPreviewBytes = segment.bytes;
            recognize(segment, false);
        }
    }
    function recognize(current, final) {
        worker.transcribe(client, current, Buffer.concat(current.chunks), final).then(result => {
            if (closed || !result || (!final && (current.finalQueued || current !== segment))) return;
            const text = String(result.text || (final ? current.previewText : '')).trim();
            if (!text) return;
            current.previewText = text;
            if (options.onSentence) options.onSentence(text, final);
        }).catch(error => client.fail(error));
    }
    return client;
}

async function transcribeLocalFile(wav) {
    const config = resolveLocalConfig(require('../storage').getConfig());
    const key = JSON.stringify([config.enginePath, config.modelsDir]);
    let worker = workers.get(key);
    if (!worker || worker.dead) {
        worker = new LocalWorker(config, key);
        workers.set(key, worker);
    }
    const client = { config, fail() {} };
    worker.add(client);
    try {
        // Enqueue before awaiting startup so that initialization failures reject this request.
        return (await worker.transcribe(client, null, Buffer.alloc(0), true, wav)).text;
    } finally {
        worker.remove(client);
    }
}

function shutdownLocalAsr() {
    for (const worker of [...workers.values()]) worker.fail(new Error('本地识别已停止'));
}
process.once('exit', () => { for (const worker of workers.values()) worker.shutdown(); });
module.exports = { createLocalAsr, resolveLocalConfig, shutdownLocalAsr, transcribeLocalFile };

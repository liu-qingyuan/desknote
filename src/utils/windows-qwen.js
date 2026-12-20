const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');

const ENGINE = 'qwen3-asr-0.6b';
const MAX_SAMPLE_RATE = 96000;

function windowsQwenPaths() {
    const data = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'com.light-whisper.app');
    let modelsDir;
    try {
        modelsDir = JSON.parse(fs.readFileSync(path.join(data, 'engine.json'), 'utf8')).models_dir;
    } catch {
        // Light-Whisper may use the default Hugging Face cache.
    }
    return {
        executable: path.join(data, 'engine', 'engine.exe'),
        modelsDir: modelsDir || path.join(os.homedir(), '.cache', 'huggingface', 'hub'),
    };
}

function decodeWav(wav) {
    if (!Buffer.isBuffer(wav) || wav.length < 44 || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
        throw new Error('请选择有效的 PCM WAV 音频。');
    }
    let format;
    let pcm;
    const end = wav.readUInt32LE(4) + 8;
    if (end > wav.length) throw new Error('WAV 文件不完整。');
    for (let offset = 12; offset + 8 <= end;) {
        const size = wav.readUInt32LE(offset + 4);
        const next = offset + 8 + size;
        if (next > end) throw new Error('WAV 文件不完整。');
        const tag = wav.toString('ascii', offset, offset + 4);
        if (tag === 'fmt ' && !format) format = wav.subarray(offset + 8, next);
        if (tag === 'data' && !pcm) pcm = wav.subarray(offset + 8, next);
        offset = next + (size % 2);
    }
    if (!format || format.length < 16 || !pcm?.length || format.readUInt16LE(0) !== 1 || format.readUInt16LE(14) !== 16) {
        throw new Error('本地千问支持 16 位 PCM WAV。');
    }
    const sampleRate = format.readUInt32LE(4);
    const channels = format.readUInt16LE(2);
    if (![1, 2].includes(channels) || sampleRate < 8000 || sampleRate > MAX_SAMPLE_RATE || pcm.length % (channels * 2)) {
        throw new Error('WAV 必须是 8–96 kHz 的单声道或双声道音频。');
    }
    if (channels === 1) return { pcm, sampleRate };
    const mono = Buffer.alloc(pcm.length / 2);
    for (let offset = 0; offset < pcm.length; offset += 4) {
        mono.writeInt16LE(Math.round((pcm.readInt16LE(offset) + pcm.readInt16LE(offset + 2)) / 2), offset / 2);
    }
    return { pcm: mono, sampleRate };
}

class WindowsQwen {
    constructor({ executable, modelsDir, signal }) {
        this.executable = executable;
        this.modelsDir = modelsDir;
        this.signal = signal;
        this.requestId = 0;
        this.backend = null;
    }

    async start() {
        this.signal.throwIfAborted();
        if (
            typeof this.executable !== 'string' ||
            !path.isAbsolute(this.executable) ||
            !fs.statSync(this.executable, { throwIfNoEntry: false })?.isFile()
        ) {
            throw new Error('找不到轻语运行时。请先启动已安装的轻语一次，或在高级设置填写 engine.exe 的完整路径。');
        }
        if (
            typeof this.modelsDir !== 'string' ||
            !path.isAbsolute(this.modelsDir) ||
            !fs.statSync(this.modelsDir, { throwIfNoEntry: false })?.isDirectory()
        ) {
            throw new Error('找不到本地千问模型缓存。请在高级设置检查模型目录。');
        }
        const data = path.join(os.homedir(), 'AppData', 'Roaming', 'desknote-config', 'local-asr');
        const child = spawn(this.executable, ['serve', '--engine', ENGINE], {
            windowsHide: true,
            signal: this.signal,
            stdio: ['pipe', 'pipe', 'pipe'],
            env: {
                ...process.env,
                HF_HUB_CACHE: this.modelsDir,
                HF_HUB_OFFLINE: '1',
                TRANSFORMERS_OFFLINE: '1',
                LIGHT_WHISPER_DATA_DIR: data,
                LIGHT_WHISPER_ASR_ENGINE: ENGINE,
                LIGHT_WHISPER_AUDIO_PROCESSING: '0',
                PYTHONUTF8: '1',
            },
        });
        this.child = child;
        child.stderr.resume();
        child.on('error', error => this.stop(error));
        child.stdin.on('error', error => this.stop(error));
        child.on('close', () => this.stop(new Error('本地千问进程已退出，请重启会话。')));
        this.lines = createInterface({ input: child.stdout });
        this.lines.on('line', line => {
            let result;
            try {
                result = JSON.parse(line);
            } catch {
                return;
            }
            if (!this.pending || !result || result.request_id !== this.pending.id || typeof result.success !== 'boolean') return;
            const { resolve, reject, timer } = this.pending;
            this.pending = null;
            clearTimeout(timer);
            if (result.success) resolve(result);
            else reject(new Error(result.error || '本地千问识别失败。'));
        });
        try {
            const result = await this.waitFor(undefined);
            this.backend = result.backend;
        } catch (error) {
            this.stop(error);
            throw error;
        }
    }

    waitFor(id) {
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => this.stop(new Error('本地千问响应超时，请检查显存和模型文件。')), 60000);
            this.pending = { id, resolve, reject, timer };
        });
    }

    async transcribe(wav, language, requestSignal) {
        requestSignal?.throwIfAborted();
        this.signal.throwIfAborted();
        if (!this.child || !this.backend || this.pending) throw new Error('本地千问未就绪或正在识别。');
        const { pcm, sampleRate } = decodeWav(wav);
        const id = ++this.requestId;
        const response = this.waitFor(id);
        this.child.stdin.write(
            JSON.stringify({
                action: 'transcribe',
                request_id: id,
                audio_base64: pcm.toString('base64'),
                audio_format: 'pcm_s16le',
                sample_rate: sampleRate,
                options: { language: language === 'auto' ? null : language },
            }) + '\n'
        );
        const { text } = await response;
        requestSignal?.throwIfAborted();
        return (text || '').trim();
    }

    stop(error = new Error('本地千问会话已关闭。')) {
        const pending = this.pending;
        this.pending = null;
        if (pending) {
            clearTimeout(pending.timer);
            pending.reject(error);
        }
        this.lines?.close();
        const child = this.child;
        this.child = null;
        this.backend = null;
        child?.stdin.destroy();
        child?.kill();
    }
}

module.exports = { WindowsQwen, windowsQwenPaths, decodeWav };

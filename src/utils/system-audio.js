// System-audio helpers shared by the renderer (loaded via <script>, exposed as globalThis.deskNoteSystemAudio) and the main
// process (require). Format matches the legacy SystemAudioDump path after its stereo→mono step: 24 kHz, mono, 16-bit LE, 100 ms.
(function () {
    const SAMPLE_RATE = 24000;
    const CHUNK_SECONDS = 0.1;
    const MACOS_AUDIO_CAPTURE_MODES = Object.freeze(['loopback', 'systemAudioDump']);

    // 'loopback' (Electron getDisplayMedia / ScreenCaptureKit) unless the user explicitly picked the legacy binary.
    function getMacOSAudioCaptureMode(preferences) {
        return preferences?.macOSAudioCapture === 'systemAudioDump' ? 'systemAudioDump' : 'loopback';
    }

    function floatToInt16(samples) {
        const out = new Int16Array(samples.length);
        for (let i = 0; i < samples.length; i++) {
            const s = Math.max(-1, Math.min(1, samples[i]));
            out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
        }
        return out;
    }

    // Accumulates Float32 mono frames of any size and emits fixed-size Int16 chunks (2400 samples = 4800 bytes at 24 kHz).
    function createPcmChunker(onChunk, { sampleRate = SAMPLE_RATE, chunkSeconds = CHUNK_SECONDS } = {}) {
        const size = Math.round(sampleRate * chunkSeconds);
        let pending = new Float32Array(size);
        let filled = 0;
        return {
            size,
            push(frame) {
                let offset = 0;
                while (offset < frame.length) {
                    const take = Math.min(size - filled, frame.length - offset);
                    pending.set(frame.subarray(offset, offset + take), filled);
                    filled += take;
                    offset += take;
                    if (filled === size) {
                        onChunk(floatToInt16(pending));
                        pending = new Float32Array(size);
                        filled = 0;
                    }
                }
            },
            reset() {
                filled = 0;
            },
        };
    }

    const api = { SAMPLE_RATE, CHUNK_SECONDS, MACOS_AUDIO_CAPTURE_MODES, getMacOSAudioCaptureMode, floatToInt16, createPcmChunker };
    if (typeof module === 'object' && module.exports) module.exports = api;
    else globalThis.deskNoteSystemAudio = Object.freeze(api);
})();

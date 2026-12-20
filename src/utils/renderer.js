const { getSessionInputMode } = window.deskNoteSessionDefaults;

let mediaStream = null;
let screenshotInterval = null;
let audioContext = null;
let audioProcessor = null;
let micAudioProcessor = null;
let microphoneStream = null;
let microphoneAudioContext = null;
let microphoneAudioSource = null;
let microphoneCaptureWatchdog = null;
let microphoneCaptureGeneration = 0;
let audioBuffer = [];
const SAMPLE_RATE = 24000;
const AUDIO_CHUNK_DURATION = 0.1; // seconds
const BUFFER_SIZE = 4096; // Increased buffer size for smoother audio

let hiddenVideo = null;
let offscreenCanvas = null;
let offscreenContext = null;
let currentImageQuality = 'medium'; // Store current image quality for manual screenshots

const isLinux = window.deskNoteApp.platform === 'linux';
const isMacOS = window.deskNoteApp.platform === 'darwin';

const storage = window.deskNoteStorage;
const appearance = window.deskNoteAppearance;

// Cache for preferences to avoid async calls in hot paths
let preferencesCache = null;

async function loadPreferencesCache() {
    preferencesCache = await storage.getPreferences();
    return preferencesCache;
}

// Initialize preferences cache
loadPreferencesCache();

function convertFloat32ToInt16(float32Array) {
    const int16Array = new Int16Array(float32Array.length);
    for (let i = 0; i < float32Array.length; i++) {
        // Improved scaling to prevent clipping
        const s = Math.max(-1, Math.min(1, float32Array[i]));
        int16Array[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return int16Array;
}

function arrayBufferToBase64(buffer) {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

async function initializeGemini(profile = 'interview', language = 'en-US') {
    const success = await window.deskNoteSession.startGemini(profile, language);
    desknote.setStatus(success ? 'Live' : 'error');
}

async function initializeLocal(profile = 'interview', isCurrent = () => true, sessionRun, resumeSessionId) {
    const prefs = await storage.getPreferences();
    if (!isCurrent()) return false;
    const localLlmModel = prefs.localLlmModel || 'unsloth/Qwen3.5-4B-GGUF:Q4_K_M';
    const whisperModel = prefs.whisperModel || 'tiny.en';
    const customPrompt = prefs.customPrompt || '';

    const success =
        prefs.providerMode === 'subscription'
            ? await window.deskNoteSession.startSubscription(
                  {
                      sessionRun,
                      resumeSessionId,
                      asrEnabled: prefs.sessionPurpose !== 'written',
                      sessionPurpose: prefs.sessionPurpose || 'interview',
                      englishInterview: prefs.englishInterview === true,
                      interviewPrompt: prefs.interviewPrompt,
                      writtenPrompt: prefs.writtenPrompt,
                      personalBackground: prefs.personalBackground,
                      targetCompany: prefs.targetCompany,
                      targetRole: prefs.targetRole,
                      companyBackground: prefs.companyBackground,
                      asrLanguage: prefs.asrLanguage || 'auto',
                      answerLanguage: prefs.selectedLanguage || 'cmn-CN',
                      subscriptionModel: prefs.subscriptionModel,
                      subscriptionReasoning: prefs.subscriptionReasoning,
                      subscriptionFast: prefs.subscriptionFast,
                  },
                  profile,
                  customPrompt
              )
            : await window.deskNoteSession.startLocal(localLlmModel, whisperModel, profile, customPrompt);
    if (!isCurrent()) return false;
    if (success) {
        desknote.setStatus(
            prefs.providerMode === 'subscription'
                ? prefs.sessionPurpose === 'written'
                    ? '笔试就绪：截图和题目输入'
                    : '语音会话已就绪，正在连接输入…'
                : 'Local AI Live'
        );
        return true;
    } else {
        desknote.setStatus('error');
        return false;
    }
}

async function cancelLocalInitialization() {
    return window.deskNoteSession.cancelInitialization();
}

async function initializeCloud(profile = 'interview') {
    const success = await window.deskNoteSession.startCloud(profile);
    desknote.setStatus(success ? 'Live' : 'error');
    return success;
}

// Listen for status updates
window.deskNoteSession.onStatus(status => {
    console.log('Status update:', status);
    desknote.setStatus(status);
});

async function startCapture(screenshotIntervalSeconds = 5, imageQuality = 'medium') {
    // Store the image quality for manual screenshots
    currentImageQuality = imageQuality;

    // Refresh preferences cache
    await loadPreferencesCache();
    const audioMode = getSessionInputMode(preferencesCache);
    // 麦克风是候选人自己那一路：只有「明确不用麦克风」才关掉它。mic_only 选 none 时退回默认设备继续采
    // （否则整场没输入）；both 选 none 时才真的不采麦克风、也不起麦克风识别。
    const shouldCaptureMic = audioMode === 'mic_only' || (audioMode === 'both' && preferencesCache.microphoneDeviceId !== 'none');
    if (audioMode === 'screenshots_only') {
        desknote.setStatus('笔试模式：未开启语音输入，请截图解题。');
        return true;
    }
    if (audioMode === 'files_only') {
        desknote.setStatus('文件模式：未开启麦克风，请导入音频或截图。');
        return true;
    }

    try {
        if (isMacOS) {
            // On macOS, main picks the system-audio path from the macOSAudioCapture preference: 'loopback' is captured here via
            // getDisplayMedia (ScreenCaptureKit); 'systemAudioDump' is the legacy binary that main spawns and reads itself.
            if (audioMode !== 'mic_only') {
                const audioResult = await window.deskNoteAudio.startSystemAudio();
                if (!audioResult.success) throw new Error('Failed to start macOS audio capture: ' + audioResult.error);
                if (audioResult.mode === 'loopback') await startMacOSLoopbackAudio();
            }

            // Subscription screenshots are requested on demand by Analyze Screen.
            // Starting a microphone must not wait for unrelated screen-sharing permission.
            if (preferencesCache.providerMode !== 'subscription') {
                mediaStream = await navigator.mediaDevices.getDisplayMedia({
                    video: {
                        frameRate: 1,
                        width: { ideal: 1920 },
                        height: { ideal: 1080 },
                    },
                    audio: false,
                });
            }

            console.log('macOS screen capture started');

            if (shouldCaptureMic) {
                let micStream = null;
                try {
                    micStream = await requestMicrophone();
                    console.log('macOS microphone capture started');
                    await setupLinuxMicProcessing(micStream);
                } catch (micError) {
                    console.warn('Failed to get microphone access on macOS:', micError);
                    if (preferencesCache.providerMode === 'subscription') throw micError;
                }
            }
        } else if (isLinux) {
            // Linux - use display media for screen capture and try to get system audio
            try {
                // First try to get system audio via getDisplayMedia (works on newer browsers)
                mediaStream = await navigator.mediaDevices.getDisplayMedia({
                    video: {
                        frameRate: 1,
                        width: { ideal: 1920 },
                        height: { ideal: 1080 },
                    },
                    audio: {
                        sampleRate: SAMPLE_RATE,
                        channelCount: 1,
                        echoCancellation: false, // Don't cancel system audio
                        noiseSuppression: false,
                        autoGainControl: false,
                    },
                });

                console.log('Linux system audio capture via getDisplayMedia succeeded');

                // Setup audio processing for Linux system audio
                setupLinuxSystemAudioProcessing();
            } catch (systemAudioError) {
                console.warn('System audio via getDisplayMedia failed, trying screen-only capture:', systemAudioError);

                // Fallback to screen-only capture
                mediaStream = await navigator.mediaDevices.getDisplayMedia({
                    video: {
                        frameRate: 1,
                        width: { ideal: 1920 },
                        height: { ideal: 1080 },
                    },
                    audio: false,
                });
            }

            // Additionally get microphone input for Linux based on audio mode
            if (shouldCaptureMic) {
                let micStream = null;
                try {
                    micStream = await requestMicrophone();

                    console.log('Linux microphone capture started');

                    // Setup audio processing for microphone on Linux
                    await setupLinuxMicProcessing(micStream);
                } catch (micError) {
                    console.warn('Failed to get microphone access on Linux:', micError);
                    // Continue without microphone if permission denied
                }
            }

            console.log('Linux capture started - system audio:', mediaStream.getAudioTracks().length > 0, 'microphone mode:', audioMode);
        } else {
            // Windows - use display media with loopback for system audio
            mediaStream = await navigator.mediaDevices.getDisplayMedia({
                video: {
                    frameRate: 1,
                    width: { ideal: 1920 },
                    height: { ideal: 1080 },
                },
                audio: {
                    sampleRate: SAMPLE_RATE,
                    channelCount: 1,
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true,
                },
            });

            console.log('Windows capture started with loopback audio');

            // Setup audio processing for Windows loopback audio only
            setupWindowsLoopbackProcessing();

            if (shouldCaptureMic) {
                let micStream = null;
                try {
                    micStream = await requestMicrophone();
                    console.log('Windows microphone capture started');
                    await setupLinuxMicProcessing(micStream);
                } catch (micError) {
                    console.warn('Failed to get microphone access on Windows:', micError);
                }
            }
        }

        if (preferencesCache.providerMode === 'subscription') {
            desknote.setStatus(
                audioMode === 'mic_only' || audioMode === 'both'
                    ? '麦克风已连接：请说一句话，说完停顿约 1 秒。'
                    : '系统声音采集中：请播放测试音频，不是对着麦克风说话。'
            );
            return true;
        }

        console.log('MediaStream obtained:', {
            hasVideo: mediaStream.getVideoTracks().length > 0,
            hasAudio: mediaStream.getAudioTracks().length > 0,
            videoTrack: mediaStream.getVideoTracks()[0]?.getSettings(),
        });

        // Manual mode only - screenshots captured on demand via shortcut
        console.log('Manual mode enabled - screenshots will be captured on demand only');
        return true;
    } catch (err) {
        console.error('Error starting capture:', err);
        stopCapture();
        desknote.setStatus('采集失败：' + err.name + ' ' + err.message);
        return false;
    }
}

async function setupLinuxMicProcessing(micStream) {
    microphoneStream = micStream;
    const generation = ++microphoneCaptureGeneration;
    const track = micStream.getAudioTracks()[0];
    const deviceLabel = track?.label || '未知麦克风';
    let lastDiagnosticAt = 0;
    const emit = detail => {
        const settings = track?.getSettings?.() || {};
        const payload = {
            deviceLabel,
            muted: track?.muted === true,
            processing: settings.echoCancellation || settings.noiseSuppression || settings.autoGainControl ? 'communications' : 'raw',
            ...detail,
        };
        window.dispatchEvent(new CustomEvent('microphone-capture-state', { detail: payload }));
        const now = Date.now();
        if (detail.state !== 'running' || now - lastDiagnosticAt >= 1000) {
            lastDiagnosticAt = now;
            void window.deskNoteAudio.reportMicrophoneDiagnostics(payload).catch(error => console.warn('Microphone diagnostics:', error.message));
        }
    };
    // Like VOXT's capture-start watchdog: permission is not proof of receiving PCM.
    for (let attempt = 0; attempt < 2; attempt++) {
        if (generation !== microphoneCaptureGeneration) throw new Error('麦克风启动已取消。');
        emit({ state: 'starting', frames: 0, rms: 0, peakRms: 0, samples: 0 });
        const context = new AudioContext({ sampleRate: SAMPLE_RATE });
        microphoneAudioContext = context;
        const source = context.createMediaStreamSource(micStream);
        microphoneAudioSource = source;
        const processor = context.createScriptProcessor(BUFFER_SIZE, 1, 1);
        micAudioProcessor = processor;
        let audioBuffer = [];
        let frames = 0;
        let samples = 0;
        let peakRms = 0;
        let lastFrameAt = 0;
        let lastLevelAt = 0;
        let resolveFirstFrame;
        let timer;
        const ready = new Promise((resolve, reject) => {
            resolveFirstFrame = resolve;
            timer = setTimeout(() => reject(new Error('麦克风未产生音频回调，请选择正确的输入设备后重连。')), 2000);
        });
        processor.onaudioprocess = e => {
            if (generation !== microphoneCaptureGeneration) return;
            const inputData = e.inputBuffer.getChannelData(0);
            frames++;
            lastFrameAt = Date.now();
            if (frames === 1) {
                clearTimeout(timer);
                resolveFirstFrame();
            }
            // Keep numeric capture evidence independent of ASR, DSP and the meter's visual rounding.
            let energy = 0;
            for (const sample of inputData) energy += sample * sample;
            const rms = Math.sqrt(energy / (inputData.length || 1));
            samples += inputData.length;
            peakRms = Math.max(peakRms, rms);
            if (lastFrameAt - lastLevelAt >= 250) {
                emit({ state: 'running', contextState: context.state, frames, samples, rms, peakRms });
                lastLevelAt = lastFrameAt;
            }
            audioBuffer.push(...inputData);
            const samplesPerChunk = SAMPLE_RATE * AUDIO_CHUNK_DURATION;
            while (audioBuffer.length >= samplesPerChunk) {
                const pcmData16 = convertFloat32ToInt16(audioBuffer.splice(0, samplesPerChunk));
                void window.deskNoteAudio
                    .sendMicrophoneChunk({
                        data: arrayBufferToBase64(pcmData16.buffer),
                        mimeType: 'audio/pcm;rate=24000',
                    })
                    .catch(error => desknote.setStatus('麦克风音频发送失败：' + error.message));
            }
        };
        source.connect(processor);
        processor.connect(context.destination);
        try {
            await Promise.all([context.resume(), ready]);
            if (generation !== microphoneCaptureGeneration) throw new Error('麦克风启动已取消。');
            clearInterval(microphoneCaptureWatchdog);
            microphoneCaptureWatchdog = setInterval(() => {
                if (generation !== microphoneCaptureGeneration) return;
                if (Date.now() - lastFrameAt > 2500 || track?.readyState === 'ended') {
                    emit({ state: 'stalled', contextState: context.state, frames, rms: 0 });
                    desknote.setStatus('麦克风采集已中断，请点击“重连麦克风”或更换输入设备。');
                }
            }, 1000);
            return;
        } catch (error) {
            clearTimeout(timer);
            processor.onaudioprocess = null;
            processor.disconnect();
            source.disconnect();
            await context.close().catch(() => {});
            if (generation !== microphoneCaptureGeneration) throw error;
            if (attempt === 1) {
                emit({ state: 'error', error: error.message, rms: 0 });
                throw error;
            }
            desknote.setStatus('未收到麦克风音频，正在重建采集…');
        }
    }
}

function requestMicrophone() {
    // 'none' 表示用户显式选择「不用麦克风」：当作未指定设备，跟随系统默认。空串同样视为默认设备。
    const deviceId = preferencesCache.microphoneDeviceId === 'none' ? '' : preferencesCache.microphoneDeviceId;
    const communications = preferencesCache.providerMode !== 'subscription' || preferencesCache.microphoneProcessing !== 'raw';
    const acquire = () =>
        navigator.mediaDevices.getUserMedia({
            audio: {
                ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
                sampleRate: SAMPLE_RATE,
                channelCount: 1,
                echoCancellation: communications,
                noiseSuppression: communications,
                autoGainControl: communications,
            },
            video: false,
        });
    if (typeof isMacOS !== 'undefined' && isMacOS) {
        return window.deskNoteCapture.requestMicrophonePermission().then(result => {
            if (result.status !== 'granted')
                throw new Error('macOS 未授权本应用的麦克风。请在系统设置 → 隐私与安全性 → 麦克风中允许 Desknote，然后重新打开应用。');
            return acquire();
        });
    }
    return acquire();
}

function stopMicrophoneCapture() {
    microphoneCaptureGeneration++;
    clearInterval(microphoneCaptureWatchdog);
    microphoneCaptureWatchdog = null;
    if (micAudioProcessor) {
        micAudioProcessor.onaudioprocess = null;
        micAudioProcessor.disconnect();
        micAudioProcessor = null;
    }
    microphoneAudioSource?.disconnect();
    microphoneAudioSource = null;
    microphoneAudioContext?.close().catch(() => {});
    microphoneAudioContext = null;
    microphoneStream?.getTracks().forEach(track => track.stop());
    microphoneStream = null;
    window.dispatchEvent(new CustomEvent('microphone-capture-state', { detail: { state: 'stopped', rms: 0 } }));
    void window.deskNoteAudio.reportMicrophoneDiagnostics({ state: 'stopped', rms: 0 }).catch(() => {});
}

async function reconnectMicrophone() {
    stopMicrophoneCapture();
    let generation = microphoneCaptureGeneration;
    try {
        await loadPreferencesCache();
        if (generation !== microphoneCaptureGeneration) return false;
        const stream = await requestMicrophone();
        if (generation !== microphoneCaptureGeneration) {
            stream.getTracks().forEach(track => track.stop());
            return false;
        }
        const startup = setupLinuxMicProcessing(stream);
        generation = microphoneCaptureGeneration;
        await startup;
        if (generation !== microphoneCaptureGeneration) return false;
        desknote.setStatus('麦克风已重新连接，请说话测试。');
        return true;
    } catch (error) {
        // A late request must neither reopen capture nor tear down a newer session.
        if (generation !== microphoneCaptureGeneration) return false;
        stopMicrophoneCapture();
        desknote.setStatus('采集失败：' + error.name + ' ' + error.message);
        return false;
    }
}

function setupLinuxSystemAudioProcessing() {
    // Setup system audio processing for Linux (from getDisplayMedia)
    audioContext = new AudioContext({ sampleRate: SAMPLE_RATE });
    const source = audioContext.createMediaStreamSource(mediaStream);
    audioProcessor = audioContext.createScriptProcessor(BUFFER_SIZE, 1, 1);

    let audioBuffer = [];
    const samplesPerChunk = SAMPLE_RATE * AUDIO_CHUNK_DURATION;

    audioProcessor.onaudioprocess = async e => {
        const inputData = e.inputBuffer.getChannelData(0);
        audioBuffer.push(...inputData);

        // Process audio in chunks
        while (audioBuffer.length >= samplesPerChunk) {
            const chunk = audioBuffer.splice(0, samplesPerChunk);
            const pcmData16 = convertFloat32ToInt16(chunk);
            const base64Data = arrayBufferToBase64(pcmData16.buffer);

            await window.deskNoteAudio.sendSystemAudioChunk({
                data: base64Data,
                mimeType: 'audio/pcm;rate=24000',
            });
        }
    };

    source.connect(audioProcessor);
    audioProcessor.connect(audioContext.destination);
}

function setupWindowsLoopbackProcessing() {
    // Setup audio processing for Windows loopback audio only
    audioContext = new AudioContext({ sampleRate: SAMPLE_RATE });
    const source = audioContext.createMediaStreamSource(mediaStream);
    audioProcessor = audioContext.createScriptProcessor(BUFFER_SIZE, 1, 1);

    let audioBuffer = [];
    const samplesPerChunk = SAMPLE_RATE * AUDIO_CHUNK_DURATION;

    audioProcessor.onaudioprocess = async e => {
        const inputData = e.inputBuffer.getChannelData(0);
        audioBuffer.push(...inputData);

        // Process audio in chunks
        while (audioBuffer.length >= samplesPerChunk) {
            const chunk = audioBuffer.splice(0, samplesPerChunk);
            const pcmData16 = convertFloat32ToInt16(chunk);
            const base64Data = arrayBufferToBase64(pcmData16.buffer);

            await window.deskNoteAudio.sendSystemAudioChunk({
                data: base64Data,
                mimeType: 'audio/pcm;rate=24000',
            });
        }
    };

    source.connect(audioProcessor);
    audioProcessor.connect(audioContext.destination);
}

// macOS system audio via getDisplayMedia loopback (main's display-media handler answers with audio:'loopback'). Same
// capture shape as the Windows path; chunks go through send-audio-content, which routes by provider mode exactly like
// the SystemAudioDump branch in main. Kept on its own stream so the screenshot mediaStream is unaffected.
let macOSLoopbackStream = null;
let macOSLoopbackContext = null;
let macOSLoopbackProcessor = null;

async function startMacOSLoopbackAudio() {
    const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true, // getDisplayMedia requires a video request; the track is dropped below.
        audio: { channelCount: 1, sampleRate: SAMPLE_RATE, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    for (const track of stream.getVideoTracks()) {
        track.stop();
        stream.removeTrack(track);
    }
    if (!stream.getAudioTracks().length) {
        stream.getTracks().forEach(track => track.stop());
        throw new Error('macOS 未提供系统声音（loopback）。可在设置中把「macOS 系统声音采集」改为 SystemAudioDump。');
    }
    stopMacOSLoopbackAudio();
    macOSLoopbackStream = stream;
    const context = new AudioContext({ sampleRate: SAMPLE_RATE });
    macOSLoopbackContext = context;
    const source = context.createMediaStreamSource(stream);
    const processor = context.createScriptProcessor(BUFFER_SIZE, 1, 1);
    macOSLoopbackProcessor = processor;
    const chunker = window.deskNoteSystemAudio.createPcmChunker(pcm => {
        void window.deskNoteAudio
            .sendSystemAudioChunk({ data: arrayBufferToBase64(pcm.buffer), mimeType: 'audio/pcm;rate=24000' })
            .catch(error => console.error('System audio chunk failed:', error));
    });
    processor.onaudioprocess = e => chunker.push(e.inputBuffer.getChannelData(0));
    source.connect(processor);
    processor.connect(context.destination);
    console.log('macOS system audio capture started via loopback');
}

function stopMacOSLoopbackAudio() {
    if (macOSLoopbackProcessor) {
        macOSLoopbackProcessor.onaudioprocess = null;
        macOSLoopbackProcessor.disconnect();
        macOSLoopbackProcessor = null;
    }
    macOSLoopbackContext?.close().catch(() => {});
    macOSLoopbackContext = null;
    macOSLoopbackStream?.getTracks().forEach(track => track.stop());
    macOSLoopbackStream = null;
}

if (isMacOS) window.deskNoteAudio.onLoopbackStop(stopMacOSLoopbackAudio);

async function captureScreenshot(imageQuality = 'medium', isManual = false) {
    console.log(`Capturing ${isManual ? 'manual' : 'automated'} screenshot...`);
    if (!mediaStream) return;

    // Lazy init of video element
    if (!hiddenVideo) {
        hiddenVideo = document.createElement('video');
        hiddenVideo.srcObject = mediaStream;
        hiddenVideo.muted = true;
        hiddenVideo.playsInline = true;
        await hiddenVideo.play();

        await new Promise(resolve => {
            if (hiddenVideo.readyState >= 2) return resolve();
            hiddenVideo.onloadedmetadata = () => resolve();
        });

        // Lazy init of canvas based on video dimensions
        offscreenCanvas = document.createElement('canvas');
        offscreenCanvas.width = hiddenVideo.videoWidth;
        offscreenCanvas.height = hiddenVideo.videoHeight;
        offscreenContext = offscreenCanvas.getContext('2d');
    }

    // Check if video is ready
    if (hiddenVideo.readyState < 2) {
        console.warn('Video not ready yet, skipping screenshot');
        return;
    }

    offscreenContext.drawImage(hiddenVideo, 0, 0, offscreenCanvas.width, offscreenCanvas.height);

    // Check if image was drawn properly by sampling a pixel
    const imageData = offscreenContext.getImageData(0, 0, 1, 1);
    const isBlank = imageData.data.every((value, index) => {
        // Check if all pixels are black (0,0,0) or transparent
        return index === 3 ? true : value === 0;
    });

    if (isBlank) {
        console.warn('Screenshot appears to be blank/black');
    }

    let qualityValue;
    switch (imageQuality) {
        case 'high':
            qualityValue = 0.9;
            break;
        case 'medium':
            qualityValue = 0.7;
            break;
        case 'low':
            qualityValue = 0.5;
            break;
        default:
            qualityValue = 0.7; // Default to medium
    }

    offscreenCanvas.toBlob(
        async blob => {
            if (!blob) {
                console.error('Failed to create blob from canvas');
                return;
            }

            const reader = new FileReader();
            reader.onloadend = async () => {
                const base64data = reader.result.split(',')[1];

                // Validate base64 data
                if (!base64data || base64data.length < 100) {
                    console.error('Invalid base64 data generated');
                    return;
                }

                const result = await window.deskNoteCapture.submitImage({
                    data: base64data,
                });

                if (result.success) {
                    console.log(`Image sent successfully (${offscreenCanvas.width}x${offscreenCanvas.height})`);
                } else {
                    console.error('Failed to send image:', result.error);
                }
            };
            reader.readAsDataURL(blob);
        },
        'image/jpeg',
        qualityValue
    );
}

const MANUAL_SCREENSHOT_PROMPT = `Help me on this page, give me the answer no bs, complete answer.
So if its a code question, give me the approach in few bullet points, then the entire code. Also if theres anything else i need to know, tell me.
If its a question about the website, give me the answer no bs, complete answer.
If its a mcq question, give me the answer no bs, complete answer.`;

async function captureQuestionScreenshot(imageQuality = null, isCurrent = () => true) {
    let timer;
    try {
        const quality = { high: 0.85, medium: 0.6, low: 0.4 }[imageQuality || currentImageQuality] || 0.85;
        const capture = await Promise.race([
            window.deskNoteCapture.captureQuestion(quality),
            new Promise((resolve, reject) => {
                timer = setTimeout(() => reject(new Error('截图超时，请重试。')), 12000);
            }),
        ]);
        if (!isCurrent()) return { success: false, cancelled: true };
        if (!capture?.success) throw new Error(capture?.error || '截图图像生成失败。');
        return capture;
    } catch (error) {
        if (!isCurrent()) return { success: false, cancelled: true };
        // Screenshot capture must not stop or replace an audio/display stream used by the session.
        const message = '截图失败：' + error.message;
        desknote.setStatus(message);
        return { success: false, error: message };
    } finally {
        clearTimeout(timer);
    }
}

async function captureManualScreenshot(imageQuality = null, isCurrent = () => true) {
    const capture = await captureQuestionScreenshot(imageQuality, isCurrent);
    if (!capture.success) return capture;
    try {
        desknote.setStatus('截图已取得，正在识别题目…');
        if (!isCurrent()) return { success: false, cancelled: true };
        const result = await window.deskNoteCapture.submitImage({ data: capture.data, prompt: MANUAL_SCREENSHOT_PROMPT });
        if (!isCurrent()) return { success: false, cancelled: true };
        if (!result?.success && !result?.cancelled) throw new Error(result?.error || '截图解题失败。');
        return result;
    } catch (error) {
        if (!isCurrent()) return { success: false, cancelled: true };
        const message = '截图失败：' + error.message;
        desknote.setStatus(message);
        return { success: false, error: message };
    }
}

window.captureQuestionScreenshot = captureQuestionScreenshot;
window.submitQuestionScreenshots = (images, submission) => window.deskNoteCapture.submitImages({ images, ...submission });
// Existing single-shot button and keyboard behavior remain immediate.
window.captureManualScreenshot = captureManualScreenshot;

function stopCapture() {
    stopMicrophoneCapture();
    if (screenshotInterval) {
        clearInterval(screenshotInterval);
        screenshotInterval = null;
    }

    if (audioProcessor) {
        audioProcessor.disconnect();
        audioProcessor = null;
    }

    if (audioContext) {
        audioContext.close();
        audioContext = null;
    }

    if (mediaStream) {
        mediaStream.getTracks().forEach(track => track.stop());
        mediaStream = null;
    }

    // Stop macOS audio capture if running (loopback stream here, SystemAudioDump in main)
    if (isMacOS) {
        stopMacOSLoopbackAudio();
        window.deskNoteAudio.stopSystemAudio().catch(err => {
            console.error('Error stopping macOS audio:', err);
        });
    }

    // Clean up hidden elements
    if (hiddenVideo) {
        hiddenVideo.pause();
        hiddenVideo.srcObject = null;
        hiddenVideo = null;
    }
    offscreenCanvas = null;
    offscreenContext = null;
}

// Send text message to Gemini
async function sendTextMessage(text) {
    if (!text || text.trim().length === 0) {
        console.warn('Cannot send empty text message');
        return { success: false, error: 'Empty message' };
    }

    try {
        const result = await window.deskNoteSession.sendText(text);
        if (result.success) {
            console.log('Text message sent successfully');
        } else {
            console.error('Failed to send text message:', result.error);
        }
        return result;
    } catch (error) {
        console.error('Error sending text message:', error);
        return { success: false, error: error.message };
    }
}

// Handle shortcuts based on current view
async function handleShortcut(shortcutKey) {
    const currentView = desknote.getCurrentView();

    if (shortcutKey === 'ctrl+enter' || shortcutKey === 'cmd+enter') {
        if (currentView === 'main') {
            return desknote.element().handleStart();
        }
        const view = desknote.element().shadowRoot?.querySelector('assistant-view');
        if (currentView === 'assistant' && view) return view.handleScreenAnswer();
        desknote.setStatus('请先开始会话，再截图解题。');
    }
}

// Create reference to the main app element
const desknoteApp = document.querySelector('desknote-app');

window.deskNoteApp.onPhoneEndSession?.(() => {
    if (desknote.getCurrentView() === 'assistant') void desknote.element().handleClose();
});

window.deskNoteApp.onSessionShortcut(() => {
    void handleShortcut(isMacOS ? 'cmd+enter' : 'ctrl+enter').catch(error => {
        desknote.setStatus('无法执行快捷键：' + error.message);
    });
});

// ============ THEME SYSTEM ============
const theme = {
    themes: {
        dark: {
            background: '#101010',
            text: '#e0e0e0',
            textSecondary: '#a0a0a0',
            textMuted: '#6b6b6b',
            border: '#2a2a2a',
            accent: '#ffffff',
            btnPrimaryBg: '#ffffff',
            btnPrimaryText: '#000000',
            btnPrimaryHover: '#e0e0e0',
            tooltipBg: '#1a1a1a',
            tooltipText: '#ffffff',
            keyBg: 'rgba(255,255,255,0.1)',
        },
        light: {
            background: '#ffffff',
            text: '#1a1a1a',
            textSecondary: '#555555',
            textMuted: '#888888',
            border: '#e0e0e0',
            accent: '#000000',
            btnPrimaryBg: '#1a1a1a',
            btnPrimaryText: '#ffffff',
            btnPrimaryHover: '#333333',
            tooltipBg: '#1a1a1a',
            tooltipText: '#ffffff',
            keyBg: 'rgba(0,0,0,0.1)',
        },
        midnight: {
            background: '#0d1117',
            text: '#c9d1d9',
            textSecondary: '#8b949e',
            textMuted: '#6e7681',
            border: '#30363d',
            accent: '#58a6ff',
            btnPrimaryBg: '#58a6ff',
            btnPrimaryText: '#0d1117',
            btnPrimaryHover: '#79b8ff',
            tooltipBg: '#161b22',
            tooltipText: '#c9d1d9',
            keyBg: 'rgba(88,166,255,0.15)',
        },
        sepia: {
            background: '#f4ecd8',
            text: '#5c4b37',
            textSecondary: '#7a6a56',
            textMuted: '#998875',
            border: '#d4c8b0',
            accent: '#8b4513',
            btnPrimaryBg: '#5c4b37',
            btnPrimaryText: '#f4ecd8',
            btnPrimaryHover: '#7a6a56',
            tooltipBg: '#5c4b37',
            tooltipText: '#f4ecd8',
            keyBg: 'rgba(92,75,55,0.15)',
        },
        catppuccin: {
            background: '#1e1e2e',
            text: '#cdd6f4',
            textSecondary: '#a6adc8',
            textMuted: '#585b70',
            border: '#313244',
            accent: '#cba6f7',
            btnPrimaryBg: '#cba6f7',
            btnPrimaryText: '#1e1e2e',
            btnPrimaryHover: '#b4befe',
            tooltipBg: '#313244',
            tooltipText: '#cdd6f4',
            keyBg: 'rgba(203,166,247,0.12)',
        },
        gruvbox: {
            background: '#1d2021',
            text: '#ebdbb2',
            textSecondary: '#a89984',
            textMuted: '#665c54',
            border: '#3c3836',
            accent: '#fe8019',
            btnPrimaryBg: '#fe8019',
            btnPrimaryText: '#1d2021',
            btnPrimaryHover: '#fabd2f',
            tooltipBg: '#3c3836',
            tooltipText: '#ebdbb2',
            keyBg: 'rgba(254,128,25,0.12)',
        },
        rosepine: {
            background: '#191724',
            text: '#e0def4',
            textSecondary: '#908caa',
            textMuted: '#6e6a86',
            border: '#26233a',
            accent: '#ebbcba',
            btnPrimaryBg: '#ebbcba',
            btnPrimaryText: '#191724',
            btnPrimaryHover: '#f6c177',
            tooltipBg: '#26233a',
            tooltipText: '#e0def4',
            keyBg: 'rgba(235,188,186,0.12)',
        },
        solarized: {
            background: '#002b36',
            text: '#93a1a1',
            textSecondary: '#839496',
            textMuted: '#586e75',
            border: '#073642',
            accent: '#2aa198',
            btnPrimaryBg: '#2aa198',
            btnPrimaryText: '#002b36',
            btnPrimaryHover: '#268bd2',
            tooltipBg: '#073642',
            tooltipText: '#93a1a1',
            keyBg: 'rgba(42,161,152,0.12)',
        },
        tokyonight: {
            background: '#1a1b26',
            text: '#c0caf5',
            textSecondary: '#9aa5ce',
            textMuted: '#565f89',
            border: '#292e42',
            accent: '#7aa2f7',
            btnPrimaryBg: '#7aa2f7',
            btnPrimaryText: '#1a1b26',
            btnPrimaryHover: '#bb9af7',
            tooltipBg: '#292e42',
            tooltipText: '#c0caf5',
            keyBg: 'rgba(122,162,247,0.12)',
        },
    },

    current: 'dark',

    get(name) {
        return this.themes[name] || this.themes.dark;
    },

    getAll() {
        const names = {
            dark: 'Dark',
            light: 'Light',
            midnight: 'Midnight Blue',
            sepia: 'Sepia',
            catppuccin: 'Catppuccin Mocha',
            gruvbox: 'Gruvbox Dark',
            rosepine: 'Ros\u00e9 Pine',
            solarized: 'Solarized Dark',
            tokyonight: 'Tokyo Night',
        };
        return Object.keys(this.themes).map(key => ({
            value: key,
            name: names[key] || key,
            colors: this.themes[key],
        }));
    },

    hexToRgb(hex) {
        const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        return result
            ? {
                  r: parseInt(result[1], 16),
                  g: parseInt(result[2], 16),
                  b: parseInt(result[3], 16),
              }
            : { r: 30, g: 30, b: 30 };
    },

    lightenColor(rgb, amount) {
        return {
            r: Math.min(255, rgb.r + amount),
            g: Math.min(255, rgb.g + amount),
            b: Math.min(255, rgb.b + amount),
        };
    },

    darkenColor(rgb, amount) {
        return {
            r: Math.max(0, rgb.r - amount),
            g: Math.max(0, rgb.g - amount),
            b: Math.max(0, rgb.b - amount),
        };
    },

    applyBackgrounds(backgroundColor, alpha = 0.8) {
        const root = document.documentElement;
        const baseRgb = this.hexToRgb(backgroundColor);

        // For light themes, darken; for dark themes, lighten
        const isLight = (baseRgb.r + baseRgb.g + baseRgb.b) / 3 > 128;
        const adjust = isLight ? this.darkenColor.bind(this) : this.lightenColor.bind(this);

        const secondary = adjust(baseRgb, 10);
        const tertiary = adjust(baseRgb, 22);
        const hover = adjust(baseRgb, 28);

        const bgBase = `rgba(${baseRgb.r}, ${baseRgb.g}, ${baseRgb.b}, ${alpha})`;
        const bgSurface = `rgba(${secondary.r}, ${secondary.g}, ${secondary.b}, ${alpha})`;
        const bgElevated = `rgba(${tertiary.r}, ${tertiary.g}, ${tertiary.b}, ${alpha})`;
        const bgHover = `rgba(${hover.r}, ${hover.g}, ${hover.b}, ${alpha})`;

        // New design tokens (used by components)
        root.style.setProperty('--bg-app', bgBase);
        root.style.setProperty('--bg-surface', bgSurface);
        root.style.setProperty('--bg-elevated', bgElevated);
        root.style.setProperty('--bg-hover', bgHover);

        // Legacy aliases
        root.style.setProperty('--header-background', bgBase);
        root.style.setProperty('--main-content-background', bgBase);
        root.style.setProperty('--bg-primary', bgBase);
        root.style.setProperty('--bg-secondary', bgSurface);
        root.style.setProperty('--bg-tertiary', bgElevated);
        root.style.setProperty('--input-background', bgElevated);
        root.style.setProperty('--input-focus-background', bgElevated);
        root.style.setProperty('--hover-background', bgHover);
        root.style.setProperty('--scrollbar-background', bgBase);
    },

    apply(themeName, alpha = 0.8) {
        const colors = this.get(themeName);
        this.current = themeName;
        const root = document.documentElement;

        // New design tokens (used by components). --text-primary is the theme's text color unless the user picked one (uiTextColor/uiTextAlpha).
        appearance.applyUiTextColor(root, colors.text, this.textColor, this.textAlpha);
        root.style.setProperty('--text-secondary', colors.textSecondary);
        root.style.setProperty('--text-muted', colors.textMuted);
        root.style.setProperty('--border', colors.border);
        root.style.setProperty('--border-strong', colors.accent);
        root.style.setProperty('--accent', colors.btnPrimaryBg);
        root.style.setProperty('--accent-hover', colors.btnPrimaryHover);

        // Legacy aliases
        root.style.setProperty('--text-color', colors.text);
        root.style.setProperty('--border-color', colors.border);
        root.style.setProperty('--border-default', colors.accent);
        root.style.setProperty('--placeholder-color', colors.textMuted);
        root.style.setProperty('--scrollbar-thumb', colors.border);
        root.style.setProperty('--scrollbar-thumb-hover', colors.textMuted);
        root.style.setProperty('--key-background', colors.keyBg);
        // Primary button
        root.style.setProperty('--btn-primary-bg', colors.btnPrimaryBg);
        root.style.setProperty('--btn-primary-text', colors.btnPrimaryText);
        root.style.setProperty('--btn-primary-hover', colors.btnPrimaryHover);
        // Start button (same as primary)
        root.style.setProperty('--start-button-background', colors.btnPrimaryBg);
        root.style.setProperty('--start-button-color', colors.btnPrimaryText);
        root.style.setProperty('--start-button-hover-background', colors.btnPrimaryHover);
        // Tooltip
        root.style.setProperty('--tooltip-bg', colors.tooltipBg);
        root.style.setProperty('--tooltip-text', colors.tooltipText);
        // Error color (stays constant)
        root.style.setProperty('--error-color', '#f14c4c');
        root.style.setProperty('--success-color', '#4caf50');

        // Also apply background colors from theme
        this.applyBackgrounds(colors.background, alpha);
    },

    // User text color override (uiTextColor, null = theme color) and its opacity (uiTextAlpha, 1 = opaque); kept for later theme applications.
    textColor: null,
    textAlpha: 1,

    applyTextColor(color, alpha) {
        this.textColor = appearance.normalizeUiTextColor(color);
        this.textAlpha = appearance.normalizeUiTextAlpha(alpha);
        return appearance.applyUiTextColor(document.documentElement, this.get(this.current).text, this.textColor, this.textAlpha);
    },

    // The opaque color currently shown for interface text: the user's pick, else the theme's.
    effectiveTextColor() {
        return this.textColor || this.get(this.current).text;
    },

    // Whole-interface zoom preference (uiScale).
    applyScale(scale) {
        return appearance.applyUiScale(document.documentElement, scale);
    },

    async load() {
        try {
            const prefs = await storage.getPreferences();
            const themeName = prefs.theme || 'dark';
            const alpha = prefs.backgroundTransparency ?? 0.8;
            this.textColor = appearance.normalizeUiTextColor(prefs.uiTextColor);
            this.textAlpha = appearance.normalizeUiTextAlpha(prefs.uiTextAlpha);
            this.apply(themeName, alpha);
            this.applyScale(prefs.uiScale);
            appearance.applyResponseFontSize(document.documentElement, prefs.fontSize);
            return themeName;
        } catch (err) {
            this.apply('dark');
            return 'dark';
        }
    },

    // Switching theme drops a picked text color so the new theme's own text color shows; the opacity is kept.
    async save(themeName) {
        await storage.updatePreference('theme', themeName);
        this.textColor = null;
        await storage.updatePreference('uiTextColor', null);
        this.apply(themeName);
    },
};

// Consolidated desknote object - all functions in one place
const desknote = {
    // App version
    getVersion: () => window.deskNoteApp.getVersion(),

    // Element access
    element: () => desknoteApp,
    e: () => desknoteApp,

    // App state functions - access properties directly from the app element
    getCurrentView: () => desknoteApp.currentView,
    getLayoutMode: () => desknoteApp.layoutMode,

    // Status and response functions
    setStatus: text => desknoteApp.setStatus(text),
    reconnectMicrophone,
    addNewResponse: response => desknoteApp.addNewResponse(response),
    updateCurrentResponse: response => desknoteApp.updateCurrentResponse(response),

    // Core functionality
    initializeGemini,
    initializeCloud,
    initializeLocal,
    cancelLocalInitialization,
    startCapture,
    stopCapture,
    sendTextMessage,
    handleShortcut,

    // Storage API
    storage,

    // Theme API
    theme,

    // Refresh preferences cache (call after updating preferences)
    refreshPreferencesCache: loadPreferencesCache,

    // Platform detection
    isLinux: isLinux,
    isMacOS: isMacOS,
};

// Make it globally available
window.desknote = desknote;

// Load theme after DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => theme.load());
} else {
    theme.load();
}

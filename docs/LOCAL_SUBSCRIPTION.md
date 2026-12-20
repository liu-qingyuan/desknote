# 本地中英文 ASR + ChatGPT 订阅

Scope: existing fork, branch `custom/local-speech-codex`. Keep BYOK and full-local providers. Add a `subscription` provider: copied VOXT Qwen3-ASR weights + its installed native runtime, official ChatGPT-authenticated Codex CLI for text and screenshots. No credential extraction, monitor-evasion changes, new hosted service, or API billing fallback.

Acceptance: same installed app transcribes neutral Chinese and English WAVs locally, answers both through the subscription, and answers a screenshot. Microphone/system-audio capture needs macOS permission; file-based tests do not substitute for a live capture test. Failures must be shown, not replaced by canned answers.

Module / Interface: `SubscriptionEngine.start/stop/transcribe/answer` owns native process lifecycle and Codex invocation. `subscription.js` is the existing local-provider Interface Adapter, forwarding results through existing renderer events. Files and provider settings are explicit; credentials remain owned by Codex. One request at a time; cancellation terminates owned processes. Image content is untrusted; Codex is read-only with shell/apps disabled.

## Current architecture

```mermaid
flowchart TB
 U["Renderer"] --> I["Existing IPC"]
 I --> G["Gemini BYOK"]
 I --> L["Whisper English + local Llama"]
```

## Target architecture

```mermaid
flowchart TB
 U["Renderer"] --> I["Existing IPC"]
 I --> O["Unchanged providers"]
 I --> S["Subscription Adapter"]
 S --> E["SubscriptionEngine"]
 E --> V["Owned local Qwen ASR"]
 E --> C["Official Codex CLI subscription"]
```

## Current sequence

```mermaid
sequenceDiagram
 participant U as Renderer
 participant L as Local provider
 participant W as Whisper
 participant M as Llama
 U->>L: PCM audio
 L->>W: English transcription
 W-->>L: Text
 L->>M: Text or image
 M-->>U: Answer event
```

## Target sequence

```mermaid
sequenceDiagram
 participant U as Renderer
 participant S as Subscription Adapter
 participant Q as Local Qwen ASR
 participant C as Codex CLI
 U->>S: PCM audio or image
 opt Audio
 S->>Q: WAV, auto language
 Q-->>S: Transcript
 end
 S->>C: Text or image, existing login
 C-->>S: Answer or explicit failure
 S-->>U: Transcript and answer events
```

## Current states

```mermaid
stateDiagram-v2
 [*] --> Idle
 Idle --> Loading: Local start
 Loading --> Ready: Whisper and Llama ready
 Loading --> Idle: Failure
 Ready --> Idle: Close
```

## Target states

```mermaid
stateDiagram-v2
 [*] --> Idle
 Idle --> Loading: Verify paths and ChatGPT login
 Loading --> Ready: ASR and selected capture ready
 Loading --> Idle: Error or cancel
 Ready --> Answering: Text or screenshot
 Ready --> Transcribing: Audio
 Transcribing --> Answering: Nonempty transcript
 Transcribing --> Ready: Empty or error
 Answering --> Ready: Answer or error
 Ready --> Idle: Close
 Answering --> Idle: Cancel
 Transcribing --> Idle: Cancel
```

## Current classes

```mermaid
classDiagram
 class MainView
 class LocalAI {
 initializeLocalSession()
 processLocalAudio()
 sendLocalImage()
 }
 MainView --> LocalAI
```

## Target classes

```mermaid
classDiagram
 class MainView
 class SubscriptionAdapter {
 initializeLocalSession()
 processLocalAudio()
 sendLocalImage()
 }
 class SubscriptionEngine {
 start()
 stop()
 transcribe()
 answer()
 }
 MainView --> SubscriptionAdapter
 SubscriptionAdapter --> SubscriptionEngine
```

Runtime dependencies: `/Applications/Voxt.app` remains installed, model directory selected in UI, Codex CLI signed in using ChatGPT. No automatic download or paid fallback. Models and scratch files under `work/` stay outside Git.

## 实时麦克风启动修复

订阅模式不在 Start Session 时申请屏幕共享；麦克风启动成功后才进入会话，拒绝权限会显示原始错误并结束模型会话。截图只在 Analyze Screen 时请求。文件模式明确显示未开启麦克风。讲话结束后需停顿约一秒，才提交本地 ASR；播放音频应选择系统声音，不能用文件模式期待自动收音。

## Permission preflight (0.8.8)

The home page checks microphone and Screen Recording independently on macOS, with explicit settings buttons and a recheck when the app regains focus. Before model startup, `media-permissions` gates only the permissions needed by the selected input mode: mic-only needs microphone, system-only needs Screen Recording, both needs both, files-only needs neither. Missing optional screenshot access does not disable microphone-only sessions. A granted status does not prove successful PCM, transcription or screenshot output.

The first microphone request uses Electron's normal consent dialog. Denied microphone access and screen access use the whitelist-only `open-media-settings` handler. Settings URLs follow Chromium's Ventura+ PrivacySecurity extension path, with the legacy security pane on older macOS. Only the main renderer may use these IPC handlers. No arbitrary destination, camera, Full Disk Access or Accessibility access is requested. The user changes the OS grant. If status remains denied, fully quit and reopen the installed app, then recheck. Local ad-hoc updates may need authorization again; no TCC bypass or weakened signing requirements are used.

Cmd+Enter and the screenshot button share `AssistantView.handleScreenAnswer`: busy state, duplicate suppression, durable failure text and a settings button. These are screenshot controls, not recording hotkeys; continuous recording remains unchanged.

Version0.8.9 implements manual ordered multi-screenshot collection, full-image preview, deletion/clear and one explicit whole-problem submission. Screenshots stay in renderer memory until submission; collecting does not send images to GPT. Failure retains the draft for retry; success clears it. Leaving the assistant page discards the draft. Maximum8 PNG/JPEG images,15MiB per image,30MiB total. Each page is attached separately, in order, to ONE Codex invocation; no downscaled stitched image. The prompt merges overlaps and asks for missing/unreadable content rather than inventing it. Scroll the question yourself before adding the next screenshot. Automatic scrolling is not implemented. Existing single-shot capture and Cmd+Enter remain immediate single-shot actions. Voice capture, OS permission handling and stable signing are unchanged.

Sources:

- https://github.com/electron/electron/blob/v30.0.5/docs/api/system-preferences.md
- https://chromium.googlesource.com/chromium/src/+/117.0.5938.132/base/mac/mac_util.mm
- https://github.com/jordanbaird/Ice/blob/main/Ice/Permissions/Permission.swift

## Stable local signing

Set CSC_NAME to the name of an installed Developer ID Application signing certificate. Signing errors are fatal; empty or ad-hoc identities are rejected. Native codesign uses the macOS Keychain, preserves Electron entitlements and verifies the completed bundle. No private key is exported or embedded in this repository.

A trusted certificate-based designated requirement is expected to remain stable across content/build changes. This does not automatically migrate grants made to the old ad-hoc build: a one-time user reauthorization can still be needed. The screen/microphone preflight must continue to show the real OS result. Local signing is not Apple notarization. No installation bundle is uploaded to a notary or publishing service in this workflow.

## Multi-page keyboard workflow (0.8.10)

Global shortcuts also work when the app ignores mouse events. Cmd+Shift+Enter adds one screenshot to the current multi-page draft; it never submits. Cmd+Alt+P opens/closes the full preview. Cmd+Alt+Left/Right cycles pages. Cmd+Alt+Backspace deletes the previewed page, or the last page when preview is closed. Cmd+Alt+Enter explicitly submits all retained pages in order. Cmd+Enter remains immediate SINGLE-shot solving even when a draft exists; it does not send or discard that draft. Scroll the underlying question before appending; this is multi-image collection, not automatic scroll stitching.

The assistant panel and actual live header display the current single/multi-page mode and draft count. The header uses white status text on a dark background; collecting/submitting takes status priority over background ASR. Settings and Help list all six configurable actions; failed native registration is shown beside the corresponding shortcut. The click-through indicator can toggle the same native state as Cmd+M (turn it off with Cmd+M before mouse clicking). Global shortcuts require an active assistant view and a successfully registered OS shortcut. These are capture/navigation shortcuts, not microphone controls. Automatic local recording, subscription answering, permissions and stable Developer ID signing are retained.

## Screenshot capture and busy queue repair (0.8.11)

Manual single/multi-page screenshots now share native `capture-question-screen`: use the display containing the assistant, temporarily hide the assistant, wait for composition, request a fresh desktopCapturer thumbnail, and restore the original visibility in finally. A previously hidden assistant remains hidden; restore does not steal focus. Timeout and duplicate/native-access checks are bounded. No cached screen-video frame is reused and no session audio/display stream is stopped or replaced. Other apps, desktop overlays, menu bar and Dock remain in a full-display capture; this is not region selection or guaranteed exclusion from third-party capture. Existing content protection and permissions stay unchanged. Electron notes that macOS ScreenCaptureKit can ignore content protection: https://www.electronjs.org/docs/latest/api/browser-window#winsetcontentprotectionenable-macos-windows .

The existing serial subscription queue previously rejected every operation once three jobs were pending. Image solving now has one reserved slot in addition to that bounded voice/text backlog. Single or multi-image requests wait FIFO, retain their draft and receive queued/processing events; no parallel GPT execution is introduced. A second image request remains bounded and is rejected explicitly. UI shows queued versus thinking and appends the actual error on failure. Closing/replacing a session cancels old queued work without dispatching it into the new session. This fixes screenshot rejection under a full speech backlog, not arbitrary account/network/model failures.

Startup now offers interview/written sessionPurpose. Interview retains subscriptionAudioMode and local bilingual ASR. Written resolves to screenshots_only, requires screen access (not microphone), skips ASR startup/model checks and all audio capture, and hides speech controls/WAV import. Returning to interview retains microphone/source/language/model preferences. Default purpose prompts live in session-purpose.js; preferences interviewPrompt/writtenPrompt are independent, visible/editable before startup. The subscription receives only the selected purpose prompt plus existing user background and answer-language preference; the legacy interview-profile brevity prompt is not injected into written mode.

## macOS Dock visibility (0.8.12)

The installed app declares LSUIElement=true so it starts as an agent app without a running Dock icon. After ready, the runtime requests accessory activation and app.dock.hide(). Page-driven setVisibleOnAllWorkspaces uses skipTransformProcessType=true on macOS, preventing the existing all-workspace behavior from promoting the agent back into a Dock app. Both startup and subsequent page/window transitions require runtime verification. Its main window is still shown; this does not hide the process or prevent recording/detection. A native menu-bar icon provides Show window / Hide window / Quit; showing the window does not request a Dock icon. Existing Cmd+Backslash window toggle remains unchanged. Quit uses the existing app cleanup. Microphone, screen grants, model/queue logic and settings are unchanged. Non-macOS startup is unaffected. A user-pinned Dock shortcut is a separate static item; this feature does not alter the user's Dock configuration.

Official references: https://developer.apple.com/documentation/bundleresources/information-property-list/lsuielement and https://www.electronjs.org/docs/latest/api/dock .

## Hide/recover/quit controls (0.8.13)

Startup includes a persistent Show menu-bar icon checkbox and actual shortcut registration status. Cmd+Backslash toggles the main window (or restores it from click-through with interaction enabled); Cmd+Shift+M toggles the menu-bar icon; Cmd+Alt+Q quits normally. All are configurable in Settings/Help. Normal quit does NOT invoke emergency erase or delete saved history, but in-memory unsubmitted screenshots are lost. A visible Quit button is available on home/live session. The legacy emergency-erase action remains separate and is NOT the recommended normal-quit key.

showMenuBarIcon defaults true, can be hidden by checkbox/menu/global key, and persists. The main process refuses icon hiding unless its restore-window shortcut is actually registered; if key re-registration loses recovery while icon preference is hidden, it shows the icon again. Startup applies the preference only after global keys are registered, with native fallback to a visible icon on failure. Reopening the same running installed app through Applications/LaunchServices restores/focuses the window and disables click-through; after full quit use Applications to start it again, since shortcuts do not launch a stopped process. Dock remains hidden throughout. No process-hiding or monitoring-bypass guarantee.

## AI presets/background and DeskNote branding (0.8.14)

AI Customization now edits interviewPrompt and writtenPrompt directly, both prefilled from shared defaults. Each has an independent restore-preset button. personalBackground, targetCompany, targetRole and companyBackground are optional shared context; blank fields are omitted. customPrompt remains a separate legacy/extra-context field and is retained unchanged. GPT subscription startup receives the active purpose prompt plus these labelled user-provided, unverified background fields and selected answer language. Editing applies at next session start, not mid-answer. Existing custom nonblank prompts are never replaced automatically; blank/invalid prompt reads resolve to the correct default without rewriting the stored file. Home and AI Customization read the same fields.

The Mac-facing product/bundle/executable/UI name is now DeskNote, with a new first-party vector note icon (SVG rendered to PNG/ICNS/ICO). It does not impersonate another product or system service, and a neutral name/icon is not a security or detection-evasion guarantee. Bundle identifier, certificate/signing requirements and the working checkout path are kept stable to preserve grants and history. Installed app moves from /Applications/desknote Local GPT.app to /Applications/DeskNote.app with an atomic local backup/rollback on installation error.

Menu-bar visibility, recovery/quit shortcut summary and normal-quit management now live ONLY under General Settings → App visibility and quit. Home no longer renders that settings panel. Live-session quick Quit remains available; global shortcut behavior and saved showMenuBarIcon value are unchanged.

### Model selection and streaming

In DeskNote 0.8.15, **General settings → GPT subscription models** lists the locally authenticated Codex client's visible image-capable catalog. The backend can still reject a catalog entry for the current account. Model and reasoning settings are shared by interview practice and written practice, taking effect at the next session. The default is the subscription's automatic model with Low reasoning where available; Fast is separate and off by default, since it may use more subscription allowance. No API key fallback is used.

Both practice modes render incoming answer text in one reply, then save the final reply once. A failed turn removes its unfinished draft without saving it. The written practice session still doesn't start ASR. A cold connection and model reasoning can both delay the first visible text; streaming doesn't promise a response time. If authentication expires, check `~/.local/bin/codex login status` and sign in again if necessary. DeskNote does not require the ChatGPT window to stay open.

### First-answer preparation and progress

DeskNote 0.8.16 starts preparing a single empty, read-only ephemeral Codex thread after subscription authentication. This can overlap with session setup or local speech startup. It does not send a question, image, or `turn/start` until the user submits. Closing the session cancels preparation; a new session uses its own model settings. Later questions still get a fresh thread. A failed inference is not automatically resubmitted.

The session bar distinguishes queued, transcribing (when applicable), preparing, waiting for first text, and streaming. It shows elapsed time from queue entry. Phase messages contain only a local request ID, phase and elapsed milliseconds; they're not written to conversation history. The warm-up moves preparation away from the click-to-answer path only when it has time to finish; it doesn't accelerate the upstream model.

### Request identity

In 0.8.18, queued status, streaming text and the final result share a request ID and the renderer's session run. A multi-image draft binds its submission to that ID before dispatch, preserves the draft on failure, and clears only when that exact request succeeds. Closing a session discards its queued work and the next session ignores its late events. The serial queue, first-request warmup and local screenshot editing stay unchanged.

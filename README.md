# Desknote

Windows 和 macOS 使用同一套界面及会话逻辑。应用按 GPL-3.0 开源，启动后直接进入主页。

- **面试与笔试**沿用新版 Mac 界面。面试可选麦克风、系统声音、双路采集或导入文件。笔试使用截图，不启动 ASR。两种模式可分别设置提示词，支持截图缓存、多图合并提交、逐题取消、历史记录和回答滚动。
- **回答与转写独立配置**。主页可选择 ChatGPT / Codex、OpenAI 兼容 API 或仅转写。语音识别可选本地千问、阿里云百炼或腾讯云。飞书和腾讯会议的声音通过系统音频采集。
- **本地千问**在 Windows 使用轻语的 Qwen3-ASR 0.6B Q8，在 macOS 使用 Voxt 的 Qwen3-ASR 1.7B MLX。Windows 默认检测已安装的引擎和模型缓存，可在主页展开高级配置覆盖路径。WAV 导入使用本地识别。
- **AI 自定义**提供个人背景、目标公司和岗位、分模式提示词及 Markdown 知识库摘要。旧 Windows 版的凭据、模型设置和历史会在首次启动时导入。历史也可以手动导入 JSON。
- **手机提词**在主页手动开启。手机和电脑连接同一局域网，输入配对码即可在手机浏览器查看转录和回答，也可触发截图或结束会话。

运行 `npm ci` 安装依赖，`npm start` 启动开发版。Windows 和 Mac 安装包分别在对应系统打包，Mac 沿用 `com.desknote.local-assistant` 标识，构建时用 `CSC_NAME` 指定本机签名证书。

```sh
npm run make -- --platform=win32 --arch=x64
CSC_NAME="Developer ID Application: …" npm run make -- --platform=darwin --arch=arm64
```

## Recall.ai - API for desktop recording

If you’re looking for a hosted desktop recording API, consider checking out [Recall.ai](https://www.recall.ai/product/desktop-recording-sdk/), an API that records Zoom, Google Meet, Microsoft Teams, in-person meetings, and more.

This project is sponsored by Recall.ai.

---

> [!NOTE]  
> Use latest MacOS and Windows version, older versions have limited support

> [!NOTE]  
> During testing it wont answer if you ask something, you need to simulate interviewer asking question, which it will answer

A real-time AI assistant that provides contextual help during video calls, interviews, presentations, and meetings using screen capture and audio analysis.

## Features

- **Live AI Assistance**: Real-time help powered by Google Gemini 2.0 Flash Live
- **Screen & Audio Capture**: Analyzes what you see and hear for contextual responses
- **Multiple Profiles**: Interview, Sales Call, Business Meeting, Presentation, Negotiation
- **Transparent Overlay**: Always-on-top window that can be positioned anywhere
- **Click-through Mode**: Make window transparent to clicks when needed
- **Cross-platform**: Works on macOS, Windows, and Linux (kinda, dont use, just for testing rn)

## Setup

1. **Get a Gemini API Key**: Visit [Google AI Studio](https://aistudio.google.com/apikey)
2. **Install Dependencies**: `npm install`
3. **Run the App**: `npm start`

## Usage

1. Enter your Gemini API key in the main window
2. Choose your profile and language in settings
3. Click "Start Session" to begin
4. Position the window using keyboard shortcuts
5. The AI will provide real-time assistance based on your screen and what interview asks

## Keyboard Shortcuts

- **Window Movement**: `Ctrl/Cmd + Arrow Keys` - Move window
- **Click-through**: `Ctrl/Cmd + M` - Toggle mouse events
- **Close/Back**: `Ctrl/Cmd + \` - Close window or go back
- **Send Message**: `Enter` - Send text to AI

## Audio Capture

- **macOS**: [SystemAudioDump](https://github.com/Mohammed-Yasin-Mulla/Sound) for system audio
- **Windows**: Loopback audio capture
- **Linux**: Microphone input

## Requirements

- Electron-compatible OS (macOS, Windows, Linux)
- Gemini API key
- Screen recording permissions
- Microphone/audio permissions

## 0.8.9 本地语音原型（历史）

同一份源码分别打包 Windows 和 macOS。打开首页的「本地语音」，分别选择**语音识别**、**语音输入来源**和**回答服务**。

- Windows 的本地千问使用轻语已安装的 Qwen3-ASR 0.6B Q8，默认读取轻语的模型缓存设置，启动会话时直接加载引擎。可在高级设置覆盖路径。新 Windows 配置默认是「仅转写」和「只导入文件」。
- macOS 的本地千问使用原有 Voxt ASR 运行时和 Qwen3-ASR MLX 模型文件夹。麦克风、系统声音和手动截图继续按 macOS 权限分别检查。原有配置继续可读。
- 阿里云百炼和腾讯云用于麦克风／系统声音的实时识别，需要各自的凭据。WAV 导入使用本地千问。腾讯云语音服务和腾讯会议是独立产品，会议播放声音在 Windows 通过系统回环采集。
- 回答服务可选「仅转写」「兼容 OpenAI 的 API」或「ChatGPT 订阅（Codex）」。API 模式填写 Base URL、模型和密钥，图片另选支持图片输入的模型。订阅模式使用用户通过官方 Codex CLI 完成的 ChatGPT 登录。网络服务只在选择后使用。
- 实时会话可以暂停、继续采集。历史页「导入历史 JSON」可读取 Mac 版或 Windows 修复版的会话文件，同名会话另存。Windows 修复版的历史文件在 `%APPDATA%\offer-hunter-config\history`，其中详细回答归到新版的屏幕记录页。

开发启动为 `npm ci`、`npm start`。在对应系统上运行下列命令构建安装包，产物在 `out/make`。

```sh
npm run make -- --platform=win32 --arch=x64
npm run make -- --platform=darwin --arch=arm64
```

Windows 0.8.9 在 GTX 1660 Ti 上验证了中英文与静音、实时回环、暂停和恢复、会话历史保存和重载、订阅文字和图片回答。兼容 API 用回环测试服务验证。macOS 跑过原有逻辑的自动化回归，DMG 和实际设备权限需在 Mac 上验收。两家收费 ASR 和真实会议也需使用相应账号、设备验收。

## 单主分支开发

Windows 和 macOS 共用默认分支 main，不再分别维护发布分支。
各机器先提交或暂存改动，再同步：

    git switch main
    git pull --ff-only origin main
    npm ci

修改后运行 npm test，再提交并推送 main。Windows 原生安装、音频回环和 Mac 原生权限仍需在各自系统验收。

旧克隆若仍在 custom/local-speech-codex、custom/unified-interview-assistant 或 master，
先在仓库外备份未提交文件，再 git fetch --prune origin，并新建跟踪 origin/main 的本地 main。
历史已清理，不要把旧分支 merge 或 push 回 main，否则可能重新公开已移除的路径。
本次 Git 同步不会替换已安装 App。模型、密钥、证书配置、录音及调试材料不应提交；
macOS 打包用本机 CSC_NAME 环境变量选择证书，不把个人证书身份写入源码。

# 交接：Mac 版截图回答要等约 42 秒

给在 Mac 上工作的 Claude Code。本文件自带全部背景，不需要再问用户。

## 现象

- Mac 版 Desknote，回答服务选「DeepSeek / 其他 OpenAI 兼容 API」，已经能连上 DeepSeek，截图能出答案。
- 但从截图到出回答约 42 秒。Offer Hunter 原版（Windows）同样连 DeepSeek，截图几秒就出字。

## 参考实现：Offer Hunter 原版源码就在本仓库里

`src/offer/` 是从 Offer Hunter 0.9.8 的 `app.asar` 解包出来的源码（Electron 应用的 JS 是明文，用 `npx @electron/asar extract` 就能解开，不是反编译）。跟原版逐段对照过，截图相关逻辑一致。重点看：

- `src/offer/utils/pipeline.js`：`sendLocalImage`、`startScreenshotAnswer`、`runScreenshotSummary`、`startDetailStream`
- `src/offer/utils/chat.js`：`requestChat`。注意 `thinking` 三态，以及服务端返回 400 时剥掉 `tools`/`thinking`/`max_tokens` 再重试一次的逻辑
- `src/offer/defaults.js`：`briefThinking: false`、`detailThinking: false`、`screenshotThinking: true`、`screenshotSummary: true`

## 我们的截图路径（主应用，不是 src/offer）

渲染端 `captureQuestionScreenshot`（`src/utils/renderer.js`）
→ IPC `capture-question-screen`（`src/utils/window.js:368`）
→ IPC `send-image-content` / `send-images-content`（`src/utils/gemini.js` 约 1301–1330 行）
→ `sendLocalImage` / `sendLocalImages`（`src/utils/subscription.js`），经过 `enqueue`
→ `SubscriptionEngine.answer`（`src/utils/subscription-core.js`），`answerMode === 'api'` 分支
→ `answerWithApi`（`src/utils/answer-api.js`）

## 与原版的架构差异（按可能影响排序）

1. **全局串行队列**：`src/utils/subscription.js` 里只有一个 `queue`，语音回答、文字、截图全部排队，一个跑完才跑下一个。面试中如果已有一两个语音回答正在生成，截图就要等它们全部结束。原版截图请求立即发出，和其他请求并发。
2. **不传 thinking**：`answer-api.js` 的请求体只有 `{ model, messages, stream }`，推理开不开由 DeepSeek 自己的默认决定。如果默认开推理，每个请求都要先推理一段才出第一个字，排在前面的语音回答也一样慢。原版文字回答显式关推理，截图回答单独一个开关。
3. **不传 max_tokens**：原版会传（带被拒时自动剥掉重试的兜底）。
4. **截图方式**：我们先隐藏窗口、等 250ms，再调 `desktopCapturer.getSources`，约 1 秒。原版直接从已在运行的屏幕视频流里取一帧。影响较小。

## 第一步：先用日志定位，不要先改

会话日志：`~/Library/Application Support/desknote-config/logs/<会话ID>.json`。搜 `subscription.timing`（`enqueue` 里的 `mark` 记的），每条请求有：

- `queueMs`：排队时间。大 → 差异 1。
- `firstTextMs`：请求发出到第一个字。大 → 差异 2（推理）或者模型本身慢。
- `totalMs`：总耗时。

找最近一次截图（`source` 为 image 的那条）的数字，先跟用户确认是哪一段占了大头。如果日志里没有这几条，就在 `answerWithApi` 里临时加 `console.time` 来测。

## 建议改法（定位后按需做）

1. **截图不排队**：截图请求绕开共享 `queue`，和语音回答并发跑，同时保留「同时只能有一张截图在处理」的限制（`pendingImages`）。注意 `SubscriptionEngine.answer` 里的 `this.history` 并发写入顺序，以及 Codex 模式下 `firstTurn` 预热只能被一个请求取走（Codex 模式可以保持串行，只让 api 模式并发）。
2. **传 thinking 和 max_tokens**：`answerWithApi` 接收 `thinking`（true/false/undefined）。文字回答默认 false，截图回答加一个设置项，默认值跟用户确认。参照 `src/offer/utils/chat.js`：服务端 400 且正文点名 `thinking`/`max_tokens` 时，去掉该字段重试一次。
3. **图片模型留空时用文字模型**：`answer-api.js:20` 现在会报「请在设置中填写支持图片输入的回答模型」，原版只有一个模型。改成 `config.imageModel || config.model`，设置页提示改成「留空则使用文字回答模型」，同时更新 `tests/cross-platform.test.cjs:55`（这条测试断言了留空报错）。
4. 可选：截图改从已有的屏幕视频流取帧。

## 约束

- 代码风格：`.prettierrc`（4 空格，宽 150，单引号）。改完跑 `npm test`，用 `npm start` 在 Mac 上实测一次截图耗时，改前改后各记一次 `subscription.timing`。
- 不要改 `src/offer/`，它只是参考实现。
- 不要提交或推送，除非用户要求。

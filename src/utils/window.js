const { BrowserWindow, globalShortcut, ipcMain: electronIpcMain, screen } = require('electron');
const path = require('node:path');
const storage = require('../storage');

let mouseEventsIgnored = false;
let currentView = null;
let questionShortcutStatus = {};

// 重启快捷键把“正在会话中、会话 id、是否穿透”通过启动参数带给新进程：新进程恢复这场会话，
// 进入实时视图时再把穿透打开。只有会话中才带参数——会话外穿透本来就会被强制关掉。
const RESUME_FLAG = '--desknote-resume-session=';
const CLICK_THROUGH_FLAG = '--desknote-click-through';
const SESSION_ID = /^\d{1,16}(?:-import-\d{1,8})?$/;
let restartState = readRestartState(process.argv || []);
let restoreClickThrough = restartState?.clickThrough === true;

function readRestartState(argv) {
    const resume = argv.find(arg => typeof arg === 'string' && arg.startsWith(RESUME_FLAG));
    if (!resume) return null;
    const sessionId = resume.slice(RESUME_FLAG.length);
    return { resume: true, sessionId: SESSION_ID.test(sessionId) ? sessionId : null, clickThrough: argv.includes(CLICK_THROUGH_FLAG) };
}

function restartApplication(app = require('electron').app, sessionId = require('./gemini').getCurrentSessionId?.()) {
    const args = (process.argv || []).slice(1).filter(arg => !String(arg).startsWith(RESUME_FLAG) && arg !== CLICK_THROUGH_FLAG);
    if (currentView === 'assistant') {
        args.push(RESUME_FLAG + (SESSION_ID.test(sessionId || '') ? sessionId : 'new'));
        if (mouseEventsIgnored) args.push(CLICK_THROUGH_FLAG);
    }
    app.relaunch({ args });
    app.quit();
}

// 窗口是否可聚焦跟着「点击穿透」走，而不是跟着视图走。只有同时满足以下三条才设为不可聚焦：
//   1. 处于实时视图（assistant）；
//   2. 点击穿透已开——这是「瞥一眼」模式：点击落到背后的会议/视频窗，不该抢焦点，也不需要键盘；
//   3. nonFocusableSession 偏好没关（默认开；部分网站/会议软件会检测窗口聚焦率，关掉它就是逃生口）。
// 穿透关掉（⌘M）即用户主动进入「交互」模式：窗口必须能接收键盘，选中答案 ⌘C、输入框 ⌘V 才能用。
// 其他视图（设置等）始终可聚焦。Win 下 setFocusable(false) 即 WS_EX_NOACTIVATE——窗口不再被激活，但鼠标
// 点击照旧可达（按钮、拖拽、滚轮都正常），于是背后窗口保持焦点；快捷键全是 globalShortcut，不受影响。
// setFocusable 只支持 Win/macOS。
// 注意：setFocusable(true) 本身不会激活窗口，焦点只在用户点击时才移过来。这里刻意不调 focus()，别"顺手"加上，
// 否则切模式就会把焦点从背后窗口抢走。
function applyWindowFocusability(mainWindow) {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (process.platform !== 'win32' && process.platform !== 'darwin') return;
    const nonFocusable = currentView === 'assistant' && mouseEventsIgnored && storage.getPreferences().nonFocusableSession !== false;
    mainWindow.setFocusable(!nonFocusable);
}

function setWindowClickThrough(mainWindow, enabled) {
    if (mainWindow.isDestroyed()) return false;
    mouseEventsIgnored = enabled;
    if (enabled) mainWindow.setIgnoreMouseEvents(true, { forward: true });
    else mainWindow.setIgnoreMouseEvents(false);
    applyWindowFocusability(mainWindow);
    mainWindow.webContents.send('click-through-toggled', enabled);
    return true;
}

// 每个窗口最近一次下发的内容保护状态。Win 上重复调用 SetWindowDisplayAffinity 会让 DWM 反复重建合成表面，
// 所以同值的重复调用直接跳过；需要无条件重推时走 reassertContentProtection。
const contentProtectionState = new WeakMap();

function setContentProtection(win, enabled) {
    if (win.isDestroyed() || contentProtectionState.get(win) === enabled) return;
    win.setContentProtection(enabled);
    contentProtectionState.set(win, enabled);
}

// 无条件把当前状态再推一次：系统可能在我们不知情时把保护重置掉（例如 macOS 改激活策略后 WindowServer 重置 sharingType）。
function reassertContentProtection(win) {
    if (!win || win.isDestroyed()) return;
    const enabled = contentProtectionState.get(win) ?? true;
    win.setContentProtection(enabled);
    contentProtectionState.set(win, enabled);
}

// 隐藏窗口。Win 上内容保护(WDA_EXCLUDEFROMCAPTURE)如果跟着窗口一起进入隐藏状态,下次 show 后 DWM 会把它
// 降级成「黑块」:截图里不是透明,而是一块不透明黑矩形,但 GetWindowDisplayAffinity 读出来仍然是 0x11。
// 23H2 上稳定复现,25H2 不复现(系统 DWM 差异),相关:electron#29085、#31340。
// 规避办法是别让「带保护的窗口」被隐藏:先在可见状态下摘掉,显示后再挂回去(见 showWindow)。
function hideWindow(win) {
    if (win.isDestroyed()) return;
    if (process.platform === 'win32') {
        setContentProtection(win, false);
    }
    win.hide();
}

// 把窗口重新显示出来。Win 上这块透明无边框窗口被 hide() 拆掉 DWM 合成表面后,再 show() 出来会出现
// 「画得出来、控件却点不动」。
// 实测有效的修法只有这一步:show 之后把窗口位置抖 1px 再抖回。关键不在于挪了多少,而在于它真真正正派了一次
// SetWindowPos 出去——只有 SetWindowPos 才会让 Windows 重算这块窗口的命中区域(hit-test region)。
// 下面这些单独都试过、都无效,别再往回加:showInactive→show、单补 setAlwaysOnTop、单 invalidate、
// 翻 setIgnoreMouseEvents。它们不保证下发 SetWindowPos,所以救不了。
// 用 showInactive():重新显示不应把焦点从背后的会议窗口抢走。
function showWindow(win) {
    if (win.isDestroyed()) return;
    win.showInactive();
    if (process.platform !== 'win32') return;
    // 摘保护只在 win32 做(见 hideWindow),所以这里也只在这挂回,两边成对:非 win 平台保护自始至终没摘过。
    // 挂回要赶在抖位置之前，中间那几毫秒窗口是没保护的,越短越好。
    setContentProtection(win, true);
    refreshWindowsHitTest(win);
}

function refreshWindowsHitTest(win) {
    if (process.platform !== 'win32' || win.isDestroyed() || !win.isVisible() || win.isMinimized()) return;
    const [x, y] = win.getPosition();
    win.setPosition(x + 1, y);
    win.setPosition(x, y);
}

// 托盘「显示主窗口」/ Dock activate：有意把窗口带回来，所以关掉点击穿透。只有窗口本来就可见时才 focus()
// （用户要和它交互）；把隐藏的窗口重新显示出来时不抢焦点。
function restoreWindow(mainWindow) {
    if (mainWindow.isDestroyed()) return;
    const wasVisible = mainWindow.isVisible() && !mainWindow.isMinimized();
    setWindowClickThrough(mainWindow, false);
    if (mainWindow.isMinimized()) mainWindow.restore();
    showWindow(mainWindow);
    if (wasVisible) mainWindow.focus();
}

// Re-show without focus; re-assert the current mouse mode (no renderer event, since the state did not change).
function showWindowQuietly(mainWindow) {
    showWindow(mainWindow);
    if (mouseEventsIgnored && !mainWindow.isDestroyed()) mainWindow.setIgnoreMouseEvents(true, { forward: true });
}

// Pure visibility toggle for the global shortcut: never touches click-through state or keyboard focus.
function toggleWindowQuietly(mainWindow) {
    if (mainWindow.isDestroyed()) return;
    if (mainWindow.isVisible()) hideWindow(mainWindow);
    else showWindowQuietly(mainWindow);
}

const DEFAULT_MAIN_WINDOW_SIZE = { width: 1100, height: 800 };
const MIN_WINDOW_SIZE = { width: 280, height: 320 };
// Loaded by absolute path when first needed, like the preload path below.
const minimumWindowSize = (...args) => require(path.join(__dirname, 'interface-appearance')).minimumWindowSize(...args);

// The minimum is in DIPs but the interface is zoomed by the uiScale preference, so at 1.3x a 320 DIP window would give the
// page only 246 CSS px — less than the layout has at 1x. Scale the minimum with uiScale (never below the base) and grow a
// smaller window to it, kept on its display.
function applyMinimumWindowSize(win, uiScale = storage.getPreferences().uiScale) {
    if (!win || win.isDestroyed()) return null;
    const { workArea } = screen.getDisplayMatching(win.getBounds());
    const min = minimumWindowSize(MIN_WINDOW_SIZE, uiScale, workArea);
    win.setMinimumSize(min.width, min.height);
    const bounds = win.getBounds();
    if (bounds.width < min.width || bounds.height < min.height) {
        const width = Math.max(bounds.width, min.width);
        const height = Math.max(bounds.height, min.height);
        win.setBounds({
            x: Math.min(Math.max(bounds.x, workArea.x), workArea.x + workArea.width - width),
            y: Math.min(Math.max(bounds.y, workArea.y), workArea.y + workArea.height - height),
            width,
            height,
        });
    }
    return min;
}

// ---- Display placement (overlayDisplayId preference) ----

function listDisplays() {
    const primaryId = screen.getPrimaryDisplay().id;
    return screen.getAllDisplays().map(display => ({
        id: display.id,
        label: display.label || `Display ${display.id}`,
        bounds: display.bounds,
        workArea: display.workArea,
        isPrimary: display.id === primaryId,
        scaleFactor: display.scaleFactor,
    }));
}

function findDisplay(id) {
    if (id === null || id === undefined) return null;
    return screen.getAllDisplays().find(display => display.id === id) || null;
}

// Centered in the work area, size clamped to fit (same centering the default placement uses on the primary display).
function boundsInWorkArea(workArea, width, height) {
    const w = Math.min(width, workArea.width);
    const h = Math.min(height, workArea.height);
    return {
        x: workArea.x + Math.round((workArea.width - w) / 2),
        y: workArea.y + Math.round((workArea.height - h) / 2),
        width: w,
        height: h,
    };
}

// Move an existing window to the preferred display (primary when the preference is null). No recreation.
function applyOverlayDisplay(win) {
    if (!win || win.isDestroyed()) return false;
    const id = storage.getPreferences().overlayDisplayId;
    const display = id === null || id === undefined ? screen.getPrimaryDisplay() : findDisplay(id);
    if (!display) return false;
    const [width, height] = win.getSize();
    win.setBounds(boundsInWorkArea(display.workArea, width, height));
    refreshWindowsHitTest(win);
    return true;
}

// If the chosen display goes away (monitor unplugged, BetterDisplay virtual screen destroyed), reset the preference and
// land on the primary display instead of wherever the OS dumps the window.
function watchOverlayDisplay(mainWindow) {
    const onDisplayRemoved = (_event, removed) => {
        if (mainWindow.isDestroyed() || storage.getPreferences().overlayDisplayId !== removed?.id) return;
        storage.updatePreference('overlayDisplayId', null);
        applyOverlayDisplay(mainWindow);
    };
    screen.on('display-removed', onDisplayRemoved);
    mainWindow.on('closed', () => screen.removeListener('display-removed', onDisplayRemoved));
}

function createWindow(sendToRenderer, geminiSessionRef, appIpc, entryUrl) {
    let windowWidth = DEFAULT_MAIN_WINDOW_SIZE.width;
    let windowHeight = DEFAULT_MAIN_WINDOW_SIZE.height;
    const targetDisplay = findDisplay(storage.getPreferences().overlayDisplayId);
    const placement = targetDisplay
        ? boundsInWorkArea(targetDisplay.workArea, windowWidth, windowHeight)
        : { width: windowWidth, height: windowHeight };
    const minimum = minimumWindowSize(MIN_WINDOW_SIZE, storage.getPreferences().uiScale, (targetDisplay || screen.getPrimaryDisplay()).workArea);

    const mainWindow = new BrowserWindow({
        // win32 下 type:'toolbar' 会让窗口带上 WS_EX_TOOLWINDOW，从而从 Alt-Tab / Win+Tab 里消失。
        // setSkipTaskbar 只删任务栏按钮（ITaskbarList），Alt-Tab 是自己枚举窗口，不受它约束，所以两者要一起用。
        // 这是 Windows 专属取值，别的平台不传（实测 ExStyle 由 0x100 变 0x180）。
        ...(process.platform === 'win32' ? { type: 'toolbar' } : {}),
        ...placement,
        minWidth: minimum.width,
        minHeight: minimum.height,
        resizable: true,
        frame: false,
        transparent: true,
        hasShadow: false,
        alwaysOnTop: process.platform === 'win32',
        webPreferences: {
            preload: path.join(__dirname, '..', 'preload.js'),
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
            backgroundThrottling: false,
            enableBlinkFeatures: 'GetDisplayMedia',
            webSecurity: true,
            allowRunningInsecureContent: false,
        },
        backgroundColor: '#00000000',
    });

    const { desktopCapturer } = require('electron');
    const contents = mainWindow.webContents;
    contents.on('will-navigate', (event, url) => {
        if (url !== entryUrl) event.preventDefault();
    });
    contents.on('will-attach-webview', event => event.preventDefault());
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    const mediaPermission = (sender, permission, details) =>
        sender === contents &&
        contents.mainFrame.url === entryUrl &&
        details?.isMainFrame &&
        (!details.requestingUrl || details.requestingUrl === entryUrl) &&
        (permission === 'media' || permission === 'display-capture');
    contents.session.setPermissionCheckHandler((sender, permission, _origin, details) => mediaPermission(sender, permission, details));
    contents.session.setPermissionRequestHandler((sender, permission, callback, details) => callback(mediaPermission(sender, permission, details)));
    contents.session.setDisplayMediaRequestHandler(
        (request, callback) => {
            if (request.frame !== contents.mainFrame || request.frame?.url !== entryUrl) return callback({});
            desktopCapturer
                .getSources({ types: ['screen'] })
                .then(sources => {
                    if (!sources.length) {
                        callback({});
                        return;
                    }
                    callback({ video: sources[0], ...(request.audioRequested ? { audio: 'loopback' } : {}) });
                })
                .catch(error => {
                    sendToRenderer('update-status', '无法取得屏幕：' + error.message);
                    callback({});
                });
        },
        { useSystemPicker: true }
    );

    setContentProtection(mainWindow, true);
    if (process.platform === 'win32') {
        mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
        mainWindow.setAlwaysOnTop(true, 'screen-saver', 1);
    }

    // Hide from Windows taskbar
    if (process.platform === 'win32') {
        try {
            mainWindow.setSkipTaskbar(true);
        } catch (error) {
            console.warn('Could not hide from taskbar:', error.message);
        }
    }

    // Hide from Mission Control on macOS
    if (process.platform === 'darwin') {
        try {
            mainWindow.setHiddenInMissionControl(true);
        } catch (error) {
            console.warn('Could not hide from Mission Control:', error.message);
        }
    }

    // 从最小化恢复同样会丢命中区域，抖一次 SetWindowPos（见 showWindow）。
    mainWindow.on('restore', () => refreshWindowsHitTest(mainWindow));
    watchOverlayDisplay(mainWindow);
    mainWindow.loadFile(path.join(__dirname, '../index.html'));

    // After window is created, initialize keybinds
    mainWindow.webContents.once('dom-ready', () => {
        setTimeout(() => {
            const defaultKeybinds = getDefaultKeybinds();
            let keybinds = defaultKeybinds;

            // Load keybinds from storage
            const savedKeybinds = storage.getKeybinds();
            if (savedKeybinds) {
                keybinds = { ...defaultKeybinds, ...savedKeybinds };
            }

            updateGlobalShortcuts(keybinds, mainWindow, sendToRenderer, geminiSessionRef);
        }, 150);
    });

    setupWindowIpcHandlers(mainWindow, sendToRenderer, geminiSessionRef, appIpc);

    return mainWindow;
}

function getDefaultKeybinds() {
    const isMac = process.platform === 'darwin';
    return {
        moveUp: isMac ? 'Alt+Up' : 'Ctrl+Up',
        moveDown: isMac ? 'Alt+Down' : 'Ctrl+Down',
        moveLeft: isMac ? 'Alt+Left' : 'Ctrl+Left',
        moveRight: isMac ? 'Alt+Right' : 'Ctrl+Right',
        toggleVisibility: isMac ? 'Cmd+\\' : 'Ctrl+\\',
        toggleClickThrough: isMac ? 'Cmd+M' : 'Ctrl+M',
        toggleMenuBarIcon: isMac ? 'Cmd+Shift+M' : 'Ctrl+Shift+M',
        quitApplication: isMac ? 'Cmd+Alt+Q' : 'Ctrl+Alt+Q',
        nextStep: isMac ? 'Cmd+Enter' : 'Ctrl+Enter',
        collectQuestionScreenshot: isMac ? 'Cmd+Shift+Enter' : 'Ctrl+Shift+Enter',
        toggleQuestionPreview: isMac ? 'Cmd+Alt+P' : 'Ctrl+Alt+P',
        previousQuestionScreenshot: isMac ? 'Cmd+Alt+Left' : 'Ctrl+Alt+Left',
        nextQuestionScreenshot: isMac ? 'Cmd+Alt+Right' : 'Ctrl+Alt+Right',
        deleteQuestionScreenshot: isMac ? 'Cmd+Alt+Backspace' : 'Ctrl+Alt+Backspace',
        submitQuestionScreenshots: isMac ? 'Cmd+Alt+Enter' : 'Ctrl+Alt+Enter',
        toggleSessionHistory: isMac ? 'Cmd+Shift+H' : 'Ctrl+Shift+H',
        resumeLatest: isMac ? 'Cmd+Shift+L' : 'Ctrl+Shift+L',
        scrollInputsUp: isMac ? 'Cmd+Alt+Up' : 'Ctrl+Alt+Up',
        scrollInputsDown: isMac ? 'Cmd+Alt+Down' : 'Ctrl+Alt+Down',
        previousResponse: isMac ? 'Cmd+Shift+Left' : 'Ctrl+Shift+Left',
        nextResponse: isMac ? 'Cmd+Shift+Right' : 'Ctrl+Shift+Right',
        scrollUp: isMac ? 'Cmd+Shift+Up' : 'Ctrl+Shift+Up',
        scrollDown: isMac ? 'Cmd+Shift+Down' : 'Ctrl+Shift+Down',
        emergencyErase: isMac ? 'Cmd+Shift+E' : 'Ctrl+Shift+E',
        cancelAnswer: isMac ? 'Cmd+Shift+X' : 'Ctrl+Shift+X',
        restartApplication: isMac ? 'Cmd+Alt+R' : 'Ctrl+Alt+R',
        switchAnswerProvider: isMac ? 'Cmd+Shift+D' : 'Ctrl+Shift+D',
        speakAnswer: isMac ? 'Cmd+Shift+S' : 'Ctrl+Shift+S',
    };
}

function updateGlobalShortcuts(keybinds, mainWindow, sendToRenderer, geminiSessionRef) {
    console.log('Updating global shortcuts with:', keybinds);

    // Unregister all existing shortcuts
    globalShortcut.unregisterAll();

    const primaryDisplay = screen.getPrimaryDisplay();
    const { width, height } = primaryDisplay.workAreaSize;
    const moveIncrement = Math.floor(Math.min(width, height) * 0.1);

    const movementActions = {
        moveUp: () => {
            if (!mainWindow.isVisible()) return;
            const [currentX, currentY] = mainWindow.getPosition();
            mainWindow.setPosition(currentX, currentY - moveIncrement);
        },
        moveDown: () => {
            if (!mainWindow.isVisible()) return;
            const [currentX, currentY] = mainWindow.getPosition();
            mainWindow.setPosition(currentX, currentY + moveIncrement);
        },
        moveLeft: () => {
            if (!mainWindow.isVisible()) return;
            const [currentX, currentY] = mainWindow.getPosition();
            mainWindow.setPosition(currentX - moveIncrement, currentY);
        },
        moveRight: () => {
            if (!mainWindow.isVisible()) return;
            const [currentX, currentY] = mainWindow.getPosition();
            mainWindow.setPosition(currentX + moveIncrement, currentY);
        },
    };

    Object.keys(movementActions).forEach(action => {
        const keybind = keybinds[action];
        if (keybind) {
            try {
                globalShortcut.register(keybind, movementActions[action]);
                console.log(`Registered ${action}: ${keybind}`);
            } catch (error) {
                console.error(`Failed to register ${action} (${keybind}):`, error);
            }
        }
    });

    // Register toggle visibility shortcut
    if (keybinds.toggleVisibility) {
        try {
            globalShortcut.register(keybinds.toggleVisibility, () => toggleWindowQuietly(mainWindow));
            console.log(`Registered toggleVisibility: ${keybinds.toggleVisibility}`);
        } catch (error) {
            console.error(`Failed to register toggleVisibility (${keybinds.toggleVisibility}):`, error);
        }
    }

    const appActions = {
        toggleMenuBarIcon: () => require('electron').app.emit('toggle-menu-bar-icon'),
        quitApplication: () => require('electron').app.quit(),
        restartApplication: () => restartApplication(),
        switchAnswerProvider: () => require('./gemini').toggleAnswerProvider(),
        speakAnswer: () => require('./speech').replay(),
    };
    for (const [action, callback] of Object.entries(appActions)) {
        try {
            if (keybinds[action]) globalShortcut.register(keybinds[action], callback);
        } catch (error) {
            console.error(`Failed to register ${action}:`, error);
        }
    }

    // Register toggle click-through shortcut
    if (keybinds.toggleClickThrough) {
        try {
            globalShortcut.register(keybinds.toggleClickThrough, () => {
                setWindowClickThrough(mainWindow, !mouseEventsIgnored);
            });
            console.log(`Registered toggleClickThrough: ${keybinds.toggleClickThrough}`);
        } catch (error) {
            console.error(`Failed to register toggleClickThrough (${keybinds.toggleClickThrough}):`, error);
        }
    }

    const questionActions = {
        nextStep: 'session-next-step',
        collectQuestionScreenshot: 'question-capture-add',
        toggleQuestionPreview: 'question-preview-toggle',
        previousQuestionScreenshot: 'question-preview-previous',
        nextQuestionScreenshot: 'question-preview-next',
        deleteQuestionScreenshot: 'question-capture-delete',
        submitQuestionScreenshots: 'question-capture-submit',
    };
    questionShortcutStatus = {};
    for (const [action, channel] of Object.entries(questionActions)) {
        const key = keybinds[action];
        let registered = false;
        try {
            registered = !!key && globalShortcut.register(key, () => sendToRenderer(channel));
        } catch (error) {
            console.error(`Failed to register ${action}:`, error);
        }
        questionShortcutStatus[action] = { key: key || '', registered };
    }
    sendToRenderer('question-shortcuts-registered', questionShortcutStatus);

    const viewingActions = {
        toggleSessionHistory: 'toggle-session-history',
        resumeLatest: 'resume-latest-response',
        scrollInputsUp: 'scroll-inputs-up',
        scrollInputsDown: 'scroll-inputs-down',
    };
    for (const [action, channel] of Object.entries(viewingActions)) {
        const key = keybinds[action];
        if (key && !globalShortcut.register(key, () => sendToRenderer(channel)))
            sendToRenderer('update-status', `快捷键 ${key} 被占用，请在设置中更换。`);
    }

    // 中断这一轮：取消正在进行的回答（与“取消这道题”同一条取消路径），并让界面丢弃这一轮的截图，回到上一个对话点。
    const cancelRound = () => {
        const { success } = require('./subscription').cancelActiveRequest();
        sendToRenderer('discard-question-round', { cancelled: success });
    };
    if (keybinds.cancelAnswer) {
        try {
            if (!globalShortcut.register(keybinds.cancelAnswer, cancelRound))
                sendToRenderer('update-status', `快捷键 ${keybinds.cancelAnswer} 被占用，请在设置中更换。`);
        } catch (error) {
            console.error(`Failed to register cancelAnswer (${keybinds.cancelAnswer}):`, error);
        }
    }

    // Register previous response shortcut
    if (keybinds.previousResponse) {
        try {
            globalShortcut.register(keybinds.previousResponse, () => {
                console.log('Previous response shortcut triggered');
                sendToRenderer('navigate-previous-response');
            });
            console.log(`Registered previousResponse: ${keybinds.previousResponse}`);
        } catch (error) {
            console.error(`Failed to register previousResponse (${keybinds.previousResponse}):`, error);
        }
    }

    // Register next response shortcut
    if (keybinds.nextResponse) {
        try {
            globalShortcut.register(keybinds.nextResponse, () => {
                console.log('Next response shortcut triggered');
                sendToRenderer('navigate-next-response');
            });
            console.log(`Registered nextResponse: ${keybinds.nextResponse}`);
        } catch (error) {
            console.error(`Failed to register nextResponse (${keybinds.nextResponse}):`, error);
        }
    }

    // Register scroll up shortcut
    if (keybinds.scrollUp) {
        try {
            globalShortcut.register(keybinds.scrollUp, () => {
                console.log('Scroll up shortcut triggered');
                sendToRenderer('scroll-response-up');
            });
            console.log(`Registered scrollUp: ${keybinds.scrollUp}`);
        } catch (error) {
            console.error(`Failed to register scrollUp (${keybinds.scrollUp}):`, error);
        }
    }

    // Register scroll down shortcut
    if (keybinds.scrollDown) {
        try {
            globalShortcut.register(keybinds.scrollDown, () => {
                console.log('Scroll down shortcut triggered');
                sendToRenderer('scroll-response-down');
            });
            console.log(`Registered scrollDown: ${keybinds.scrollDown}`);
        } catch (error) {
            console.error(`Failed to register scrollDown (${keybinds.scrollDown}):`, error);
        }
    }

    // Register emergency erase shortcut
    if (keybinds.emergencyErase) {
        try {
            globalShortcut.register(keybinds.emergencyErase, () => {
                console.log('Emergency Erase triggered!');
                if (mainWindow && !mainWindow.isDestroyed()) {
                    hideWindow(mainWindow);

                    if (geminiSessionRef.current) {
                        geminiSessionRef.current.close();
                        geminiSessionRef.current = null;
                    }

                    sendToRenderer('clear-sensitive-data');

                    setTimeout(() => {
                        const { app } = require('electron');
                        app.quit();
                    }, 300);
                }
            });
            console.log(`Registered emergencyErase: ${keybinds.emergencyErase}`);
        } catch (error) {
            console.error(`Failed to register emergencyErase (${keybinds.emergencyErase}):`, error);
        }
    }
    require('electron').app?.emit('application-shortcuts-updated');
}

function setupWindowIpcHandlers(mainWindow, sendToRenderer, geminiSessionRef, ipcMain = electronIpcMain) {
    let questionCapturePending = false;
    ipcMain.handle('capture-question-screen', async (event, options) => {
        if (event.sender !== mainWindow.webContents) return { success: false, error: '无权截取题目。' };
        if (questionCapturePending) return { success: false, error: '正在截图，请稍后重试。' };
        if (mainWindow.isDestroyed()) return { success: false, error: '助手窗口已关闭。' };
        const { desktopCapturer, systemPreferences } = require('electron');
        if (process.platform === 'darwin' && systemPreferences.getMediaAccessStatus('screen') !== 'granted')
            return { success: false, error: '请在系统设置中允许屏幕录制，然后重新打开应用。' };
        questionCapturePending = true;
        const wasVisible = mainWindow.isVisible();
        let timer;
        try {
            const display = screen.getDisplayMatching(mainWindow.getBounds());
            const scale = Math.min(display.scaleFactor || 1, 2560 / display.size.width);
            if (wasVisible) hideWindow(mainWindow);
            // Wait for the compositor to remove our window; never use a cached video frame.
            await new Promise(resolve => setTimeout(resolve, 250));
            const sources = await Promise.race([
                desktopCapturer.getSources({
                    types: ['screen'],
                    thumbnailSize: {
                        width: Math.round(display.size.width * scale),
                        height: Math.round(display.size.height * scale),
                    },
                }),
                new Promise((resolve, reject) => {
                    timer = setTimeout(() => reject(new Error('截图超时，请重试。')), 10000);
                }),
            ]);
            const source = sources.find(item => item.display_id === String(display.id)) || (sources.length === 1 ? sources[0] : null);
            if (!source || source.thumbnail.isEmpty()) throw new Error('无法取得助手所在屏幕的截图。');
            const quality =
                typeof options?.quality === 'number' && Number.isFinite(options.quality) ? Math.max(0.4, Math.min(0.95, options.quality)) : 0.85;
            const data = source.thumbnail.toJPEG(Math.round(quality * 100)).toString('base64');
            const { width, height } = source.thumbnail.getSize();
            return { success: true, data, width, height, displayId: String(display.id) };
        } catch (error) {
            return { success: false, error: error.message };
        } finally {
            clearTimeout(timer);
            if (wasVisible && !mainWindow.isDestroyed()) showWindowQuietly(mainWindow);
            questionCapturePending = false;
        }
    });
    ipcMain.handle('get-question-shortcuts', event => {
        if (event.sender !== mainWindow.webContents) return { actions: {}, clickThrough: false };
        return {
            actions: Object.fromEntries(
                Object.entries(questionShortcutStatus).map(([action, state]) => [
                    action,
                    {
                        ...state,
                        registered: state.registered && globalShortcut.isRegistered(state.key),
                    },
                ])
            ),
            clickThrough: mouseEventsIgnored,
        };
    });
    // 重启后的新进程只取一次：之后重开窗口或刷新都不再自动恢复会话。
    ipcMain.handle('take-restart-state', event => {
        if (event.sender !== mainWindow.webContents) return null;
        const state = restartState;
        restartState = null;
        return state && { resume: true, sessionId: state.sessionId };
    });
    ipcMain.handle('set-window-click-through', (event, enabled) => {
        if (event.sender !== mainWindow.webContents || typeof enabled !== 'boolean') return { success: false };
        return { success: setWindowClickThrough(mainWindow, enabled) };
    });
    ipcMain.on('view-changed', (event, view) => {
        if (!mainWindow.isDestroyed()) {
            currentView = view;
            const isLiveMode = view === 'assistant';

            if (process.platform !== 'win32') {
                mainWindow.setAlwaysOnTop(isLiveMode);
                mainWindow.setVisibleOnAllWorkspaces(isLiveMode, {
                    visibleOnFullScreen: isLiveMode,
                    skipTransformProcessType: process.platform === 'darwin',
                });
            }

            // 离开实时视图强制关穿透（setWindowClickThrough 内部会重算可聚焦性）。进入实时视图不动穿透状态：
            // 穿透此时通常是关的（离开时被关掉），所以先处于交互模式（可聚焦），直到用户按 ⌘M 开穿透。
            // 规则见 applyWindowFocusability。
            // 例外：重启前处于穿透，则恢复的会话一进入实时视图就重新打开穿透（只做一次）。
            if (!isLiveMode) setWindowClickThrough(mainWindow, false);
            else if (restoreClickThrough) {
                restoreClickThrough = false;
                setWindowClickThrough(mainWindow, true);
            } else applyWindowFocusability(mainWindow);
            refreshWindowsHitTest(mainWindow);
        }
    });

    ipcMain.handle('get-displays', event => {
        if (event.sender !== mainWindow.webContents) return { success: false, error: '无权读取显示器列表。' };
        return { success: true, displays: listDisplays() };
    });

    ipcMain.handle('window-minimize', () => {
        if (!mainWindow.isDestroyed()) {
            mainWindow.minimize();
        }
    });

    ipcMain.handle('toggle-window-visibility', async event => {
        try {
            if (mainWindow.isDestroyed()) {
                return { success: false, error: 'Window has been destroyed' };
            }

            toggleWindowQuietly(mainWindow);
            return { success: true };
        } catch (error) {
            console.error('Error toggling window visibility:', error);
            return { success: false, error: error.message };
        }
    });
}

module.exports = {
    restoreWindow,
    hideWindow,
    showWindow,
    reassertContentProtection,
    createWindow,
    applyOverlayDisplay,
    applyMinimumWindowSize,
    applyWindowFocusability,
    listDisplays,
    getDefaultKeybinds,
    updateGlobalShortcuts,
    setupWindowIpcHandlers,
    restartApplication,
    readRestartState,
};

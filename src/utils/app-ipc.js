// Route privileged IPC only from the installed UI's main frame, not another window, page, or embedded form.
function createAppIpc(ipcMain, getWindow, entryUrl) {
    const allowed = event => {
        const contents = getWindow()?.webContents;
        const frame = event.senderFrame;
        return !!contents && event.sender === contents && !!frame && frame === contents.mainFrame && frame.url === entryUrl;
    };
    return {
        handle: (channel, handler) =>
            ipcMain.handle(channel, (event, ...args) => {
                if (!allowed(event)) throw new Error('无权调用此应用接口。');
                return handler(event, ...args);
            }),
        on: (channel, handler) =>
            ipcMain.on(channel, (event, ...args) => {
                if (allowed(event)) handler(event, ...args);
            }),
    };
}

module.exports = { createAppIpc };

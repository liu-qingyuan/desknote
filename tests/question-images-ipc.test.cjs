const { test } = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('node:fs'),
    path = require('node:path'),
    vm = require('node:vm');
function fixture() {
    const source = fs.readFileSync(path.join(__dirname, '../src/utils/gemini.js'), 'utf8');
    const start = source.indexOf("    ipcMain.handle('send-images-content'");
    const end = source.indexOf("    ipcMain.handle('send-image-content'", start);
    const frame = { routingId: 1, processId: 2 },
        sender = { mainFrame: frame },
        calls = [];
    let handler;
    const context = {
        ipcMain: {
            handle: (name, fn) => {
                handler = fn;
            },
        },
        BrowserWindow: { getAllWindows: () => [{ webContents: sender }] },
        currentProviderMode: 'subscription',
        require: name =>
            name === './subscription'
                ? {
                      sendLocalImages: async images => {
                          calls.push(images);
                          return { success: true };
                      },
                  }
                : require('../src/utils/question-images'),
    };
    vm.runInNewContext(source.slice(start, end), context);
    const bytes = Buffer.alloc(1200);
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(bytes);
    return { context, handler, calls, event: { sender, senderFrame: frame }, image: bytes.toString('base64') };
}
test('batch IPC accepts only the app main frame and only the subscription provider', async () => {
    const f = fixture();
    assert.equal((await f.handler({ sender: {}, senderFrame: {} }, { images: [f.image] })).success, false);
    assert.equal((await f.handler({ ...f.event, senderFrame: { routingId: 3, processId: 2 } }, { images: [f.image] })).success, false);
    f.context.currentProviderMode = 'byok';
    assert.equal((await f.handler(f.event, { images: [f.image] })).success, false);
    assert.equal(f.calls.length, 0);
    f.context.currentProviderMode = 'subscription';
    assert.equal((await f.handler(f.event, { images: [f.image, f.image] })).success, true);
    assert.equal(f.calls.length, 1);
    assert.equal(f.calls[0].length, 2);
});
test('batch IPC malformed payload never reaches model routing', async () => {
    const f = fixture();
    for (const payload of [undefined, {}, { images: [] }, { images: ['invalid'] }]) assert.equal((await f.handler(f.event, payload)).success, false);
    assert.equal(f.calls.length, 0);
});

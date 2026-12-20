const fs = require('node:fs'),
    path = require('node:path'),
    vm = require('node:vm'),
    { EventEmitter } = require('node:events');
const r = process.argv[2],
    text = f => fs.readFileSync(path.join(r, 'src', f), 'utf8');
const source = text('utils/window.js'),
    w = {},
    bridged = [],
    ipcRenderer = new EventEmitter();
ipcRenderer.invoke = async () => ({ success: true, data: {} });
vm.runInNewContext(text('preload.js'), {
    window: w,
    process: { platform: 'darwin' },
    require: () => ({
        ipcRenderer,
        contextBridge: {
            exposeInMainWorld(name, value) {
                bridged.push(name);
                w[name] = value;
            },
        },
    }),
    console,
});
const rendererFiles = [
    'utils/renderer.js',
    ...['app', 'views'].flatMap(dir => fs.readdirSync(path.join(r, 'src/components', dir)).map(file => 'components/' + dir + '/' + file)),
];
const direct = rendererFiles.filter(f => /\b(?:window\.)?require\(|\bipcRenderer\b/.test(text(f)));
console.log(
    JSON.stringify({
        nodeIntegration: /nodeIntegration:\s*true/.test(source),
        contextIsolation: /contextIsolation:\s*true/.test(source),
        sandbox: /sandbox:\s*true/.test(source),
        bridged,
        direct,
        genericIpc: Object.values(w).some(x => x.invoke || x.ipcRenderer),
    })
);

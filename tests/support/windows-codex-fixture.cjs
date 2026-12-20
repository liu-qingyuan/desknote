// Windows cannot execute the Node shebang fixtures directly. Keep their stdin/stdout
// protocol real by launching only those test executables through the current Node binary.
if (process.platform === 'win32') {
    const fs = require('node:fs');
    const path = require('node:path');
    const os = require('node:os');
    const childProcess = require('node:child_process');
    const fixtures = /^(?:cd-prewarm-test-|cd-image-test-|cd-written-test-|desknote-stream-test-)/;
    const isFixture = executable => {
        const directory = typeof executable === 'string' ? path.dirname(executable) : '';
        return (
            path.dirname(directory) === os.tmpdir() &&
            fixtures.test(path.basename(directory)) &&
            ['codex', 'codex-fixture'].includes(path.basename(executable)) &&
            fs.existsSync(executable)
        );
    };
    const { promisify } = require('node:util');
    const execFile = promisify(childProcess.execFile);
    for (const key of ['spawn', 'execFile']) {
        const launch = childProcess[key];
        childProcess[key] = (file, args, ...options) =>
            isFixture(file) ? launch(process.execPath, [file, ...args], ...options) : launch(file, args, ...options);
    }
    childProcess.execFile[promisify.custom] = (file, args, ...options) =>
        isFixture(file) ? execFile(process.execPath, [file, ...args], ...options) : execFile(file, args, ...options);
}

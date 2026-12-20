const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

test('mac packaging uses the selected certificate and never silently falls back to ad-hoc signing', async () => {
    const calls = [];
    const context = {
        module: { exports: {} },
        process: { platform: 'darwin', env: { CSC_NAME: 'Developer ID Application: SIGNING_FIXTURE (TEAM_FIXTURE)' } },
        require: name =>
            name === 'node:child_process'
                ? {
                      execFile: (file, args, callback) => {
                          calls.push({ file, args });
                          callback(null, '', '');
                      },
                  }
                : require(name),
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../forge.config.js'), 'utf8'), context);
    const config = context.module.exports;
    await config.hooks.postPackage(config, { platform: 'darwin', outputPaths: ['/tmp/BUILD_FIXTURE'] });
    const signing = calls.filter(call => call.args.includes('--sign'));
    assert.ok(signing.length > 0);
    for (const call of signing) {
        assert.equal(call.args[call.args.indexOf('--sign') + 1], context.process.env.CSC_NAME);
        assert.ok(call.args.includes('--timestamp'));
    }
    calls.length = 0;
    context.process.env.CSC_NAME = '-';
    await assert.rejects(() => config.hooks.postPackage(config, { platform: 'darwin', outputPaths: ['/tmp/BUILD_FIXTURE'] }), /临时签名|ad-hoc/);
    assert.equal(calls.length, 0);
});

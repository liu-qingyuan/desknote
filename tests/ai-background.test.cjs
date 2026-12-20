const { test } = require('node:test'),
    assert = require('node:assert/strict'),
    path = require('node:path');
const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
test('personal/company/role background is included as user-provided context, retaining legacy content and skipping blank fields', () => {
    const p = require(path.join(root, 'src/utils/session-purpose'));
    assert.equal(typeof p.getBackgroundContext, 'function');
    const text = p.getBackgroundContext(
        { personalBackground: 'PERSONAL_724', targetCompany: 'COMPANY_418', targetRole: 'ROLE_963', companyBackground: 'JD_521' },
        'LEGACY_307'
    );
    for (const marker of ['PERSONAL_724', 'COMPANY_418', 'ROLE_963', 'JD_521', 'LEGACY_307']) assert.equal(text.split(marker).length - 1, 1);
    assert.match(text, /个人背景/);
    assert.match(text, /目标公司/);
    assert.match(text, /目标岗位/);
    assert.match(text, /未核实|核实/);
    assert.equal(p.getBackgroundContext({}, ''), '');
    assert.equal(p.getBackgroundContext({ personalBackground: { bad: true }, targetCompany: '   ' }), '');
});

test('blank mode preferences resolve to real presets without overwriting a nonblank custom prompt or legacy context', () => {
    const fs = require('fs'),
        vm = require('vm'),
        policy = require(path.join(root, 'src/utils/session-purpose')),
        saved = { interviewPrompt: '  ', writtenPrompt: 'CUSTOM_WRITTEN_42', customPrompt: 'LEGACY_57' };
    const ctx = {
        module: { exports: {} },
        console,
        require: n =>
            n === 'fs'
                ? {
                      existsSync: () => true,
                      readFileSync: () => JSON.stringify(saved),
                      writeFileSync: () => {
                          throw Error('getter must not write');
                      },
                  }
                : n === 'os'
                  ? { homedir: () => '/fixture/home', platform: () => 'darwin' }
                  : n === './utils/session-purpose'
                    ? policy
                    : require(n),
    };
    vm.runInNewContext(fs.readFileSync(path.join(root, 'src/storage.js'), 'utf8'), ctx);
    const prefs = ctx.module.exports.getPreferences();
    assert.equal(prefs.interviewPrompt, policy.DEFAULT_PURPOSE_PROMPTS.interview);
    assert.equal(prefs.writtenPrompt, 'CUSTOM_WRITTEN_42');
    assert.equal(prefs.customPrompt, 'LEGACY_57');
    assert.equal(prefs.personalBackground, '');
});

test('Desknote uses new first-party icon files while retaining the stable app identity', () => {
    const fs = require('fs'),
        config = require(path.join(root, 'forge.config.js')),
        pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    assert.equal(pkg.productName, 'Desknote');
    assert.equal(config.packagerConfig.name, 'Desknote');
    assert.equal(config.packagerConfig.appBundleId, 'com.desknote.local-assistant');
    assert.equal(config.packagerConfig.icon, 'src/assets/desk-note');
    assert.equal(fs.readFileSync(path.join(root, 'src/assets/desk-note.icns')).subarray(0, 4).toString(), 'icns');
    assert.equal(fs.readFileSync(path.join(root, 'src/assets/desk-note.png')).subarray(1, 4).toString(), 'PNG');
});

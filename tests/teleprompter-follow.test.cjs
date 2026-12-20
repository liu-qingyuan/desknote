// Phone teleprompter stays in sync with the desktop: a freshly arrived answer (new screenshot / new question)
// always re-enables follow and jumps to the newest block, exactly like the desktop resets _followLatest.
const { test } = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('node:fs'),
    path = require('node:path'),
    vm = require('node:vm');
const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const phoneApp = read('src/teleprompter/app.js');
const desknoteApp = read('src/components/app/DesknoteApp.js');

test('desktop restores follow-latest whenever a new answer starts', () => {
    assert.match(desknoteApp, /this\._followLatest = true;\s*this\._pendingResponseContext = context;\s*this\.addNewResponse\(text\)/);
    assert.match(
        desknoteApp,
        /if \(this\._followLatest \|\| this\.currentResponseIndex === -1\) \{\s*this\.currentResponseIndex = this\.responses\.length - 1;/
    );
});

test('phone marks a first-seen turn as new and reveals it for both answer streams', () => {
    assert.match(
        phoneApp,
        /case 'new-response':\s*case 'update-response': \{[\s\S]*?const isNew = !findEntry\('brief', id\);[\s\S]*?updateBlock\('brief', entry, isNew\);/
    );
    assert.match(
        phoneApp,
        /case 'new-detail-response':\s*case 'update-detail-response': \{[\s\S]*?const isNew = !findEntry\('detail', detailId\);[\s\S]*?updateBlock\('detail', entry, isNew\);/
    );
});

test('updateBlock re-enables following only when told the turn is new', () => {
    const start = phoneApp.indexOf('function updateBlock(');
    const end = phoneApp.indexOf('\n}\n', start) + 2;
    assert.ok(start >= 0 && end > start, 'updateBlock exists');
    let anchored = 0;
    const context = {
        state: { screen: 'stage', following: false },
        feedFor: () => ({ firstElementChild: null, innerHTML: '' }),
        upsertNode: () => {},
        syncNav: () => {},
        anchorToLast: () => {
            anchored++;
        },
    };
    vm.runInNewContext(phoneApp.slice(start, end) + '\nthis.updateBlock = updateBlock;', context);

    // Streaming update of an existing block: a user who scrolled up is not dragged back.
    context.updateBlock('detail', { id: '1' });
    assert.equal(context.state.following, false);
    assert.equal(anchored, 0);

    // A brand-new turn always brings the phone back to the newest answer.
    context.updateBlock('detail', { id: '2' }, true);
    assert.equal(context.state.following, true);
    assert.equal(anchored, 1);

    // ... and later streaming frames keep following it.
    context.state.following = false;
    context.updateBlock('detail', { id: '2' }, false);
    assert.equal(anchored, 1);
});

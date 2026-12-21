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

test('desktop jumps to a new answer only in written mode or while the reader is on the latest page', () => {
    assert.match(desknoteApp, /const written = this\._activeInputMode === 'screenshots_only' \|\| context\?\.source === 'image';/);
    assert.match(desknoteApp, /const onLatestPage = this\.responses\.length === 0 \|\| this\.currentResponseIndex === this\.responses\.length - 1;/);
    assert.match(desknoteApp, /if \(written \|\| onLatestPage\) this\._followLatest = true;/);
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
    let written = false;
    const context = {
        state: { screen: 'stage', following: false },
        isWritten: () => written,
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

    // Interview mode: a new turn does not pull a reader who scrolled up back to the newest answer.
    context.updateBlock('detail', { id: '2' }, true);
    assert.equal(context.state.following, false);
    assert.equal(anchored, 0);

    // Written mode: a new turn always brings the phone back to the newest answer.
    written = true;
    context.updateBlock('detail', { id: '3' }, true);
    assert.equal(context.state.following, true);
    assert.equal(anchored, 1);

    // ... and later streaming frames keep following it.
    context.state.following = false;
    context.updateBlock('detail', { id: '3' }, false);
    assert.equal(anchored, 1);
});

test('desktop: interview answer arriving while the reader paged to an older answer does not steal the page', () => {
    const code = desknoteApp;
    const ctx = { setTimeout, clearTimeout, Map, Set };
    vm.runInNewContext('this.View=class{' + code.slice(code.indexOf('    addNewResponse('), code.indexOf('    updateCurrentResponse(')) + '}', ctx);
    const view = Object.assign(new ctx.View(), {
        _sessionRun: 8,
        sessionActive: true,
        _subscriptionRequests: [],
        _subscriptionDraft: null,
        responses: ['answer one', 'answer two'],
        _responseContexts: [null, null],
        // The reader paged back to the first answer.
        currentResponseIndex: 0,
        _followLatest: false,
        _activeInputMode: 'files_only',
        t: text => text,
        requestUpdate() {},
    });
    view.applySubscriptionPhase({ id: 'NEXT', sessionRun: 8, phase: 'waiting', elapsedMs: 0 });
    view.applySubscriptionStream({ id: 'NEXT', sessionRun: 8, phase: 'partial', text: 'answer three', context: { source: 'system' } });
    assert.deepEqual(Array.from(view.responses), ['answer one', 'answer two', 'answer three']);
    assert.equal(view.currentResponseIndex, 0, 'reader stays on the page they paged to');
    assert.equal(view._followLatest, false);
});

test('desktop: interview answer arriving while the reader is on the latest page jumps to it', () => {
    const code = desknoteApp;
    const ctx = { setTimeout, clearTimeout, Map, Set };
    vm.runInNewContext('this.View=class{' + code.slice(code.indexOf('    addNewResponse('), code.indexOf('    updateCurrentResponse(')) + '}', ctx);
    const view = Object.assign(new ctx.View(), {
        _sessionRun: 8,
        sessionActive: true,
        _subscriptionRequests: [],
        _subscriptionDraft: null,
        responses: ['answer one'],
        _responseContexts: [null],
        currentResponseIndex: 0,
        _followLatest: false,
        _activeInputMode: 'files_only',
        t: text => text,
        requestUpdate() {},
    });
    view.applySubscriptionPhase({ id: 'NEXT', sessionRun: 8, phase: 'waiting', elapsedMs: 0 });
    view.applySubscriptionStream({ id: 'NEXT', sessionRun: 8, phase: 'partial', text: 'answer two', context: { source: 'system' } });
    assert.deepEqual(Array.from(view.responses), ['answer one', 'answer two']);
    assert.equal(view.currentResponseIndex, 1);
    assert.equal(view._followLatest, true);
});

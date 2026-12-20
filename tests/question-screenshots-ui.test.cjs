const { test } = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('node:fs'),
    path = require('node:path'),
    vm = require('node:vm');
function fixture() {
    const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..'),
        source = fs.readFileSync(path.join(root, 'src/components/views/AssistantView.js'), 'utf8'),
        start = source.indexOf('    async collectQuestionScreenshot()'),
        end = source.indexOf('    renderQuestionScreenshots()', start);
    assert.ok(start >= 0 && end > start, 'UI collection interface exists');
    let captures = 0;
    const submitted = [];
    const app = { sessionActive: true, _sessionRun: 1 };
    const context = {
        desknote: { element: () => app, setStatus: status => (app.status = status) },
        crypto: require('node:crypto'),
        window: {
            questionImageLimits: { maxCount: 8 },
            captureQuestionScreenshot: async () => ({ success: true, data: 'PAGE_' + ++captures }),
            submitQuestionScreenshots: async images => {
                submitted.push([...images]);
                return { success: false, error: 'MODEL_FAILURE' };
            },
        },
    };
    vm.runInNewContext('this.View=class{' + source.slice(start, end) + '}', context);
    const view = Object.assign(new context.View(), {
        questionScreenshots: [],
        isConnected: true,
        isAnalyzing: false,
        isCollectingQuestion: false,
        isSubmittingQuestion: false,
        previewScreenshotId: null,
        questionScreenshotError: '',
        questionScreenshotStatus: '',
        _screenshotSequence: 0,
        t: s => s,
    });
    return { view, context, app, submitted, captures: () => captures };
}
test('collect locally, preview identity, delete middle, keep order, preserve failed draft and clear on successful single submit', async () => {
    const f = fixture();
    for (let i = 0; i < 3; i++) await f.view.collectQuestionScreenshot();
    assert.equal(f.submitted.length, 0);
    assert.equal(f.view.questionScreenshots.length, 3);
    f.view.previewScreenshotId = f.view.questionScreenshots[1].id;
    f.view.removeQuestionScreenshot(f.view.previewScreenshotId);
    assert.equal(f.view.previewScreenshotId, null);
    assert.deepEqual(
        Array.from(f.view.questionScreenshots, p => p.data),
        ['PAGE_1', 'PAGE_3']
    );
    await f.view.submitQuestionScreenshots();
    assert.equal(f.submitted.length, 1);
    assert.deepEqual(f.submitted[0], ['PAGE_1', 'PAGE_3']);
    assert.equal(f.view.questionScreenshots.length, 2);
    assert.equal(f.view.isSubmittingQuestion, false);
    f.context.window.submitQuestionScreenshots = async (images, submission) => {
        f.submitted.push([...images]);
        return { success: true, ...submission };
    };
    await f.view.submitQuestionScreenshots();
    assert.equal(f.submitted.length, 2);
    assert.equal(f.view.questionScreenshots.length, 0);
});
test('capture and submit busy guards suppress duplicate operations and cap collection', async () => {
    const f = fixture();
    for (let i = 0; i < 9; i++) await f.view.collectQuestionScreenshot();
    assert.equal(f.captures(), 8);
    assert.equal(f.view.questionScreenshots.length, 8);
    let finish;
    f.context.window.submitQuestionScreenshots = () =>
        new Promise(r => {
            finish = r;
        });
    const pending = f.view.submitQuestionScreenshots();
    assert.equal(f.view.isSubmittingQuestion, true);
    await f.view.collectQuestionScreenshot();
    f.view.removeQuestionScreenshot(f.view.questionScreenshots[0].id);
    f.view.clearQuestionScreenshots();
    await f.view.submitQuestionScreenshots();
    assert.equal(f.view.questionScreenshots.length, 8);
    finish({ success: true, ...f.view._imageSubmission });
    await pending;
    assert.equal(f.view.questionScreenshots.length, 0);
});

test('keyboard preview cycles, delete selects adjacent page, no-preview delete removes last, busy operations preserve draft', async () => {
    const { view } = fixture();
    for (let i = 0; i < 3; i++) await view.collectQuestionScreenshot();
    assert.equal(view.questionCaptureMode, 'multi');
    view.toggleQuestionPreview();
    assert.equal(view.previewScreenshotId, 3);
    view.navigateQuestionPreview(1);
    assert.equal(view.previewScreenshotId, 1);
    view.navigateQuestionPreview(-1);
    assert.equal(view.previewScreenshotId, 3);
    view.navigateQuestionPreview(-1);
    assert.equal(view.previewScreenshotId, 2);
    view.deleteCurrentQuestionScreenshot();
    assert.equal(view.previewScreenshotId, 3);
    assert.deepEqual(
        Array.from(view.questionScreenshots, p => p.id),
        [1, 3]
    );
    view.toggleQuestionPreview();
    assert.equal(view.previewScreenshotId, null);
    view.deleteCurrentQuestionScreenshot();
    assert.deepEqual(
        Array.from(view.questionScreenshots, p => p.id),
        [1]
    );
    view.isSubmittingQuestion = true;
    view.deleteCurrentQuestionScreenshot();
    view.toggleQuestionPreview();
    assert.equal(view.questionScreenshots.length, 1);
    assert.equal(view.previewScreenshotId, null);
    view.isSubmittingQuestion = false;
    view.deleteCurrentQuestionScreenshot();
    view.toggleQuestionPreview();
    assert.match(view.questionScreenshotError, /还没有截图/);
});

test('queued whole-problem keeps draft and busy lock until actual processing completes', async () => {
    const f = fixture();
    await f.view.collectQuestionScreenshot();
    let finish;
    f.context.window.submitQuestionScreenshots = () => new Promise(r => (finish = r));
    const pending = f.view.submitQuestionScreenshots();
    const submission = f.view._imageSubmission;
    f.view.handleQuestionRequestPhase({ ...submission, phase: 'queued', ahead: 3 });
    assert.equal(f.view.questionSubmissionPhase, 'queued');
    assert.match(f.view.questionScreenshotStatus, /已排队/);
    assert.equal(f.view.questionScreenshots.length, 1);
    f.view.deleteCurrentQuestionScreenshot();
    assert.equal(f.view.questionScreenshots.length, 1);
    f.view.handleQuestionRequestPhase({ ...submission, id: 'different', phase: 'processing' });
    assert.equal(f.view.questionSubmissionPhase, 'queued');
    f.view.handleQuestionRequestPhase({ ...submission, phase: 'processing' });
    assert.equal(f.view.questionSubmissionPhase, 'processing');
    finish({ success: true, ...f.view._imageSubmission });
    await pending;
    assert.equal(f.view.questionScreenshots.length, 0);
    assert.equal(f.view.isSubmittingQuestion, false);
});

test('old batch completion cannot clear a newer session draft', async () => {
    const f = fixture();
    await f.view.collectQuestionScreenshot();
    let finish;
    f.context.window.submitQuestionScreenshots = () => new Promise(resolve => (finish = resolve));
    const pending = f.view.submitQuestionScreenshots();
    const old = f.view._imageSubmission;
    f.app._sessionRun++;
    f.view.handleQuestionRequestPhase({ ...old, phase: 'waiting' });
    assert.equal(f.view.questionSubmissionPhase, 'queued');
    finish({ ...old, success: true });
    await pending;
    assert.equal(f.view.questionScreenshots.length, 1);
    assert.equal(f.view.isSubmittingQuestion, false);
});

test('cancel shortcut discards the round: in-flight and unsent screenshots are cleared whichever IPC arrives first', async () => {
    for (const discardFirst of [true, false]) {
        const f = fixture();
        await f.view.collectQuestionScreenshot();
        await f.view.collectQuestionScreenshot();
        let finish;
        f.context.window.submitQuestionScreenshots = () => new Promise(r => (finish = r));
        const pending = f.view.submitQuestionScreenshots();
        const submission = f.view._imageSubmission;
        if (discardFirst) f.view.discardQuestionRound({ cancelled: true });
        finish({ success: false, cancelled: true, ...submission });
        await pending;
        if (!discardFirst) f.view.discardQuestionRound({ cancelled: false });
        assert.equal(f.view.questionScreenshots.length, 0);
        assert.equal(f.view.isSubmittingQuestion, false);
        assert.equal(f.view.questionScreenshotStatus, '已中断本轮，截图已清空。');
    }
    const idle = fixture();
    await idle.view.collectQuestionScreenshot();
    idle.view.discardQuestionRound({ cancelled: false });
    assert.equal(idle.view.questionScreenshots.length, 0);
    assert.equal(idle.app.status, undefined);
    idle.view.discardQuestionRound({ cancelled: false });
    assert.equal(idle.app.status, '当前没有正在进行的回答。');
});

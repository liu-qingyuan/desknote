require('./support/windows-codex-fixture.cjs');
const { test } = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('node:fs'),
    os = require('node:os'),
    path = require('node:path');
const { SubscriptionEngine } = require('../src/utils/subscription-core');
function png(mark) {
    const b = Buffer.alloc(1200);
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(b);
    b.write(mark, 32);
    return b;
}
test('one answer call attaches every ordered page to one Codex turn and cleans private temporary images', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cd-image-test-')),
        exe = path.join(dir, 'codex-fixture'),
        log = path.join(dir, 'invocations.jsonl');
    fs.writeFileSync(
        exe,
        `#!${process.execPath}\nconst fs=require('node:fs');
require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
 const {id,method,params}=JSON.parse(line);if(id==null)return;
 const send=m=>process.stdout.write(JSON.stringify(m)+'\\n');const ok=result=>send({id,result});
 if(method==='initialize')return ok({});
 if(method==='config/read')return ok({config:{model_provider:'openai',mcp_servers:{}}});
 if(method==='model/list')return ok({data:[{model:'fixture',inputModalities:['image'],defaultReasoningEffort:'low'}]});
 if(method==='thread/start')return ok({thread:{id:'fixture-thread'}});
 if(method==='thread/unsubscribe')return ok({});
 if(method!=='turn/start')throw Error('Unexpected method: '+method);
 const [question,...images]=params.input;const files=images.map(x=>x.path);
 fs.appendFileSync(${JSON.stringify(log)},JSON.stringify({files,marks:files.map(p=>fs.readFileSync(p).subarray(32,40).toString()),prompt:question.text})+'\\n');
 ok({turn:{id:'fixture-turn'}});
 send({method:'item/completed',params:{threadId:'fixture-thread',item:{id:'fixture-answer',type:'agentMessage',text:'FIXTURE_ANSWER'}}});
 send({method:'turn/completed',params:{threadId:'fixture-thread',turn:{id:'fixture-turn',status:'completed'}}});
});`,
        { mode: 0o755 }
    );
    const engine = new SubscriptionEngine({});
    try {
        engine.ready = true;
        engine.controller = new AbortController();
        engine.codexExecutable = exe;
        const answer = await engine.answer('Read the complete problem', { images: [png('PAGE_ONE'), png('PAGE_TWO')] });
        assert.equal(answer, 'FIXTURE_ANSWER');
        const calls = fs.readFileSync(log, 'utf8').trim().split('\n').map(JSON.parse);
        assert.equal(calls.length, 1);
        assert.equal(calls[0].files.length, 2);
        assert.deepEqual(calls[0].marks, ['PAGE_ONE', 'PAGE_TWO']);
        assert.match(calls[0].prompt, /ordered|order/i);
        assert.ok(calls[0].files.every(p => !fs.existsSync(p)));
    } finally {
        engine.stop();
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test('batch image validation rejects malformed input, wrong signatures and limits without decoding oversized payloads', () => {
    const { decodeQuestionImages, validateQuestionImages, LIMITS } = require('../src/utils/question-images');
    const valid = png('VALID').toString('base64');
    assert.equal(decodeQuestionImages([valid, valid]).length, 2);
    for (const value of [null, [], Array(9).fill(valid), [{}], ['not-base64'], [Buffer.alloc(1200).toString('base64')]])
        assert.throws(() => decodeQuestionImages(value));
    assert.throws(() => validateQuestionImages([Buffer.alloc(LIMITS.maxImageBytes + 1)]), /15 MB/);
    const large = Buffer.alloc(11 * 1024 * 1024);
    png('X').copy(large);
    assert.throws(() => validateQuestionImages([large, large, large]), /30 MB/);
});

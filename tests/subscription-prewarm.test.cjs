require('./support/windows-codex-fixture.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { SubscriptionEngine } = require(path.join(process.env.CD_TEST_TARGET || path.join(__dirname, '..'), 'src/utils/subscription-core'));

async function fixture(run, { failPrepare = false, failTurn = false } = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cd-prewarm-test-'));
    const exe = path.join(dir, 'codex'),
        log = path.join(dir, 'calls.jsonl'),
        release = path.join(dir, 'release');
    fs.writeFileSync(
        exe,
        `#!${process.execPath}\n` +
            String.raw`
const fs=require('node:fs');
if(process.argv.includes('login')){console.log('Logged in using ChatGPT');process.exit(0);}
const emit=m=>process.stdout.write(JSON.stringify(m)+'\n');
const dir=require('node:path').dirname(process.argv[1]);
let count=0, replyStarted=0;
require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
 const {id,method,params:p}=JSON.parse(line); if(id==null)return;
 const ok=result=>emit({id,result});
 fs.appendFileSync(dir+'/calls.jsonl',JSON.stringify({method,model:p?.model,cwd:p?.cwd,threadId:p?.threadId})+'\n');
 if(method==='initialize')return ok({});
 if(method==='config/read')return ok({config:{model_provider:'openai',mcp_servers:{}}});
 if(method==='model/list')return ok({data:[{model:'fixture',isDefault:true,inputModalities:['image'],defaultReasoningEffort:'low',supportedReasoningEfforts:[{reasoningEffort:'low'}]}]});
 if(method==='thread/start'){
   const n=++count;
   const done=()=>{
     const files=fs.readdirSync(p.cwd);fs.appendFileSync(dir+'/calls.jsonl',JSON.stringify({method:'thread/ready',cwd:p.cwd,files})+'\n');
     ok({thread:{id:'th-'+n}});
   };
   if(FAIL_PREPARE&&n===1)return emit({id,error:{message:'fixture preparation refused'}});
   if(n===1&&!fs.existsSync(dir+'/release')){const h=setInterval(()=>{if(fs.existsSync(dir+'/release')){clearInterval(h);done();}},10);return;}
   return done();
 }
 if(method==='thread/unsubscribe')return ok({});
 if(method!=='turn/start')return emit({id,error:{message:'unexpected method'}});
 const files=p.input.filter(i=>i.type==='localImage').map(i=>fs.existsSync(i.path));
 fs.appendFileSync(dir+'/calls.jsonl',JSON.stringify({method:'image-files',files})+'\n');
 const tx='turn-'+(++replyStarted);ok({turn:{id:tx}});
 const event=(m,v)=>emit({method:m,params:{threadId:p.threadId,turnId:tx,...v}});
 event('item/agentMessage/delta',{itemId:'a',delta:'B'});
 event('item/completed',{item:{id:'a',type:'agentMessage',text:'B'}});
 event('turn/completed',{turn:{id:tx,status:FAIL_TURN?'failed':'completed',error:FAIL_TURN?{message:'fixture turn refused'}:null}});
});
`
                .replaceAll('FAIL_PREPARE', JSON.stringify(failPrepare))
                .replaceAll('FAIL_TURN', JSON.stringify(failTurn)),
        { mode: 0o755 }
    );
    const engine = new SubscriptionEngine({ asrEnabled: false, codexExecutable: exe, subscriptionModel: 'fixture' });
    const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : []);
    const waitFor = async (f, label) => {
        for (let i = 0; i < 120; i++) {
            const result = f();
            if (result) return result;
            await delay(12);
        }
        assert.fail(label);
    };
    try {
        await engine.start();
        await run({ engine, calls, waitFor, release: () => fs.writeFileSync(release, '') });
    } finally {
        engine.stop();
        await delay(30);
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

const png = Buffer.alloc(1200);
Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(png);

test('session prewarms exactly one empty thread before asking; each answer has one turn and one final result', () =>
    fixture(async ({ engine, calls, waitFor, release }) => {
        await waitFor(
            () => calls().some(c => c.method === 'thread/start'),
            'teaching session should begin thread preparation before the first question'
        );
        assert.equal(calls().filter(c => c.method === 'turn/start').length, 0);
        release();
        const warm = await waitFor(() => calls().find(c => c.method === 'thread/ready'), 'fixture thread prepared');
        assert.deepEqual(warm.files, []);
        const phases = [];
        const answer = await engine.answer('practice', { image: png, onPhase: p => phases.push(p) });
        assert.equal(answer, 'B');
        assert.deepEqual(phases, ['waiting', 'streaming']);
        assert.equal(calls().filter(c => c.method === 'thread/start').length, 1);
        assert.deepEqual(
            calls()
                .filter(c => c.method === 'turn/start')
                .map(c => c.threadId),
            ['th-1']
        );
        assert.deepEqual(calls().find(c => c.method === 'image-files').files, [true]);
        assert.equal(fs.existsSync(warm.cwd), false);
        assert.equal(await engine.answer('second practice'), 'B');
        assert.deepEqual(
            calls()
                .filter(c => c.method === 'turn/start')
                .map(c => c.threadId),
            ['th-1', 'th-2']
        );
        assert.equal(calls().filter(c => c.method === 'model/list').length, 1);
    }));

test('closing while prewarm is pending frees the directory and never sends a turn', () =>
    fixture(async ({ engine, calls, waitFor }) => {
        const warm = await waitFor(() => calls().find(c => c.method === 'thread/start'), 'fixture thread start');
        engine.stop();
        await waitFor(() => !fs.existsSync(warm.cwd), 'canceled preparation removed its directory');
        assert.equal(calls().filter(c => c.method === 'turn/start').length, 0);
    }));

test('a failed preparation may prepare again, but a failed inference is not resubmitted', () =>
    fixture(
        async ({ engine, calls, waitFor }) => {
            await waitFor(() => calls().some(c => c.method === 'thread/start'), 'first preparation attempted');
            await assert.rejects(engine.answer('practice'), /fixture turn refused/);
            assert.equal(calls().filter(c => c.method === 'thread/start').length, 2);
            assert.equal(calls().filter(c => c.method === 'turn/start').length, 1);
        },
        { failPrepare: true, failTurn: true }
    ));

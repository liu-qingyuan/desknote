require('./support/windows-codex-fixture.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('subscription streams Unicode from the selected low-effort model before completion and sends the attached image', async () => {
    const root = process.env.CD_TEST_TARGET || path.join(__dirname, '..');
    const { SubscriptionEngine } = require(path.join(root, 'src/utils/subscription-core'));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desknote-stream-test-'));
    const exe = path.join(dir, 'codex');
    const png = Buffer.alloc(1024);
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(png);
    fs.writeFileSync(
        exe,
        '#!' +
            process.execPath +
            '\n' +
            `
const path=require('node:path'), fs=require('node:fs');
if(process.argv.includes('login')){console.log('Logged in using ChatGPT');process.exit(0);}
if(!process.argv.includes('app-server')){console.error('expected app-server for incremental output');process.exit(41);}
const send=m=>process.stdout.write(JSON.stringify(m)+'\\n');
require('node:readline').createInterface({input:process.stdin}).on('line', line=>{
 const {id,method,params:p}=JSON.parse(line); if(id==null)return;
 const ok=result=>send({id,result});const reject=message=>send({id,error:{message}});
 if(method==='initialize')return ok({});
 if(method==='config/read')return ok({config:{model_provider:'openai',mcp_servers:{}}});
 if(method==='model/list')return ok({data:[{model:'fixture-image',displayName:'Fixture',isDefault:true,inputModalities:['text','image'],defaultReasoningEffort:'medium',supportedReasoningEfforts:[{reasoningEffort:'low'},{reasoningEffort:'medium'}],serviceTiers:[{id:'priority',name:'Fast'}]}],nextCursor:null});
 if(method==='thread/start')return p.model==='fixture-image'&&p.sandbox==='read-only'&&p.approvalPolicy==='never'&&p.ephemeral===true?ok({thread:{id:'thread-1'}}):reject('wrong isolated thread');
 if(method==='thread/unsubscribe')return ok({});
 if(method!=='turn/start')return reject('unexpected '+method);
 if(p.effort!=='low'||p.serviceTierForTurn!=='priority'||p.input[1]?.type!=='localImage'||fs.readFileSync(p.input[1].path)[0]!==137)return reject('wrong turn options');
 ok({turn:{id:'turn-1'}});
 const emit=(method,extra)=>send({method,params:{threadId:'thread-1',turnId:'turn-1',...extra}});
 emit('item/agentMessage/delta',{itemId:'answer',delta:'答'});
 setTimeout(()=>{emit('item/agentMessage/delta',{itemId:'answer',delta:'案'});emit('item/completed',{item:{id:'answer',type:'agentMessage',text:'答案'}});emit('turn/completed',{turn:{id:'turn-1',status:'completed'}});},250);
});`,
        { mode: 0o755 }
    );
    const engine = new SubscriptionEngine({
        asrEnabled: false,
        codexExecutable: exe,
        subscriptionModel: 'fixture-image',
        subscriptionReasoning: 'low',
        subscriptionFast: true,
    });
    try {
        await engine.start();
        let finished = false;
        const chunks = [];
        let first;
        const partial = new Promise(r => (first = r));
        const result = engine
            .answer('practice', {
                image: png,
                onUpdate: text => {
                    chunks.push(text);
                    first();
                },
            })
            .finally(() => (finished = true));
        await Promise.race([partial, result]);
        assert.equal(finished, false);
        assert.deepEqual(chunks, ['答']);
        assert.equal(await result, '答案');
        assert.deepEqual(chunks, ['答', '答案']);
    } finally {
        engine.stop();
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

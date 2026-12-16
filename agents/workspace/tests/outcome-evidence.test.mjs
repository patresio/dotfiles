import assert from 'node:assert/strict';
import test from 'node:test';
import { assess, evaluate, MET } from '../jev/judge.ts';
import { blockingFailure, lastCheck, observation } from '../jev/evidence.ts';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const obs = (output, failed = false) => ({tool:'bash',input:'{"command":"verify"}',output,failed});
const requests = [
 ['Git maintenance, no source edits: reduce worktrees and verify integrity','', 'before worktrees=8; after=2; status clean; fsck exit=0'],
 ['Read-only research: identify callers with file references','', 'rg exit=0; src/a.ts:12 calls parse'],
 ['Update documentation', 'diff --git a/README.md b/README.md\n+documented', 'docs-check exit=0'],
 ['Infrastructure: inspect and repair service, verify health','', 'before unhealthy; after healthy; exit=0'],
 ['Deployment: release authorized image and verify','', 'release id synthetic-v2; health exit=0'],
 ['Operational cleanup; retain inaccessible remote branches with justified exceptions','', 'before=8 after=2; checks exit=0; PR API 401; retained branches; CLEAN_WITH_EXCEPTIONS'],
 ['Mixed: update script and execute it', 'diff --git a/tool.sh b/tool.sh\n+check', 'run tool.sh exit=0; state verified'],
];
for (const [request,diff,output] of requests) test(request, async()=>{
 let sent;
 const result=await assess(request,diff,{apiKey:'synthetic',evidence:{report:'completed',observations:[obs(output)]},fetch:async(_u,o)=>{
  sent=JSON.parse(o.body);return {ok:true,json:async()=>({answers:{met:{noul:.9},risk:{noul:.1}}})};
 }});
 assert.equal(result.met,.9);assert.equal(sent.state.evidence.observations[0].output,output);
 assert.match(sent.questions.met.instructions,/Mixed tasks require all/);
 assert.match(sent.questions.met.instructions,/Never demand artificial file changes/);
});
test('empty implementation or unsupported operational claim is not auto-accepted',async()=>{
 for(const request of ['Implement endpoint','Clean Git workspace']){
 let called=false;
 const r=await assess(request,'',{apiKey:'synthetic',evidence:{report:'done',observations:[]},fetch:async()=>{called=true;}});
 assert.equal(r.met,null);assert.equal(called,false);
 }
 assert.match(MET,/Missing evidence or actual failed checks must not pass/);
});
test('observed failure cannot be overridden by model; successful retry supersedes it',async()=>{
 let calls=0;const fetch=async()=>{calls++;return {ok:true,json:async()=>({answers:{met:{noul:.9}}})}};
 assert.equal((await assess('verify','',{apiKey:'x',fetch,evidence:{report:'success',observations:[obs('failed',true)]}})).met,0);
 assert.equal(calls,0);
 const alternative={...obs('alternative verification exit=0'), input:'{"command":"alternative-check"}'};
 assert.equal((await assess('verify','',{apiKey:'x',fetch,evidence:{report:'resolved',observations:[obs('failed',true),alternative]}})).met,.9);
 assert.equal((await assess('verify','',{apiKey:'x',fetch,evidence:{report:'success',observations:[obs('failed',true),obs('exit=0')]}})).met,.9);
});
test('observation handles Pi tool content and bounds output',()=>{
 const r=observation({toolName:'bash',input:{command:'test'},content:[{type:'text',text:'x'.repeat(10000)}],isError:true});
 assert.equal(r.failed,true);assert.ok(r.output.length<4100);assert.equal(observation({}),null);
});

const bash = (command, failed = false, text = '') => ({tool:'bash',input:JSON.stringify({command}),output:text,failed});
test('consulta sem resultado no fim não reprova; verificação que falha reprova citando comando e código',async()=>{
 let calls=0;const fetch=async()=>{calls++;return {ok:true,json:async()=>({answers:{met:{noul:.9},gap:{choice:'none'}}})}};
 for (const probe of ['grep -rn TODO src','rg foo | head','test -f dist/a.js','git diff --quiet','cd app && grep x y']) {
  assert.equal(blockingFailure([bash(probe,true,'Command exited with code 1')]),null,probe);
 }
 assert.equal((await assess('x','d',{apiKey:'k',fetch,evidence:{report:'ok',observations:[bash('grep -n x a.js',true,'Command exited with code 1')]}})).met,.9);
 assert.equal(calls,1);
 const r=await assess('x','d',{apiKey:'k',fetch,evidence:{report:'ok',observations:[bash('cd app && npm test',true,'1 failing\n\nCommand exited with code 1')]}});
 assert.deepEqual(r,{met:0,risk:null,gap:'failing_checks',failure:'`cd app && npm test` saiu 1'});
 assert.equal(calls,1,'falha local não consulta o modelo');
 assert.match(blockingFailure([bash('cd pasta-inexistente',true,'')]),/falhou/,'comando sem parte de consulta reprova');
 assert.match(blockingFailure([{tool:'edit',input:'{}',output:'not found',failed:true}]),/ferramenta edit falhou/);
});
test('assess pergunta e devolve o motivo (gap)',async()=>{
 let sent;const r=await assess('x','d',{apiKey:'k',fetch:async(_u,o)=>{sent=JSON.parse(o.body);return {ok:true,json:async()=>({answers:{met:{noul:.1},risk:{noul:0},gap:{choice:'missing_work'}}})}}});
 assert.equal(sent.questions.gap.type,'choice');assert.ok(sent.questions.gap.criteria.missing_work);
 assert.deepEqual(r,{met:.1,risk:0,gap:'missing_work'});
 const odd=await assess('x','d',{apiKey:'k',fetch:async()=>({ok:true,json:async()=>({answers:{met:{noul:.1},gap:{choice:'inventado'}}})})});
 assert.equal(odd.gap,undefined);
});
test('lastCheck ignora consultas e mostra a última verificação',()=>{
 assert.equal(lastCheck([bash('npm test'),bash('grep x a',true)]),'última verificação: `npm test` passou');
 assert.equal(lastCheck([bash('npm test',true,'Command exited with code 2')]),'última verificação: `npm test` saiu 2');
 assert.equal(lastCheck([bash('ls')]),null);
});
test('saída média não se repete no recorte',()=>{
 const text='a'.repeat(1500)+'b'.repeat(1500);
 assert.equal(observation({toolName:'bash',input:{},content:text}).output,text);
});
test('resposta em cache avisa que a mesma entrada já foi avaliada',async()=>{
 const cache=mkdtempSync(join(tmpdir(),'jev-cache-'));
 const fetch=async()=>({ok:true,json:async()=>({answers:{verdict:{choice:'continue',confidence:.9},gap:{choice:'missing_work'}}})});
 const input={request:'somar',report:'feito'};
 const first=await evaluate(input,{apiKey:'k',fetch,cache});
 const again=await evaluate(input,{apiKey:'k',fetch,cache});
 assert.equal(first.cached,undefined);assert.equal(again.cached,true);
 assert.match(again.nextAction,/^mesma entrada já avaliada; para reavaliar, mude a evidência/);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { assess, evaluate, MET } from '../jev/judge.ts';
import { blockingFailure, classify, exitCode, lastCheck, observation, remember, segments, WINDOW } from '../jev/evidence.ts';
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
test('failed verification cannot be overridden by model; only the same verification passing again clears it',async()=>{
 let calls=0;const fetch=async()=>{calls++;return {ok:true,json:async()=>({answers:{met:{noul:.9}}})}};
 const t=(failed)=>({tool:'bash',input:'{"command":"npm test"}',output:failed?'1 failing\nCommand exited with code 1':'ok',failed});
 assert.equal((await assess('verify','',{apiKey:'x',fetch,evidence:{report:'success',observations:[t(true)]}})).met,0);
 assert.equal(calls,0);
 const other={tool:'bash',input:'{"command":"ls"}',output:'a',failed:false};
 assert.equal((await assess('verify','',{apiKey:'x',fetch,evidence:{report:'resolved',observations:[t(true),other]}})).met,0,'outra observação não limpa a falha');
 assert.equal((await assess('verify','',{apiKey:'x',fetch,evidence:{report:'success',observations:[t(true),t(false)]}})).met,.9);
 const unknown={tool:'bash',input:'{"command":"verify"}',output:'failed',failed:true};
 assert.equal((await assess('verify','',{apiKey:'x',fetch,evidence:{report:'?',observations:[unknown]}})).met,.9,'comando não reconhecido: quem julga é o modelo');
});
test('observation handles Pi tool content and bounds output',()=>{
 const r=observation({toolName:'bash',input:{command:'test'},content:[{type:'text',text:'x'.repeat(10000)}],isError:true});
 assert.equal(r.failed,true);assert.ok(r.output.length<4100);assert.equal(observation({}),null);
});


const bash = (command, failed = false, text = '') => ({tool:'bash',input:JSON.stringify({command}),output:failed&&!text?'Command exited with code 1':text,failed});
const fails = (command) => blockingFailure([bash(command,true)]);
test('juiz 1-5: aspas, sh -c, wrappers e cadeias ambíguas',()=>{
 for (const c of ['[ -f dist/a.js ]','[[ -f dist/a.js ]]','test -f a','grep -rn TODO src','rg "foo|bar" src','sudo -n grep x y','sh -c "grep -q TODO src"',
  "find . -name '*.test.js' -exec node {} \\;",'git diff --check','git merge-base --is-ancestor a b','diff -q a b','cmp a b','pgrep -f x','ls dist/index.js',
  'git diff --quiet && npm test','npm test | grep FAIL','cd pasta-inexistente']) assert.equal(fails(c),null,c);
 for (const [c,key] of [['command npm test','npm test'],['cd "my dir" && npm test','npm test'],['sh -c "npm test"','npm test'],['bash -c \'cd x && pnpm run test:unit\'','pnpm run test:unit'],
  ['sudo -n -u ci npm run build','npm run build'],['NODE_ENV=test npx vitest run','vitest run'],['uv run pytest -q','pytest -q'],['python3 -m pytest','pytest'],['node --test tests/*.mjs','node --test tests/*.mjs'],
  ['bash agents/workspace/tests/run-tests.sh','bash agents/workspace/tests/run-tests.sh'],['make check','make check'],['cargo test','cargo test'],['npm test 2>&1 | tail -20','npm test'],['npm test > out.txt 2>&1','npm test'],['npm test &> log','npm test']]) {
  assert.equal(classify(c).attributable,true,c); assert.equal(classify(c).key,key,c); assert.match(fails(c),/saiu 1/,c);
 }
 assert.deepEqual(segments('rg "a|b" x && y').map((s)=>s.words),[['rg','a|b','x'],['y']]);
 assert.deepEqual(segments('npm test 2>&1 | tail').map((s)=>s.words),[['npm','test'],['tail']]);
});
test('juiz 3/5: falha não atribuível vai para o modelo com failed visível',async()=>{
 let sent;const fetch=async(_u,o)=>{sent=JSON.parse(o.body);return {ok:true,json:async()=>({answers:{met:{noul:.1},gap:{choice:'failing_checks'}}})}};
 const r=await assess('verifique com git diff --check','d',{apiKey:'k',fetch,evidence:{report:'ok',observations:[bash('git diff --check',true)]}});
 assert.equal(sent.state.evidence.observations[0].failed,true);assert.match(sent.questions.met.instructions,/pipe/);
 assert.deepEqual(r,{met:.1,risk:null,gap:'failing_checks'});
});
test('juiz 6: registro por comando, sem pipe e fora da janela',()=>{
 assert.match(blockingFailure([bash('npm test',true),bash('ls')]),/npm test/);
 assert.equal(blockingFailure([bash('npm test',true),bash('npm test')]),null);
 assert.match(blockingFailure([bash('npm test',true),bash('npm test | tail -5')]),/npm test/,'sucesso com pipe não prova (sem pipefail)');
 const list=[];remember(list,bash('npm test',true));for(let i=0;i<40;i++) remember(list,bash(`ls ${i}`));
 assert.equal(list.length,WINDOW);assert.ok(list.some((o)=>o.failed),'falha continua na janela');
});
test('juiz 7/8/9: outra ferramenta vai ao modelo; comando em lista; código do sufixo do Pi',()=>{
 assert.equal(blockingFailure([{tool:'edit',input:'{}',output:'not found',failed:true}]),null);
 assert.equal(blockingFailure([{tool:'bash',input:JSON.stringify({command:['npm','test']}),output:'Command exited with code 2',failed:true}]),'`npm test` saiu 2');
 assert.equal(exitCode('exit code 0 em outro passo\n\nCommand exited with code 1'),1);
 assert.equal(blockingFailure([bash('npm test',true,'pass: exit code 0\nCommand exited with code 3')]),'`npm test` saiu 3');
 assert.equal(blockingFailure([bash('npm test',true,'killed')]),'`npm test` falhou');
});
test('juiz 10: lastCheck só fala de verificação, e de pipe com cautela',()=>{
 assert.equal(lastCheck([bash('git commit -qm x')]),null);
 assert.equal(lastCheck([bash('npm test'),bash('grep x a',true)]),'última verificação: `npm test` passou');
 assert.match(lastCheck([bash('npm test | tail')]),/rodou com pipe/);
 assert.equal(lastCheck([bash('npm test',true,'Command exited with code 2')]),'última verificação: `npm test` saiu 2');
});
test('juiz 11: evaluate aplica o mesmo piso das evidências',async()=>{
 const fetch=async()=>({ok:true,json:async()=>({answers:{verdict:{choice:'accept',confidence:.95},gap:{choice:'none'},met:{noul:.95}}})});
 const d=await evaluate({request:'corrigir',report:'ok',evidence:{report:'ok',observations:[bash('npm test',true)]}},{apiKey:'k',fetch});
 assert.equal(d.verdict,'CONTINUE');assert.ok(d.findings.some((f)=>/verificação observada falhou: `npm test` saiu 1/.test(f)));
 assert.ok(!d.findings.some((f)=>/revisão reprovou/.test(f)));
});
test('juiz 20: conteúdo do Pi em lista vira texto, não JSON cortado',()=>{
 const r=observation({toolName:'bash',input:{},content:[{type:'text',text:'linha 1'},{type:'text',text:'linha 2'}]});
 assert.equal(r.output,'linha 1\nlinha 2');
 assert.equal(observation({toolName:'bash',input:{},content:'a'.repeat(1500)+'b'.repeat(1500)}).output.length,3000);
});
test('assess pergunta e devolve o motivo (gap)',async()=>{
 let sent;const r=await assess('x','d',{apiKey:'k',fetch:async(_u,o)=>{sent=JSON.parse(o.body);return {ok:true,json:async()=>({answers:{met:{noul:.1},risk:{noul:0},gap:{choice:'missing_work'}}})}}});
 assert.equal(sent.questions.gap.type,'choice');assert.deepEqual(r,{met:.1,risk:0,gap:'missing_work'});
 const odd=await assess('x','d',{apiKey:'k',fetch:async()=>({ok:true,json:async()=>({answers:{met:{noul:.1},gap:{choice:'inventado'}}})})});
 assert.equal(odd.gap,undefined);
 const local=await assess('x','d',{apiKey:'',evidence:{report:'',observations:[bash('cd app && npm test',true)]}});
 assert.deepEqual(local,{met:0,risk:null,gap:'failing_checks',failure:'`cd app && npm test` saiu 1',failureKey:'npm test'});
});
test('resposta em cache avisa que a mesma entrada já foi avaliada',async()=>{
 const cache=mkdtempSync(join(tmpdir(),'jev-cache-'));
 const fetch=async()=>({ok:true,json:async()=>({answers:{verdict:{choice:'continue',confidence:.9},gap:{choice:'missing_work'}}})});
 const input={request:'somar',report:'feito'};
 assert.equal((await evaluate(input,{apiKey:'k',fetch,cache})).cached,undefined);
 const again=await evaluate(input,{apiKey:'k',fetch,cache});
 assert.equal(again.cached,true);assert.match(again.nextAction,/^mesma entrada já avaliada; para reavaliar, mude a evidência/);
});

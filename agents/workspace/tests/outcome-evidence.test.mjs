import assert from 'node:assert/strict';
import test from 'node:test';
import { assess, evaluate, MET } from '../jev/judge.ts';
import { exitCode, failedTools, failureNote, observation, remember, WINDOW } from '../jev/evidence.ts';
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
test('nenhuma falha observada reprova sozinha: o modelo julga, vendo failed',async()=>{
 let calls=0,sent;const fetch=async(_u,o)=>{calls++;sent=JSON.parse(o.body);return {ok:true,json:async()=>({answers:{met:{noul:.2}}})}};
 const t={tool:'bash',input:'{"command":"npm test"}',output:'1 failing\nCommand exited with code 1',failed:true};
 const r=await assess('verify','',{apiKey:'x',fetch,evidence:{report:'success',observations:[t]}});
 assert.equal(calls,1);assert.equal(r.met,.2);assert.equal(sent.state.evidence.observations[0].failed,true);
 assert.equal('checks' in sent.state.evidence,false);
});
test('observation handles Pi tool content and bounds output',()=>{
 const r=observation({toolName:'bash',input:{command:'test'},content:[{type:'text',text:'x'.repeat(10000)}],isError:true});
 assert.equal(r.failed,true);assert.ok(r.output.length<4100);assert.equal(observation({}),null);
});


const bash = (command, failed = false, text = '') => ({tool:'bash',input:JSON.stringify({command}),output:failed&&!text?'Command exited with code 1':text,failed});
// Casos dos juízes (três rodadas): nenhum comando do agente decide a nota sem o modelo, nos dois sentidos.
const JUDGE_CASES = ['npm test','cd /missing && npm test','npm ci','npm test || true','npm test && echo done','npm test &','pnpm --filter app test',
 'bash -lc "npm test"','node server.js --test','go test -c','npx vitest','[ -f dist/a.js ]','grep -rn TODO src','rg "foo|bar" src','git diff --check',
 'git diff --quiet && npm test','npm test | tail -20','sh -c "grep -q TODO src"'];
test('juízes: falha ou sucesso de qualquer comando chega ao modelo, sem piso local',async()=>{
 for (const command of JUDGE_CASES) for (const failed of [true,false]) {
  let calls=0,sent;const fetch=async(_u,o)=>{calls++;sent=JSON.parse(o.body);return {ok:true,json:async()=>({answers:{met:{noul:.7}}})}};
  const r=await assess('x','d',{apiKey:'k',fetch,evidence:{report:'r',observations:[bash('npm test',true),bash(command,failed)]}});
  assert.equal(calls,1,command);assert.equal(r.met,.7,command);
  const seen=sent.state.failed_tools.map((f)=>f.command);
  assert.ok(seen.includes('npm test'),command);assert.equal(seen.includes(command),failed||command==='npm test',command);
 }
});
test('evaluate não ganha piso pelas evidências; --check declarado continua valendo',async()=>{
 const fetch=async()=>({ok:true,json:async()=>({answers:{verdict:{choice:'accept',confidence:.95},gap:{choice:'none'},met:{noul:.95}}})});
 const ok=await evaluate({request:'r',report:'ok',evidence:{report:'ok',observations:[bash('npm test',true)]}},{apiKey:'k',fetch});
 assert.equal(ok.verdict,'ACCEPT','evidência vai ao modelo; quem decide é ele');
 const declared=await evaluate({request:'r',report:'ok',checks:[{command:'npm test',exit:1}]},{apiKey:'k',fetch});
 assert.equal(declared.verdict,'CONTINUE');
});
test('janela mantém falhas; código de saída e nota de falha só descrevem',()=>{
 const list=[];remember(list,bash('npm test',true));for(let i=0;i<40;i++) remember(list,bash(`ls ${i}`));
 assert.equal(list.length,WINDOW);assert.ok(list.some((o)=>o.failed));
 assert.equal(exitCode('exit code 0 em outro passo\n\nCommand exited with code 1'),1);assert.equal(exitCode('ok'),null);
 assert.equal(failureNote([bash('ls')]),null);
 assert.equal(failureNote([bash('npm test',true),bash('grep x a',true,'Command exited with code 1')]),'2 ferramenta(s) com falha (última: `grep x a` saiu 1)');
 assert.equal(failureNote([{tool:'edit',input:'{}',output:'nope',failed:true}]),'1 ferramenta(s) com falha (última: edit falhou)');
 assert.equal(failureNote([{tool:'bash',input:JSON.stringify({command:['npm','test']}),output:'Command exited with code 2',failed:true}]),'1 ferramenta(s) com falha (última: `npm test` saiu 2)');
});
test('conteúdo do Pi em lista vira texto, não JSON cortado',()=>{
 const r=observation({toolName:'bash',input:{},content:[{type:'text',text:'linha 1'},{type:'text',text:'linha 2'}]});
 assert.equal(r.output,'linha 1\nlinha 2');
 assert.equal(observation({toolName:'bash',input:{},content:'a'.repeat(1500)+'b'.repeat(1500)}).output.length,3000);
});
test('assess pergunta e devolve o motivo (gap)',async()=>{
 let sent;const r=await assess('x','d',{apiKey:'k',fetch:async(_u,o)=>{sent=JSON.parse(o.body);return {ok:true,json:async()=>({answers:{met:{noul:.1},risk:{noul:0},gap:{choice:'missing_work'}}})}}});
 assert.equal(sent.questions.gap.type,'choice');assert.deepEqual(r,{met:.1,risk:0,gap:'missing_work'});
 const odd=await assess('x','d',{apiKey:'k',fetch:async()=>({ok:true,json:async()=>({answers:{met:{noul:.1},gap:{choice:'inventado'}}})})});
 assert.equal(odd.gap,undefined);
});
test('resposta em cache avisa que a mesma entrada já foi avaliada',async()=>{
 const cache=mkdtempSync(join(tmpdir(),'jev-cache-'));
 const fetch=async()=>({ok:true,json:async()=>({answers:{verdict:{choice:'continue',confidence:.9},gap:{choice:'missing_work'}}})});
 const input={request:'somar',report:'feito'};
 assert.equal((await evaluate(input,{apiKey:'k',fetch,cache})).cached,undefined);
 const again=await evaluate(input,{apiKey:'k',fetch,cache});
 assert.equal(again.cached,true);assert.match(again.nextAction,/^mesma entrada já avaliada; para reavaliar, mude a evidência/);
});

test('falha no meio de muitas observações sobrevive ao corte de 16 mil do evaluate',async()=>{
 const list=[];const big=(i)=>`saida ${i} `+'linha de log comum '.repeat(150);
 for(let i=0;i<32;i++) remember(list,observation({toolName:'bash',input:{command:i===15?'npm test':`build ${i}`},content:i===15?'MIDDLE-FAILED\nCommand exited with code 1':big(i),isError:i===15}));
 let sent;const fetch=async(_u,o)=>{sent=JSON.parse(o.body);return {ok:true,json:async()=>({answers:{verdict:{choice:'accept',confidence:.95},gap:{choice:'none'},met:{noul:.95}}})}};
 await evaluate({request:'r',report:'ok',evidence:{report:'ok',observations:list}},{apiKey:'k',fetch});
 assert.ok(!sent.state.observed_evidence.includes('MIDDLE-FAILED'),'pré-condição: o corte apaga o meio');
 assert.deepEqual(sent.state.failed_tools,[{tool:'bash',command:'npm test',exit:1,output_tail:'MIDDLE-FAILED\nCommand exited with code 1'}]);
 assert.equal(failedTools(list).length,1);
});

test('mais de 12 falhas: todas chegam ao modelo com comando e código; saída só nas recentes',async()=>{
 const obs=[];for(let i=0;i<4;i++) obs.push(bash(`ok-${i}`,false,'log '.repeat(500)));
 for(let i=0;i<13;i++) obs.push(bash(i===0?'UNIQUE_OLDEST_FAILURE':`fail-${i}`,true,`marker-${i} `+'falha '.repeat(200)+'\nCommand exited with code 1'));
 let sent;const fetch=async(_u,o)=>{sent=JSON.parse(o.body);return {ok:true,json:async()=>({answers:{verdict:{choice:'accept',confidence:.95},gap:{choice:'none'},met:{noul:.95}}})}};
 await evaluate({request:'r',report:'ok',evidence:{report:'',observations:obs}},{apiKey:'k',fetch});
 const oldest=sent.state.failed_tools.find((f)=>f.command==='UNIQUE_OLDEST_FAILURE');
 assert.deepEqual(oldest,{tool:'bash',command:'UNIQUE_OLDEST_FAILURE',exit:1,output_tail:''});
 assert.equal(sent.state.failed_tools.length,13);
 assert.equal(sent.state.failed_tools.filter((f)=>f.output_tail).length,12);
});
test('modo SpaceX no julgamento: exigência pulada em silêncio é trabalho faltando; autoconferência não é prova',()=>{
 assert.match(MET,/declared unmet in the agent report with the reason; a requirement skipped silently is missing work/);
 assert.match(MET,/self-check, verify each item against the evidence instead of trusting it/);
});

test('histórico do registro vai ao modelo no evaluate e no assess, com a regra de que não prova a entrega',async()=>{
 let sent;const fetch=async(_u,o)=>{sent=JSON.parse(o.body);return {ok:true,json:async()=>({answers:{verdict:{choice:'accept',confidence:.9},gap:{choice:'none'},met:{noul:.9}}})}};
 await evaluate({request:'r',report:'ok',history:{decisions:[{at:'x',text:'versão 0.1.0'}]}},{apiKey:'k',fetch});
 assert.match(sent.state.history,/versão 0\.1\.0/);
 await assess('r','d',{apiKey:'k',fetch,evidence:{report:'',observations:[],history:{decisions:[{text:'token=abc123secretvalue'}]}}});
 assert.match(JSON.stringify(sent.state.evidence.history),/token=\[redigido\]/,'histórico passa pela redação');
 assert.match(MET,/history never proves the current work is done/);
});

test('segredo dentro da evidência é redigido sem quebrar o JSON (antes o Jev ficava indisponível em silêncio)',async()=>{
 let calls=0,sent;const fetch=async(_u,o)=>{calls++;sent=JSON.parse(o.body);return {ok:true,json:async()=>({answers:{met:{noul:.8}}})}};
// fixture sintético montado em runtime para não casar com o scanner de segredos do repositório
 const fakeGh=['ghp','_abcdefghijklmnopqrstuvwx123'].join('');
 const obs=[{tool:'bash',input:'{"command":"env | grep TOKEN"}',output:`GITHUB_TOKEN=${fakeGh}`,failed:true}];
 const r=await assess('r','d',{apiKey:'k',fetch,evidence:{report:'api_key: sk-123456789012345678',observations:obs}});
 assert.equal(calls,1);assert.equal(r.met,.8);
 const body=JSON.stringify(sent);
 assert.ok(!body.includes(fakeGh)&&!body.includes('sk-123456789012345678'));
 assert.equal(sent.state.failed_tools[0].command,'env | grep TOKEN');
});

test('etapa pedida pelo responsável: o que ele adiou não conta como trabalho faltando',()=>{
 assert.match(MET,/Work the owner explicitly scoped out of this step \("only step 1", "stop before step 2", "later"\) is not missing work/);
});

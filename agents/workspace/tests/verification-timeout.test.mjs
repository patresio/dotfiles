import {test} from 'node:test';
import {loadState} from '../jev/taskstate.ts';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
const wrapper=resolve('agents/workspace/bin/jev-decide');
test('evidence wrapper permits the configured verification deadline and preserves arguments',()=>{
 const home=mkdtempSync(join(tmpdir(),'lean-timeout-wrapper-')),bin=join(home,'bin'),capture=join(home,'capture');mkdirSync(bin);
 writeFileSync(join(bin,'timeout'),'#!/bin/bash\nprintf "%s\\n" "$@" > "$RC2_CAPTURE"\n',{mode:0o755});
 const invoke=args=>{const p=spawnSync('bash',[wrapper,...args],{env:{...process.env,HOME:home,PATH:bin+':'+process.env.PATH,RC2_CAPTURE:capture},encoding:'utf8'});assert.equal(p.status,0,p.stderr);return readFileSync(capture,'utf8').split('\n');};
 for(const timeout of ['180','300','1800']) {const args=invoke(['evidence','--timeout',timeout,'--cmd','npm test']);assert.equal(args[1],'1830s');assert.equal(args[args.indexOf('--timeout')+1],timeout);}
 assert.equal(invoke(['status'])[1],'150s');
});
test('native evidence deadline records a failed verification before the wrapper exits',()=>{
 const home=mkdtempSync(join(tmpdir(),'lean-timeout-evidence-')),state=join(home,'state'),fixture=join(home,'slow.test.mjs');
 writeFileSync(fixture,"import {test} from 'node:test';test('slow',async()=>{await new Promise(r=>setTimeout(r,2500))});");
 const env={...process.env,HOME:home,JEV_DECISIONS_STATE_DIR:state};delete env.NODE_TEST_CONTEXT;
 const task=spawnSync('bash',[wrapper,'task','--session','timeout-fixture','--goal','Check a configured verification deadline','--accept','failure recorded'],{env,encoding:'utf8'});assert.equal(task.status,0,task.stderr);
 const p=spawnSync('bash',[wrapper,'evidence','--session','timeout-fixture','--timeout','1','--cmd',`node --test ${fixture}`],{env,encoding:'utf8',timeout:6000});
 assert.equal(p.status,1,p.stderr);const result=JSON.parse(p.stdout);assert.equal(result.ok,false);assert.equal(result.exit,'timeout');
 const recorded=loadState(state,'timeout-fixture',process.cwd()).evidence.at(-1);assert.equal(recorded.ok,false);
});

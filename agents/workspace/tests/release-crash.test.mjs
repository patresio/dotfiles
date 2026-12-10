import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const pause = ms => new Promise(r => setTimeout(r, ms));
async function until(check) {
  for (let i=0;i<200;i++) { if (check()) return; await pause(20); }
  assert.fail('bounded wait expired');
}

test('SIGKILL during an actual executor keeps the repository locked until that writer exits', async () => {
  const dir=mkdtempSync(join(tmpdir(),'workspace-crash-writer-')), repo=join(dir,'repo'),state=join(dir,'state');
  mkdirSync(repo); assert.equal(spawnSync('git',['init','-q',repo]).status,0);
  const ready=join(dir,'ready'),stop=join(dir,'stop'),runner=join(dir,'runner.mjs'),worker=join(dir,'worker.mjs');
  writeFileSync(worker,`import fs from 'node:fs';fs.writeFileSync(${JSON.stringify(ready)},String(process.pid));const t=setInterval(()=>{if(fs.existsSync(${JSON.stringify(stop)})){clearInterval(t);process.exit(0)}},20);`);
  const cli=pathToFileURL(resolve('agents/workspace/orchestrator/src/cli.ts')).href;
  const adapter=pathToFileURL(resolve('agents/workspace/orchestrator/src/adapters.ts')).href;
  writeFileSync(runner,`import {main} from ${JSON.stringify(cli)};import {run} from ${JSON.stringify(adapter)};
const adapters={jev:{status:async()=>({projectMatched:true,requireCriteria:true}),register:async()=>({baseSha:'fixture'}),route:async()=>({ok:true,task:'implementation'})},executor:{run:async()=>{await run(process.execPath,[${JSON.stringify(worker)}],{timeoutMs:10000});return {ok:true,costUsd:0,turns:0}}}};
process.exit(await main(['start','--repo',${JSON.stringify(repo)},'--goal','Exercise crash-safe ownership','--accept','isolated','--run-id',process.argv[2],...(process.argv[3]?['--interrupt-after','route']:['--interrupt-after','execute'])],{stateDir:${JSON.stringify(state)},adapters,quiet:true}));`);
  const parent=spawn(process.execPath,[runner,'first'],{stdio:'ignore'});
  const exited=new Promise(resolve=>parent.once('exit',resolve));
  try {
    await until(()=>existsSync(ready));
    parent.kill('SIGKILL');await exited;
    const blocked=spawnSync(process.execPath,[runner,'second','park'],{encoding:'utf8',timeout:5000});
    assert.equal(blocked.status,64,blocked.stderr);assert.match(blocked.stderr,/ocupado/);
    process.kill(Number(readFileSync(ready,'utf8')),0); // The writer really survived its parent.
    writeFileSync(stop,'done');
    // Poll the native lock, rather than assuming a fixed shutdown duration.
    const {createHash}=await import('node:crypto');
    const lock=join(state,'orchestrator/locks',createHash('sha1').update(repo).digest('hex').slice(0,16)+'.lock');
    await until(()=>spawnSync('flock',['-n',lock,'true']).status===0);
    const resumed=spawnSync(process.execPath,[runner,'second','park'],{encoding:'utf8',timeout:5000});
    assert.equal(resumed.status,10,resumed.stderr);
  } finally {
    writeFileSync(stop,'done');parent.kill('SIGKILL');
    if(existsSync(ready)) {try {process.kill(Number(readFileSync(ready,'utf8')),'SIGKILL');}catch{}}
  }
});

test('Zsh keeps Pi native and respects only an explicit configuration override', () => {
  const home=mkdtempSync(join(tmpdir(),'workspace-pi-home-'));
  const source=resolve('shell/zsh/zshenv.zsh');
  const check=override=>spawnSync('zsh',['-f','-c',`source "$1"; print -r -- "\${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}"`,'zsh',source],{env:{PATH:process.env.PATH,HOME:home,ZDOTDIR:home,...override},encoding:'utf8'});
  let p=check({});assert.equal(p.status,0,p.stderr);assert.equal(p.stdout.trim(),join(home,'.pi/agent'));
  mkdirSync(join(home,'.pi/agent-lean'),{recursive:true});
  p=check({});assert.equal(p.stdout.trim(),join(home,'.pi/agent'));
  p=check({PI_CODING_AGENT_DIR:join(home,'.pi/agent-lean')});assert.equal(p.stdout.trim(),join(home,'.pi/agent'));
  p=check({PI_CODING_AGENT_DIR:join(home,'explicit')});assert.equal(p.stdout.trim(),join(home,'explicit'));
});

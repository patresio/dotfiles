import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, chmodSync, symlinkSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

const root=mkdtempSync(join(tmpdir(),'lean-native-skills-'));
const home=join(root,'home'),repo=join(root,'repo'),skills=join(home,'.claude/skills');
mkdirSync(repo,{recursive:true});mkdirSync(skills,{recursive:true});
for(const name of ['tdd','graph-investigation']) {
  mkdirSync(join(skills,name));writeFileSync(join(skills,name,'SKILL.md'),`---\nname: ${name}\ndescription: Use when ${name} applies.\n---\nFull body stays deferred.\n`);
}
const jev=join(root,'jev'),pi=join(root,'pi'),bwrap=join(root,'bwrap'),capture=join(root,'capture.json'),agent=join(root,'agent');
writeFileSync(jev,'#!/usr/bin/env node\nconsole.log(process.env.RC2_ROUTE_FIXTURE);\n');
writeFileSync(pi,'#!/usr/bin/env node\nconst fs=require("node:fs");fs.writeFileSync(process.env.RC2_CAPTURE,JSON.stringify({args:process.argv.slice(2),input:fs.readFileSync(0,"utf8")}));console.log(JSON.stringify({type:"message_end",message:{role:"assistant",content:[{type:"text",text:"fixture"}],stopReason:"stop",usage:{}}}));console.log(JSON.stringify({type:"agent_settled",aborted:false}));\n');
writeFileSync(join(root,'package.json'),JSON.stringify({name:'@earendil-works/pi-coding-agent'}));
mkdirSync(join(agent,'npm','node_modules','pi-9router-ext'),{recursive:true});
writeFileSync(join(agent,'npm','node_modules','pi-9router-ext','package.json'),JSON.stringify({name:'pi-9router-ext'}));
writeFileSync(join(agent,'9router-config.json'),JSON.stringify({baseUrl:'http://localhost:20128',apiKey:'fixture-secret'}));
writeFileSync(bwrap,`#!/usr/bin/env node\nconst fs=require('node:fs');const args=process.argv.slice(2);const input=fs.readFileSync(0,'utf8');fs.writeFileSync('${capture}',JSON.stringify({args,input}));console.log(JSON.stringify({type:'message_end',message:{role:'assistant',content:[{type:'text',text:'fixture'}],stopReason:'stop',usage:{}}}));console.log(JSON.stringify({type:'agent_settled',aborted:false}));\n`);
chmodSync(jev,0o755);chmodSync(pi,0o755);chmodSync(bwrap,0o755);
process.env.JEV_RUN_JEV_DECIDE=jev;process.env.JEV_RUN_PI_BIN=pi;process.env.JEV_RUN_PI_AGENT_DIR=agent;process.env.JEV_RUN_BWRAP_BIN=bwrap;process.env.JEV_CONSULT_SKILL_DIRS=skills;
const {claudeSkillVisibility,realAdapters}=await import('../orchestrator/src/adapters.ts');
const {orchestratedToolBlockReason}=await import('../pi/extensions/workspace.ts');
const {discoverSkills}=await import('../jev/shared.ts');
const {mergePolicy}=await import('../orchestrator/src/policy.ts');
const catalog=[{name:'tdd'},{name:'graph-investigation'}];

test('routing catalog deduplicates shared skill names before applying its limit',()=>{
  const found=discoverSkills([skills,skills],10);
  assert.deepEqual(found.map(s=>s.name),['graph-investigation','tdd']);
});
test('native visibility changes metadata only and preserves manual/off restrictions',()=>{
  mkdirSync(join(repo,'.claude'),{recursive:true});
  writeFileSync(join(repo,'.claude/settings.local.json'),JSON.stringify({skillOverrides:{'graph-investigation':'off','other-project-skill':'user-invocable-only'}}));
  const profile=claudeSkillVisibility('tdd',repo,catalog,home);
  assert.deepEqual(profile,{skillOverrides:{'graph-investigation':'off','other-project-skill':'user-invocable-only',jev:'name-only',tdd:'on'}});
  assert.equal(claudeSkillVisibility('graph-investigation',repo,catalog,home),null);
  assert.equal(claudeSkillVisibility('missing',repo,catalog,home),null);
});
test('orchestrated Pi tools cannot shell out, escape the repo, or write outside task scope',()=>{
  mkdirSync(join(repo,'src'),{recursive:true});
  const outside=join(root,'outside');mkdirSync(outside,{recursive:true});
  writeFileSync(join(outside,'secret.txt'),'fixture');
  symlinkSync(outside,join(repo,'src','linked'));
  const scope=['src'];
  assert.equal(orchestratedToolBlockReason('read',{path:'src/file.ts'},repo,scope),null);
  assert.equal(orchestratedToolBlockReason('write',{path:'src/new.ts'},repo,scope),null);
  for(const key of ['file_path','filePath','target_file','targetFile'])
    assert.match(orchestratedToolBlockReason('write',{[key]:'other/escaped.ts'},repo,scope),/fora do escopo/,key);
  assert.match(orchestratedToolBlockReason('edit',{},repo,scope),/caminho de edição ausente/);
  assert.match(orchestratedToolBlockReason('bash',{command:'git push'},repo,scope),/não permitido/);
  assert.match(orchestratedToolBlockReason('mcp__filesystem__write_file',{path:'src/new.ts'},repo,scope),/não permitido/);
  assert.match(orchestratedToolBlockReason('read',{path:join(outside,'secret.txt')},repo,scope),/fora da raiz Git/);
  assert.match(orchestratedToolBlockReason('write',{path:'other/new.ts'},repo,scope),/fora do escopo/);
  assert.match(orchestratedToolBlockReason('write',{path:'src/linked/escape.txt'},repo,scope),/fora da raiz Git/);
});
test('real adapter ignores shadow recommendations and consumes only an applied ACTIVE selection',async()=>{
  const a=realAdapters({reviewer:'codex'});
  process.env.RC2_ROUTE_FIXTURE=JSON.stringify({task:{answer:{task:'research'},effective:null},skill:{mode:'shadow',status:'ok',answer:{skill:'tdd'},effective:{skill:'tdd'},appliedFromJev:false}});
  const shadow=await a.jev.route('Implement the feature using TDD',repo);
  assert.equal(shadow.skill,null);assert.equal(shadow.task,null);
  process.env.RC2_ROUTE_FIXTURE=JSON.stringify({task:{effective:{task:'implementation'}},skill:{mode:'active',status:'ok',effective:{skill:'tdd'},appliedFromJev:true,decisionId:'decision-fixture'}});
  const r=await a.jev.route('Implement the feature using TDD',repo);
  assert.equal(r.skill,'tdd');assert.equal(r.skillApplied,true);assert.equal(r.skillDecisionId,'decision-fixture');
});
test('Pi executor uses the configured headless runtime without claiming native skill visibility',async()=>{
  const a=realAdapters({reviewer:'codex'});
  const base={runId:'fixture',sessionId:'fixture',repo,goal:'Implement feature',accept:['tested'],scope:[],verify:['node --test'],selectedSkill:'tdd'};
  const result=await a.executor.run({run:base,prompt:'Implement the feature',attempt:0,policy:mergePolicy()});
  const c=JSON.parse(readFileSync(capture,'utf8'));
  assert.ok(c.args.includes('--no-session'));assert.equal(c.args[c.args.indexOf('--agent-dir')+1],join(homedir(),'.pi','agent'));
  assert.equal(c.input,'Implement the feature');assert.ok(!c.input.includes('Full body stays deferred'));
  assert.equal(result.skillVisibilityApplied,false);
  await a.executor.run({run:{...base,selectedSkill:undefined},prompt:'Implement the feature',attempt:0,policy:mergePolicy()});
  assert.doesNotMatch(JSON.parse(readFileSync(capture,'utf8')).input,/Use a skill tdd/);
});

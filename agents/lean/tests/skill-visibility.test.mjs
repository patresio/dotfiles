import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root=mkdtempSync(join(tmpdir(),'lean-native-skills-'));
const home=join(root,'home'),repo=join(root,'repo'),skills=join(home,'.claude/skills');
mkdirSync(repo,{recursive:true});mkdirSync(skills,{recursive:true});
for(const name of ['tdd','graph-investigation']) {
  mkdirSync(join(skills,name));writeFileSync(join(skills,name,'SKILL.md'),`---\nname: ${name}\ndescription: Use when ${name} applies.\n---\nFull body stays deferred.\n`);
}
const jev=join(root,'jev'),claude=join(root,'claude'),capture=join(root,'capture.json');
writeFileSync(jev,'#!/usr/bin/env node\nconsole.log(process.env.RC2_ROUTE_FIXTURE);\n');
writeFileSync(claude,'#!/usr/bin/env node\nimport fs from "node:fs";fs.writeFileSync(process.env.RC2_CAPTURE,JSON.stringify({args:process.argv.slice(2),input:fs.readFileSync(0,"utf8")}));console.log(JSON.stringify({is_error:false,result:"fixture",num_turns:0,total_cost_usd:0}));\n');
// Extensionless executable uses CommonJS in this fixture.
writeFileSync(claude,readFileSync(claude,'utf8').replace('import fs from "node:fs";','const fs=require("node:fs");'));
chmodSync(jev,0o755);chmodSync(claude,0o755);
process.env.JEV_RUN_JEV_DECIDE=jev;process.env.JEV_RUN_CLAUDE_BIN=claude;process.env.JEV_CONSULT_SKILL_DIRS=skills;process.env.RC2_CAPTURE=capture;
const {claudeSkillVisibility,realAdapters}=await import('../orchestrator/src/adapters.ts');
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
test('real adapter ignores shadow recommendations and consumes only an applied ACTIVE selection',async()=>{
  const a=realAdapters({reviewer:'codex'});
  process.env.RC2_ROUTE_FIXTURE=JSON.stringify({task:{answer:{task:'research'},effective:null},skill:{mode:'shadow',status:'ok',answer:{skill:'tdd'},effective:{skill:'tdd'},appliedFromJev:false}});
  const shadow=await a.jev.route('Implement the feature using TDD',repo);
  assert.equal(shadow.skill,null);assert.equal(shadow.task,null);
  process.env.RC2_ROUTE_FIXTURE=JSON.stringify({task:{effective:{task:'implementation'}},skill:{mode:'active',status:'ok',effective:{skill:'tdd'},appliedFromJev:true,decisionId:'decision-fixture'}});
  const r=await a.jev.route('Implement the feature using TDD',repo);
  assert.equal(r.skill,'tdd');assert.equal(r.skillApplied,true);assert.equal(r.skillDecisionId,'decision-fixture');
});
test('executor supplies native visibility and Skill permission without including skill bodies',async()=>{
  const a=realAdapters({reviewer:'codex'});
  const base={runId:'fixture',sessionId:'fixture',repo,goal:'Implement feature',accept:['tested'],scope:[],verify:['node --test'],selectedSkill:'tdd'};
  const result=await a.executor.run({run:base,prompt:'Implement the feature',attempt:0,policy:mergePolicy()});
  const c=JSON.parse(readFileSync(capture,'utf8'));
  const settings=JSON.parse(c.args[c.args.indexOf('--settings')+1]);
  assert.equal(settings.skillOverrides.tdd,'on');assert.equal(settings.skillOverrides['graph-investigation'],'off');
  assert.ok(c.args.includes('Skill'));assert.match(c.input,/pela ferramenta Skill/);assert.ok(!c.input.includes('Full body stays deferred'));
  assert.equal(result.skillVisibilityApplied,true);
  await a.executor.run({run:{...base,selectedSkill:undefined},prompt:'Implement the feature',attempt:0,policy:mergePolicy()});
  assert.ok(!JSON.parse(readFileSync(capture,'utf8')).args.includes('--settings'));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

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

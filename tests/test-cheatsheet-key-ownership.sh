#!/usr/bin/env bash
# Garante propriedade única dos atalhos globais no Learning Hub.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

command -v node >/dev/null 2>&1 || { echo "IGNORADO: node ausente"; exit 0; }

node - "$ROOT/docs/cheatsheet/data.js" "$ROOT/docs/cheatsheet/learning.js" <<'NODE'
const fs=require('fs'),vm=require('vm');
const [dataFile,learningFile]=process.argv.slice(2);
let c={};vm.createContext(c);
vm.runInContext(fs.readFileSync(dataFile,'utf8').replace('const TOOLS =','globalThis.TOOLS ='),c);
vm.runInContext(fs.readFileSync(learningFile,'utf8').replace('const TOOL_GROUPS =','globalThis.TOOL_GROUPS =').replace('const KEY_OWNERSHIP =','globalThis.KEY_OWNERSHIP =').replace('const LEARNING_GUIDES =','globalThis.LEARNING_GUIDES ='),c);

const globalKeys=new Map();
for(const tool of c.TOOLS){
  for(const item of tool.shortcuts||[]){
    if(!/global|zle/i.test(item.context||'')) continue;
    const key=item.keys.toLowerCase().replace(/\s+/g,' ').trim();
    if(!globalKeys.has(key)) globalKeys.set(key,[]);
    globalKeys.get(key).push(tool.id);
  }
}
let failed=0;
for(const [key,owners] of globalKeys){
  if(owners.length>1){console.error(`FALHA: ${key} tem múltiplos proprietários globais: ${owners.join(', ')}`);failed++}
}
const expected={"Ctrl+R":"Atuin","Ctrl+T":"FZF","Alt+C":"FZF"};
for(const [key,owner] of Object.entries(expected)){
  const row=c.KEY_OWNERSHIP.find(x=>x.key===key);
  if(!row||row.owner!==owner){console.error(`FALHA: mapa não declara ${key} → ${owner}`);failed++}
  else console.log(`OK: ${key} → ${owner} (${row.widget})`);
}
if(!failed) console.log(`OK: ${globalKeys.size} atalhos globais com propriedade única`);
process.exit(failed?1:0);
NODE

import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {lookup,record,bench,gate,doctor} from '../pstack/scripts/pstack.mjs';
import {summarize} from '../pstack/scripts/score.mjs';
import {manage,inventory} from '../manage.mjs';

const pkg=fileURLToPath(new URL('../',import.meta.url));
const root=path.join(pkg,'pstack');
const read=f=>fs.readFileSync(f,'utf8');
const tmp=fs.mkdtempSync(path.resolve('pstack-check-'));
const write=(p,data)=>fs.writeFileSync(p,data,'utf8');
const vault=path.join(tmp,'vault');
fs.mkdirSync(path.join(vault,'对话','2026'),{recursive:true});
const note=path.join(vault,'对话','2026','a.md');
write(note,'private-body');
write(path.join(vault,'对话索引.md'),[
  '- 2026-01-01 · [[对话/2026/a|ReID 样例]]',
  '- 2026-01-03 · [[对话/2026/missing|ReID]]',
  '- 2026-01-03 · [[对话/../对话索引|ReID]]',
  '- 2026-01-03 · [[对话/2026/a|无关项目]]',
].join('\n'));

test('release hashes and archived snapshot',()=>assert.equal(manage('verify').result,'verified-bundle'));
test('every route resolves and is reachable from the entry',()=>{
  const visited=new Set();
  function walk(file){
    if(visited.has(file)) return;
    visited.add(file);
    for(const match of read(file).matchAll(/\]\(([^)]+\.md)\)/g)){
      const f=path.resolve(path.dirname(file),match[1]);
      assert(f.startsWith(root+path.sep));
      walk(f);
    }
  }
  walk(path.join(root,'SKILL.md'));
  const docs=Object.keys(inventory(root)).filter(f=>f.endsWith('.md'));
  assert.equal(docs.length,73);
  assert.equal(visited.size,docs.length);
});
test('all pinned skills, principles and playbooks have a destination',()=>{
  const rows=read(path.join(pkg,'upstream','inventory.tsv')).trim().split(/\r?\n/).slice(1).map(r=>r.split('\t'));
  assert.equal(rows.length,643);
  const skills=rows.filter(([f])=>/^skills\/[^/]+\/SKILL\.md$/.test(f));
  const books=rows.filter(([f])=>f.startsWith('skills/poteto-mode/playbooks/'));
  assert.equal(books.length,22);assert.equal(skills.length,60);
  let principles=0;
  for(const [,,,dest] of [...skills,...books]){
    const [file,key]=dest.split('#');
    const body=read(path.join(pkg,file));
    if(key){principles++;assert(body.includes(key))}
    else assert(body.length>50);
  }
  assert.equal(principles,24);
});
test('doctor detects the loaded package without claiming session access',()=>{
  assert.equal(doctor().references,72);
});
test('recall uses only index titles, rejects traversal and omits missing files',()=>{
  assert.deepEqual(lookup('reid',vault),[{date:'2026-01-01',title:'ReID 样例',file:path.join('对话','2026','a.md')}]);
  assert.deepEqual(lookup('private-body',vault),[]);
  assert.throws(()=>lookup(' ',vault));
});
test('a missing vault is explicit and never defaults to a private directory',()=>{
  assert.throws(()=>lookup('sample',null),/PSTACK_MEMORY/);
  assert.throws(()=>lookup('sample',''),/PSTACK_MEMORY/);
});
test('JSONL appends a parseable event without breaking line boundaries',()=>{
  const log=path.join(tmp,'task.jsonl');
  record(log,'A','proof','one\nline','next');record(log,'B','proof','two','done');
  assert.deepEqual(read(log).trim().split('\n').map(l=>JSON.parse(l).change),['A','B']);
});
test('log refuses other files, bad extensions, and outside paths',()=>{
  const other=path.join(tmp,'mine.jsonl');write(other,'{}\n');
  for(const f of [other,note,'../escape.jsonl']) assert.throws(()=>record(f,'A','B','C','D'));
  assert.equal(read(other),'{}\n');assert.equal(read(note),'private-body');
});
const sample = (before,after)=>({before,after,beforeCount:8,afterCount:8,beforeErrors:0,afterErrors:0});
const values=[sample(110,70),sample(90,100),sample(100,80)];
test('paired observations, including a slower trial',()=>{
  const r=bench(values);
  assert.equal(r.percent,-20);assert.equal(r.after.max,100);assert.equal(r.pairedDelta.max,10);
  assert.equal(bench([...values,sample(120,90)]).after.median,85);
});
test('bench avoids division by zero and refuses invalid work',()=>{
  assert.equal(bench(Array(3).fill(sample(0,10))).percent,null);
  for (const diff of [{beforeCount:0},{afterCount:2},{afterErrors:1},{before:-1},{before:NaN},{afterErrors:undefined}]){
    assert.throws(()=>bench([...values,{...values[0],...diff}]));
  }
  assert.throws(()=>bench(values.slice(1)));
});
const pr=(n,a,b)=>({pr:n,base:a.repeat(40),testedBase:a.repeat(40),head:b.repeat(40),testedHead:b.repeat(40),
  conflictFree:true,threadsResolved:true,ciPassed:true,approved:true,integrationPassed:true});
const prs=[pr(2,'a','b'),pr(9,'b','c'),pr(11,'c','d')];
test('gate requires live recheck even on a green stack',()=>{
  const r=gate(prs);assert.deepEqual(r.prefix,[2,9,11]);assert(r.liveRecheckRequired);
});
test('stale head or base, a missing signal or a broken chain stops at the first gap',()=>{
  for (const diff of [{testedBase:'c'.repeat(40)},{head:'d'.repeat(40)},{ciPassed:undefined},{approved:'true'},
    {threadsResolved:false},{pr:2},pr(8,'a','c')]){
    assert.deepEqual(gate([prs[0],{...prs[1],...diff},prs[2]]).prefix,[2]);
  }
});
const trials=['full','domain','minimal'].flatMap(arm=>[0,1,2].map(i=>({
  arm,id:arm+i,task:'sample',code:'v1',tests:'v1',model:'fixed',settings:'fixed',rubric:'v1',score:[90,40,80][i],
  status:i===1?'dropout':'ok',total:4,passed:i+1,trace:'clean',files:['a','b'],opened:['a'],injected:['b']
})));
test('evaluation keeps dropouts and separates injection from confirmed reads',()=>{
  const r=summarize(trials).stats[0];assert.equal(r.median,80);assert.equal(r.probesPassed,6);
  assert.deepEqual(r.neverOpened,['b']);assert.deepEqual(r.unsuccessful,['full1']);
  assert.equal(summarize([{...trials[0],trace:'unknown'},...trials.slice(1)]).stats[0].neverOpened,null);
});
test('evaluation rejects missing runs, collisions and different model or test configuration',()=>{
  assert.throws(()=>summarize(trials.slice(1)));
  for(const d of [{model:'other'},{id:'full2'},{tests:'new'},{arm:'minimal'},{score:120}]){
    assert.throws(()=>summarize([{...trials[0],...d},...trials.slice(1)]));
  }
});
test('install, repeat, verify and park outside discovery without changing adjacent skills',()=>{
  const home=path.join(tmp,'Codex 示例');
  fs.mkdirSync(path.join(home,'skills'),{recursive:true});
  const old=path.join(home,'skills','existing.md');write(old,'keep');
  const {target}=manage('install',home);
  assert.equal(manage('install',home).result,'verified-install');
  assert.equal(manage('check',home).target,target);
  const {saved}=manage('rollback',home);
  assert(!fs.existsSync(target));assert.deepEqual(inventory(saved),inventory(root));assert.equal(read(old),'keep');
});
test('modified skill is neither overwritten nor parked',()=>{
  const home=path.join(tmp,'changed');
  const {target}=manage('install',home);
  const skill=path.join(target,'SKILL.md');write(skill,'local edit');
  for (const op of ['install','rollback','check']) assert.throws(()=>manage(op,home));
  assert.equal(read(skill),'local edit');
});

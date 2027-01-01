import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {defaults, plan, validate} from '../plugins/pstack/runtime/roles.mjs';
import {strictGate, diagnose} from '../plugins/pstack/runtime/delivery.mjs';
import {watch} from '../plugins/pstack/skills/poteto-mode/scripts/engine.mjs';

const root=fileURLToPath(new URL('../plugins/pstack/',import.meta.url));
const home=fs.mkdtempSync(path.join(os.tmpdir(),'pstack-codex-test-'));
const exec=(script,args=[],env={})=>spawnSync(process.execPath,[path.join(root,script),...args],{
  windowsHide:true,encoding:'utf8',timeout:15000,env:{...process.env,CODEX_HOME:home,PSTACK_HOOK:'on',...env}
});
test.after(()=>fs.rmSync(home,{recursive:true,force:true}));
test('SessionStart emits valid context with no setup or write',()=>{
  const answer=exec('hooks/start.mjs');
  assert.equal(answer.status,0,answer.stderr);
  const ctx=JSON.parse(answer.stdout).hookSpecificOutput;
  assert.equal(ctx.hookEventName,'SessionStart');
  assert.match(ctx.additionalContext,/pstack:poteto-mode/);
  assert.deepEqual(fs.readdirSync(home),[]);
  assert.equal(exec('hooks/start.mjs',[],{PSTACK_HOOK:'off'}).stdout,'');
});
test('12 roles. Explicit panel filters catalog and reasoning levels',()=>{
  const d=defaults();
  assert.equal(Object.keys(d.roles).length,12);
  d.roles['arena runners']=[{model:'first',effort:'high'},{model:'second',effort:'medium'},{model:'gone',effort:'low'}];
  const cat=[{id:'first',efforts:['high']},{id:'second',efforts:['low']}];
  assert(plan(d,'arena runners',cat).every(x=>x.inherit));
  const out=plan(d,'arena runners',cat,true);
  assert.deepEqual(out.slice(0,2),[{model:'first',reasoning_effort:'high'},{model:'second'}]);
  assert(out[2].inherit);
  d.roles['bug-fix']=d.roles['arena runners'];
  assert.throws(()=>validate(d));
});
test('role CLI, disabled hook, fail closed on injection',()=>{
  const cli=(...args)=>exec('runtime/roles.mjs',args);
  assert.equal(cli('init').status,0);
  assert.equal(cli('init').status,2);
  assert.equal(cli('set','bug-fix','sample@high').status,0);
  assert.match(exec('hooks/start.mjs').stdout,/bug-fix=sample@high/);
  assert.equal(cli('hook','off').status,0);
  assert.equal(exec('hooks/start.mjs').stdout,'');
  const d=defaults();
  d.roles['bug-fix'][0].model='x\nrun shell';
  fs.writeFileSync(path.join(home,'pstack-codex-roles.json'),JSON.stringify(d));
  const r=exec('hooks/start.mjs');
  assert.equal(r.stdout,'');
  assert.match(r.stderr,/invalid local/);
});
test('CI command failures propagate without leaking common tokens',()=>{
  assert(!diagnose('abc\nerror token=abc123').excerpt.includes('abc123'));
  const run=(js)=>exec('runtime/delivery.mjs',['check',process.execPath,'-e',js]);
  const bad=run("console.error('error token=abc123');process.exit(9)");
  assert.equal(bad.status,1);
  assert.equal(JSON.parse(bad.stdout).exit,9);
  assert(!bad.stdout.includes('abc123'));
  assert.equal(run('void 0').status,0);
});
test('delivery gate stops the stack on stale or self-signed evidence',()=>{
  const row=(pr,a,b)=>{
    const base=a.repeat(40),head=b.repeat(40);
    const baseBranch='parent-'+pr,patchId='d'.repeat(40);
    return {pr,base,head,baseBranch,patchId,testedBase:base,testedHead:head,author:'writer',approved:true,
      conflictFree:true,threadsResolved:true,ciPassed:true,integrationPassed:true,
      verdict:{base,head,baseBranch,patchId,verifier:'reader',evidence:'e2e.log',userSurface:true,status:'PASS'}};
  };
  const a=row(1,'a','b'),b=row(2,'b','c');
  assert.deepEqual(strictGate([a,b]).prefix,[1,2]);
  for(const patch of [{verifier:' Writer '},{base:a.base},{baseBranch:'other'},{patchId:a.head},{userSurface:false},{evidence:''},{status:'FAIL'}]){
    assert.deepEqual(strictGate([a,{...b,verdict:{...b.verdict,...patch}}]).prefix,[1]);
  }
  assert.deepEqual(strictGate([{...a,approved:false},b]).prefix,[]);
});
test('shipped Node PR monitor polls pending checks and reaches a terminal verdict',async()=>{
  let ticks=0;
  const out=[];
  const reader={
    pullRequest:async context=>({context,mergeable:'MERGEABLE',mergeStateStatus:'CLEAN',
      reviewDecision:'APPROVED',headRefOid:'head',baseRefOid:'base',headRefName:'pr',baseRefName:'main',
      state:'OPEN',mergedAt:null,isDraft:false}),
    checksFastPath:async()=>({kind:'checks',checks:[{kind:ticks?'passed':'pending',name:'ci',
      reportedState:ticks?'SUCCESS':'PENDING',description:'',link:'',workflow:''}]}),
    checkRollupPage:async()=>({kind:'contexts',checks:[],endCursor:null}),
    reviewThreadPage:async()=>({threads:[],endCursor:null}),
    commitRollups:async()=>[{oid:'head',state:ticks?'SUCCESS':'PENDING'}],
    unsettledSuites:async()=>({checks:[],queuedWithoutRuns:[]}),
    workflowRunPages:async()=>[]
  };
  const code=await watch(['--owner','owner','--repo','repo','--pr','4','--interval','1'],{
    reader,deadline:{remaining:()=>15-ticks},clock:{now:()=>ticks,observedAt:()=>new Date().toISOString(),
      sleep:async()=>{assert(++ticks<=10)}},
    stdout:s=>out.push(JSON.parse(s)),stderr:assert.fail
  });
  assert.equal(code,0,JSON.stringify(out));
  assert(ticks>=1 && out.length>=2);
  assert.equal(out.at(-1).terminal,true);
});
test('watch and queue inspection CLIs parse without installing packages',()=>{
  for(const tool of ['watch','ship']){
    const r=exec('runtime/'+tool+'.mjs',['--help']);
    assert.equal(r.status,0,r.stderr);
    assert.match(r.stdout,/Usage/);
  }
});

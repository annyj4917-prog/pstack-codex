// Local tools only. Never interprets a command from CI, never pushes or merges.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {gate} from '../skills/pstack/scripts/pstack.mjs';
import assert from 'node:assert/strict';

function run(cmd,args,allowed=[0],limit=60000){
  const r=spawnSync(cmd,args,{encoding:'utf8',shell:false,windowsHide:true,timeout:limit,maxBuffer:16*1024*1024});
  if(r.error)throw r.error;
  if(!allowed.includes(r.status))throw Error(cmd+' failed ('+r.status+'): '+String(r.stderr).slice(0,500));
  return r;
}
const git=(...args)=>run('git',args).stdout;
const read=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''));
const sha=s=>typeof s==='string'&&/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(s);
const protect=s=>s.replace(/(?:gh[pousr]_[a-zA-Z0-9_]+|github_pat_[a-zA-Z0-9_]+|Bearer\s+\S+|(?:password|api[_-]?key|token|secret)\s*[:=]\s*\S+)/gi,'[redacted]');
export function strictGate(rows){
  const out=gate(rows);
  for(let i=0;i<out.prefix.length;i++){
    const r=rows[i],v=r.verdict;
    if(!(typeof r.author==='string' && r.author.trim() && v && typeof v.verifier==='string' && v.verifier.trim()
      && r.author.trim().toLowerCase()!==v.verifier.trim().toLowerCase()
      && ['PASS','PASS+NOTES'].includes(v.status) && v.base===r.base && v.head===r.head
      && typeof r.baseBranch==='string' && r.baseBranch.trim() && v.baseBranch===r.baseBranch
      && sha(r.patchId) && v.patchId===r.patchId
      && v.userSurface===true && typeof v.evidence==='string' && v.evidence.trim())){
      return {prefix:out.prefix.slice(0,i),blockedAt:r.pr,reason:'independent surface evidence missing, stale or authored by implementer',liveRecheckRequired:true};
    }
  }
  return out;
}
export function diagnose(text){
  const lines=String(text).replace(/\x1b\[[0-9;]*m/g,'').split(/\r?\n/);
  const i=lines.findIndex(l=>/##\[error\]|\berror\b|\bfailed\b|\bfail\b|AssertionError|Traceback|^not ok|✖|❌|^E\s+|exception\b/i.test(l));
  const sample=lines.slice(Math.max(0,i-2),i<0?8:i+6);
  return {line:i<0?null:i+1,excerpt:protect(sample.join('\n')).slice(0,2000),trusted:false};
}
export function ciRepo(repo,n){
  assert(/^[\w.-]+\/[\w.-]+$/.test(repo) && !repo.startsWith('-') && /^[1-9]\d*$/.test(n),'owner/repo and numeric PR required');
  const gh=(args,codes)=>run('gh',args,codes).stdout;
  const head=()=>JSON.parse(gh(['pr','view',n,'--repo',repo,'--json','headRefOid'])).headRefOid;
  const before=head();assert(sha(before));
  const checks=JSON.parse(gh(['pr','checks',n,'--repo',repo,'--json','name,bucket,state,workflow,link'],[0,1,8]));
  assert(Array.isArray(checks),'No check set');
  const failed=checks.filter(x=>['fail','cancel'].includes(x.bucket));
  const result={head:before,checks,failed:failed.length,
    state:failed.length?'failure':checks.some(c=>c.bucket==='pending')?'pending':
      (checks.some(c=>c.bucket==='pass')&&checks.every(c=>['pass','skipping'].includes(c.bucket)))?'passed':'unknown'};
  for(const job of failed){
    if(!job.link)continue;
    const url=new URL(job.link);
    if(url.origin!=='https://github.com'||!url.pathname.toLowerCase().startsWith('/'+repo.toLowerCase()+'/actions/runs/'))continue;
    const m=url.pathname.match(/\/actions\/runs\/(\d+)(?:\/job\/(\d+))?\/?$/);
    if(!m)continue;
    const info=JSON.parse(gh(['run','view',m[1],'-R',repo,'--json','headSha']));
    if(info.headSha!==before){result.logStatus='different run head';continue}
    result.failure=diagnose(gh(['run','view',m[1],'-R',repo,'--log-failed',...(m[2]?['--job',m[2]]:[])]));
    break;
  }
  assert.equal(head(),before,'Head moved while reading. Re-query.');
  return result;
}
export function conflicts(){
  const unresolved=new Map();
  for(const record of git('ls-files','-u','-z').split('\0').filter(Boolean)){
    const tab=record.indexOf('\t'), file=record.slice(tab+1);
    const [mode,oid,stage]=record.slice(0,tab).split(' ');
    if(!unresolved.has(file))unresolved.set(file,{file,stages:{}});
    unresolved.get(file).stages[stage]={mode,oid};
  }
  return [...unresolved.values()];
}
export function verify(paths=[]){
  const pending=conflicts();
  const diff=run('git',['diff','--check'],[0,1,2,128]);
  const index=run('git',['diff','--cached','--check'],[0,1,2,128]);
  const changes=git('diff','--name-only','-z','HEAD').split('\0').filter(Boolean);
  const markers=[];
  for(const f of new Set([...changes,...paths])){
    const abs=path.resolve(f);
    assert(abs.startsWith(path.resolve('.')+path.sep),'Outside repository');
    const st=fs.lstatSync(abs,{throwIfNoEntry:false});
    if(!st||!st.isFile())continue;
    const body=fs.readFileSync(abs);
    if(!body.includes(0) && /^(?:<{7,}(?: |$)|={7,}$|>{7,}(?: |$)|\|{7,}(?: |$))/m.test(body.toString()))markers.push(f);
  }
  return {pending,markers,ok:pending.length===0&&markers.length===0&&diff.status===0&&index.status===0,
    errors:[diff,index].filter(x=>x.status).map(x=>protect(x.stdout+x.stderr).slice(0,1200))};
}
function ciCheck(args){
  assert(args.length && args[0]!=='--','Pass the trusted executable followed by arguments');
  const r=run(args[0],args.slice(1),Array.from({length:256},(_,i)=>i),600000);
  return {exit:r.status,passed:r.status===0,...(r.status?{diagnostic:diagnose(r.stdout+'\n'+r.stderr)}:{})};
}
function main([cmd,...args]){
  if(cmd==='gate')return strictGate(read(args[0]));
  if(cmd==='logs')return diagnose(fs.readFileSync(args[0],'utf8'));
  if(cmd==='ci')return ciRepo(...args);
  if(cmd==='check')return ciCheck(args);
  if(cmd==='conflicts'||cmd==='verify'){
    assert(!git('rev-parse','--show-prefix').trim(),'Invoke from Git root');
    return cmd==='conflicts'?{unresolved:conflicts()}:verify(args);
  }
  throw Error('delivery.mjs gate <stack.json> | conflicts | verify [paths] | logs FILE | check EXE [args] | ci OWNER/REPO PR');
}
if(import.meta.main){
  try{
    const out=main(process.argv.slice(2));
    console.log(JSON.stringify(out,null,2));
    if(out.ok===false||out.reason||out.passed===false||out.state==='failure')process.exitCode=1;
    else if(out.state && out.state!=='passed')process.exitCode=3;
  }catch(e){console.error(protect(e.message));process.exitCode=2}
}

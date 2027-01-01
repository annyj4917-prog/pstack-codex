import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const defs=JSON.parse(fs.readFileSync(new URL('../models.json',import.meta.url),'utf8'));
export const roles=defs.roles.map(x=>x.role);
const panels=new Set(defs.roles.filter(x=>x.models==='panel').map(x=>x.role));
const home=process.env.CODEX_HOME||path.join(os.homedir(),'.codex');
export const file=path.resolve(home,'pstack-codex-roles.json');
const efforts=new Set(['session','low','medium','high','xhigh','max','ultra','persistent']);
export function defaults(){
  return {version:1,hook:true,roles:Object.fromEntries(roles.map(k=>[k,[{model:'inherit-parent',effort:'session'}]]))};
}
export function validate(data) {
  assert(data && data.version===1 && typeof data.hook==='boolean' && data.roles && !Array.isArray(data.roles),'Invalid role file');
  assert.deepEqual(Object.keys(data).sort(),['hook','roles','version']);
  assert.deepEqual(Object.keys(data.roles).sort(),[...roles].sort());
  for(const [role,entries] of Object.entries(data.roles)){
    assert(Array.isArray(entries) && entries.length>=1 && entries.length<9 && (panels.has(role)||entries.length===1),'Invalid role cardinality: '+role);
    for(const r of entries) {
      assert.deepEqual(Object.keys(r).sort(),['effort','model']);
      assert(typeof r.model==='string' && /^[a-z0-9][a-z0-9._-]{0,79}$/.test(r.model) && efforts.has(r.effort),'Invalid model or effort');
    }
  }
  return data;
}
export function load() {
  if(!fs.existsSync(file))return defaults();
  const st=fs.lstatSync(file);
  assert(st.isFile() && !st.isSymbolicLink() && st.size<=32768,'Invalid configuration path');
  return validate(JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')));
}
export function plan(config,role,available,explicit=false) {
  assert(roles.includes(role),'Unknown role');
  return validate(config).roles[role].map(({model,effort})=>{
    const found=available.find(m=>m.id===model);
    if(!explicit || !found || model==='inherit-parent')return {inherit:true,reason:!explicit?'host or request requires inheritance':model==='inherit-parent'?'default':'model unavailable'};
    const result={model};
    if(effort!=='session' && found.efforts?.includes(effort))result.reasoning_effort=effort;
    return result;
  });
}

function save(d,create){
  validate(d);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const content=JSON.stringify(d,null,2)+'\n';
  if(create)fs.writeFileSync(file,content,{flag:'wx',mode:0o600});
  else {
    const tmp=file+'.'+process.pid+'.tmp';
    fs.writeFileSync(tmp,content,{flag:'wx',mode:0o600});
    fs.renameSync(tmp,file);
  }
  return {file,roles:d.roles,hook:d.hook};
}
if(import.meta.main){
 try{
  const [cmd,role,...params]=process.argv.slice(2);
  const d=load();
  let answer;
  if(cmd==='show')answer={file,...d};
  else if(cmd==='init')answer=save(d,true);
  else if(cmd==='set' && roles.includes(role) && params.length){
    d.roles[role]=params.map(s=>{
      const [model,effort='session',...rest]=s.split('@');assert(!rest.length,'Invalid entry');
      return {model,effort};
    });
    answer=save(d,!fs.existsSync(file));
  } else if(cmd==='hook' && ['on','off'].includes(role)) {
    d.hook=role==='on';answer=save(d,!fs.existsSync(file));
  } else if(cmd==='plan' && params.length) {
    const catalog=JSON.parse(fs.readFileSync(params[0],'utf8').replace(/^\uFEFF/,''));
    answer=plan(d,role,catalog,params[1]==='--explicit');
  } else throw Error('roles.mjs show | init | hook on|off | set ROLE MODEL[@EFFORT] ... | plan ROLE catalog.json [--explicit]');
  console.log(JSON.stringify(answer,null,2));
 }catch(e){console.error(e.message);process.exitCode=2}
}

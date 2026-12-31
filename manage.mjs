// Installs only the pstack skill. Rollback parks unchanged files outside skills/.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = path.join(here,'pstack');
export const fingerprint = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
export function inventory(dir) {
  const records = {};
  function visit(folder, prefix) {
    const stat=fs.lstatSync(folder);
    assert(stat.isDirectory() && !stat.isSymbolicLink(),'拒绝目录链接 '+folder);
    for (const name of fs.readdirSync(folder).sort()) {
      const child=path.join(folder,name);
      const s=fs.lstatSync(child);
      if (s.isDirectory()) visit(child, prefix+name+'/');
      else {
        assert(s.isFile() && !s.isSymbolicLink(),'拒绝非常规文件 '+child);
        records[prefix+name]=fingerprint(child);
      }
    }
  }
  visit(dir,'');
  return records;
}

export function manage(action, home=process.env.CODEX_HOME || path.join(os.homedir(),'.codex')) {
  const manifest=JSON.parse(fs.readFileSync(path.join(here,'manifest.json'),'utf8'));
  const check = dir => assert.deepEqual(inventory(dir),manifest.files,'目录与发行清单不同，保留原文件 '+dir);
  const skills=path.resolve(home,'skills');
  const target=path.join(skills,'pstack');
  if (action==='verify') {
    check(source);
    const pin=JSON.parse(fs.readFileSync(path.join(here,'upstream','pinned.json'),'utf8'));
    assert.equal(fingerprint(path.join(here,'upstream',pin.archive)),pin.sha256);
    return {result:'verified-bundle',version:manifest.version,files:Object.keys(manifest.files).length};
  }
  assert(['install','check','rollback'].includes(action),'node manage.mjs verify | install | check | rollback');
  if (action==='install') {
    check(source);
    fs.mkdirSync(skills,{recursive:true});
  }
  assert(!fs.lstatSync(skills).isSymbolicLink(),'技能根目录是链接，请检查实际位置');
  if (action==='install' && !fs.lstatSync(target,{throwIfNoEntry:false})) {
    const stage=fs.mkdtempSync(path.join(path.resolve(home),'.pstack-stage-'));
    const tmp=path.join(stage,'pstack');
    fs.cpSync(source,tmp,{recursive:true,errorOnExist:true,force:false});
    check(tmp);
    fs.renameSync(tmp,target);
    fs.rmdirSync(stage);
    check(target);
    return {result:'installed',target};
  }
  check(target);
  if (action==='rollback') {
    const backup=fs.mkdtempSync(path.join(path.resolve(home),'pstack-backup-'));
    const saved=path.join(backup,'pstack');
    fs.renameSync(target,saved);
    check(saved);
    return {result:'parked',saved};
  }
  return {result:'verified-install',target,files:Object.keys(manifest.files).length};
}
if(import.meta.main) {
  try { console.log(JSON.stringify(manage(process.argv[2]),null,2)); }
  catch (err) {console.error(err.message);process.exitCode=1;}
}

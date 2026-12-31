// Local tools, with no network calls. Run with Node 22.18+.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';

const defaultVault = process.env.PSTACK_MEMORY || null;
const root = fileURLToPath(new URL('../', import.meta.url));
function requireThat(ok, message) { if (!ok) throw Error(message); }

function inside(base, file) {
  const rel = path.relative(base, file);
  return Boolean(rel && rel !== '..' && !rel.startsWith('..'+path.sep) && !path.isAbsolute(rel));
}

export function lookup(query, vault = defaultVault) {
  requireThat(query?.trim(), '需要非空主题');
  requireThat(typeof vault==='string' && vault.trim(), '请通过 --root 或 PSTACK_MEMORY 指定索引根目录');
  const base = fs.realpathSync(vault);
  const index = fs.realpathSync(path.join(base,'对话索引.md'));
  requireThat(inside(base,index), '索引越界');
  const hits = [];
  for (const line of fs.readFileSync(index, 'utf8').split(/\r?\n/)) {
    const m = line.match(/(\d{4}-\d\d-\d\d).*?\[\[([^|\]#]+)\|([^\]]+)\]\]/);
    if (!m || !m[3].toLowerCase().includes(query.trim().toLowerCase())) continue;
    const ref = m[2].replaceAll('\\','/').replace(/\.md$/i,'');
    if (!/^对话\/[\p{L}\p{N}_ /-]+$/u.test(ref)) continue;
    const file = path.resolve(base, ref+'.md');
    if (!inside(base,file) || !fs.existsSync(file)) continue;
    const real = fs.realpathSync(file);
    if (!inside(base,real) || !fs.statSync(real).isFile()) continue;
    hits.push({date:m[1],title:m[3],file:path.relative(base,real)});
  }
  return hits.sort((a,b)=>b.date.localeCompare(a.date)).slice(0,12);
}

export function record(file, ...parts) {
  requireThat(parts.length===4 && parts.every(v=>v.trim() && v.length<=1000), '需要改动、证据、结果、下一步，每项不超过 1000 字');
  const base = fs.realpathSync('.');
  requireThat(file.endsWith('.jsonl') && inside(base,path.resolve(file)), '日志限当前工作区内的 .jsonl 文件');
  const dir = fs.realpathSync(path.dirname(file));
  const dest = path.join(dir,path.basename(file));
  requireThat(inside(base,dest), '日志目录越界');
  const [change,evidence,result,next] = parts;
  const row = {format:'pstack-v1',time:new Date().toISOString(),change,evidence,result,next};
  let flags = 'wx';
  if (fs.existsSync(dest)) {
    const st = fs.lstatSync(dest);
    requireThat(st.isFile() && st.nlink===1 && !st.isSymbolicLink(), '仅允许独立普通文件');
    const data = fs.readFileSync(dest,'utf8');
    requireThat(data.endsWith('\n') && data.trim().split('\n').every(l=>JSON.parse(l).format==='pstack-v1'), '拒绝改动非 pstack 日志');
    flags = 'a';
  }
  fs.writeFileSync(dest,JSON.stringify(row)+'\n',{flag:flags, mode:0o600});
  return {written:file,time:row.time};
}

function describe(values) {
  const sorted = [...values].sort((a,b)=>a-b), n = sorted.length;
  const median = (sorted[Math.floor((n-1)/2)] + sorted[Math.floor(n/2)]) / 2;
  requireThat(Number.isFinite(median),'样本超出计算范围');
  return {min:sorted[0],median,max:sorted[n-1]};
}

export function bench(rows) {
  requireThat(Array.isArray(rows) && rows.length>=3,'至少 3 对观测值');
  for (const r of rows) {
    requireThat([r.before,r.after].every(x=>Number.isFinite(x) && x>=0),'观测值应为非负有限数');
    requireThat(Number.isSafeInteger(r.beforeCount) && r.beforeCount>0 && r.beforeCount===r.afterCount
      && r.beforeCount===rows[0].beforeCount, '有效工作量缺失、不等或为零');
    requireThat(r.beforeErrors===0 && r.afterErrors===0,'有错误或缺失错误计数');
  }
  const before=describe(rows.map(r=>r.before)), after=describe(rows.map(r=>r.after));
  const delta=after.median-before.median;
  const percent=before.median===0 ? null : delta/before.median*100;
  requireThat(percent===null || Number.isFinite(percent),'相对差值超出计算范围');
  return {pairs:rows.length,workPerRun:rows[0].beforeCount,before,after,delta,percent,
    pairedDelta:describe(rows.map(r=>r.after-r.before)),note:'差值为后减前，仅描述样本，不判断显著性。'};
}

// No implicit defaults for unknown review status or missing observations.
export function gate(rows) {
  requireThat(Array.isArray(rows) && rows.length,'需要按依赖从底向上排列的 PR');
  const prefix=[], seen=new Set();
  for (const r of rows) {
    const fail = reason => ({prefix,blockedAt:r.pr??null,reason,liveRecheckRequired:true});
    if (!Number.isSafeInteger(r.pr) || r.pr<1 || seen.has(r.pr)) return fail('PR 编号重复或无效');
    seen.add(r.pr);
    if (prefix.length && rows[prefix.length-1].head!==r.base) return fail('依赖不连续');
    for (const key of ['base','head']) {
      if (typeof r[key]!=='string' || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(r[key]) ||
          r[key]!==r['tested'+key[0].toUpperCase()+key.slice(1)]) return fail(key+' 未验证或已变化');
    }
    if (r.base===r.head) return fail('无增量');
    for(const key of ['conflictFree','threadsResolved','ciPassed','approved','integrationPassed']) {
      if(r[key]!==true) return fail(key+' 未通过或未知');
    }
    prefix.push(r.pr);
  }
  return {prefix,blockedAt:null,liveRecheckRequired:true};
}

export function doctor() {
  const home = process.env.CODEX_HOME || path.join(os.homedir(),'.codex');
  const files=fs.readdirSync(path.join(root,'references')).filter(s=>s.endsWith('.md'));
  const seen = ['nature-reader','nature-ref-verifier','nature-statistics','nature-proposal-writer','academic-research-suite']
    .filter(s=>[path.join(home,'skills'),path.join(os.homedir(),'.agents','skills')].some(d=>fs.existsSync(path.join(d,s,'SKILL.md'))));
  return {node:process.version,platform:process.platform,skill:root,references:files.length,
    memoryIndexPresent:!!defaultVault && fs.existsSync(path.join(defaultVault,'对话索引.md')),
    localSkillFolders:seen,superpowersCachePresent:fs.existsSync(path.join(home,'plugins','cache','openai-curated-remote','superpowers')),
    tlaJarPresent:!!process.env.TLA2TOOLS && fs.existsSync(process.env.TLA2TOOLS),
    leanRootPresent:!!process.env.LEAN_SYSROOT && fs.existsSync(process.env.LEAN_SYSROOT),
    note:'只查本地文件。以当前会话实际展示的技能、工具和权限为准。'};
}

function main([op,...args]) {
  if (op==='doctor' && !args.length) return doctor();
  if (op==='recall' && (args.length===1 || (args.length===3 && args[1]==='--root'))) return lookup(args[0],args[2]);
  if (op==='log' && args.length===5) return record(...args);
  if (['bench','gate'].includes(op) && args.length===1) {
    const rows=JSON.parse(fs.readFileSync(args[0],'utf8').replace(/^\uFEFF/,''));
    return op==='gate' ? gate(rows) : bench(rows);
  }
  throw Error('doctor | recall TOPIC [--root DIR] | log FILE.jsonl CHANGE EVIDENCE RESULT NEXT | bench FILE.json | gate FILE.json');
}
if (import.meta.main) {
  try {
    const r=main(process.argv.slice(2));
    console.log(JSON.stringify(r,null,2));
    if (r.reason) process.exitCode=1;
  } catch(e) {console.error(e.message);process.exitCode=2}
}

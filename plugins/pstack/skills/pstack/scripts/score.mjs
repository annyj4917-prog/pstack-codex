// Descriptive report only. No agent launches, transcript search, edits, or promotion decisions.
import fs from 'node:fs';
import assert from 'node:assert/strict';

const arms=['full','domain','minimal'];
const fixed=['task','code','tests','model','settings','rubric'];
const uniqueList = a => Array.isArray(a) && a.every(s=>typeof s==='string' && s.trim()) && new Set(a).size===a.length;
export function summarize(rows) {
  assert(Array.isArray(rows) && rows.length===9,'每项任务需 3 组各 3 次，含失败及退出');
  const ids=new Set();
  const armFiles = new Map();
  for (const row of rows) {
    assert(arms.includes(row.arm),'未知分组');
    assert(typeof row.id==='string' && row.id.trim() && !ids.has(row.id),'运行编号重复或为空');
    ids.add(row.id);
    for (const k of fixed) assert(typeof row[k]==='string' && row[k].trim() && row[k]===rows[0][k],'条件不一致 '+k);
    for (const k of ['files','opened','injected']) assert(uniqueList(row[k]),'文件清单缺失或重复 '+k);
    const sorted=JSON.stringify([...row.files].sort());
    if (armFiles.has(row.arm)) assert.equal(armFiles.get(row.arm),sorted,'同组待测文件不一致');
    armFiles.set(row.arm,sorted);
    assert(['ok','failed','dropout'].includes(row.status),'缺少运行状态');
    assert(['clean','unknown','leak'].includes(row.trace),'缺少审计状态');
    assert(Number.isFinite(row.score) && row.score>=0 && row.score<=100,'分数必须在 0 到 100 之间，退出按预注册规则计分');
    assert(Number.isSafeInteger(row.total) && row.total>0 && row.total===rows[0].total &&
      Number.isInteger(row.passed) && row.passed>=0 && row.passed<=row.total,'探针数不一致或无效');
  }
  const stats=arms.map(arm=>{
    const group=rows.filter(r=>r.arm===arm);
    assert.equal(group.length,3,'每组必须有三次运行');
    const scores=group.map(r=>r.score).sort((a,b)=>a-b);
    const audited=group.every(r=>r.trace==='clean');
    return {arm,scores,median:scores[1],spread:scores[2]-scores[0],
      probesPassed:group.reduce((n,r)=>n+r.passed,0),probesTotal:group[0].total*3,
      unsuccessful:group.filter(r=>r.status!=='ok').map(r=>r.id),
      auditIssues:group.filter(r=>r.trace!=='clean').map(r=>[r.id,r.trace]),
      neverOpened:audited ? group[0].files.filter(f=>!group.some(r=>r.opened.includes(f))) : null,
      injectionOnly:group.map(r=>[r.id,r.injected.filter(f=>!r.opened.includes(f))])};
  });
  return {task:rows[0].task,assigned:rows.length,stats,
    note:'按全部分配样本汇总。未打开为 null 表示轨迹证据不完整。脚本不证明盲法或独立性，不决定删减。'};
}

if (import.meta.main) {
  try {
    const text=fs.readFileSync(process.argv[2],'utf8').replace(/^\uFEFF/,'');
    console.log(JSON.stringify(summarize(JSON.parse(text)),null,2));
  } catch (e) {console.error(e.message);process.exitCode=2;}
}

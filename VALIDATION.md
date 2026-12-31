# pstack · Codex 1.0.0（原始本地版） 验证记录

验证平台为 Windows，Node.js 24.18.0，Codex CLI 0.178.0。安装目标是用户级技能，不更改项目配置。

以下是公开前的 1.0.0 基线。公开版 1.0.1 更改了记忆配置和发行文档。公开版复测见 [上游对齐审核](ALIGNMENT.md)。

## 实际执行结果

| 项目 | 结果 | 范围 |
|---|---|---|
| 上游文件 | 643 / 643 | 按 Git blob 逐个核对归档字节，另存 SHA-256。首次导出发现换行不同，禁用自动换行后重新导出并全量通过 |
| Codex 格式 | 通过 | skill-creator 的 quick_validate.py 在发行目录与安装目录均通过，UI 元数据可解析 |
| 发现 | 通过 | 本机 Codex app-server 的 skills/list 强制刷新，返回一项 pstack，scope 为 user，enabled 为 true |
| 安装一致性 | 128 / 128 | 本机技能与 manifest.json 逐文件比对。另在临时目录测试重复安装、回滚、拒绝覆盖及其他技能保留 |
| 原生自动化测试 | 15 / 15 | 引用可达性、上游映射、记忆索引、日志、统计计算、PR 栈、分组评测、安装和回滚 |
| 状态图离线测试 | 70 / 70 | 在适配引擎副本上运行上游 chart、lean-deps、lean-steps 三组测试，使用固定输入，不涉及实时工具链 |
| 实际脚本入口 | 通过 | doctor、模拟索引 recall、log、三对观测 bench、第二项阻塞的 gate、含 9 条模拟记录的 score 均从安装目录调用 |

## 两个独立试用样例

- 工程任务给定不同店铺订单号可相同且同店可能重试的输入。原实现全局去重，跨店数据丢失。独立执行者改为每店去重，复跑四个测试通过，样例两店分别为 11 和 2。主线程再次运行相同测试并查看修改。
- 科研任务给定虚构的八条复查记录，要求只读核实。独立执行者指出实际六名受试者，每组两人达标、三人入组，组间差为零。主线程另用 Python 复算，确认输入目录仍只有两份原始材料。

以上验证技能可用于这两个场景。这两次试用没有做分组盲评，不据此推断相对其他框架的增益。评测汇总脚本的样例是模拟数据，未用来评价效果。

## 重跑

在独立的临时目录执行，测试会留下以 pstack-check- 开头的临时夹，内有仿真安装和合成数据。将下方路径改成发行包实际位置。

```powershell
$pkg = (Resolve-Path '.\pstack-codex').Path
$run = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))
Push-Location $run.FullName
try {
    node --test --test-isolation=none "$pkg\tests\native.test.mjs"
    Copy-Item -LiteralPath "$pkg\pstack\scripts\statechart" -Destination engine -Recurse
    Expand-Archive -LiteralPath "$pkg\upstream\pstack-6806285baa69.zip" -DestinationPath upstream
    Copy-Item -LiteralPath 'upstream\skills\statechart\scripts\test' -Destination 'engine\test' -Recurse
    node --test --test-isolation=none engine/test/chart.test.ts engine/test/lean-deps.test.ts engine/test/lean-steps.test.ts
} finally {
    Pop-Location
}
```

## 未验证范围

无真实远程 PR 写入、自动发布、跨厂商模型分工、消息外发、后台调度、真实论文投稿或实际 TLC / Lean 编译证明。实机只确认 Obsidian 索引存在，检索测试使用隔离样本。没有读取个人归档正文进行评测。

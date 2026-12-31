# pstack · Codex 1.0.1

Independent Chinese-language port of [pstack](https://github.com/cursor/plugins/tree/6806285baa693aa11896f68bdb1b9d12d54ff779/pstack) for Codex. This project is unaffiliated with Cursor. See [differences and limits](ALIGNMENT.md).

## 快速安装

使用 Node.js 24.18 或更高的 24.x 版本。下载发布包并解压，或者运行以下命令。已有改动的同名技能会被保留。

```sh
git clone https://github.com/annyj4917-prog/pstack-codex.git
cd pstack-codex
node manage.mjs verify
node manage.mjs install
node manage.mjs check
```

在 Codex 中输入 `$pstack` 加中文任务即可。需要明确方法时，在任务前加模式名。只安装一个用户级技能，细节按需读取。原版的斜线命令在这里作为模式名使用，不会注册一批新命令。

## 从这几句开始

| 想做什么 | 直接复制到 Codex |
|---|---|
| 看可用能力 | `$pstack setup 检查当前环境，说明哪些能力还没验证。不要改配置。` |
| 学习项目 | `$pstack teach 用一个请求解释数据怎么从界面进入数据库，标出源码位置。` |
| 排障 | `$pstack 修复导入时偶发的重复记录。先复现，再用原输入和一组邻近例子复测。` |
| 选方案 | `$pstack arena 请用两个独立子智能体比较两种缓存设计，用同一组数据实测，只给建议。` |
| 并行分工 | `$pstack swarm 请分派子智能体，按目录核查测试覆盖，汇总时列出没检查到的文件。` |
| 审查 | `$pstack interrogate 只读审查当前差异，给出能触发问题的最小输入和位置。` |
| 恢复进度 | `$pstack recall 找回我上次做数据清洗的关键决策，区分旧结论和已核实的现状。` |
| 科研复核 | `$pstack 用附件数据复算表 2，特别检查独立样本数和分母。只返回差异，不改原稿。` |
| 引用 | `$pstack citation-verification 检查这段综述中的每个引用能否支持所在句子，无法取得原文的单列。` |
| 自我改进 | `$pstack reflect 复盘本轮反复出错的地方，提出一项能验证的改进，先别修改技能。` |

如果只希望拿到建议，明确写“只读”或“只给计划”。想让它继续改，写清要修改的文件和期望行为。例如“只改解析器和测试，不动数据文件”。主入口可按描述被 Codex 选中。希望确定使用时请显式写 `$pstack`。普通问题不会被强制进入工程流程。

[上游对齐审核](ALIGNMENT.md) · [与 pstack-claude 对比](COMPARISON.md) · [逐项映射](audit/routes.tsv) · [全部模式](pstack/references/index.md) · [调度入口](pstack/SKILL.md) · [本机适配](pstack/references/local.md) · [工程原则](pstack/references/principles.md) · [验证记录](VALIDATION.md)

## 原版与本机版的关系

基于 [Lauren Tan 的 pstack 0.15.51](https://github.com/cursor/plugins/tree/6806285baa693aa11896f68bdb1b9d12d54ff779/pstack)，保留 [MIT 许可](pstack/LICENSE)。这是独立适配。原始 643 个文件保存在 [上游快照](upstream/pstack-6806285baa69.zip)，不进入安装目录。[版本](upstream/pinned.json)与[逐文件索引](upstream/inventory.tsv)用于核查和跟进更新。索引的 counterpart 是功能对应位置，snapshot 表示仅保存在归档中，原则的 # 后为检索词。对应关系不代表逐行移植或平台能力等同。

| 上游 | Codex 版 |
|---|---|
| poteto-mode 与其余 35 个功能技能 | 一个 $pstack 入口与 35 个同名模式。可用原版名字或自然语言 |
| 22 个主流程与 24 条原则 | 同名中文流程，原则集中查询。由当前请求决定是否需要开 PR、发布或清理 |
| poteto-agent、Comment Sicko | 映射为执行和只读审查角色。协作取决于当前会话授权和调度能力，不保证异构模型。串行自查会注明 |
| Cursor、Graphite、自动值守 | 用当前环境提供的工具。PR 状态按需读取，gate 离线核对快照，不能替代实时 CI。未启用自动合并或后台循环 |
| Benny 与机器人 | 现场分流、复现和回复草稿。没有配置接收 Slack 消息、Webhook 或外发 |
| statechart | 保留 TypeScript 与 Lean 引擎，移除工具链自动安装，按需提供本地依赖。只运行可信输入 |
| 个人扩展 | 10 条科研流程，按需衔接 Nature、Superpowers 与 Obsidian。无私人笔记、凭据或历史对话随包分发 |

`recall` 不预设私人目录。需要时用环境变量 PSTACK_MEMORY 或命令行 --root 指向含 对话索引.md 的目录。支持类似「2026-01-01 · [[对话/2026/example|数据清洗]]」的标题索引。`reflect` 与 `automate-me` 默认交建议或草案。安装不改 Obsidian、AGENTS.md、模型选项或其他技能。

## 本机检查、迁移与回滚

随包工具使用 Node.js，已在 24.18.0 验证，无需 npm install。下列 PowerShell 命令从解压后的 pstack-codex 目录运行。先确认来源可信，再运行安装工具。已安装时无需重复操作。

```powershell
node .\manage.mjs verify
node .\manage.mjs check
node .\pstack\scripts\pstack.mjs doctor
```

迁移到另一台电脑时运行 `node .\manage.mjs install`。目标是 CODEX_HOME 下的 skills 目录，未设时用用户目录下的 .codex/skills。相同版本重复执行只校验，发现同名但内容不同则保留原目录并停止。安装之后从下一轮使用。若会话仍显示旧列表可新建对话。

回滚本版用 `node .\manage.mjs rollback`。它仅将与本版清单一致的 pstack 移到技能发现范围外，并打印保存位置。若手动改过文件，先比较并保留改动，工具不会替你覆盖。恢复本版可再次 install。升级前保留旧发行包并用旧版的 rollback，再安装经过测试的新版。

## 可独立使用的工具

以技能目录为基准，以下命令均只处理本地文件。除 log 外不写用户数据。

| 命令 | 输入和边界 |
|---|---|
| `node scripts/pstack.mjs doctor` | 查看本地依赖线索，模型与权限以当前会话为准 |
| `node scripts/pstack.mjs recall "主题"` | 仅读索引，最多 12 条，按时间倒序 |
| `node scripts/pstack.mjs log work/task.jsonl "改动" "证据" "结果" "下一步"` | 在当前工作区已有目录写入专用日志，单一写入者 |
| `node scripts/pstack.mjs bench data.json` | [等工作量的成对观测](pstack/references/benchmark-checklist.md) |
| `node scripts/pstack.mjs gate prs.json` | [PR 栈的连续通过区间](pstack/references/shipping.md) |
| `node scripts/score.mjs runs.json` | [三组各三次试验的数据汇总](pstack/references/no-prose.md)，不自动生成试验数据 |

## 跟踪上游

附带 Python 3 标准库工具。运行 `python tools/compare.py` 比较内置快照和清单，传入另一版 pstack 目录或以其内容为根的 ZIP 可查看新增、删除、变化及对应本地模式。建议用禁用自动换行转换的 Git 归档，避免 Windows 换行噪声。返回 0 表示一致，1 表示有差异。比较工具只读，不会自动合并上游指令。

# 三方源码对照

核对基线为 [Cursor pstack 0.15.51](https://github.com/cursor/plugins/tree/6806285baa693aa11896f68bdb1b9d12d54ff779/pstack)、[Michael Denyer 的 pstack-claude 1.0.4](https://github.com/michael-denyer/pstack-claude/tree/eeeed4acaf1d6b6cf4680b48c3d1510f659b8a68) 和本项目 1.0.1。下表基于目录与实现阅读。没有安装、启用或执行第三方项目，不对运行速度和质量作排名。

| 项目 | Cursor 版 | pstack-claude | 本版 pstack-codex |
|---|---|---|---|
| 安装和调用 | Cursor 插件，poteto-mode 调度 | 有 [Codex 市场清单](https://github.com/michael-denyer/pstack-claude/blob/eeeed4acaf1d6b6cf4680b48c3d1510f659b8a68/.agents/plugins/marketplace.json) 与 [插件清单](https://github.com/michael-denyer/pstack-claude/blob/eeeed4acaf1d6b6cf4680b48c3d1510f659b8a68/plugins/pstack/.codex-plugin/plugin.json)，独立技能支持命名空间 | 用户目录内一个技能，直接输入 $pstack 加中文任务或模式名 |
| 启动机制 | Cursor 调度指令和专属角色 | [Codex SessionStart](https://github.com/michael-denyer/pstack-claude/blob/eeeed4acaf1d6b6cf4680b48c3d1510f659b8a68/plugins/pstack/hooks/codex-hooks.json) 声明 shell 与 Windows PowerShell 入口。技能共享，另有 [Codex 工具映射](https://github.com/michael-denyer/pstack-claude/blob/eeeed4acaf1d6b6cf4680b48c3d1510f659b8a68/plugins/pstack/skills/poteto-mode/references/codex-tools.md) | 没有会话启动脚本。按需读中文流程，是否可委派由实际环境决定 |
| 组织 | 60 个直接技能目录，22 个主流程 | 69 个直接技能目录，22 个主流程。原则文件单独保留，目录数不等于自动触发数 | 一个入口，35 个同名功能模式、22 个主流程、24 条合并原则、10 个科研扩展和手动 Benny 流程 |
| 工程交付 | watch-pr、独立验证、补丁复核 | 保留 [watch-pr](https://github.com/michael-denyer/pstack-claude/tree/eeeed4acaf1d6b6cf4680b48c3d1510f659b8a68/plugins/pstack/skills/poteto-mode/scripts/watch-pr)、[独立验证与远程提交保护](https://github.com/michael-denyer/pstack-claude/blob/eeeed4acaf1d6b6cf4680b48c3d1510f659b8a68/plugins/pstack/skills/poteto-mode/playbooks/shipping.md)，另有工作树审计、恢复脚本 | 有状态快照检查、测量复算与人工验收指南，远端监控与自动交付未移植 |
| 跟踪上游 | 源项目 | [上游锁定配置](https://github.com/michael-denyer/pstack-claude/blob/eeeed4acaf1d6b6cf4680b48c3d1510f659b8a68/tools/upstream.json) 中 pstack 使用 b87eb865，另有 [同步工具](https://github.com/michael-denyer/pstack-claude/blob/eeeed4acaf1d6b6cf4680b48c3d1510f659b8a68/tools/sync.mjs) 与 [差异登记](https://github.com/michael-denyer/pstack-claude/blob/eeeed4acaf1d6b6cf4680b48c3d1510f659b8a68/tools/forks.json) | 内嵌 6806285b 对应的原始目录快照，逐文件校验、清单和差异说明。人工选择更新 |
| 主要扩展 | Cursor 工程协作 | 多宿主支持，增加 CI、PR、合并冲突、Thermos 等工具 | Nature 与 Superpowers 按需衔接、科研流程、可选 Obsidian 标题检索、JSONL 记录和评测汇总 |

直接以目录做集合比较，双方的 22 个主流程文件名完全相同。第三方与当前 Cursor 快照同名技能目录有 59 个。第三方另有 babysit、deslop、fix-ci、fix-merge-conflicts、get-pr-comments、make-pr-easy-to-review、thermo-nuclear-code-quality-review、thermo-nuclear-review、thermos、what-did-i-get-done。当前 Cursor 快照独有 make-bot-ui。babysit 在 Cursor 也有对应主流程。两边固定的上游版本不同，不能从名称差异推断功能被刻意删除。

**选用建议。** 需要多端统一安装、专门的 GitHub 交付工具和持续跟踪上游时，优先评估 Michael Denyer 的实现。偏好中文单入口、本地复核与科研组合任务时可选本版。若在同一环境里比较，最好用独立配置目录，避免混淆同名入口和启动钩子的影响。

本项目没有合入第三方仓库源码。若后续扩展，优先考虑记录每个上游改写的动机与复查点，并把验证者、受测版本与实时合并条件分开检查。

# pstack-codex 2.0.0 验证记录

## 基线

| 对象 | 依据 | 结果 |
| --- | --- | --- |
| [Cursor pstack 0.15.51](https://github.com/cursor/plugins/tree/6806285baa693aa11896f68bdb1b9d12d54ff779/pstack) | 根目录下 skills/*/SKILL.md、poteto-mode/playbooks、agents | 60/60 个技能、22/22 份流程、2/2 个角色文件均有对应入口 |
| [Denyer 1.0.4](https://github.com/michael-denyer/pstack-claude/tree/eeeed4acaf1d6b6cf4680b48c3d1510f659b8a68/plugins/pstack) | 同名技能与角色说明 | 69/69 个技能、4/4 份角色说明。额外加入 make-bot-ui 与中文 pstack |
| [Cursor 原件](../upstream/pinned.json) | ZIP CRC、SHA-256、文件总数和字节数 | 643 个文件，6,598,249 字节 |
| [Denyer 引用的 Cursor 版本](../upstream/denyer-components.json) | 分别解析 b87eb865 与 6806285b 的 pstack 子树 | 两者均为 defc4895e1ba72b7192d051a9560ee9d0c6ad363 |
| Codex 插件 | CLI 0.178、隔离 CODEX_HOME、app-server 的 skills/list 与 hooks/list | 发现 71 个技能、1 个 SessionStart，首次安装等待宿主信任 |

上表统计入口覆盖。两个 Cursor 子树相同不代表移植后的文件逐字相同。Codex 版重新实现启动、设置、CI、冲突处理、同步与交付检查，采用 Denyer 的工作流、监控器及兼容资料，另保留 Cursor 的机器人界面、Benny 模板和状态图引擎。部分共享参考含原宿主命令，使用 [Codex 执行约定](../plugins/pstack/CODEX.md) 及运行入口。

## 已跑验证

- Node 24.18，7 项原生回归。SessionStart 无写入、禁用开关、无效配置拒绝注入、12 角色与面板选择、CI 命令退出码及常见凭据遮盖、交付快照校验、打包监控器从 pending 到成功、CLI 帮助。
- Python 3.12，6 项回归。PR 读取中换头、分页不全、可见状态与合并权限分离、临时 Git 三方合并、冲突时保留基线、映射边界。运行入口见 [README](../README.md)。
- Windows 上用 Bun 运行所选 15 份监控器测试，共 275 项、825 次断言通过。为测试副本适配 Windows 的临时目录、模拟 gh 的启动方式，未在发布代码中植入模拟命令。未覆盖上游所有包装器、回放和网络测试。发布的 Node 入口另用原生回归验证。
- 使用两个独立的本地试用仓库。失败构建由缺省数量产生 NaN，修复后保留显式零，原测试通过。真实 Git 三方冲突保留缺省标题与去空格行为，原测试和 7 个补充用例通过，只有目标文件暂存。两个案例都未改原测试或提交。
- 公开 API 只读检查 [cursor/plugins#1622](https://github.com/cursor/plugins/pull/1622)，确认关闭且已合并，受测 head 为 caf73b7568441e96cf6105285ee8dbfa9002d54f，validate 成功。未在真实 PR 执行远端写入。

## 不能据此推断的能力

- 首次信任需用户在支持的客户端完成。角色配置已通过选择和降级测试，没有实际发起跨模型计费任务。
- 本机没有已登录的 gh。完整监控器的 GitHub 交互通过测试替身验证。真实公开接口验证限于 Python 备用路径。没有验证私有仓库的持续授权、远程自动推送、取消队列或合并。
- 监控进程在运行期间生效。跨会话唤醒、Slack、外部服务、Benny 部署和定时任务需要单独接入。Benny 保留两套休眠模板。
- 状态图工具需本地 TLA2TOOLS 或 LEAN_SYSROOT，关闭上游自动安装。未对所有语言、宿主、仓库及模型做端到端等价性试验。身份真实性和用户实测证据需人工或宿主复核。

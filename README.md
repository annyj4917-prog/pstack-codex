# pstack-codex 2.0

一套可直接安装的 Codex 工程插件。可以从中文任务开始，也可以直接调用具体技能。包含 **71 个技能、22 份执行流程、4 份角色说明**，以及中文科研工作流。基于 [Lauren Tan 的 pstack](https://github.com/cursor/plugins/tree/6806285baa693aa11896f68bdb1b9d12d54ff779/pstack) 和 [Michael Denyer 的 pstack-claude](https://github.com/michael-denyer/pstack-claude/tree/eeeed4acaf1d6b6cf4680b48c3d1510f659b8a68) 开发，独立维护。

[下载 2.0.0](https://github.com/annyj4917-prog/pstack-codex/raw/main/dist/pstack-codex-2.0.0.zip) · [校验值](https://github.com/annyj4917-prog/pstack-codex/blob/main/dist/SHA256SUMS.txt) · [工程目录](plugins/pstack/skills/pstack/references/engineering.md) · [中文与科研入口](plugins/pstack/skills/pstack/references/index.md) · [验证范围](docs-v2/validation.md)

## 安装

使用支持 plugin 命令的 Codex、Node.js 24.18+ 和 Git。维护工具与公开 PR 的备用监控器使用 Python 3.10+。Windows 若存在脚本策略限制，可用 codex.cmd。

```sh
codex plugin marketplace add annyj4917-prog/pstack-codex
codex plugin add pstack@pstack-codex
```

离线安装可将 ZIP 解压到长期保存的目录，把首条命令的仓库名换成解压后含 .agents/plugins/marketplace.json 的 pstack-codex 绝对路径。不要只复制 skills 文件夹。

重新打开 Codex 会话，在技能列表选择 `$pstack:pstack`。在支持 `/hooks` 的 Codex 客户端查看并信任 [SessionStart 命令](plugins/pstack/hooks/codex-hooks.json) 及其 [代码](plugins/pstack/hooks/start.mjs)，之后新会话可自动加载路由。未信任时直接点名技能即可。关闭提示可设环境变量 PSTACK_HOOK=off，或用下方角色工具。卸载插件用 `codex plugin remove pstack@pstack-codex`，用户角色偏好单独保存。

### 可以直接这样说

- `$pstack:pstack 先帮我复现这个 bug，修好后跑原测试。`
- `$pstack:babysit 持续跟进 owner/repo 的 PR 42，修复 CI 到本地通过，只报告远端状态。`
- `$pstack:fix-merge-conflicts 解决进行中的合并冲突，保留双方行为，测试后只暂存相关文件。`
- `$pstack:setup-pstack 查看可选模型，给代码修复和交叉评审分别配置角色。`

## 六项能力

下表中的运行路径相对 [插件根](plugins/pstack)。在目标仓库工作时把脚本换成绝对路径。完整契约见 [CODEX.md](plugins/pstack/CODEX.md)。

| 能力 | 实现 | 边界 |
| --- | --- | --- |
| SessionStart | [启动脚本](plugins/pstack/hooks/start.mjs) 读取受校验的用户角色表并返回会话上下文 | 需客户端信任。启动不联网、不改项目 |
| 双上游同步 | [sync.py](tools/sync.py) 对 Cursor 和 Denyer 分别检查、预览、三方合并及更新候选来源记录 | 只写新目录。有冲突时保留旧提交 |
| PR 监控 | [watch.mjs](plugins/pstack/runtime/watch.mjs) 处理单 PR、依赖栈、排队栈、检查、线程和超时。[ship.mjs](plugins/pstack/runtime/ship.mjs) 检查排队状态 | 完整路径需已登录的 GitHub CLI。监控持续至终止事件、超时或进程结束 |
| CI 自动修复 | [fix-ci](plugins/pstack/skills/fix-ci/SKILL.md) 配合 [delivery.mjs](plugins/pstack/runtime/delivery.mjs) 识别失败、复现、改代码、重跑 | Codex 在活动任务中负责修改。默认最多三轮，推送需授权，轮询脚本本身不修改代码 |
| 合并冲突 | [fix-merge-conflicts](plugins/pstack/skills/fix-merge-conflicts/SKILL.md) 读取索引三个阶段、保留两侧行为并复核测试、暂存和残留标记 | 解决已开始的合并、变基或拣选。监控 PR 不会自动启动变基 |
| 多模型调度 | [setup-pstack](plugins/pstack/skills/setup-pstack/SKILL.md) 配置 12 个角色，支持 3 组多人面板、按角色选择模型和推理级别 | 默认继承。宿主允许并且用户明确指定时才传模型参数。派工由 Codex 执行 |

### PR 与 CI

```sh
node runtime/watch.mjs --owner OWNER --repo REPO --pr 42 --status-only
node runtime/watch.mjs --owner OWNER --repo REPO --pr 42 --interval 30 --timeout 1800
node runtime/watch.mjs --owner OWNER --repo REPO --pr 42 --stack --timeout 1800
node runtime/watch.mjs --owner OWNER --repo REPO --queued-stack --stack-prs 41,42 --timeout 1800
node runtime/ship.mjs inspect --repo OWNER/REPO --pr 42
node runtime/delivery.mjs ci OWNER/REPO 42
node runtime/delivery.mjs conflicts
node runtime/delivery.mjs verify
```

推送后可对单个 PR 传 --head 和完整 SHA，避免读到旧提交。监控器预编译并附带 Commander，使用 Node 即可运行。默认超时 1800 秒，--timeout 0 取消限时。--status-only 成功只说明状态已读取。取消队列必须另获授权。

缺少 gh 时可让 Codex 使用 GitHub 连接器，或对公开仓库运行 `python runtime/public_watch.py OWNER/REPO 42 --until-action --timeout 300`。备用脚本不使用凭据，复读 head 和 base，过滤过期状态。分页不全、没有检查或所有任务跳过都无法得到通过结论。可见 CI 通过不能证明审批、保护规则和讨论已满足。--once 单次读，--until-action 遇到可见失败返回 1，查询出错返回 2，轮询超时返回 3。关闭事件或单次读取返回 0，需看输出。

交付前按 [快照说明](plugins/pstack/skills/pstack/references/shipping.md) 和 [执行约定](plugins/pstack/CODEX.md) 运行 `node runtime/delivery.mjs gate stack.json`。仅核准有证据的连续区间，真实身份、证据和实时远程状态仍须复核。

### 模型与 Hook

```sh
node runtime/roles.mjs show
node runtime/roles.mjs init
node runtime/roles.mjs set bug-fix MODEL@high
node runtime/roles.mjs set "interrogate reviewers" MODEL_A@medium MODEL_B@high
node runtime/roles.mjs plan "interrogate reviewers" catalog.json --explicit
node runtime/roles.mjs hook off
```

先将 MODEL 等替换成当前宿主实际提供的模型 ID。catalog.json 采用数组格式，如 `[{"id":"model-a","efforts":["medium","high"]}]`。角色表保存在 CODEX_HOME 下的 pstack-codex-roles.json。init 不覆盖已有文件。只有获准指定模型时使用 --explicit。未提供覆盖、模型不可用或宿主有限制时继承会话。设置 `inherit-parent` 可恢复默认。不会更改全局 AGENTS.md。

## 维护与同步

以下命令在完整发行目录执行。先验证基线，使用 status 输出的完整 SHA 替换 FULL_SHA。对两个来源分别执行，处理完一个来源后再以确认过的候选为基础处理另一个。

```sh
python tools/verify.py
node --test tests-v2/runtime.test.mjs
python -B tests-v2/test_tools.py
python tools/sync.py status
python tools/sync.py plan denyer --target FULL_SHA
python tools/sync.py stage denyer --target FULL_SHA --out ../candidate
```

名称可换为 cursor。离线时附加 --repo 指向含新旧提交的可信 Git 仓库。查看 [同步规则](plugins/pstack/skills/pstack/references/sync.md) 和 sync-report.json，逐项复核未映射文件、授权约定、冲突和许可。不要直接运行未审查的新代码。候选变化应触发运行文件锁失配。若监控器源文件有变化，审查后重新构建。

```sh
npm install --prefix ../pstack-build --ignore-scripts --no-audit --no-fund esbuild@0.25.12 commander@14.0.0
node tools/build-watch.mjs ../pstack-build
```

完成审查和测试后，维护者可在候选目录运行 `python tools/verify.py --record` 并复查变动，再用 `python tools/verify.py` 核验。工具不会自行发布、信任 Hook 或升级安装。

## 兼容与许可

1.x 用户可保留原单技能入口，使用带命名空间的 2.x 入口即可避免重名。仓库根下的 pstack/、manage.mjs、旧版测试和 [旧版文档](https://github.com/annyj4917-prog/pstack-codex/blob/a38421034c5a3536ef0f989f409169602c37979b/README.md) 只适用于 1.x。2.x ZIP 仅含新插件和维护资料。

[MIT](LICENSE) · [上游贡献者与授权](third-party/NOTICE.md) · [Commander](plugins/pstack/LICENSE-commander) · [来源固定记录](upstream/sources.json)。未附带个人笔记、账户令牌或外部服务配置。

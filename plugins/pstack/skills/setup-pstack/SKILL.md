---
name: setup-pstack
description: Configure Codex SessionStart routing, model roles, reviewer panels and per-role reasoning budgets for pstack. Use for explicit setup or multi-model configuration.
---

# Codex 多模型与钩子

以插件根为基准调用 `node runtime/roles.mjs show`。未创建偏好表时默认继承。配置保存在 CODEX_HOME 下的 pstack-codex-roles.json，缺省用用户 .codex。不要写入全局 AGENTS.md。查看状态不要写配置，用户要求设置才执行 init、set 或 hook。旧 Markdown 表仅作迁移参考。

1. 用宿主的模型清单功能核实当前可选 ID 和推理级别。记录成临时 JSON 数组，每项形如 {"id":"实际模型名","efforts":["low","high"]}。将样例替换为实际值，绝不硬编码猜测。当前角色名以 show 输出为准。
2. `node runtime/roles.mjs init` 只在不存在时新建。例 `node runtime/roles.mjs set "bug-fix" MODEL@high` 或 `node runtime/roles.mjs set "interrogate reviewers" A@medium B@high`。单人角色只允许一个，面板支持 1 至 8 个席位。恢复继承用 inherit-parent。修改后回读。启停提示用 `node runtime/roles.mjs hook on` 或 off。钩子本身仍需宿主信任。
3. 每次派发前按任务选角色。功能和重构用 feature, refactoring，排障用 bug-fix，性能与迭代分别用 perf-issue 和 hillclimb，写作用 judgment and prose，困难决策用 strongest judgment，候选及交叉评审用 arena runners 和 arena cross-judge pool，分工用 swarm workers，审查用 interrogate reviewers、thermos reviewers 或 no-comments reviewer。
4. 调用 `node runtime/roles.mjs plan "角色" catalog.json`。仅在当前请求明确指定模型且宿主允许时加 --explicit。结果为派发参数。继承时省略覆盖，未提供该级别则使用宿主默认。只有实际发起并收到独立结果才计作独立审查。不能委派时使用串行反例检查，严格独立要求未满足必须明示。不得由模型配置文件自行授权启动任务。

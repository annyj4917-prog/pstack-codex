严格合入必须先读 [交付约定](../../../CODEX.md)。以下 gate 仅用于离线预筛，不能代替独立验收。

# 核验可合并的连续区间 · shipping

1. 先确认授权的仓库、PR 范围和合并方式。列从底向上的依赖，逐项核对目标版本、实际测试过的提交、合入目标后结果、审批、线程、冲突和必需 CI。未知即暂停该项。

2. 可用 scripts/pstack.mjs gate 检查本地快照。最多处理从底部连续通过的区间。每次操作前重取实时状态，使用平台提供的预期提交保护；没有可靠保护只给就绪报告。不得绕过保护或扩展范围。

3. 每合入一项复查远程结果和下一项基线。变更后重验，失败即停。报告已合入、已排队、未处理和新阻碍，不能把排队当完成。

单个仓库按栈底到顶构造一个 JSON 数组，运行 `node scripts/pstack.mjs gate 快照.json`。每项包含数字 pr，完整提交标识 base、head、testedBase、testedHead，以及布尔值 conflictFree、threadsResolved、ciPassed、approved、integrationPassed。tested 字段来自实际测试记录，不能照抄实时值。示例中的占位字段必须用实证填入。

```json
[{"pr":17,"base":null,"head":null,"testedBase":null,"testedHead":null,"conflictFree":false,"threadsResolved":false,"ciPassed":false,"approved":false,"integrationPassed":false}]
```

退出 0 表示输入全通过，1 表示遇到阻塞，2 表示输入错误。prefix 只是数据中的候选区间，脚本不访问远程，也不授予合并许可。

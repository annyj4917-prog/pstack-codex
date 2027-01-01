# 仓库指令审计 · no-prose

1. 先限定审计范围，逐个登记指令、技能、编辑器规则、架构和规范的路径与字节。按重复、可机械执行、需判断分类。评估前冻结代表任务、分值、压力探针、排除标准及删减阈值。

2. 对可执行规则先建测试、lint、类型或编译检查，验证错误会被拦截。保留同一代码与检查基础，再做 [eval](eval.md)。

3. 完整、仅领域、最小根指令各用三次全新隔离重复，固定任务、模型、设置和代码，唯一变量是文本。分开记录工具实际打开、上下文注入、未打开与污染。盲化分支、提交和备注后独立评分与自动探针并用。

4. 列字节、分数分布、压力结果、未读清单及额外文本的利弊。证据不足不删，仅按预先规则且在授权范围内精简。重复失败转自动检查。结论限本仓库与样本。

每项任务收齐后，用 `node scripts/score.mjs 数据.json` 汇总一份 9 项 JSON 数组。每项按下列结构填写，以下为单行格式示例，分值尺度 0 到 100。arm 可取 full、domain、minimal。status 可取 ok、failed、dropout。trace 可取 clean、unknown、leak，须由真实轨迹核实。缺失轨迹用 unknown，退出按事先约定计分。files 是本组待测文件，opened 只记证实打开的路径，injected 单列上下文注入。脚本不读取聊天。

```json
{"id":"r01","task":"任务标识","arm":"full","code":"代码版本","tests":"测试版本","model":"模型标识","settings":"参数标识","rubric":"标准版本","files":["AGENTS.md"],"opened":[],"injected":["AGENTS.md"],"trace":"unknown","status":"ok","score":75,"passed":3,"total":4}
```

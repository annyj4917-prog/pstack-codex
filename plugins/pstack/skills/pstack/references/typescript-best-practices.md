# TypeScript 边界 · typescript-best-practices

1. 从权威 schema 推导类型。把外部值当 unknown，在边界解析。用判别联合排除不可能状态，用不同标记区分易混 ID，在 switch 检查穷尽。

2. 优先缩窄和 satisfies，检查空值、索引缺失和泛型推断。不得为通过而放松项目配置或加入无依据的断言。按仓库命令跑类型检查、反例和运行时测试。

# 测量可信度 · benchmark-checklist

1. 固定工作量、版本、计时边界、单位、并发、缓存冷热和运行环境。先测试正常负载、轻载和故意失败的负载，核对产出数、错误数、重试和瓶颈。

2. 交替运行前后版本，多次采样，保留原始值。检查外部限流、排队、预热、离群和计时器精度。先定义什么差距有意义。

3. 可用 node scripts/pstack.mjs bench 数据.json 复算中位数、差值和样本范围。每行含 before、after、beforeCount、afterCount、beforeErrors、afterErrors，外层 JSON 数组，至少三对。脚本仅描述数据。说明方向与单位，不把差值当因果或统计显著。

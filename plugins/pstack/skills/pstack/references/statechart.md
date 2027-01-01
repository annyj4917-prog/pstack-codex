# 模型或证明图 · statechart

1. 仅对可信本地项目使用随包保留的 MIT 上游引擎。需要 Node 22.18 至 22.x 或 23.6 以上。检查本地依赖，未获授权不启动会下载工具的路径，不执行未知 view 模块。

2. TLA+ 需已配置 TLA2TOOLS 指向本地 jar 和 Java 11+。运行 node ../statechart/scripts/statechart.ts SPEC.tla --config SPEC.cfg --out 新目录。Lean 需将 LEAN_SYSROOT 指向含 lean 和 lake 的本地 Lean 4.34.1 根目录，运行 node ../statechart/scripts/statechart.ts FILE.lean THEOREM --out 新目录。Windows 上 Lean 支持需单独确认。两个入口的自动安装均已禁用。

3. 读取输出报告与 Mermaid。退出 0 表示本次检查通过，1 表示发现反例或证明缺口，2 表示工具错误。解释状态路径、引理依赖、假设和有限边界。工具缺失可根据已有记录画示意图，标明没有完成证明。

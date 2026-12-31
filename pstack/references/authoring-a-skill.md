# 编写 Codex 技能 · authoring-a-skill

1. 读取 skill-creator。先写典型触发、相邻不触发任务和一个边界反例，确认是否已有合适技能。

2. 保持入口短，专业细节按需读，可复验步骤放脚本。使用 SKILL.md 和适用的 agents/openai.yaml，路径相对技能目录。

3. 用随附 quick_validate.py 检查元数据，实际执行脚本和代表任务。需要比较行为时用 [eval](eval.md)。安装时校验目标冲突，保持旧版可恢复。

---
name: fix-merge-conflicts
description: Resolve active Git merge, cherry-pick or rebase conflicts with base, ours and theirs, preserve concurrent edits and verify the index. 合并冲突处理。
---

# 处理冲突

读取 [执行约定](../../CODEX.md)。只在用户授权范围内解决当前冲突，不自动启动新的 rebase 或合并。只要求检查时不写文件。

1. 在仓库根先看 git status --porcelain=v2、git diff --cached 和 `node runtime/delivery.mjs conflicts`。按路径记录 1 基线、2 当前、3 引入的对象、文件类型和已有暂存。rebase 时不要按“我的版本”猜测方向。没有冲突则报告，不伪造。
2. 用 git cat-file 按对象号读三侧。追踪两边的行为意图，先保留各自独立变化，再逐块改成满足两侧约束的结果。处理修改/删除、重命名、二进制、子模块、符号链接和锁文件时单独判断。锁文件优先用匹配的包管理器从合并后的依赖声明重新生成。意图冲突或可能丢失唯一数据时保留该路径未解决并说明依据。
3. 按项目约定进行编译、静态检查，测试两边功能和合并后的组合，检查残留标记。仅在授权解决且验证有把握时对本次路径逐个 git add -- 路径，删除项也只对确认的目标处理。不得整树暂存或重置。运行 `node runtime/delivery.mjs verify` 复核未合并条目、标记和暂存检查。其他路径已有问题单列。
4. 报告每个冲突的取舍、测试结果与是否仍在合并中。没有额外授权不执行提交、推送、继续或终止变基。

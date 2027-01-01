# 双上游同步

候选目录保留发布前的 runtime-lock.json，变更后校验应失败。检查 sync-report.json 中的全部 changes 和 unmapped，核对来自两路的重叠变更和许可。处理完冲突后再核准来源，重建并测试后用 python tools/verify.py --record 记录新基线，然后运行 python tools/verify.py 复查。旧归档保持可回溯。

在含 tools/sync.py 和 upstream/sources.json 的完整发行目录工作。缓存内的插件没有维护工具，不能原地改缓存。需要 Git 与 Python 3.10+。先执行 python tools/sync.py status，确认固定来源与当前远端。受限网络可传 --repo 指向已经获取提交的本地 Git 仓库。

对指定的 cursor 或 denyer 分别运行 python tools/sync.py plan denyer --target 完整提交；确认差异后运行 python tools/sync.py stage denyer --target 完整提交 --out 新目录。绝不执行上游脚本。使用独立候选目录、三方对比及 diff3，人工检查删除、二进制、冲突和映射重叠。任何冲突保持旧 pin，检查报告的每一项。发生 TypeScript 变更时按 README 重新构建监控器，并以新基线跑全量测试。通过后另行审核和发布，切勿自动更新用户安装。

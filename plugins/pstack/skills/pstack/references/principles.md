# 工程取舍速查

按当前决策挑选相关条目。用可验证结果处理原则之间的冲突。执行范围和授权以当前任务为准。

- **控制改动**（`laziness-protocol`） 先写下满足验收的最小变化，能删除一个多余步骤就不再加一层。
- **基础建模**（`foundational-thinking`） 写逻辑前确定输入形状、生命周期、所有者和允许并发的操作。
- **重看起点**（`redesign-from-first-principles`） 假如新要求从第一天就存在，设计会简化在哪里？比较迁移成本再选。
- **挑战前提**（`attack-the-premise`） 两次不同修复在同一检查失败，找出共享假设，用一次对照直接测它。
- **先做减法**（`subtract-before-you-add`） 添加机制前先确认原有分支是否仍有调用者，清理限授权范围。
- **降低阅读成本**（`minimize-reader-load`） 从入口追到答案，删无语义的跳转，缩小必须同时记住的可变状态。
- **面向最终状态**（`outcome-oriented-execution`） 多阶段迁移按目标契约组织，过渡层写明退场条件，保留各阶段可恢复性。
- **按体验取舍**（`experience-first`） 优先测用户看见的等待、失败恢复和完成率，再看内部便利。
- **比较替代方案**（`exhaust-the-design-space`） 无先例的难逆决策，用相同输入比较两到三个小原型。
- **留下工具**（`build-the-lever`） 重复变更或易错验证优先留一个别人能重跑的脚本。
- **表达领域约束**（`model-the-domain`） 分散布尔条件换成状态、转换表或单一权威数据结构。
- **守住边界**（`boundary-discipline`） 外部和跨信任域输入先解析验证，核心计算接收明确契约。
- **用类型表达约束**（`type-system-discipline`） 从权威结构派生类型，穷尽分支，避免靠断言吞掉非法状态。
- **安全重试**（`make-operations-idempotent`） 在成功、部分完成和重复请求三种起点测试，避免重复副作用。
- **迁完再收口**（`migrate-callers-then-delete-legacy-apis`） 检索动态与静态调用，验证迁移后再移除内部旧入口，遵守公开兼容期。
- **隔离共享写入**（`separate-before-serializing-shared-state`） 先为每个任务分开输出和缓存，确有共享不变量才串行写入。
- **验证实物**（`prove-it-works`） 在交付物上重演真实使用场景，编译通过不能代替行为证据。
- **定位最早偏差**（`fix-root-causes`） 沿数据流找第一次偏离预期的位置，用对照排除其他解释。
- **分步可验**（`sequence-verifiable-units`） 每一步结束都能检查新增行为，最后再测跨步骤组合。
- **测外部行为**（`test-behavior-not-implementation`） 让错误实现能被抓住，让等价重构不必改测试。
- **解释测量**（`explain-the-number`） 报告数字前查分母、有效工作、错误、瓶颈与波动，排除测错对象。
- **保护上下文**（`guard-the-context-window`） 大文件先查索引与相关片段，批量结果留路径和摘要。
- **主动推进**（`never-block-on-the-human`） 已授权可恢复的工作主动做，确有信息缺口才问，保留外部动作边界。
- **经验变检查**（`encode-lessons-in-structure`） 同一提示第二次出现时优先考虑类型、测试或脚本，验证能拦住旧错。

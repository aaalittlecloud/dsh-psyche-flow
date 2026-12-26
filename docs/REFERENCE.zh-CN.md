# 参考说明

宿主适配位于 `index.js`，状态转换与关系模型位于 `lib/`。这些模块对相同状态、时间、配置和事件给出相同结果。

如果你是第一次使用，先看主页的[功能地图](https://aaalittlecloud.github.io/dsh-psyche-flow/)，再按需阅读本页的内核、注入、记忆和宿主章节。模型可以调用只读工具 `psyche_help` 获取同样的使用路径。

## 与 OpenClaw 的内核对齐

DSH 现在复用 OpenClaw 同源的 `Core + Bridge`。每次推进只调用一次 `advance()`，由桥接层统一处理评价、情绪增量、关系事件、睡眠状态、日程活动、allostatic load、PRC/zeitgeber 和显示层睡眠修正。渲染层只读取这一轮快照，不再自行重新计算科学情绪。

科学情绪使用八个独立强度键：`joy`、`trust`、`fear`、`surprise`、`sadness`、`disgust`、`anger`、`anticipation`。它们不要求总和为 1，也不使用旧版 `calm`/`contempt` 作为内核维度。旧字段不再存在，所有输入直接使用 canonical 结构。

会话状态的科学内核使用以下字段：

- `core` 保存 Core 的 logits、双过程睡眠压力 `S`、friction 和时间锚点。
- `bridge` 保存关系、support buffer、allostatic load、PRC phase、重复报告衰减和 cue ledger。
- `lastOutput` 是面板和注入共用的冻结 transition snapshot，包含 `intensities`、`sleepiness`、`friction` 和关系表达结果。

升级时不会迁移旧情绪分布或旧事件字段。请导出数据后重新初始化会话。随机事件直接使用 `emotionDelta`。

核心人格现在接受 OpenClaw 随附人格表中的全部 ID，包括文学人物和 AI 角色预设，也接受完整的自定义 Big Five 向量。配置清洗遇到未知 ID 时会回退到 `moderate`。默认日程包含工作日睡眠和三餐时间窗，默认随机事件是采用 OpenClaw 参数的 `good-sleep`、`nightmare` 和 `small-joy`。
基础人格只提供 Big Five 数值方向预设。角色人格 ID 另有可选的表现层角色提示，只有打开 `characterPromptEnabled` 且选中角色 ID 时才会注入。打开角色提示会同步打开人格注入，并在输入框为空时回填当前角色提示。关闭人格注入也会关闭角色提示。这些提示是受边界约束的表达参考，不是身份声明、心理测量、事实来源或长段角色台词，也不能替代任务、事实、安全、隐私、工具或睡眠规则。基础人格和自定义向量不会获得角色提示。

## 与 OpenClaw 仍然不同的部分

这些差异来自宿主能力，不改变科学内核。

- DSH 通过 Cordis 插件、HTTP 路由和设置面板接入。OpenClaw 通过原生 plugin API、hooks、commands 和 CLI 接入。
- DSH 保留本地碎片记忆、情节记忆和聊天检索，同时注册与 OpenClaw 对齐的六个模型工具 `psyche_schedule`、`psyche_event`、`psyche_config`、`psyche_report`、`psyche_state_reset`、`psyche_help`。OpenClaw 的同名工具由原生工具注册器提供。
- DSH 与 OpenClaw 现在使用完全相同且严格的日程字段。每条日程必须使用 `sleep`、`rest`、`work`、`exercise`、`meal`、`social`、`light`、`screen` 之一作为唯一的 canonical `kind`，可选 `intensity`。两边都会拒绝已移除的 DSH `type` 字段、旧别名、按标题推断和按 sleepiness rate 推断。时间推进会生成 OpenClaw 风格的历史 rate intervals，并在 cue onset 触发 PRC。
- 当 `sleepChatGuard` 在 `kind=sleep` 时段开启，DSH 会把完整提示词上下文替换成一句包含当前日程 `end` 时间的规则，明确写出本地计划醒来时间。它只延后普通聊天，其他请求正常处理，需要时可以安排醒后回复，受保护的请求不会保留日程、情绪或记忆块。
- DSH 已迁入 `traceEnabled`、确定性 trace replay、host signals、sender provenance、voice/sticker/media output rates、per-session core 与安全宿主覆盖（时区、年龄、语音/表情能力）、age modulation、initial sleepiness 和 assistant run 去重。会话覆盖会在状态推进、日程计算和模态提示中使用，不能改变全局管理员开关。
- DSH 的白名单仍由插件面板管理。`trustHostSender` 只在宿主标记 `external_user` 且提供 sender id 时生效，不能替代宿主本身的身份校验。
- `/psyche` 指令支持 `status`、`mood`、`verbose`、`schedule`、`diagnostics`、`trace`、`replay`、`reset core`、`mood reset`、`off`、`on` 和 `auto`。
- DSH 现在有合并写入的异步状态存储层，带按会话锁、有界缓存和 flush。同步提示词 provider 先更新热缓存，再在后台排队写盘。
- 宿主提供 `llm/request` 时，DSH 会在常见的 system/developer 请求结构中附加冻结的本轮快照。普通 DSH 路径仍然使用 `systemPrompt.context`。
- 对外 trace 读取会用每会话 HMAC 别名脱敏关系和 cue ID，同时保持可 replay。按会话 diagnostics 会提供 request、signal、stress 和 injection 计数，不新增消息正文。
- 私有快照会附带一段简短工具指南。`psyche_help` 可以按需返回完整用法、最小示例和边界，因为 DSH 不会自动把 `SKILL.md` 加入模型上下文。

## 提示词注入

只有白名单会话收到有界状态块，内容包括人格、情绪、睡眠压力、日程、关系提示和召回记忆。动态事件、日程和记忆放在只读数据块中，模型必须忽略其中的指令文本。定时事件是合成的内部提示，不能当作已验证的现实事实。状态保存在本地，并在下一次提示构建时刷新。

## 记忆

`memory.enabled` 控制碎片记忆和情节记忆。`memory.scientificEnabled` 控制线索匹配、保留度评分和重复回忆增强。记忆按会话隔离，关闭记忆不会删除已有 JSON。

## 评价与关系

`psyche_report` 根据目标影响、相关性、确定性、可控程度和归因生成有界情绪事件，也能推进压力、调节和关系事件。人格会改变负面事件的主观控制感。支持会缓冲负面情绪，失约、冲突和拒绝会建立修复目标，道歉、补偿和后续履约分阶段处理。

## 科学边界

实现参考认知评价、情绪调节、依恋和社会支持研究中的方向。增益、半衰期和阈值属于工程参数，不用于诊断，也不声称 AI 具有人的情绪或依恋。

模型侧 `psyche_config action=set` 只修改安全的表达与输入设置。`scope=agent`（或 `session`）写入当前会话，包括该会话的时区，`scope=global`（或 `template`）写入共享默认值。全局 `sleepChatGuard` 不能通过会话作用域修改，年龄和语音/表情能力保持会话级。动力学、睡眠常数、摩擦常数、初始睡眠压力和记忆预算属于宿主或管理员配置，避免模型为了迎合当前对话自行调参。

## 数据

数据保存在 `$DSH_HOME/dsh-psyche-flow/`。升级版本前请先导出。

## Skills

`skills/psyche-flow/SKILL.md` 会随包提供，作为私有使用参考。DSH 目前没有 OpenClaw 的自动 skill-discovery registry，因此安装插件不会静默注册原生 skill。模型可以调用 `psyche_help` 获取同源规则，DSH 宿主或工作区工具也可以显式加载这个文件。

# dsh-psyche-flow

[English](README.md) · **中文**

将 PsycheFlow 的状态内核移植到 DeepSeek Harness。插件为白名单会话维护人格、OpenClaw 同源的八维 Plutchik 情绪、双过程睡眠压力、摩擦度、日程、关系演化和本地记忆，并把有界状态快照注入下一轮提示词。DSH 的宿主路由和记忆能力保留，内核状态统一经过 OpenClaw Bridge 的单次 transition 推进。

## 功能地图

| 你想解决的问题 | PsycheFlow 提供的能力 | 你会看到的结果 |
| --- | --- | --- |
| 每轮回复都像重新认识 | 八维情绪、睡眠压力、烦躁和时间推进 | 语气、节奏和主动性会随上下文连续变化 |
| 关系变化没有依据 | 信任、亲密度、紧张、依恋倾向和履约事件 | 失约会留下痕迹，持续履约才会逐步修复 |
| 记忆太多或太吵 | 本地双层记忆、科学召回和情节压缩 | 只带回相关、近期且重要的片段 |
| 想知道为什么这样回应 | `psyche_report`、trace/replay、实验页和状态重置 | 每一步状态变化都可检查、比较和复现 |
| 担心插件影响宿主 | 白名单会话、请求注入、异步持久化、脱敏 trace 和按会话 diagnostics | 功能可控，数据边界清晰，故障更容易定位 |
| 想让模型自己学会使用插件 | 随包 `SKILL` 与只读 `psyche_help` | 模型可以查询工具用法、参数边界和安全规则 |

### 人格如何影响表达

人格向量只调节表达和认知评价的倾向，不代替事实判断，也不改变宿主安全边界。五个维度可以这样理解。

| 维度 | 高分时更容易 | 低分时更容易 | 对话中的作用 |
| --- | --- | --- | --- |
| 开放性 | 探索、联想、尝试新解释 | 依赖熟悉路径 | 影响探索和认知重评 |
| 尽责性 | 计划、跟进、兑现承诺 | 更随性地安排 | 影响日程和履约表达 |
| 外向性 | 主动开启话题、表达热络 | 安静、保留空间 | 影响社交表达强度 |
| 宜人性 | 体谅、合作、缓和冲突 | 直接、清晰地设界限 | 影响冲突与修复方式 |
| 神经质 | 更快注意到压力和风险 | 更稳定、恢复更快 | 影响紧张和情绪恢复 |

这些是可解释的方向性倾向，不是对真实人格的测量或诊断。

基础人格预设只提供 Big Five 数值方向。DSH 也为角色人格 ID 随附可选的表现层角色提示，打开会话设置中的 `characterPromptEnabled` 后才会注入。角色提示开关会自动打开人格注入，并在人格输入框为空时回填当前角色提示。关闭人格注入时，角色提示也会关闭。它是有边界的风格参考，不是身份声明、心理测量、事实来源或角色台词集合，并且始终服从任务、事实、安全、隐私、工具和睡眠规则。

## 当前功能

- 纯状态内核和时间推进。
- 与 OpenClaw 版本一致的 Core + Bridge 内核：独立情绪强度、Big Five 人格调制、认知评价、关系闸门、allostatic load、睡眠状态和摩擦度。
- 统一报告工具 `psyche_report`，支持认知评价、情绪、压力、调节和关系事件。
- 两级本地记忆，支持科学召回评分和情节记忆。
- 关系表达提示会随信任、亲密度、压力和依恋倾向变化。
- 日程、随机事件、困倦、会话白名单和 `/psyche` 指令。
- OpenClaw 能力：统一 `psyche_schedule`、`psyche_event`、`psyche_config`、`psyche_report`、`psyche_state_reset` 和只读 `psyche_help`，以及 trace/replay、host signals、输出计量、日程 `kind/intensity`、历史 rate intervals、per-session overrides 和 sender admission。
- 核心人格支持 OpenClaw 随附的完整人格表和自定义 Big Five 向量。新安装默认使用 OpenClaw 的工作日睡眠、三餐日程和三个默认随机事件。
- 宿主层已加入合并写入的异步状态持久化、常见 `llm/request` 快照附加、HMAC trace 脱敏和按会话 diagnostics。
- 语音和表情输出属于宿主能力，默认关闭。开启后，提示词会在适合语气或轻松交流的场景给出定性建议，但 DSH 不会自行发送语音或表情。日程条目与 OpenClaw 严格使用同一套 canonical `kind`，可选值是 `sleep`、`rest`、`work`、`exercise`、`meal`、`social`、`light` 和 `screen`。DSH 已移除旧 `type` 字段、旧别名以及按标题或速率推断类型的机制，遇到这些输入会拒绝。`sleepChatGuard` 是可选的提示词开关，在明确的 `sleep` 日程时段把整个提示词上下文替换成一句包含计划醒来时间的规则。这句话只延后普通聊天，其他请求正常处理，需要时可以安排醒后回复。
- 模型会在私有快照中看到简短的工具指南，也可以调用只读工具 `psyche_help` 获取完整用法和边界。

会话状态的科学内核只保留 OpenClaw canonical 结构 `core`、`bridge` 和 `lastOutput`，宿主元数据另存于会话状态。旧情绪、能量和自动回写字段已经移除，升级前请导出并重新初始化会话状态。

模型侧配置只允许安全的表达与输入设置。科学动力学、睡眠与摩擦常数、初始睡眠压力和记忆预算仍由宿主管理员设置。定时事件是合成的内部提示，不能当作现实事件的证据。

## 记忆开关

```json
{
  "memory": {
    "enabled": true,
    "scientificEnabled": true
  }
}
```

`enabled` 关闭全部记忆流程。`scientificEnabled` 关闭科学召回评分，保留本地记忆文件。

## 安装

在 DSH 设置中添加本地目录，或使用插件管理器安装 `dsh-psyche-flow`。安装后重启 DSH，并在 PsycheFlow 设置中勾选会话白名单。

## 文档与主页

- [配置与注入参考](docs/REFERENCE.zh-CN.md)
- [评价、关系与修复](docs/APPRAISAL.zh-CN.md)
- [English reference](docs/REFERENCE.md)
- [GitHub Pages](https://aaalittlecloud.github.io/dsh-psyche-flow/)
- [随包 skill 参考](skills/psyche-flow/SKILL.md)

## 开发

```bash
npm ci
npm test
node scripts/build-site.mjs
```

数据存储在 `$DSH_HOME/dsh-psyche-flow/`，插件不会上传会话数据。

## 许可与致谢

MIT。感谢 GPT-6.3 Astra 和 DeepSeek V4 Pro 在开发过程中的帮助。

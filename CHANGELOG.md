# 更新日志（Changelog）

## 1.5.10 — 2026-12-26

- 会话配置在宿主边界统一解析，时区、年龄、语音/表情能力和局部 Core 覆盖会贯穿 transition、日程、记忆、注入和诊断。
- 局部 Core 组采用深合并，保留未覆盖的兄弟字段；HTTP 与模型配置 patch 在写入前完整校验并保持原子性。
- `psyche_config` 的 agent/session 与 global/template 作用域对齐 OpenClaw，禁止把全局睡眠闲聊开关悄悄写入单个会话，也不把会话能力升级成全局默认。
- 异步状态写入在插件卸载时执行有界 flush，减少热重载时丢失最后状态的风险；补充热会话 LRU 回归测试。
- 修正 `age=null` 被 JavaScript 数值转换误当成 0 岁的问题。缺省年龄现在确实表示没有人口学先验。

## 1.3.1 — 2026-12-24

- 增加只读 `psyche_help` 工具，按需提供工具角色、调用边界和私有状态规则。
- 注入块加入简短常驻工具指南，移除旧的 `psyche_schedule_set/query` 文案。

## 1.3.0 — 2026-12-24

- 迁移宿主层能力：异步 keyed state store、run snapshot 请求注入、HMAC trace 脱敏、可 replay 的本地 trace export 和按会话 diagnostics。
- 随包提供 `skills/psyche-flow/SKILL.md`。DSH 0.2 没有 OpenClaw skill-discovery registry，因此该文件是显式可加载的私有参考，不会自动激活。
- 升级开发依赖 esbuild，消除 npm audit 报告的低危开发依赖漏洞。

## 1.2.0 — 2026-12-24

- DSH 直接采用 OpenClaw Core + Bridge 单次 transition。会话状态统一为 `core`、`bridge` 和 `lastOutput`。
- 彻底移除旧的情绪分布、困倦速率、旧事件字段和自动 LLM 情绪回写机制。
- 随机事件直接使用 canonical `emotionDelta`，渲染层只读取冻结 transition snapshot。
- 面板、配置接口和参考文档同步到 canonical 结构。升级不会迁移旧状态，请先导出并重新初始化会话。
- 迁入 OpenClaw 剩余宿主能力：trace/replay、统一 report/reset、host signals、输出计量、日程 kind/intensity 与历史 rate intervals、PRC cue onset、年龄调制、初始困倦度、per-session overrides、sender admission 和 assistant run 去重。
- 对齐 OpenClaw 默认工作日日程、三餐和三个默认随机事件。
- 迁入完整人格表、自定义 Big Five 向量和 canonical 配置字段校验。
- `/psyche` 增加 trace、replay、diagnostics、reset core 和 mood reset 等运维指令。
- 统一配置工具接受 OpenClaw 的 `personality`、`dynamics`、`affect`、`sleep`、`friction` 和 `initialSleepiness` 字段。

## 1.0.0 — 2026-12-02（正式发布）

首个正式版本。核心能力：

- **历史人格机制（SOUL.md 式，已移除）**：1.0.0 曾支持可配置人格提示词。该机制已在 1.2.0 移除，当前人格仅使用 Big Five 数值方向预设。
- **情绪分布（模型自主更新）**：8 类情绪（愉悦/悲伤/愤怒/平静/恐惧/厌恶/惊讶/轻蔑）百分比恒 100%，按各自保持时长回归平静；每次对话结束由当前会话模型回看对话更新分布（带置信度门槛），6:4 平滑混合、防抖/超时/失败自动跳过。
- **困倦感**：回复消耗、睡眠/休息恢复、向基线收敛；很困时提示词引导回复简短（不截断）。
- **分类日程**：七类（睡眠/休息/工作/运动/社交/娱乐/其他），每类每小时困倦变化 + 情绪偏向漂移；面板只读今日视图（"现在"按时间插入），模型工具批量维护（未来一年内任意日期）。
- **cron 随机事件（定时掷骰）**：`分钟 小时 星期 日期 月份`（列表/范围/步进，AND 语义）；概率决定是否发生；互斥组 cron 必须一致、组概率和 ≤1 硬校验；模型可用工具配置。
- **淡忘记忆**：鲜活度衰减、命中召回 top N、本地持久（上下文溢出不影响）；可选模型自动提炼。
- **白名单严格门控**：≤10 会话、确认流、非白名单零注入零记录、归档会话过滤；切换会话后果确认。
- **测试与调试**：情绪更新防抖下限放宽至 3 秒、状态重置为基线（情绪+困倦）。
- **模型可配置全部设置**：`psyche_config_set/query`（白名单仅面板管理）。

七个模型工具：`psyche_schedule_set/query`、`psyche_event_set/query`、`psyche_config_set/query`、`psyche_chat_search`。

## 发布前质量工作

- 三轮审计（逻辑漏洞 / 上限与一致性 / 发布清扫），修复：召回防抖失效、时区分钟闸、标题缓存、原型键注入防护（deepMerge）、互斥组 cron 一致性、十余项上限补全、死代码清理、文档与描述更新。
- **226 项自动化测试全绿**（node --test，覆盖配置清洗/日程/情绪/困倦/事件/记忆/预算/宿主全链路与门控）。
- 面板说明书 10 节用户视角（zh/en 对称）。
- 数据迁移：旧配置/状态文件自动清洗升级，损坏自动备份回退。

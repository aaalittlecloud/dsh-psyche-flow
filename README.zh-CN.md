# dsh-psyche-flow

[English](README.md) · **中文**

将 PsycheFlow 的状态内核移植到 DeepSeek Harness。插件为白名单会话维护人格、OpenClaw 同源的八维 Plutchik 情绪、双过程睡眠压力、摩擦度、日程、关系演化和本地记忆，并把有界状态快照注入下一轮提示词。DSH 的宿主路由和记忆能力保留，内核状态统一经过 OpenClaw Bridge 的单次 transition 推进。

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

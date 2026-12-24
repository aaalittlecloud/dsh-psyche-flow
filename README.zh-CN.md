# dsh-psyche-flow

[English](README.md) · **中文**

将 OpenClaw PsycheFlow 的状态内核移植到 DeepSeek Harness。插件为白名单会话维护人格、八类情绪、双过程睡眠、输出压力、日程、关系演化和本地记忆，并把有界状态快照注入下一轮提示词。

## 当前功能

- OpenClaw 同源的纯状态内核和时间推进。
- 认知评价工具 `psyche_appraise`。
- 关系工具 `psyche_relation`，支持信任、亲密、压力、失约、道歉、补偿和履约。
- 两级本地记忆，支持科学召回评分和情节记忆。
- 关系表达提示会随信任、亲密度、压力和依恋倾向变化。
- 日程、随机事件、困倦、会话白名单和 `/psyche` 指令。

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

## 开发

```bash
npm ci
npm test
node scripts/build-site.mjs
```

数据存储在 `$DSH_HOME/dsh-psyche-flow/`，插件不会上传会话数据。

## 许可与致谢

MIT。感谢 GPT-6.3 Astra 和 DeepSeek V4 Pro 在开发过程中的帮助。

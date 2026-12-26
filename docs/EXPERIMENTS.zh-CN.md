# 验证与确定性模拟报告

[English](EXPERIMENTS.md) · [使用指南](../README.zh-CN.md) · [实验图表](https://aaalittlecloud.github.io/dsh-psyche-flow/zh.html#experience)

## 范围

本报告覆盖确定性检查，以及 Pages 研究区展示的关系模拟。它不声称插件会提升对话自然度，也不把工程状态模型当成人类心理模型。

## 重新生成网页数据

在源码目录安装依赖后执行

```bash
npm run experiment
```

命令运行 `scripts/reproduce-study.mjs`，直接调用 `website/trust-chart.mjs` 和真实关系转移路径，生成 `website/lab/simulation-results.json`。文件包含来源模块、数据格式、每日观测和终点差值。随后运行 `npm run build:site`，双语研究页会打包同一份数据。

两组使用同一对象、时钟、失约、道歉、补救和第 60 天冲突。第 12–16 天只改变一个计划输入。修复组有五次连续履约，普通组有五次普通接触，因此其他事件序列保持一致。

## 如何阅读结果

页面同时显示两组在第 60 天的信任、亲密度和紧张度，并显示连续履约减去普通接触的差值。信任是主要对比，因为关系内核会根据失约和履约证据直接更新信任。亲密度和紧张度是辅助状态变量，在这套协议下可能差异较小。

这是确定性的状态模拟。它不调用模型、不收集评分、不拟合参数，也不手动调整数值。网页展示的数字都来自生成的 JSON 审计产物。

## 验证检查

| 命令 | 检查范围 |
| --- | --- |
| `node scripts/build-site.mjs && npm test` | 构建网页并运行 DSH 单元测试 |
| `npm run experiment` | 重新生成确定性研究 JSON |
| `npm test` | 运行 DSH 单元测试 |

## 证据边界

- 模拟只验证脚本输入下的已实现关系转移路径。
- 它不构成外部有效性、模型行为、主观体验或现实关系结果的证据。
- 关系内核或协议发生变化后，必须重新生成 JSON 并复核网页结果。




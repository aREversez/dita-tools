# 01 项目总览

依据：各包 `package.json`、`CHANGELOG.md`、`docs/roadmap.md`、`docs/status.json`（`bb2d9cc`）。

## 这是什么

一组处理 DITA 项目的命令行工具和一个供 AI Agent 使用的 MCP 服务器。解析 DITA、解析 key 和 conref、完整性检查等底层能力来自外部库 `@dita-viewer/core`（与 VS Code DITA Viewer 共用），本仓库在它之上做具体工具。

| 包 | 一句话 | 会写项目文件吗 |
| --- | --- | --- |
| `dita-check` | CI 里检查断链、未定义 key、重复 ID、禁用词 | 只写基线和报告文件 |
| `dita-fix` | 修复断链，重命名或移动文件 | 加 `--write` 才写 |
| `dita-mcp` | 让 Agent 查询项目，预览修改 | 启动时加 `--allow-write` 才写 |
| `dita-text` | 把正文导出为 JSON Lines | 只写输出文件 |
| `dita-search` | 关键词搜索，切块供检索系统使用 | 只写索引和切块文件 |
| `dita-corpus` | 把两个语言版本配对成语料 | 只写语料和报告文件 |
| `dita-project` | 库：加载项目的公共规则 | 不写 |
| `dita-refactor` | 库：生成并执行修改计划 | 修改项目的写入都经过它 |

版本号见 [roadmap](../roadmap.md) 的版本表，这里不重复。

## 它不做什么

- 不做 DTD 或 RELAX NG 的 schema 校验。构建里仍要保留 DITA-OT 或校验器。
- 不生成发布物（不是 DITA-OT 的替代品）。
- 不内置任何模型。向量检索、对齐打分等放在仓库外（如 `laelaps`）。
- 不是 CMS，没有数据库。
- 术语检查只做单语的禁用词匹配，不核对译文与原文。

## 与周边项目的关系

| 项目 | 关系 |
| --- | --- |
| `@dita-viewer/core` | 依赖。除 `dita-corpus` 外每个包都锁定同一个精确版本 |
| Oxygen | `dita-check` 的默认检查项沿用 core 的默认值（与 Oxygen 一致），另外打开重复 topic id 和重复 key |
| DITA-OT | 互补：负责校验和发布 |
| `laelaps` | 下游：读取 `dita-text` 和 `dita-corpus` 的输出，生成 TMX、SDLTM、CSV |

## 现在到哪了，往哪走

当前状态、待办和不做的事只在 [roadmap](../roadmap.md) 维护，看 **Now**、**Next**、**Later**、**Not planned** 四节。

理解 roadmap 时注意一点：“已发布”和“已在真实项目验收”是两回事。后者单独记录在 [status.json](../status.json)，含义见 [06](06-testing-and-evidence.md)。

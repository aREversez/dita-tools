# 05 端到端流程

下面两条流程于 2026-12-26 在一个临时合成项目上实际运行过（`bb2d9cc` 构建的 `dist/`）。合成项目不能代表真实项目。

## 示例项目

```
sample/
  dita-check.json      { "root": ".", "maps": ["maps/guide.ditamap"], "terms": ["terms.json"] }
  terms.json           [ { "lang": "en", "forbidden": ["click on"], "use": "click" } ]
  maps/guide.ditamap   定义 key product，引用下面两个 topic
  topics/welcome.dita
  topics/setup/installation.dita
```

`welcome.dita` 里故意写了一个错误路径 `installation.dita`、一处 `click on`，并用 conref 复用了安装 topic 的一段警告。

## 命令行：发现、修复、复查

1. `dita-check` 报 3 项：1 个错误（缺失引用）、2 个警告（术语、链接目标不在任何 map 中）。退出码 1。输出末尾提示可用 `dita-fix links`。
2. `dita-fix links` 预览：唯一同名文件是 `topics/setup/installation.dita`。不写任何文件。
3. 确认后 `dita-fix links --write`。
4. 再次 `dita-check`：只剩术语警告，退出码 0（默认只有错误才失败）。
5. 要暂时接受现有问题：`dita-check --baseline b.json --update-baseline`，之后 `dita-check --baseline b.json` 只报新问题。

分支：有多个同名候选、只差大小写、或文件已不存在时，`links` 只列出不修改，退出码 1，需要人工决定。

## Agent：了解、预览、执行、复查

以 `dita-mcp --allow-write --root <项目目录>` 启动。以下顺序接在上面第 3 步之后。

| 步骤 | 调用 | 看什么 |
| --- | --- | --- |
| 1 | `project_diagnostics` `{}` | map、数量、问题摘要、是否有读不到的部分 |
| 2 | `where_used` `{"file": "topics/setup/installation.dita"}` | 3 处引用：topicref、xref、conref |
| 3 | `rename_preview` `{"renames": [{"from": "...", "to": "..."}]}` | 每处修改的旧文本和新文本，以及 `planDigest` |
| 4 | 人工确认 | |
| 5 | `rename_apply` `{"from": "...", "to": "...", "planDigest": "..."}` | 实际改写的文件数 |
| 6 | `check` `{}` | 问题数为 0 |

注意两点：

- `rename_preview` 接收 `renames` 数组，`rename_apply` 接收单个 `from`、`to`。
- 第 6 步的 0 不代表 CI 干净：MCP 的 `check` 不做术语检查，`dita-check` 仍会报那条术语警告。

另外，`project_diagnostics` 的“未引用文件”统计所有文件类型，示例中包括 `dita-check.json` 和 `terms.json`，不要据此删除。

分支：预览之后项目有任何相关变化，`rename_apply` 会因摘要不符而拒绝；重新预览即可。

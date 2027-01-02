# 07 安全模型

依据：`dita-project/src/readBoundary.ts`、`dita-refactor/src/apply.ts`、`dita-mcp/src/ceiling.ts`、`rename.ts`、`links.ts`、`exclusive.ts`（`bb2d9cc`）。

## 读取边界

- root 之外的文件当作不存在，因此指向外部的引用显示为断链，并列在 `refused` 中。
- 符号链接按实际目标判断。
- 例外：断链修复计划（`dita-refactor/src/links.ts`）会读取缺失文件各级上层目录中的 `.gitmodules`（可以超出 root），用 core 的 `parseGitmodules` 解析并把 submodule 目录作为 `protectedFolders` 交给 core 的 `proposeFixes`，判断目标是否受保护；不读取其他文件。
- MCP：`--root`（或配置的 `root`）是上限，单次调用只能缩小。两者都没有时，只读调用可以指定任意位置的 map。给 Agent 使用时建议始终设置 `--root`。

## 写入条件

| 入口 | 条件 |
| --- | --- |
| `dita-fix` | 显式 `--write` |
| `dita-mcp` | 启动时 `--allow-write` 且有 root；调用时带上预览返回的 `planDigest` |

`planDigest` 保证执行的就是预览过的计划。它**不能**证明有人看过预览：Agent 可以自己先预览再执行。是否需要人工确认，取决于 MCP 客户端的授权设置。

## `writePlan` 保证什么

- 所有路径先检查在 root 内，否则整体拒绝。
- 读取之后被改过的文件会使整个计划拒绝执行。
- 单个文件原子替换：先写临时文件再改名，不会出现写一半的文件。
- 中途失败会把已写的文件恢复原样；被别人改过的文件不覆盖，并在错误中列出。

## 不保证什么

- **跨文件不是原子的。** 进程在两个文件之间被强制终止，会留下部分修改。
- **不防并发进程。** 检查与写入之间存在时间窗口；`dita-mcp` 的锁只约束本服务器自己的调用。
- **不是安全沙箱。** 它限制本工具的读写范围，不限制同一台机器上的其他程序。

实际做法：写入前提交版本控制，写入后查看 diff，再运行 `dita-check`。

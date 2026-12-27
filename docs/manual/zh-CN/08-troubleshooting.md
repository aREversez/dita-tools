<!-- source: docs/manual/08-troubleshooting.md @ b634504ac0ec538ae02ecb1bd72829951069fbbc -->

[English](../08-troubleshooting.md) | 简体中文

# 故障排查与术语表

这一章汇总跨工具通用的错误，以及本手册使用的术语。每个包的 README 也各有自己的故障排查表，对应它特有的消息；`scripts/troubleshooting.test.cjs` 会让这些表与代码保持同步。

## 各工具的退出码

| 代码 | 含义 | 工具 |
| --- | --- | --- |
| `0` | 完成。对检查来说，表示没有达到或超过失败级别的检查发现。 | 所有工具 |
| `1` | 项目有问题：存在达到或超过失败级别的检查发现；断掉的引用留下需要人工决定的问题；有主题无法读取。 | 所有工具 |
| `2` | 工具自身无法完成工作：选项错误、map 缺失、配置或基线无效、路径在根目录之外、map 位于不同仓库。原因输出到 stderr。 | 所有工具 |
| `3` | 文本未配对，且给出了 `--fail-on-unmatched`。读取失败（`1`）优先于它。 | `dita-corpus` |

在 CI 里，把 `1` 当作“项目没通过检查”，把 `2` 当作“CI 配置坏了”；两者都会让任务失败，但指向的人不同。

## 现象与处理

### 根目录与路径问题

| 您看到的现象 | 原因 | 处理方式 |
| --- | --- | --- |
| `no repository was found above the map` | 没有任何地方指定根目录，且没有 `.git`，于是根目录取了 map 所在文件夹，而项目指名的文件在它外面。 | 用 `--root` 指定整个项目的文件夹（或在 `dita-check.json` 里设置 `root`）。 |
| `is outside the root` | map、DITAVAL 或路径不在根目录之下。 | 放宽根目录，或改指定根目录内的路径。 |
| 文件被拒绝 / 列在 `refused` 中 | 某个引用指向根目录之外，或通过指向根目录外的符号链接。 | 放宽根目录；指向项目外的符号链接始终会被拒绝。 |
| MCP 调用里找不到相对路径的 map | 服务器先在客户端的工作区文件夹里找，再到它的启动文件夹里找。 | 传绝对路径，或设置 `root`。 |

### DITAVAL 与出版物问题

| 您看到的现象 | 原因 | 处理方式 |
| --- | --- | --- |
| `not a DITAVAL file` | 作为 DITAVAL 给出的文件根元素不是 `<val>`。 | 请给出 `.ditaval` 文件，它的根元素是 `<val>`。 |
| `--ditaval applies to one map` | 一次指定了多个 map。 | 在 `dita-check.json` 里为每个 map 分别指定 `ditaval`。 |
| `the maps use different DITAVAL files` | 一次遍历只使用一个 DITAVAL，而这个工具建立在一次遍历之上。 | 按 DITAVAL 拆分调用，或使用能处理分组的 `check`/`project_diagnostics`。 |
| 断掉的引用没有被 `links` 修复 | 它位于 DITAVAL 排除的内容里；`links` 与 `dita-check` 一致，不会查看那里。 | 去掉 DITAVAL 再运行 `links`，这些引用也会被修复。 |
| `rename` 警告 DITAVAL 未应用 | 重命名影响每一次构建的源文件，所以所有引用都会改写。 | 正常现象，无需处理。 |

### key、链接与文本问题

| 您看到的现象 | 原因 | 处理方式 |
| --- | --- | --- |
| `does not match any key definition` / `filled in nothing` | 读取的 map 都没有为这处使用定义该 key；或者 DITAVAL 排除了它的定义。 | 从定义该 key 的根 map 开始，并检查是否有 DITAVAL 把它移除。 |
| 主题的文本没有出现在文本流或搜索里 | 主题没有被 map 到达；或文件不是 UTF-8；或它只是被引用用于复用。 | 运行 `dita-check`（带 `orphans`），把文件存为 UTF-8，或到被复用的地方查找文本。 |
| 复用的句子在 `dita-text` 里只出现一处 | 这是设计如此：复用内容只在书写它的地方报告一次。 | 查看 `dita-search` 命中里的 `reuse`，了解读者会在哪些地方遇到它。 |
| `File could not be read` | map 到达的某个文件无法打开，所以没有检查它；带 `orphans` 时也没有查找孤立主题。 | 给自己授予该文件的读取权限后重新运行。 |
| `is not valid UTF-8` | 文件是 GBK、UTF-16 或其他编码。 | 另存为 UTF-8，并让 XML 声明里的 `encoding` 与之一致。工具从不转换编码。 |

### 配置文件问题

| 您看到的现象 | 原因 | 处理方式 |
| --- | --- | --- |
| 以退出码 2 指出配置键或检查名 | 配置被严格读取；未知键、类型错误、空的 `maps` 或 `terms` 都是错误。 | 修正消息指出的键或值。如果是较新版本的工具写入的键，请升级旧版工具。 |
| `includeRemote` 被拒绝 | 网页链接从不测试，任何操作都不会访问网络。 | 删除它或把它设为 `false`。 |
| Agent 忽略了修改过的配置 | `dita-mcp` 只在启动时读取一次配置。 | 重启服务器。 |

### 检查、基线与 CI 问题

| 您看到的现象 | 原因 | 处理方式 |
| --- | --- | --- |
| 提示 `known issues` 不再出现 | 基线仍然列出已经修复的问题。 | 在与修复相同的提交里运行 `dita-check --update-baseline`。 |
| 被重命名文件的检查发现显示为新增 | 基线以文件路径为键，`dita-fix rename` 不会改写它。 | 重命名后运行 `--update-baseline`，并审阅基线差异。 |
| 升级后若干已知检查发现变成新增 | 某个版本改变了 core 报告的内容，或者术语消息里的 `(N times)` 计数变了。 | 运行一次 `--update-baseline`，并有意地确认差异。 |
| 基线文件缺失会报错 | 路径写错不能让所有旧问题看起来都是新的。 | 修正路径，或用 `--update-baseline` 创建基线。 |
| `orphan-scan-incomplete` | 某个文件夹无法读取，所以其中主题没有做孤立检查。 | 授予读取权限，或把该文件夹加入 `orphans.ignore`。 |

### 写入路径问题

| 您看到的现象 | 原因 | 处理方式 |
| --- | --- | --- |
| `--allow-write needs a limit` | 开启了写入，但既没有 `--root`，`dita-check.json` 里也没有 `root`。 | 在服务器参数里加 `--root <dir>`。 |
| `changed since the preview` | 文件或计划已经不再是生成摘要时的样子。 | 重新预览，阅读新计划，再应用。 |
| `there is nothing to repair now` | 预览显示的断链现在都已经不存在了。 | 运行 `links_preview` 确认；无需处理。 |
| `not reached by the maps of this run` | 无法检查这些 map 之外的某个文件是否引用了将要移动的内容。 | 把该文件转为 UTF-8，或手动更新；或者把到达它的 map 一起纳入。 |
| `lies outside the root and was not read` | map 点名了根目录之外的文件，例如经符号链接越出根目录。根目录之外的内容不会被读取，因此其中的引用不会被改写。 | 放宽根目录，或把文件移入根目录。 |
| 写入进行到一半失败 | 磁盘已满、文件被锁定，或移动被拒绝。 | 之前已写入的文件会被恢复；错误信息会指出无法恢复或被他人修改的文件。请结合版本控制检查。 |

### 搜索与索引问题

| 您看到的现象 | 原因 | 处理方式 |
| --- | --- | --- |
| `build the index again` | 保存的索引使用了工具无法读取的格式版本。 | 重新运行 `dita-search index`。 |
| 保存的索引漏掉最近的修改，且没有任何提示 | `query --index` 不会查看源文件。 | 编辑后重建索引。 |
| `the index is incomplete` / `the chunks are incomplete` | 至少有一个主题没能读取；每一条都会在 `error:` 行里点名。 | 修复这些文件后重新运行。 |
| 中文查询找不到精确短语 | 不带引号的查询会被词典切分，词语可能分开出现。 | 给短语加上引号。 |

## 错误编辑后的恢复

- `dita-fix` 和 `dita-mcp` 只做最小修改，其余部分逐字节保留，因此版本控制里的差异恰好显示改了什么。
- 写入失败会恢复已经写入的文件。如果进程在多个文件之间被终止，可能只应用了计划的一部分，并留下一个临时同级文件；请审阅差异，必要时删除残留的临时同级文件，再对剩余部分重新运行命令。
- 重命名的文件和文件夹不会自动移回；请用版本控制把重命名及其修改一起回退。

## 术语表

| 术语 | 在本手册中的含义 |
| --- | --- |
| **文本块（Block）** | 文本的单位：段落、标题、列表项、表格单元格、note、步骤命令等。也是 `dita-text` 记录、搜索命中和分块的单位。 |
| **基线（Baseline）** | 已提交的文件，记录已知的 `dita-check` 检查发现，使构建只对新增问题失败。 |
| **面包屑 / 发布路径（Breadcrumb / publication path）** | 从 map 标题沿着各级标题到达主题或小节的导航路径，例如 `Guide > Saving > Procedure`。在多个位置发布的主题会有多条。 |
| **遍历（Crawl）** | 从起始 map 出发，沿引用、key 和 conref 读取项目，受一个 DITAVAL 和一个根目录约束。 |
| **DITAVAL** | DITA 过滤器文件（`.ditaval`），决定一次发布保留或排除哪些内容。 |
| **key / 键空间（Key / key space）** | 在 map 中定义、通过 `keyref`/`conkeyref` 引用的命名值或链接；其含义按 map（及 key 作用域）而定。 |
| **孤立主题（Orphan）** | 没有任何 map 到达的 `.dita` 文件。 |
| **计划摘要（Plan digest）** | 对完整修复或重命名计划及其源文件快照计算的 SHA-256 摘要，`dita-mcp` 的应用工具用它拒绝过期的写入。 |
| **出版物（Publication）** | 一个 map 在它的 DITAVAL 下构建出的内容。使用不同 DITAVAL 的两个 map 是两个出版物。 |
| **读取根目录（Read root）** | 工具可以读取（开启写入时也可以写入）的文件夹边界。 |
| **文件变更检查（Stale-file check）** | 拒绝写入一个在工具读取之后又发生变化的文件，因此并发编辑永远不会被覆盖。 |

## 更多信息

- 根 README：[English](../../../README.md) | [简体中文](../../../README.zh-CN.md)——概览、工具目录和快速开始。
- 各包 README（完整选项及各自的故障排查表）：[dita-check](../../../packages/dita-check/README.md)、[dita-fix](../../../packages/dita-fix/README.md)、[dita-mcp](../../../packages/dita-mcp/README.md)、[dita-text](../../../packages/dita-text/README.md)、[dita-corpus](../../../packages/dita-corpus/README.md)、[dita-search](../../../packages/dita-search/README.md)、[dita-project](../../../packages/dita-project/README.md)、[dita-refactor](../../../packages/dita-refactor/README.md)。
- 搜索、双语语料和术语检查的设计方案放在 `docs/plans/`：`search-plan.md`、`bilingual-corpus-plan.md`、`terminology-plan.md`。

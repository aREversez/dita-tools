# 03 包指南

依据：各包 `src/`、`README.md` 和 `--help` 输出（`bb2d9cc`）。选项的完整说明以各包 README 为准。路径相对于 `packages/<包名>/`。

## dita-project（库）

- **负责**：找根目录、读取边界、DITAVAL 读取、路径写法、文件名大小写、UTF-8 判断、原始标题，以及 `dita-check` 和 `dita-mcp` 共用的检查规则。
- **改哪里**：`src/root.ts`、`readBoundary.ts`、`fitRoot.ts`、`ditaval.ts`、`exactCase.ts`、`encoding.ts`、`topicTitle.ts`；检查开关和执行在 `checks.ts`，core 之外的检查在 `checkAdditions.ts`。
- **影响面**：几乎所有工具。改这里要跑完整的 `npm run verify`。

## dita-refactor（库）

- **负责**：断链修复计划、重命名计划、写入与回滚。
- **改哪里**：计划在 `src/links.ts`、`rename.ts`；编辑位置在 `edits.ts`；写入在 `apply.ts`、`moveEntry.ts`。
- **保证与限制**：见 [07](07-safety-model.md)。

## dita-check

- **输入**：map、`dita-check.json`、术语表、基线。
- **输出**：text、json、github、gitlab 四种格式；退出码 0/1/2。
- **改哪里**：见 [02](02-system-architecture.md) 的步骤表。新增配置键时，五个 `config.ts` 都要改。
- **限制**：只支持 GitHub 和 GitLab 的专用格式；术语检查不看 map 标题，没有 `xml:lang` 的文本块不匹配任何规则。

## dita-fix

- **两个命令**：`links`（修断链）、`rename <from> <to>`。不加 `--write` 只预览。
- **改哪里**：本包主要是参数和输出（`src/args.ts`、`report.ts`）和遍历（`crawl.ts`、`scope.ts`）；修改逻辑在 `dita-refactor`。
- **限制**：只有项目里恰好一个同名文件时才自动修复；目标在 `.gitmodules` 声明的 submodule 内时只列出候选，不按名称修复。`links` 遇到不同 map 使用不同 DITAVAL 时拒绝执行。`rename` 不应用 DITAVAL（源文件改动影响所有版本）。map 够不到的文件不会被搜索引用，会给出警告。

## dita-mcp

- **只读工具（11 个）**：`check`、`project_diagnostics`、`where_used`、`refs_of`、`unreferenced`、`map_outline`、`key_lookup`、`list_keys`、`rename_preview`、`links_preview`、`search`。
- **写工具（需 `--allow-write`）**：`rename_apply`、`links_apply`。
- **改哪里**：工具定义和参数在 `src/server.ts`；实现分别在 `check.ts`、`diagnostics.ts`、`whereUsed.ts`、`keys.ts`、`rename.ts` 等文件。
- **与 CI 的差别**：`check` 使用配置里的 `maps` 和 `checks`，但不做术语检查和孤立文件扫描，也不应用基线和 `failOn`。
- **新增工具时**：同时更新 `TOOL_NAMES`、本包 README 的 `## Tools` 和手册第 5 章（`docs:check` 会检查）。

## dita-text

- **输出**：第一行是格式声明，之后每个文本块一行 JSON。
- **改哪里**：哪些元素算一个块、哪些跳过在 `src/extract.ts`；遍历和 key 处理在 `feed.ts`；搜索用的变体在 `search.ts`。
- **规则**：conref 带入的内容只在书写处输出一次；代码块、注释、索引项、prolog 不输出。术语条目（`glossterm`/`glossdef`）、参数列表（`pt`/`pd`）和危险声明（`typeofhazard`/`consequence`/`howtoavoid`）各自成块，对应 DTD 的 `topic/title`、`topic/abstract`、`topic/dt`/`topic/dd`、`topic/li`，尽管 core 的 tag map 给它们单独的基类型。
- **限制**：只读 topic，不读 map 里的标题和简介；不输出生成文本（例如空 `xref` 处只剩 `See .`）。
- **影响面**：术语检查、搜索、语料都依赖它。改字段要考虑 `FEED_VERSION`，`test/golden/` 固定了现有输出。

## dita-search

- **三个命令**：`query`、`index`、`chunks`。
- **改哪里**：分词 `src/tokenize.ts`（汉字按单字切分）、排序参数 `ranking.ts`、索引 `searchIndex.ts`、切块 `chunks.ts`。
- **限制**：索引在内存中构建；`C++`、`C#` 会被当作 `c`；没有同义词扩展。
- **改排序前**：对照 roadmap 中记录的真实项目基线。

## dita-corpus

- **配对规则**（`src/pair.ts`）：文件按相对路径配对；块先按相同 `@id` 和元素名配对；两个锚点之间只有两侧元素和 id 序列完全一致时才按位置配对；其余全部列入未配对报告。
- **原则**：宁可漏配，不可错配。不按文本内容或长度猜测。
- **依赖**：只依赖 `dita-text`，不直接依赖 core。

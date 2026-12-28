# dita-tools

[![CI](https://github.com/aREversez/dita-tools/actions/workflows/ci.yml/badge.svg)](https://github.com/aREversez/dita-tools/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/aREversez/dita-tools)](LICENSE)
![Node](https://img.shields.io/node/v/dita-check)

[English](README.md) | **简体中文**

**面向 DITA 项目的开发者工具集。**

在 CI 中检查项目，让 AI Agent 查看和修改项目，安全地修复引用、重命名文件和文件夹，或者把项目文本导出来做术语和翻译工作。所有工具共用同一套项目加载与修改逻辑，因此它们对“项目里有什么”的判断是一致的。这些工具基于
[`@dita-viewer/core`](https://www.npmjs.com/package/@dita-viewer/core) 构建，需要 Node 20 或更高版本，不依赖编辑器。

按任务分章、更完整的用户手册见 [User manual](docs/manual/README.md)（中文版见[中文手册](docs/manual/zh-CN/README.md)）。如果你不打算敲命令，更希望让 IDE 里的 AI 助手替你查引用、key 和断链，可以直接读第 1 章的[让 Agent 来做](docs/manual/zh-CN/01-getting-started.md#让-agent-来做)一节：配置一次只读的 `dita-mcp`，之后在对话里提问就行。

## 我该用哪个工具？

| 我想要 | 使用 |
| --- | --- |
| 在 CI 中拦截断掉的引用、未定义的 key、重复的 ID 或禁用词 | [`dita-check`](packages/dita-check) |
| 修复断掉的链接，或者重命名、移动文件而不破坏引用 | [`dita-fix`](packages/dita-fix) |
| 让 AI Agent 查看并修改 DITA 项目 | [`dita-mcp`](packages/dita-mcp) |
| 查找某句话写在哪里，或把文本切成块供检索使用 | [`dita-search`](packages/dita-search) |
| 导出文本，用于术语检查或翻译工作 | [`dita-text`](packages/dita-text) |
| 配对两个语言版本，构建翻译记忆库 | [`dita-corpus`](packages/dita-corpus) |

## 这些工具不做什么

| 任务 | 工具 | 它做什么 | 它代替不了什么 |
| --- | --- | --- | --- |
| 构建前检查项目 | `dita-check` | 检查源文件中的引用、key、重复 id、禁用词 | 模式校验和构建本身（DITA-OT、RELAX NG 校验器）；译文检查 |
| 修复与重命名 | `dita-fix` | 同名文件只有一个时改指向它；重命名时改写引用 | 修复未定义的 key 或 id；在多个候选中做选择；版本控制 |
| 让 Agent 干活 | `dita-mcp` | 回答关于项目的问题；只有带 `--allow-write` 时才写入 | 您对改动的审查；校验 |
| 查找文本 | `dita-search` | 关键词搜索和分块 | 语义搜索；索引服务器 |
| 提取文本 | `dita-text` | 从主题中提取文本块 | map 中的标题；图片里的文字 |
| 配对两种语言 | `dita-corpus` | 按 `@id` 或位置配对文本块，其余列出 | 句子对齐、TMX 输出、评判译文 |

各工具的具体限制见其包 README。

## 这些工具怎么用

这些工具单个都不大，设计上是用来接手你本来就有的工作：评审时发现的一条断链、一个必须挪位置的主题、翻译同事要的双语语料、大家各写各的术语。下面每一节都从一个具体任务出发，给出命令和它会打印什么。示例都基于同一个小项目：

```
acme-docs/
  dita-check.json          # 所有工具共用的一份配置
  terms.json               # 文风与术语规则
  maps/guide.ditamap
  topics/welcome.dita
  topics/setup/installation.dita
```

### 一份配置，所有工具共用（可选）

配置文件不是必需的：每个命令都可以自己用 `--map` 等命令行选项指定。把 `dita-check.json` 放在项目目录里，只是为了不用每次重复写这些选项。所有工具读的都是同一个文件，所以 CI 任务、编辑器里的修改和 AI Agent 看到的是同一个项目、同一批 map 和同一个 DITAVAL。

```json
{
  "root": ".",
  "maps": ["maps/guide.ditamap"],
  "terms": ["terms.json"],
  "orphans": { "ignore": ["templates"] }
}
```

`root` 是允许读写的范围（不写时默认用仓库根目录），`maps` 是检查的起点，`terms` 是文风与术语规则文件，`orphans` 会额外找出没有任何 map 引用到的主题。下面几节的命令都假设这个文件存在；没有它时，每次调用改用 `--map maps/guide.ditamap`（必要时加 `--root`）指定即可。

### 在构建中拦住有问题的 map

`dita-check` 是 CI 的关卡。它从 map 出发，沿着每个引用、key 和 conref 一路检查，一旦发现断裂就以非零状态退出：

```
dita-check
```

```
topics/welcome.dita:6: warning: Use "click" instead of "click on" [terminology]
topics/welcome.dita:7: error: Referenced topic not found: installation.dita [missing-reference]
topics/welcome.dita:7: warning: Link target is not referenced in any map: installation.dita [unreferenced-link]
3 issues: 1 error, 2 warnings
note: 1 finding is a broken file reference that dita-fix links may be able to repair
  see what it would change: dita-fix links   (--write makes the changes)
checked: 3 DITA files, starting from 1 map
...
```

- **退出码：** `0` 表示没有问题，`1` 表示存在达到或超过失败级别的发现，`2` 表示工具自身没能完成工作（路径写错、配置有误）。`--format github` 和 `--format gitlab` 可以在 pull request 上标注问题或生成 Code Quality 报告，工作流片段见 [dita-check](packages/dita-check#in-ci)。
- **已有历史问题的项目：** 把当前问题记录一次作为基线，之后只对新增问题报错。基线文件需要提交到仓库，这样一直存在的旧问题就不会卡住整个团队。

  ```
  dita-check --baseline dita-check-baseline.json --update-baseline   # 只需执行一次
  dita-check --baseline dita-check-baseline.json                     # 之后在 CI 中运行
  ```

- **术语与文风：** `terms.json` 按语言列出项目不再使用的词以及应该替换成什么：

  ```json
  [
    { "lang": "en", "forbidden": ["click on"], "use": "click" },
    { "lang": "zh", "forbidden": ["登陆"], "use": "登录", "allow": ["登陆舰"] }
  ]
  ```

  检查读取的是读者最终看到的文本（key 已填入，复用内容只算一次，代码块和选项名不参与检查），所以规则只会命中正文。

### 不用手动找，直接修复断掉的链接

当主题挪了位置或文件改了名而 map 没跟着改时，`dita-fix links` 会在项目里找到那个丢失的文件并改写引用。它先展示计划，不加 `--write` 不会写任何文件：

```
dita-fix links
```

```
3 files read; 1 reference to 1 missing file.

Would repair 1 missing file, 1 reference:
  topics/installation.dita -> topics/setup/installation.dita  (1 reference)

Edits:
  topics/welcome.dita:7:24  installation.dita -> setup/installation.dita

Dry run: nothing was written. Run again with --write to apply.
```

只有当项目中恰好存在一个同名文件时它才会修复；有多个候选、仅大小写不同、或者文件已经不存在的情况都会列出来交给人决定（退出码为 `1`）。加上 `--write` 应用计划后，`dita-check` 就能重新变绿：

```
dita-fix links --write
```

修改是最小化的：只有引用文本变化，文件其余部分逐字节保持不变。读取之后被改动过的文件会被拒绝，写入失败会回滚。

### 移动或重命名文件、文件夹而不破坏引用

`dita-fix rename` 在移动文件的同时改写所有指向旧路径的引用，包括 `keydef`、`xref` 和 `conref`，以及被移动文件内部的相对引用：

```
dita-fix rename topics/setup/installation.dita topics/installation.dita
```

```
Would rename file topics/setup/installation.dita -> topics/installation.dita
3 files read; 3 references in 2 files to rewrite.

Edits:
  maps/guide.ditamap:11:19  ../topics/setup/installation.dita -> ../topics/installation.dita
  topics/welcome.dita:7:24  setup/installation.dita -> installation.dita
  topics/welcome.dita:8:16  setup/installation.dita#installation/warn -> installation.dita#installation/warn

Dry run: nothing was written. Run again with --write to apply.
```

目标路径已存在时它会拒绝覆盖；如果 `dita-check.json` 或基线仍在引用旧路径，它会给出警告。如果某些文件不在本次指定的 map 可达范围内、但其中仍有指向旧路径的引用，也会被警告列出，这样移动文件不会悄悄弄坏另一本 bookmap 或另一个翻译版本。确认无误后加上 `--write` 执行。

### 让 AI Agent 在项目里工作

`dita-mcp` 是一个 MCP 服务器。把它加进客户端的配置，Agent 就可以直接向项目提问，而不用去 grep XML：

```json
{
  "mcpServers": {
    "dita": {
      "command": "npx",
      "args": ["-y", "dita-mcp"]
    }
  }
}
```

它可以检查项目、在删除文件前说明谁引用了它、解释某个 key 在指定 map 里代表什么、列出 map 的大纲、以读者看到的文本搜索，以及把重命名或链接修复预览成精确的文本编辑。默认情况下所有工具都是只读的。如果希望 Agent 还能执行重命名或链接修复，用 `--allow-write --root /path/to/project` 启动：Agent 必须先取预览并把摘要（digest）传回来，期间发生任何变化服务器都会拒绝执行。它读取同一份 `dita-check.json`，所以 `check` 工具看的是与 CI 相同的 map、DITAVAL 和检查开关；但它不做术语检查、不查找孤立文件，也不应用基线和 `failOn`，这些仍需运行 `dita-check`。

### 构建翻译记忆库或双语语料

`dita-text` 把项目导出成 JSON Lines 文本流，每个文本块一条记录，带上所在文件、行号、元素和语言。key 会被填入，复用的内容只在书写它的地方出现一次，代码块会被跳过：

```
dita-text --out feed.jsonl
```

```jsonl
{"format":"dita-text","version":1}
{"file":"topics/setup/installation.dita","line":4,"element":"title","lang":"en-US","text":"Setting up Acme Solver","keys":["product"]}
{"file":"topics/setup/installation.dita","line":6,"element":"p","id":"warn","lang":"en-US","text":"Do not remove the cover while the device is on."}
{"file":"topics/welcome.dita","line":4,"element":"title","lang":"en-US","text":"Welcome to Acme Solver","keys":["product"]}
{"file":"topics/welcome.dita","line":6,"element":"p","lang":"en-US","text":"Click on Start to open the application."}
```

术语检查读的就是这份文本流，`dita-corpus` 也以它为输入，把两个语言版本配对成翻译记忆库：文件按路径配对，文本块只在有确切依据时才按 id 或按位置配对，其余的都连同原因写进 CSV 报告。它从不猜测配对：

```
dita-corpus --src-map en/guide.ditamap --src-root en --src-lang en-US \
            --tgt-map zh/guide.ditamap --tgt-root zh --tgt-lang zh-CN \
            --out pairs.jsonl --report unmatched.csv
```

`pairs.jsonl` 是带分值和标记的配对文本流，[`laelaps`](https://github.com/aREversez/laelaps) 可以把它转成 TMX、SDLTM 或 CSV；这个仓库里不内嵌模型，也不调用 Python。

### 搜索文档，或为检索系统准备数据

`dita-search` 搜索的是读者最终看到的文本：key 已填入，conref 在引用处展开，DITAVAL 已应用，支持英文和中文。每条命中都是一个文本块，带有文件和行号、抵达它的发布路径，以及文本被复用时的出处提示：

```
dita-search query "click start"
```

```
topics/welcome.dita:6: Click on Start to open the application.
  Acme Solver User Guide > Welcome to Acme Solver
1 hit
```

```
dita-search query "cover"
```

```
topics/setup/installation.dita:6: Do not remove the cover while the device is on.
  Acme Solver User Guide > Setting up Acme Solver
topics/welcome.dita:8: Do not remove the cover while the device is on.  (written at topics/setup/installation.dita:6)
  Acme Solver User Guide > Welcome to Acme Solver
2 hits
```

中文查询同样可用：`dita-search query 工作区权限` 按字匹配，带引号的 `"同步失败"` 则要求原文中连续出现。保存下来的索引无需重新读取项目就能回答查询，但编辑之后需要重新构建：

```
dita-search index --out search-index.json
dita-search query installer --index search-index.json
```

要接检索系统（向量嵌入、向量库、问答引擎）时，`dita-search chunks` 会按章节和文本块边界把文本切成 JSON Lines，带上稳定的 id、标题路径和语言，嵌入模型留在工具集之外：

```
dita-search chunks --out chunks.jsonl
```

## 工具

| 包 | 作用 | npm |
| --- | --- | --- |
| [`dita-check`](packages/dita-check) | 当 DITA map 出现断掉的引用、未定义的 key 或重复的 ID 时让构建失败，也可以检查项目自己的禁用词列表。 | [![npm](https://img.shields.io/npm/v/dita-check)](https://www.npmjs.com/package/dita-check) |
| [`dita-fix`](packages/dita-fix) | 修复项目：把断掉的引用指向实际存在的文件；重命名或移动文件、文件夹时同步改写所有引用。不加 `--write` 只展示将要做的修改。 | [![npm](https://img.shields.io/npm/v/dita-fix)](https://www.npmjs.com/package/dita-fix) |
| [`dita-mcp`](packages/dita-mcp) | MCP 服务器，回答 AI Agent 关于 DITA 项目的问题：哪里坏了、谁用了这个文件、某个 key 是什么意思、重命名会改什么、某句话在哪里。 | [![npm](https://img.shields.io/npm/v/dita-mcp)](https://www.npmjs.com/package/dita-mcp) |
| [`dita-text`](packages/dita-text) | 把 DITA 项目导出为 JSON Lines，每个文本块一条记录，带文件、行号、元素和语言：复用内容只在书写处出现一次，key 已填入，代码块跳过。供术语检查、翻译记忆库报告和语料构建使用。 | [![npm](https://img.shields.io/npm/v/dita-text)](https://www.npmjs.com/package/dita-text) |
| [`dita-corpus`](packages/dita-corpus) | 把两个语言版本的文本配对成翻译记忆库：文件按路径配对，文本块在两侧有相同 id 时按 id 配对，两侧元素和顺序完全一致时按位置配对，其余都连同原因列出。配对结果写成 JSON Lines，未配对的写成 CSV 报告。 | [![npm](https://img.shields.io/npm/v/dita-corpus)](https://www.npmjs.com/package/dita-corpus) |
| [`dita-search`](packages/dita-search) | 对读者最终看到的文本做关键词搜索：conref 和 key 已填入，DITAVAL 已应用，支持英文和中文。每条命中都是一个带文件和行号的文本块，并说明复用文本写在哪里。可以直接查询项目或已保存的索引，也能把文本切成块（JSON Lines）供检索系统使用。 | [![npm](https://img.shields.io/npm/v/dita-search)](https://www.npmjs.com/package/dita-search) |

每个包的 README 都有完整的选项、输出格式、限制和故障排查表。

## 库

下面两个不是命令。它们封装了上面这些工具共用的逻辑，单独发布是为了让工具可以依赖它们。

| 包 | 作用 | npm |
| --- | --- | --- |
| [`dita-project`](packages/dita-project) | 工具共用的项目加载逻辑（根目录、读取边界、DITAVAL、路径和文件名大小写），以及 `dita-check` 与 `dita-mcp` 共用的检查规则。 | [![npm](https://img.shields.io/npm/v/dita-project)](https://www.npmjs.com/package/dita-project) |
| [`dita-refactor`](packages/dita-refactor) | `dita-fix` 和 `dita-mcp` 共用的项目修改逻辑：链接修复或重命名的修改计划，以及在根目录内执行该计划，逐个原子替换文件，失败时恢复已写入的文件。 | [![npm](https://img.shields.io/npm/v/dita-refactor)](https://www.npmjs.com/package/dita-refactor) |

## 快速开始

```
npx dita-check docs/guide.ditamap                       # 发现断掉的引用就让构建失败
npx dita-fix links --map docs/guide.ditamap             # 展示修复计划；加 --write 才会执行
npx dita-text --map docs/guide.ditamap --out feed.jsonl # 导出项目文本，每个文本块一条 JSON 记录
```

`dita-mcp` 由 MCP 客户端启动，而不是在终端里直接运行；配置方式见它的 [README](packages/dita-mcp)。每个包的 README 都有完整的选项说明。

## 各包如何协作

```
dita-project   <-  dita-check, dita-text, dita-fix, dita-mcp      （加载和检查项目）
dita-project   <-  dita-refactor                                  （加载要修改的内容）
dita-refactor  <-  dita-fix, dita-mcp                             （修改项目）
dita-text      <-  dita-check, dita-corpus, dita-search           （项目的文本）
dita-search    <-  dita-mcp                                       （在 Agent 会话中搜索）
```

读取项目和修改项目各自只有一处实现，因此 `dita-fix` 执行的修复和 `dita-mcp --allow-write` 执行的同一项修复，产出的项目逐字节相同。

## 开发

本仓库每个工具或库对应一个包。每个包独立构建、测试和发布；`dita-check`、`dita-text`、`dita-fix`、`dita-mcp` 和 `dita-refactor` 依赖 `dita-project`，所以它最先发布；`dita-refactor` 先于 `dita-fix` 和 `dita-mcp` 发布，`dita-text` 先于 `dita-check`、`dita-corpus` 和 `dita-search` 发布，`dita-search` 先于 `dita-mcp` 发布。版本号和变更日志都在各自的包里，上面的徽章显示的始终是 npm 上的版本。

### 升级 `@dita-viewer/core`

每个包都把 `@dita-viewer/core` 固定在一个确切版本上，保证测试时用的版本就是发布时的版本。要一次性全部升级：

```
npm run bump-core -- 1.8.0
npm run verify
```

脚本会改写每个 `packages/*/package.json` 里的版本固定（只改版本号，诸如 `^1.6.0` 这样的范围会被拒绝），然后让 npm 更新 `package-lock.json`，使解析出的 URL 和完整性哈希都来自 registry。`--dry-run` 只打印将要修改的内容；`--no-lock` 不改锁文件（离线时使用）。每个包仍然各自记录 CHANGELOG 并单独发布。

### 发布

提升版本号和依赖固定，给变更日志条目补上日期，并更新 roadmap 的版本表与状态叙述；其余需要检查的文档见[文档维护策略](docs/maintainer/documentation-policy.md)。提交并推送，然后在那个提交上执行：

```
npm run release -- --dry-run
npm run release
```

它会找出还没有发布到 npm 的包版本，为每个版本推送一个 tag，并等待被依赖的包发布完成后再给依赖它的包打 tag。所有检查都先跑一遍，有检查不通过就什么都不推送；其中一项检查是：如果某个包依赖的已发布版本在打 tag 之后 `src` 又有改动，就拒绝发布，此时要给该依赖也提升版本号。如果发布工作流失败或很慢，在 GitHub 上重新运行工作流，再执行一次该命令。

### 构建

`npm run build` 在根目录运行 `tsc -b`。包的编译顺序由各个 `tsconfig.json` 的 `references` 决定（四个工具引用 `dita-project`，`dita-fix` 和 `dita-mcp` 还引用 `dita-refactor`，它们都是 composite 项目），所以无论在根目录构建还是在某个包目录里单独执行 `npm run build`，都会先构建它需要的东西，没有改动的包会被跳过。当某个包开始依赖 workspace 里的另一个包时，也要补上对应的 reference；两者不一致时 `scripts/build-graph.test.cjs` 会失败。

### 检查打包产物

在根目录执行 `npm run check:pack` 会把所有 workspace 包一起打包，并用它所依赖的 workspace 包的 tarball 运行每个包的 `check:pack`，所以即使依赖固定在尚未发布到 npm 的版本，也会从 workspace 安装。CI 在推送 tag 前在 Ubuntu 上运行这一步。发布工作流仍然只对 registry 运行单个包的 `check:pack`，验证用户发布后实际拿到的内容。

### 工具间交叉测试

每个包各自测试。`scripts/integration.test.cjs`（属于 `npm test`）会在同一个项目上运行已构建的 `dita-check`、`dita-text`、`dita-fix`、`dita-mcp`、`dita-corpus` 和 `dita-search`，检查它们彼此一致，这是单个包无法验证的：

- `dita-check.json` 给某个 map 指定了 DITAVAL 时，四个工具无论用配置还是命令行（相对路径、带 `.` 段的路径、绝对路径）都会过滤同样的内容，且调用时给出的 DITAVAL 优先；
- 使用不同 DITAVAL 的两个 map 是两个出版物：能看到 DITAVAL 排除内容的那个 map 不会把它交给另一个 map；
- 两个 map 的 DITAVAL 对同一个 key 定义不同时，`dita-text`、`dita-search`、`dita-mcp` 的 `search` 工具和 `dita-corpus` 各自拿到对应 map 的文本；
- `dita-fix` 和 `dita-mcp --allow-write` 执行的断链修复、文件重命名和文件夹重命名（包括文件夹里没有任何 map 引用到的文件），产出的项目逐字节相同；
- `dita-text` 为某一侧输出的每个文本块，要么出现在 `dita-corpus` 的配对中，要么被计为未配对；给某一侧指定的 DITAVAL 只作用于该侧；命令输出的配对与它的库用两份文本流生成的配对一致；
- `dita-search` 输出的命中就是它的库在 `dita-text` 读取的文本块中找到的命中；被 DITAVAL 排除的文本不会进入索引；保存的索引给出的答案与直接查项目一致。

它检查的是每个工具说它看到了什么，而不是它怎么说，所以只改措辞不会让它失败。运行它需要先构建各个包，`npm run verify` 已经包含构建步骤。

### 性能检查

`npm run perf` 用固定种子在临时目录里生成一个项目（50 个 map、约 3000 个主题，包含 key、conref、交叉引用和少量断链；生成脚本是 `scripts/perf/generate.cjs`），对它运行 `dita-check`、`dita-text`、`dita-fix links` 的试运行、`dita-search index` 和 `query`，以及 `dita-corpus`（与一份标为 `zh-CN` 的副本配对），并核对它们报告的内容与生成器写入的内容是否一致：读取的文件数、按类别统计的发现数、文本记录数、修复数和剩余引用数、索引的文本块数、命中数和配对数。它会打印每一步的耗时；其中查询时间包含加载已保存的索引，语料配对时间包含读取两侧。生成的项目不会被提交。运行前必须先构建各个包（`npm run build`）。

耗时会被打印，但只有在超过 `scripts/perf/budgets.json` 中设定的宽松预算时才让运行失败，因为过紧的实际耗时限制会在繁忙的 runner 上误报，也说明不了工具本身的问题。这项检查真正关注的是各项计数。`--` 之后的选项有：`--topics`、`--maps`、`--seed`、`--no-budget`、`--keep`（保留生成的项目并打印其位置）。

它不属于 `npm test` 或 `npm run verify`，也不在 CI 矩阵里：`Perf` 工作流需要手动启动，只在 ubuntu 上运行。属于 `npm test` 的 `scripts/perf.test.cjs` 只检查生成器是否确定性输出，以及运行器在小项目上与各工具的结论是否一致。

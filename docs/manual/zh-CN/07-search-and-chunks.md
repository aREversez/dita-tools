<!-- source: docs/manual/07-search-and-chunks.md @ 302e6c0b5c8cee0c66710b42c045a6904126158b -->

[English](../07-search-and-chunks.md) | 简体中文

# 搜索与检索分块

`dita-search` 按已发布主题的读者视角回答“这句话在哪里”。它搜索读者最终看到的文本——key 已填入、conref 在引用处展开、DITAVAL 已应用——支持英文和中文，也可以把同一份文本切成块，供检索系统使用。

它有三个子命令：

```
dita-search query <words> [options]      # search a project or a saved index
dita-search index --out <file> [options] # save the index
dita-search chunks [options]             # write the chunk feed
```

## 搜索的是什么

文本来自 `dita-text` 的搜索导出（`buildBlocks`），它有意与普通文本流不同：

- 复用文本**在读者遇到它的地方**报告，也就是复用它的主题里，并用 `reuse` 说明文本原本写在哪里。（对于由 key 提供的文本，`reuse` 指向 key 定义。）
- 代码块是 `kind: "code"` 的文本块，也会被搜索，但排名更低；其余是 `prose`。
- 如果某个文件只是被 map 到达用于复用（conref 目标或仅资源的 keydef），它本身不会产生文本块；它的文本会在复用它的主题里被遇到，而没有任何地方复用的文本则搜不到。
- 每个文本块都知道所属主题、外层小节、发布路径（`breadcrumbs`）、分组（表格/列表/步骤的行或项，带行号）和 map。`keyed` 把由 key 提供的文本范围映射到对应的 key 定义。
- 无法读取的主题会列为未读取；它们的文本不在索引里。

DITAVAL 像在其他地方一样生效：使用不同 DITAVAL 的两个 map 是两个出版物，被两者同时发布的主题会按 map 分别索引，被 DITAVAL 排除的分支不会添加面包屑。

## 查询语法

- **词**：每个词都必须在文本块里。`save as` 要求两个词都在。
- **短语**：用引号括起来的 `"a phrase"` 要求这些词按顺序相邻出现。shell 必须把引号传进去（`'"save as"'`）。
- **前缀**：词尾的 `*`（`install*`）。
- **不支持** OR、NOT、模糊匹配或正则表达式。
- 词内部的连字符、斜杠和点属于词的一部分；`C++` 和 `C#` 会被切分成 `c`。
- 文本和查询按相同方式切分：转小写、NFKC 规范化（全角词能匹配对应的 ASCII 形式），每个汉字都是独立的词。不带引号的中文查询词会被词典切分成若干词，这些词都必须存在，顺序不限、可以不相邻（`工作区权限` 能找到 `工作区访问权限`）；要精确匹配字符串，请把字符放进引号（`"同步失败"`）。

命中按文本块的 BM25 排名：主题标题权重三次，小节标题和简短描述两次，代码 0.7，相邻的查询词会加分。分数相同时按文件和行号排序，所以同一个项目每次得到相同顺序。

## 执行查询

```
dita-search query "click start" --map maps/guide.ditamap
```

```
topics/welcome.dita:6: Click on Start to open the application.
  Acme Solver User Guide > Welcome to Acme Solver
1 hit
```

命中按 `file:line: snippet` 打印，方便编辑器打开；随后每条发布路径缩进一行：map 标题、到主题为止的各级标题，再到小节。文本由 conref 带入的命中末尾会有 `(written at file:line)`。计数输出到标准错误。加 `--json` 时输出 `{"total": n, "hits": [...]}`，包含完整字段：`file`、`line`、`element`、`kind`、`score`、`topic`、`section`、`snippet`、`matches`（在 snippet 中的偏移）、`maps`、`breadcrumbs`、`outerTopics`、`reuse` 和 `keys`。

查询范围选项与 `dita-text` 相同：

| 选项 | 含义 |
| --- | --- |
| `--map <file>` | 起始 map，相对于当前文件夹；可重复。默认取 `dita-check.json` 里的 map。 |
| `--root <dir>` | 允许读取的范围。默认取配置里的 root，否则取第一个 map 所在仓库。 |
| `--ditaval <file>` | 对本次运行的所有 map 应用一个 DITAVAL。 |
| `--config <file>` | 要读取的配置文件。默认是当前文件夹里的 `dita-check.json`。 |

相对路径从当前文件夹读取，而不是从 `--root` 读取：请在项目文件夹里运行，或者给出绝对路径。

缩小范围与分页：

| 选项 | 含义 |
| --- | --- |
| `--index <file>` | 查询已保存的索引，而不是读取项目（不能与上面那些选项一起用）。 |
| `--lang <code>` | 只查这种语言的文本（`en` 匹配 `en-US`）。读取项目时，没有语言的文本会当作这种语言。 |
| `--in <path>` | 只查路径以它开头的文件。 |
| `--kind <kind>` | `prose` 或 `code`。 |
| `--element <tag>` | 只查以这个标签名书写出的元素（`p`、`title` 等）；可重复。 |
| `--limit <n>`、`--offset <n>` | 对命中分页；默认 limit 为 20。 |
| `--json` | 输出 JSON 而不是文本行。 |

退出码：`0` 表示完成（没有命中也是完成），`1` 表示 map 到达的某个主题无法读取（命中或文件仍会写出，运行过程会说明），`2` 表示工具失败或被误用。

## 保存的索引

```
dita-search index --map maps/guide.ditamap --out search-index.json
dita-search query installer --index search-index.json
```

- `index` 把索引写入 `--out`；这是该命令唯一写入的文件。
- 保存的索引存的是文本块而不是词项，带格式记录 `{"format":"dita-search-index","version":3}`；词项在加载时构建，所以在某个 Node 版本上保存的文件会由加载它的版本的切分器来搜索。它还在 `built` 里记录构建信息（`dita-search`、`dita-text` 和 `@dita-viewer/core` 的版本以及时间）。
- 其他格式版本的索引会被拒绝：重新构建它。
- **保存的索引不会察觉源文件已变化。** `query --index` 按构建时的文件内容回答，不管此后主题、map 或 DITAVAL 发生了什么变化。编辑后请重建。（MCP 的 `search` 工具不同：它在内存里保留索引，文件大小或修改时间变化时会重建。）

当您要针对一份快照回答很多查询时（文档门户构建、CI 预览、一批审计），使用保存的索引；编写文档时则直接查询。

## 面向检索的分块文本流

`dita-search chunks` 把项目文本切成片段，供嵌入模型、向量库或问答引擎使用，输出为 JSON Lines。这里不做任何嵌入；模型留在工具集之外，衔接点就是这份文件。

```
dita-search chunks --map maps/guide.ditamap --out chunks.jsonl
```

第一行是格式记录 `{"format":"dita-chunks","version":1}`，之后每个分块一个对象：

```
{"id":"c-4f2a…","textHash":"9b1c…","file":"topics/install.dita","line":12,"endLine":19,
 "topic":{"id":"install","title":"Installing the application"},"section":["System requirements"],
 "kind":"section","text":"System requirements\nThe application requires Windows 11 or later.\nAt least 8 GB …",
 "maps":["guide.ditamap"],"lang":"en-US","prev":"c-1d03…","next":"c-8e77…"}
```

从首个版本起冻结的字段：`id`、`textHash`、`file`、`line`、`topic`、`section`、`text`、`maps`。可能增加的字段：`endLine`、`kind`、`lang`、`prev`、`next` 以及以后新增的字段；忽略不认识的字段。

| 字段 | 含义 |
| --- | --- |
| `id` | `c-` 加 16 个十六进制数字：文件、小节和文本的哈希。上方行号移动时保持稳定；文本变化时改变。同一个小节里出现两次的相同文字会得到不同的 id。 |
| `textHash` | 仅文本的 16 个十六进制数字，使用方可以据此跳过对别处相同文字已经做过的嵌入。 |
| `file`、`line`、`endLine` | 分块出现的位置：文件、第一个文本块的行号、最后一个文本块的行号。由 conref 带入的文本位于复用它的主题。 |
| `topic` | 最近的主题：`id`（如果有）和标题。 |
| `section` | 分块在文件根之下被哪些标题包围：外层主题，然后是小节或示例。在正文顶部为空。 |
| `kind` | `topic`（标题和简短描述）、`section`（小节、示例，或没有小节的正文或其一部分）；对于没有切开且超过大小限制的片段：`group`（分组的行或项）、`code` 或 `block`（段落）。 |
| `text` | 按 `dita-text` 读取方式得到的文本块，用换行符连接。小节的标题是它第一个分块的第一行。代码保留换行。 |
| `maps` | 发布它的根 map。两个 map 发布的主题，如果读出的文本相同则是一个分块，如果 DITAVAL 让它们不同则是两个。 |
| `lang` | 文本块点名的第一个语言，或 `null`。 |
| `prev`、`next` | 同一主题里的相邻分块，两端没有。嵌套主题是它自己的链。 |

切分规则按顺序如下：

1. 一个主题的标题和简短描述是一个分块。
2. 每个小节（或示例，或没有小节的正文）是一个分块。
3. 超过 `--max-chars`（默认 **1200 个字符**，按字符而不是字节计；用 `--max-chars <n>` 设置）的分块会**在文本块边界**切开，绝不切进文本块内部。
4. 超过限制的表格、列表、步骤或定义列表会在行或项之间切开。行或项、代码块和段落从不切开：超过限制的就是它自己一个分块，`kind` 会说明。被切开表格的后续部分不重复它的标题或表头行。
5. 文本没有重叠：一句话只在一个分块里。`prev` 和 `next` 让使用方按需要拼接相邻分块。

复用文本会出现在每一个复用了它的分块里，并且就在该分块所在的小节里：问答引擎从读者所在的位置回答。

分块的已知限制：包含表格的列表，其嵌套关系无法得知，所以这样的列表可能在表格周围被切开；两个相邻且标题相同的小节会靠第二个标题文本块区分，因此当一个图标题重复了它所在小节的标题时，小节会被切开；两个 map 共用的分块，其 `prev` 和 `next` 取第一个 map 的；长段落按设计保持为一个分块。

`chunks` 的选项：上面的位置选项、`--out <file>`（默认标准输出）、`--max-chars <n>`（默认 1200）。退出码：`0` 完成，`1` 某个到达的主题无法读取（文件仍会写出，运行过程会说明分块不完整），`2` 失败或被误用。

## 常见做法

**查找某个功能在哪里有文档：**

```bash
dita-search query "restore factory" --map docs/guide.ditamap --kind prose --limit 5
```

**在另一个进程里基于快照回答问题：** 构建一次索引，查询多次：

```bash
dita-search index --map docs/guide.ditamap --out search-index.json
dita-search query upgrade --index search-index.json --json
```

**给向量库提供数据：** 以适合嵌入模型的大小输出分块，嵌入 `text`，把其他字段作为元数据存储，并用 `id` / `textHash` 避免重复嵌入：

```bash
dita-search chunks --map docs/guide.ditamap --max-chars 800 --out chunks.jsonl
```

**在把查询接入工具之前先检查它：** `--json` 会显示每条命中的分数、小节、面包屑和 `reuse`，通常足以看出某条结果为什么排在前面或者为什么没有匹配。

## 作为库使用

```ts
import { resolveScope } from 'dita-text';
import { buildChunks, buildSearchIndex, serializeChunks, SearchIndex } from 'dita-search';

const scope = resolveScope({ root: '.', maps: ['maps/guide.ditamap'] }, undefined, process.cwd());
const { index, skipped } = await buildSearchIndex(scope, { lang: 'en-US' });
index.query('save as', { kind: 'prose', limit: 10 });
const { chunks } = await buildChunks(scope, { maxChars: 800 });
const again = SearchIndex.fromJSON(JSON.parse(fs.readFileSync('search-index.json', 'utf8')));
```

字段说明和“一次只调用一个”的规则见 [dita-search README](../../../packages/dita-search/README.md#the-library) 和 [dita-text README](../../../packages/dita-text/README.md#blocks-for-search-buildblocks)。

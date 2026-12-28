<!-- source: docs/manual/06-text-and-translation.md @ 302e6c0b5c8cee0c66710b42c045a6904126158b -->

[English](../06-text-and-translation.md) | 简体中文

# 文本、术语与翻译

有两个工具处理的是项目的**文本**，而不是链接：

- `dita-text` 把项目转成一维的文本流：每个文本块一条 JSON 记录，带文件、行号、元素和语言。
- `dita-corpus` 把两个语言版本的文本流配对成双语语料，供翻译记忆库使用。

同一份文本也是 `dita-check` 术语检查读取的内容（见[在 CI 中检查项目](03-ci-checks.md#禁用词terms)），也是 `dita-search` 的基础（见[搜索与检索分块](07-search-and-chunks.md)）。

## 文本流的用途

直接按 XML 处理 DITA 项目很困难：同一句话可能只写一次却在四十个地方复用，产品名放在 key 里，还有一部分内容会被 DITAVAL 过滤掉。直接读 XML 会得到错误的数量和错误的用词。文本流为所有使用方一次性解决这个问题：

- 复用内容（`conref`、`conkeyref`、`conrefend`）**只在书写处报告一次**。写一次、在四十个主题里复用的句子只有一条记录。
- **key 会被填入**：使用主题所在 map 的键空间，记录会在 `keys` 里点名这些 key。
- **应用 DITAVAL**：被排除的元素，以及只能通过被排除的引用到达的主题，都会被略过。
- 代码块、XML 注释、索引项、prolog 及其他元数据会被略过。
- 文本会被压平：行内标记融入句子，连续空白合为一个空格，`menucascade` 的各项用 ` > ` 连接。

使用方包括术语检查、翻译记忆库报告、双语语料，以及您自己的脚本。

### 实际文本流示例

```
dita-text --map maps/guide.ditamap
```

```
{"format":"dita-text","version":1}
{"file":"topics/setup/installation.dita","line":4,"element":"title","lang":"en-US","text":"Setting up Acme Solver","keys":["product"]}
{"file":"topics/setup/installation.dita","line":6,"element":"p","id":"warn","lang":"en-US","text":"Do not remove the cover while the device is on."}
{"file":"topics/welcome.dita","line":4,"element":"title","lang":"en-US","text":"Welcome to Acme Solver","keys":["product"]}
{"file":"topics/welcome.dita","line":6,"element":"p","lang":"en-US","text":"Click on Start to open the application."}
```

注意 `welcome.dita` 用 conref 复用的段落没有出现第二次，而 `<keyword keyref="product"/>` 变成了 `Acme Solver`，并带有 `keys: ["product"]`。

| 字段 | 含义 |
| --- | --- |
| `file` | 文本书写所在的文件，相对于根目录，使用 `/`。 |
| `line` | 元素开始的行号，从 1 开始计。 |
| `element` | 书写时的标签名（`p`、`li`、`title`、`entry`、`cmd` 或特化元素的名称）。 |
| `id` | 元素的 `@id`（如果有）。语料配对会用到它。 |
| `lang` | 元素或最近祖先的 `@xml:lang`，其次 map 的，再次 `--lang`；都没有时为 `null`。 |
| `text` | 压平后的文本。 |
| `keys` | 为文本提供了一部分内容的 key（如果有）。 |

什么算一个文本块：

- 承载正文的元素：段落、标题、列表项、定义、表格单元格、note、简短描述、`cmd`、图片 alt 文本、术语条目的词条和定义（`glossterm`、`glossdef`）、参数列表的词条和说明（`pt`、`pd`）、危险声明的各部分（`typeofhazard`、`consequence`、`howtoavoid`），以及能在其他元素旁边承载文本的容器（`body`、`section`、`div`）。判断依据是基类型而不是标签名，所以当特化元素在文件里写出了 `@class` 时，它也是一个文本块。
- 文本块里的文本块会在外层之后单独成为一条记录；外层只保留它直接承载的文本。
- 行内元素（`b`、`ph`、`codeph`、`uicontrol`、`xref` 等）留在句子里。这个命令的文本流里，类代码行内元素也会留下；术语检查会请求一个省略它们的变体。

文本流的限制：

- 只读取主题。存在 **map** 里的标题、导航标题和简短描述（`topicmeta`）不在文本流里。
- 不从图片、元素属性或 `<foreign>` 内容里提取文本。
- 生成的文本（note 的标签、空链接从其目标借来的标题）不在源文件里，也不报告。
- 没有任何 map 到达的主题不报告任何内容——即使某个到达的主题用 conref 引用了它。

### 选项与退出码

```
--map <file>      a map to start from; may be given more than once
--root <dir>      what may be read
--ditaval <file>  apply a DITAVAL file to every map of the run
--config <file>   read this config file instead of dita-check.json
--lang <code>     language of text that neither its topic nor its map gives one
--out <file>      write the feed to this file instead of standard output
```

| 退出码 | 含义 |
| --- | --- |
| `0` | 没有主题失败（关于推测根目录的警告仍保持 `0`；文本流可用）。 |
| `1` | 某个到达的主题无法读取、无法解析或不是 UTF-8；文本流包含其余部分，stderr 说明是哪一个。 |
| `2` | 命令失败。 |

没有填入任何内容的引用（conref 目标缺失、key 未定义）会在 stderr 上给出带文件和行号的警告；周围的文本仍会被报告。真正让构建失败的是 `dita-check`。

### 安全地读取文本流

- 第一行是格式记录：`{"format":"dita-text","version":1}`，即使是空文本流也会存在。把多份文本流拼接起来的文件，每一部分都会有一条记录；无论它们出现在哪里都要跳过。
- 冻结字段：`file`、`line`、`element`、`text`、`lang`。改动其中任何一个都是破坏性变更，会提升 `version`。
- 可选字段（如 `id`、`keys`）以及以后新增的字段只会增加；忽略您不认识的字段。
- 如果使用方看到比它认识的更高的 `version`，请停止并说明，而不是继续读取。

### 作为库使用

程序可以从 `dita-text` 导入 `buildFeed`、`buildBlocks` 和 `resolveScope`。`buildFeed(scope, { lang, inlineCode: 'omit' })` 生成术语检查用的变体，会省略类代码行内元素。一次只等待一个调用完成，再开始下一个：`@dita-viewer/core` 的读取根目录是进程级全局状态。完整 API 见 [dita-text README](../../../packages/dita-text/README.md#as-a-library)。

## 用 `dita-corpus` 构建双语语料

`dita-corpus` 读取两个语言的 DITA 项目（每一侧都按 `dita-text` 的方式读取）并配对文本块。翻译记忆库里配错一对的代价比漏配一对更高，所以它只在有依据的地方配对，其余全部连同原因列出。

```
dita-corpus --src-map en/guide.ditamap --src-root en --src-lang en-US \
            --tgt-map zh/guide.ditamap --tgt-root zh --tgt-lang zh-CN \
            --out pairs.jsonl --report unmatched.csv
```

每一侧有自己的选项：`--src-map` / `--tgt-map`（可重复）、`--src-root` / `--tgt-root`、`--src-lang` / `--tgt-lang`，还可以选 `--src-ditaval` / `--tgt-ditaval`。其他选项：`--out <file>`（配对流，默认标准输出）、`--report <file>`（未配对文本块写成 CSV）、`--fail-on-unmatched`、`-h`、`-v`。没有配置文件。

两个根目录必须设置得当，使它们下面的路径能够对应：文件按各自根目录下的路径配对。如果一侧的根目录是仓库、另一侧是某个语言文件夹，就什么都配不上。发生这种情况时 README 的故障排查表会说明（`no file is on both sides`）。

| 退出码 | 含义 |
| --- | --- |
| `0` | 完成。未配对的文本是一份报告，不是失败。 |
| `1` | 某一侧有主题无法读取，因此语料不完整。优先于 `3`。 |
| `2` | 工具失败或被误用。 |
| `3` | 文本未配对，且给出了 `--fail-on-unmatched`。 |

### 文本块如何配对

1. **文件按路径**精确比较（`A.dita` 和 `a.dita` 是两个文件）。只出现在一侧的文件会连同其中每个未配对文本块一起列出，原因为 `file-only`。
2. **锚点**：同一个文件里，两个具有相同 `@id` 和相同元素的文本块组成一对（`by: "id"`），前提是该 id 在两侧各只使用一次。移动过位置的锚点仍然配对，但不会把文件切分成若干段。
3. **段**：位于锚点之间、没有被 id 配对的文本块会按顺序配对（`by: "position"`），**前提是**两侧的文本块数量、元素和 id 的顺序都相同。否则整个段会以 `run-differs` 列出，并说明差异在哪里。多出一个段落永远不会让后面的内容全部错位。
4. **其他一概不配**：不按文本或长度匹配。

配对相关的决定：

- **语言**：`xml:lang` 与其所在侧的语言不同的文本块（忽略地区）会被略过并列为 `language`。没有语言的文本块会保留。
- **同一文本读到两次**：当两个 map 用不同的 key 定义发布同一主题时，同一个文本块可能出现两份文本不同的版本；此时整个文件会列为 `ambiguous-file`，而不是猜测哪份对应哪份。仅仅共用一行的文本块（例如表格行里的单元格，或写在同一行的两个段落）不是副本，会按顺序配对。
- **配对上的标记**：`length-ratio`（两侧文本长度相差超过十倍，且较长的一方至少 20 个字符）、`numbers-differ`（数字不同；每一侧按其语言的写法读取：英文 `1,000.5` 即德文 `1.000,5`、法文 `1 000,5`；全角数字同样计入；`10k` 和 `1,5 K` 按千计数；2 到 12 的数字在另一侧可以用英文或中文写出；版本号 `1.10` 不等于 `1.1`；两侧文本完全相同时不标记）、`keys-differ`（两侧点名的其他 key 不同）。一对可以带多个标记，仍然算一对；由质量检查决定丢弃什么。
- **标记看不到的情况**：按位置配对信任两侧保持相同顺序。如果译文交换了两个只有文字不同的段落，配对就是错的，而且没有任何标记。能加 `@id` 时就给文本块加 `@id`，并在有多个连续、外观相似的段落的文件里抽查 `by: "position"` 的配对。

### 配对文本流与报告

`pairs.jsonl` 开头是一条格式记录，写明两侧语言，避免两侧被对调读取：

```
{"format":"dita-pairs","version":1,"src":"en-US","tgt":"zh-CN"}
{"src":{"file":"topics/a.dita","line":3,"element":"p","id":"intro","text":"...","keys":["product"]},
 "tgt":{"file":"topics/a.dita","line":3,"element":"p","id":"intro","text":"..."},
 "by":"id","flags":[]}
```

冻结字段：`src.file`、`src.line`、`src.element`、`src.text`，`tgt` 的相同字段，以及 `by`（`"id"` 或 `"position"`；对 `position` 的信任要更低）。其他字段都可能增加。扩展名 `.jsonl` 也是文本流用的；请通过第一行的 `format` 字段区分。

[`laelaps`](https://github.com/aREversez/laelaps) 把这份文本流读取为双语来源：`biconvert pairs.jsonl -o corpus` 会在每一对内部对齐句子（绝不跨对），并写出 TMX、SDLTM 或 CSV。语言取自第一行。这里没有任何代码调用 Python 或内嵌模型；文本流就是全部接口。

报告是带字节顺序标记的 CSV（电子表格会按 UTF-8 打开），每个未配对文本块一行：`side,file,line,element,code,reason,text`。文本截断到 200 个字符；以 `=`、`+`、`-`、`@` 或制表符开头的 `file` 或 `text` 会在前面加一个引号，避免电子表格把它当成公式。

### 双语仓库示例

如果仓库把两种语言放在能够对应的路径下：

```
docs/
  en/guide.ditamap
  en/topics/install.dita
  zh/guide.ditamap
  zh/topics/install.dita
```

```bash
dita-corpus --src-map docs/en/guide.ditamap --src-root docs/en --src-lang en-US \
            --tgt-map docs/zh/guide.ditamap --tgt-root docs/zh --tgt-lang zh-CN \
            --out pairs.jsonl --report unmatched.csv

# open unmatched.csv to see what has no counterpart and why
# then hand pairs.jsonl to the downstream tool (laelaps or your own)
```

### 完整示例：从两个文件夹到检查过的语料

译文里有一个数字写错了，还多出一个原文没有的段落：

```xml
<!-- en/topics/install.dita -->          <!-- zh/topics/install.dita -->
<p id="req">You need 4 GB of memory.</p>  <p id="req">需要 8 GB 内存。</p>
<p>Run the installer.</p>                 <p>运行安装程序。</p>
                                          <p>按提示操作。</p>
<p>Restart the computer.</p>              <p>重新启动计算机。</p>
```

**1. 运行。**

```bash
dita-corpus --src-map en/guide.ditamap --src-root en --src-lang en-US \
            --tgt-map zh/guide.ditamap --tgt-root zh --tgt-lang zh-CN \
            --out pairs.jsonl --report unmatched.csv
```

```
2 pairs (1 by id, 1 by position); 5 blocks not paired (2 source, 3 target) in 1 file; 1 flagged for review
```

**2. 看标记。** 在 `pairs.jsonl` 中，`id="req"` 那一对带有 `numbers-differ`：原文 4 GB，译文 8 GB。这是需要改正的翻译错误，不是配对错误。

**3. 看报告。** `unmatched.csv` 为五个文本块各列一行，例如：

```
src,topics/install.dita,7,p,run-differs,"2 blocks on the source side, 3 on the target side, after anchor ""req""",Run the installer.
```

多出一个段落时，`req` 之后的整段都不配对，而不是让后面的每一对错位。

**4. 修改源文件。** 改正数字，并给两侧对应的段落加上相同的 id（`id="run"`、`id="restart"`）。再运行一次：

```
4 pairs (3 by id, 1 by position); 1 block not paired (0 source, 1 target) in 1 file
```

剩下的就是那个多出的段落，在目标侧列为 `run-differs`。确认是原文漏写还是译文应删去，然后把 `pairs.jsonl` 交给 `laelaps` 或您自己的工具。

如果某一侧有意按出版物过滤掉部分内容，用 `--src-ditaval` / `--tgt-ditaval` 给那一侧指定自己的 DITAVAL；它只作用于那一侧。

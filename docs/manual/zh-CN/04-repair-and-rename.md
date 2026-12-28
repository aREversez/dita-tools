<!-- source: docs/manual/04-repair-and-rename.md @ 302e6c0b5c8cee0c66710b42c045a6904126158b -->

[English](../04-repair-and-rename.md) | 简体中文

# 修复链接与重命名文件

`dita-fix` 会修改项目：它修复指向不存在文件的引用，也可以重命名或移动文件、文件夹，并同时改写所有指向它的引用。它是 `dita-mcp` 为 Agent 提供预览和应用能力的命令行版本；两者通过同一个库写入，所以结果逐字节相同。

## 安全模型

- **默认试运行。** 每条命令都会展示将要修改的内容，在传入 `--write` 之前不写入任何文件。
- **最小修改。** 只有引用文本会改变。文件里的其他内容逐字节保留：换行符、BOM、DOCTYPE、空白。
- **限制在根目录内。** 无论是通过 `../`、绝对路径还是符号链接，都不会写入读取根目录之外。
- **拒绝过时文件。** 读取和写入之间发生变化的文件会被拒绝，此时任何文件都不会写入。
- **单文件原子，跨文件回滚。** 每个文件都通过同级临时文件和重命名来替换，所以中断的写入不会留下被截断的文件。如果某一步中途失败，或最后的移动被拒绝，已经写入的文件会恢复为原来的文本，错误信息也会说明。如果某个文件无法恢复，或者在写入后被别人修改，它会被原样保留并在错误里点名。
- **进程被终止时，跨文件并非全有或全无。** 进程在写两个文件之间被终止，可能留下只应用了一部分的计划，以及文件旁边的临时同级文件。对此没有恢复机制。请在版本控制下运行，并在提交前审阅差异。

不同子命令的退出码不同：对 `links` 来说，`0` 表示找到的问题都已修复（或都可修复），`1` 表示有些引用需要人工决定；`rename` 成功时以 `0` 退出（带不带 `--write` 都一样）。命令本身失败时两者都以 `2` 退出。

## `dita-fix links`：修复断掉的引用

它会在 map 到达的每个文件里查找指向不存在文件的引用（`href`、`conref`、`conrefend`、`data`、`longdescref`），并在根目录下搜索同名的文件：

| 存在的情况 | `links` 的处理 |
| --- | --- |
| 恰好一个同名文件 | 把引用指向它。 |
| 只有一个仅大小写不同的文件 | 列出它。在 Linux 上这是另一个文件，所以只有加上 `--accept-case` 才会修复。 |
| 多个同名文件 | 列出候选，最合适的排在前面。由人来选择。 |
| 没有同名文件 | 列出它。 |
| 位于 `.gitmodules` 声明的 git submodule 内 | 列出它和候选，从不按名称修复：submodule 之外的同名文件是另一个文件。 |

候选的选择来自 core（`proposeFixes`），与 VS Code DITA Viewer 提供的是同一套。只有在答案明确时才会修复引用；其余的全部列出，从不猜测。文件名在所有系统上都按 Linux 的方式比较。查找 submodule 文件夹时，会读取缺失文件各级上层目录中的 `.gitmodules`，包括 root 之上的目录，因此 root 可以是仓库内的子目录。`conkeyref` 旁边的 `conrefend`（没有 `conref` 回退时）不是独立的引用：DITA 1.3 会用 key 指向的主题替换它的文件和主题，所以 `links` 既不检查也不修复写在那里的路径。

搜索覆盖根目录下的所有文件夹，但不包括 `node_modules`、`.git`，以及直接位于顶层的构建文件夹（`out`、`dist`、`build`、`temp`）。无法读取的文件夹会在警告里点名，此时不会按名称修复任何引用：如果目录树有一部分不可见，就无法知道哪个名称是唯一的。这些引用会被列出。

```bash
# see the plan
dita-fix links --map maps/guide.ditamap

# see the edits with line and column
# topics/welcome.dita:7:24  installation.dita -> setup/installation.dita

# apply it
dita-fix links --map maps/guide.ditamap --write

# also accept a file that differs only in the case of its name
dita-fix links --map maps/guide.ditamap --accept-case --write
```

需要知道的限制：

- 只在 map 到达的文件里查找引用。没有任何 map 到达的文件里的断链不会被发现；在 `dita-check.json` 里设置 `"orphans"` 并先运行 `dita-check`，看看这类文件是否存在。
- 本次运行带有 DITAVAL 时（`--ditaval`，或配置里按 map 指定），被 DITAVAL 排除的内容里写的引用不会被检查，与 `dita-check` 一致。警告会说明略过了多少条。要连这些一起修复，就去掉 DITAVAL 再运行。
- 命令修复有把握的引用，列出其余的。加上 `--write` 时，它会应用找到的修复，但由于仍有引用留下，退出码仍是 `1`：请决定如何处理列出的引用（手动改 map 或删掉该引用），然后重新运行。

在工具之外移动文件后的典型循环：

```bash
dita-check                                   # shows missing references and suggests dita-fix links
dita-fix links                               # inspect the plan
dita-fix links --write                       # apply
dita-check                                   # should now be clean (or only unrelated findings)
```

## `dita-fix rename`：移动文件或文件夹并改写引用

`dita-fix rename <from> <to>` 重命名或移动一个文件或文件夹，并改写指向它的每一项引用，包括 `href`、`keyref`、`conref`、`conkeyref` 和 key 定义。被移动文件**内部**的相对引用也会改写，因为它们取决于文件所在的位置。路径相对于当前文件夹。

重命名文件夹时只需写出文件夹名；里面的内容一起移动，其中文件的内部引用也会按新位置调整。`<to>` 之上缺失的文件夹会被创建。

```bash
# preview a move
dita-fix rename topics/setup/installation.dita topics/installation.dita

# apply it
dita-fix rename topics/setup/installation.dita topics/installation.dita --write

# rename and reorganize a whole folder
dita-fix rename topics/old topics/new --write
```

出现以下情况时它会拒绝执行，并且不做任何修改：

- `<from>` 不存在；
- `<to>` 已存在（不覆盖任何内容）；
- 任意一个路径在根目录之外；
- 文件夹会被移入它自己里面；
- 有文件挡在 `<to>` 之上的新文件夹路径上。

与 `links` 的区别：

- **重命名不应用 DITAVAL**，而 `links` 会应用。重命名改变的是每一次构建的源文件，所以被某个 DITAVAL 排除的内容里的引用也会改写。警告会说明 DITAVAL 未应用。这是预期行为。
- **不改写 `dita-check.json`。** 如果它点名了被重命名的文件或文件夹（作为 `map`、`ditaval`、`baseline`、`orphans.ignore` 路径或 `terms` 路径），警告会指出是哪个键；请自行修改该文件。
- **不改写基线。** 如果 `baseline` 列出了被重命名路径下的检查发现，警告会说明有多少条：在那些条目改为新路径之前，`dita-check` 会把它们报告为新增。重命名后请运行 `dita-check --update-baseline`。
- **未到达的文件只点名，不改写。** 引用只在本次运行 map 到达的每个文件，以及被重命名文件夹里的每个文件里改写。根目录下其他未被 map 到达、但含有该重命名会改变的引用的文件，会在警告里点名并给出引用数量，这样移动不会悄悄弄坏另一个根 map、翻译版本或 bookmap。把到达它的 map 一起点名，它就会被改写。无法搜索的文件（不是 UTF-8、文件夹无法读取、文件数超过它查看的 100,000 个上限，或 map 点名了根目录之外、例如经符号链接越出根目录的文件）也会被点名。

同样，在 `dita-check.json` 里设置 `"orphans"` 并先运行 `dita-check`，看看是否存在没有任何 map 到达的主题。对于文件夹重命名，Agent 预览之后（见 `dita-mcp`）新增、删除或修改的文件会被拒绝；对命令行来说，计划和执行在同一次运行里完成。

## 选项

```
--map <file>      a map to start from; may be given more than once
--root <dir>      what may be read and written
--ditaval <file>  (links) apply a DITAVAL file to every map of the run
--config <file>   read this config file instead of dita-check.json
--write           make the changes
--accept-case     (links) also repair a name that differs in case only
--json            print the result as JSON
```

完整选项列表和故障排查表见 [dita-fix README](../../../packages/dita-fix/README.md)。

## 高风险重命名的检查清单

1. 运行 `dita-check`（先启用一次 `orphans`），记下已有的检查发现。
2. 不加 `--write` 运行 `dita-fix rename`；阅读修改和每一条警告。
3. 如果警告点名了配置键、基线或未到达的文件，先决定怎么处理再应用。
4. 加上 `--write` 执行。
5. 运行 `dita-check`；如果基线现在把移动后的检查发现报告为新增，运行 `dita-check --update-baseline` 并审阅基线差异。
6. 提交前在版本控制里审阅完整差异。

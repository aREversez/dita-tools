# 04 DITA 处理规则

依据：`dita-project`、`dita-text`、`dita-check`、`dita-refactor` 的源码（`bb2d9cc`）。解析本身由 `@dita-viewer/core` 完成，这里只写本仓库在其上的规则。

## 起点与可达性

所有分析从指定的 root map 出发，沿引用向下读取。map 够不到的 topic 默认看不见：

- `dita-check` 需要设置 `orphans` 才会报告它们。
- `dita-fix rename` 不会改写它们里面的引用，只给出警告。
- `dita-text`、`dita-search` 不包含它们的内容。

## 根目录（root）

root 是允许读取和写入的范围，确定顺序：

1. `--root`，或配置里的 `root`。
2. 第一个 map 向上最近的含 `.git` 的目录。
3. map 所在目录。仓库外且没有指定时，`dita-fix` 和 `dita-mcp` 会尝试扩大它，使 map 引用到的文件落在范围内（不会扩大到磁盘根目录或用户主目录）。`dita-check` 按目录判断，并在结果中标记 `rootGuessed`。

出现“大量文件缺失”时，先检查 root 是不是太窄。指定 `--root` 可避免猜测。

例外：`dita-refactor` 判断断链目标是否在 git submodule 内时，会读取缺失文件各级上层目录中的 `.gitmodules`（可以超出 root，涉及 `dita-fix links`、`dita-mcp` 的 `links_preview`/`links_apply`）；解析交给 core 的 `parseGitmodules`，是否受保护由 core 的 `proposeFixes`（`protectedFolders`）判定。

## DITAVAL

- 配置里可以给每个 map 单独指定。命令行上再次点名同一个 map 时，沿用配置的 DITAVAL。
- `--ditaval` 覆盖配置。
- DITAVAL 不同的 map 是不同的出版物，分开遍历。`check` 能同时处理；`where_used`、`key_lookup`、`rename_preview`、`dita-fix links` 一次只接受一个 DITAVAL。
- 重命名不应用 DITAVAL：被过滤掉的内容里的引用也要改。
- 孤立文件判断使用不过滤的遍历：某个版本排除的 topic 仍属于项目。

## key、conref 与文本归属

- key 按发布它的 map 解析，重复定义时取文档顺序中的第一个。同一 topic 在两个 map 中因 key 不同而文字不同时，两种文字都输出。
- conref 内容有两种口径：`dita-text` 只在书写处记一次（便于术语和翻译）；搜索在出现处记录，并用 `reuse` 指出书写处。
- 填不出内容的 `keyref`、`conref` 记入 `unresolved`。

## 标题

- **原始标题**：直接读单个文件，不解析 key，不过滤。
- **出版物标题**（`topicTitle`）：按那次遍历的 key 和 DITAVAL 得到。同一文件在不同 map 下可以不同。
- **术语条目**（`glossentry`）的标题取自 `glossterm`，不是 `title`；`dita-text` 的搜索块、面包屑和嵌套主题标题都按这个取。
- `topicTitle` 字段只用于展示，不参与基线匹配和退出码。搜索使用的是 `dita-text` 输出的标题文本块，会参与匹配，并在排序中加权（topic title ×3、section title ×2）。

## 文件名与编码

- 文件名**区分大小写**，在 Windows 和 macOS 上也一样。引用写成 `Intro.dita` 而磁盘上是 `intro.dita` 会报缺失，与 Linux CI 一致。
- 非 UTF-8 文件（如 GBK、UTF-16）：规则在 core，宿主提供字节判断 `AnalysisHost.isUtf8`；`dita-check` 与编辑器报 `non-utf8-file` 警告；`dita-text` 等跳过其正文；`dita-fix` 不改写。不做转码。`dita-check` 仍自行解码带 BOM 的 UTF-16 文件以便继续检查，并把它报为 `non-utf8-file`。
- 内容引用循环（`conref`/`conkeyref` 指回自身）：规则在 core 的 `conrefCycleIssues`，`dita-project` 的 `checkCrawl` 通过 `CheckEnv.conrefCycles` 提供本次运行的 DITAVAL、key map 和主题解析器；`dita-check`/`dita-mcp` 与编辑器都按出版物报 `conref-cycle` 错误（与 `dita-text` 的 `(cycle)` 一致），被 DITAVAL 排除的内容不报；`checkNonDita` 关闭时仍会报告。
- `conkeyref` 元素地址、`@longdescref` 目标与 `non-utf8-file` 规则同样在 core（`conkeyrefAddressIssues`、`longdescrefIssues`、`encodingIssues`），由 `runChecks` 从 crawl 与宿主回调执行，编辑器和 CLI 对同一组检查与 DITAVAL 得到相同发现；`dita-project` 只保留按出版物过滤重复 id/key 的规则。

## 基线匹配

一条问题是否“已知”，按文件、类别、消息和出现次数判断，不看行号和严重级别。因此在上方插入几行不会让旧问题变成新问题；重命名文件会。

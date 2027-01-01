<!-- source: docs/manual/03-ci-checks.md @ fb2ac7f77f470f5bcabfdb4c9e6c28bb207ce22d -->

[English](../03-ci-checks.md) | 简体中文

# 在 CI 中检查项目

`dita-check` 只回答一个问题：这个 DITA map 坏了吗？它被设计成 pull request 或流水线里的那道关卡：只要引用、key、id 或团队用词规范里的词有错，就让这一步失败。

## 检查什么

`dita-check` 在 map 以及它到达的每个 map 和主题上运行 `@dita-viewer/core` 的完整性检查：断掉的 `href`、`conref`、`conrefend`、`xref`、`data` 和 `longdescref`；未定义的 key；缺失的图片；指向没有任何 map 到达的主题的链接；表格布局；XML 和 DITA 结构；等等。编辑器与 `dita-check` 共用 core 的规则，因此两者都会报告：

- 当某个 `conkeyref` 的 key 解析到一个文件，而该文件并不包含所指名的元素 id 时，报告 `invalid-id-reference` 错误；
- 当内容引用（`conref`、`conkeyref`）循环指回自身时，报告 `conref-cycle` 错误（即 `dita-text` 警告的 `(cycle)`）；
- 当 `@longdescref` 或 `<longdescref href>` 指向的文件缺失时，报告 `missing-resource` 错误；
- 当 map 或主题不是 UTF-8 编码时，报告 `non-utf8-file` 警告。

在此之外，`dita-check` 还增加了重复的主题 id 和重复的 key（按出版物判断），以及可选的、检查没有任何 map 到达的主题（`orphans`）和禁用词（`terms`）。

它**不**做 DTD 或 RELAX NG schema 校验。这部分仍交给构建里的 DITA-OT 或 schema 校验器。

每条检查发现都在方括号里带一个类别。常见类别如下：

| 类别 | 含义 |
| --- | --- |
| `missing-reference`、`missing-resource`、`incorrect-case-reference` | 项目指名的文件不存在，或文件名仅大小写不同。这些是 `dita-fix links` 可能修复的类别。 |
| `undefined-key` | `keyref`/`conkeyref` 没有匹配到从该 map 可达的任何 key 定义。 |
| `duplicate-id`、`duplicate-key` | 同一个出版物里定义了两次相同的 id 或 key。 |
| `unreferenced-link` | 链接目标没有被任何 map 列出。若目标是 DITAVAL 从 map 中移除的，消息会说明这一点。 |
| `unreferenced-file` | 开启 `orphans` 时：没有任何 map 到达的 `.dita` 文件（第 1 行）。 |
| `invalid-id-reference` | `conkeyref` 指名的元素 id 在目标里不存在。 |
| `conref-cycle` | `conref` 或 `conkeyref` 循环指回自身，引用的内容不会填入。 |
| `non-utf8-file` | 文件不是 UTF-8。 |
| `validation`、`File could not be read` | 文件存在但打不开，因此没有检查其中任何内容。 |
| `terminology` | 开启 `terms` 时：命中了禁用词，消息里会给出替换词。 |
| `orphan-scan-incomplete` | 开启 `orphans` 时：某个文件夹无法读取，所以孤立主题的查找不完整。 |
| `profiling-preference` | 开启 `reportProfilingPreferences` 时：配置的 `profiling` 未定义的属性或取值。 |

其余类别和消息来自 core。`scripts/troubleshooting.test.cjs` 会让各包 README 里引用的消息与代码保持同步。

检查发现计数之后，报告会打印它检查了什么、没有检查什么，这样 `no issues` 不会被理解成比实际更多的东西：

```
no issues
checked: 2 DITA files, starting from 1 map
looked for: missing topics and maps, undefined keys, files that are not UTF-8, ...
not checked: schema validity; topics no map reaches (set "orphans" in dita-check.json)
```

配置了 `terms` 时，“looked for”一行会加上 `forbidden terms`，“not checked”一行会加上 `terms in map titles`，以及有多少文本块没有 `xml:lang`。

## 退出码与失败级别

| 代码 | 含义 |
| --- | --- |
| `0` | 没有达到或超过失败级别的检查发现。 |
| `1` | 项目里存在达到或超过失败级别的检查发现。 |
| `2` | 工具本身无法完成工作：map 不存在、选项错误、配置或基线格式错误、DITAVAL 在根目录之外、map 位于不同仓库等。原因输出到 stderr，stdout 保持为空。 |

`--fail-on error` 是默认值；`--fail-on warning` 连警告也会导致失败。严重级别为 `info` 的检查发现永远不会让构建失败。术语检查的发现默认是警告，除非某条规则写明 `"severity": "error"`，因此开启术语检查不会弄坏本来能通过的构建。

## 输出格式

| 格式 | 用途 |
| --- | --- |
| `text`（默认） | 每条检查发现一行 `file:line: severity: message [category]`，最后是计数。在大多数编辑器和 CI 日志里都能直接跳转到源位置。 |
| `json` | 给脚本用的结构化数据：`maps`、`summary`（按严重级别和类别计数）、`findings`、`refused`，以及可选的 `baseline` 和 `scope`。 |
| `github` | GitHub 注解（`::error`、`::warning`、`::notice`），每种严重级别最多十条，然后跟文本行。 |
| `gitlab` | GitLab Code Quality JSON 数组。 |

- `--json` 是 `--format json` 的另一种写法。
- `--output <file>` 把 `json` 或 `gitlab` 报告写入文件，同时仍把文本报告打印到 stdout，这样任务可以保留文件作为产物，日志也保持可读。无论构建是否通过，文件都会写入。
- 在 `github` 和 `gitlab` 格式中，路径相对于 CI 系统视为项目的文件夹（`GITHUB_WORKSPACE`、`CI_PROJECT_DIR` 或当前文件夹），它可能与读取根目录不同。
- 文本报告还会说明有多少条检查发现是缺失文件引用（`missing-reference`、`missing-resource`、`incorrect-case-reference`），并建议运行 `dita-fix links`。其他格式不带这条提示。

### GitHub Actions

`packages/dita-check` 里的 action 会用 `--format github` 运行命令，并以它的退出码判定该步骤失败：

```yaml
name: DITA
on: pull_request
jobs:
  dita-check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: aREversez/dita-tools/packages/dita-check@dita-check-<version>
        with:
          version: <version>
          maps: |
            docs/guide.ditamap
            docs/admin.ditamap
          baseline: dita-check-baseline.json
```

输入项：`maps`（每行一个；省略则从配置文件读取）、`config`、`root`、`ditaval`、`baseline`、`fail-on`、`working-directory`、`version`。它们作为参数传入，从不作为脚本文本传入。请固定您测试过的版本。

### GitLab CI

```yaml
dita-check:
  image: node:22
  script:
    - npx dita-check@<version> docs/guide.ditamap --format gitlab --output gl-code-quality-report.json
  artifacts:
    when: always
    reports:
      codequality: gl-code-quality-report.json
```

`when: always` 即使任务失败也会上传报告，而失败正是报告最有价值的时候。

### 其他 CI 系统

运行 `dita-check <map>`，让非零退出码使任务失败。脚本需要检查发现时用 `--format json`，需要保留报告产物时用 `--output`。

## 基线

已经有历史问题的项目，可以现在就开始启用检查：先把当前已有的问题记录下来，之后只对新增问题报错：

```
dita-check docs/guide.ditamap --baseline dita-check-baseline.json --update-baseline   # once; commit the file
dita-check docs/guide.ditamap --baseline dita-check-baseline.json                     # in CI from then on
```

或者在 `dita-check.json` 里设置 `"baseline": "dita-check-baseline.json"`。启用基线后，报告只列出新的检查发现，并说明省略了多少条已知问题。

如何判断一条检查发现算“已知”：

- 相同文件、相同类别、相同消息。行号不算在内，所以旧检查发现在文件里往下移动后仍然是旧的；严重级别也不算。
- 同一文件里重复出现的检查发现按次数计算。如果出现次数比基线多，后面行号上的多出部分算新增。
- 被重命名文件里的旧检查发现算新增。重命名后请运行 `--update-baseline`。
- 当一条规则在一个文本块里匹配多次时，术语消息以 `(N times)` 结尾，而消息本身是身份的一部分：计数变化（包括只修了一部分）会让这条检查发现显示为新增，这样剩下没修的内容会被重新审视。
- 基线文件本身是排序好的 JSON，每行一条记录且不含行号，所以无关修改之后刷新它不会产生差异。请提交它。

日常维护：

- `--update-baseline` 会根据当前运行重写文件，包含所有严重级别的检查发现，并以 `0` 退出。请把它和修复放在同一个提交里。
- 问题修复后，基线里仍会列出它们，报告会说明有多少条已知问题已不再出现。
- 基线文件缺失是错误（退出码 2），而不是空基线：写错路径不能让所有旧问题看起来都是新的。

## 在已有项目中启用检查

从“什么都没有”到“CI 对新问题失败”的步骤：

1. 运行 `npx dita-check`，修掉容易修的（大多数缺失引用都能由 `dita-fix links` 修复）。
2. 记录剩下的：运行 `npx dita-check --baseline dita-check-baseline.json --update-baseline` 并提交基线。
3. 添加 CI 步骤（上面的 GitHub Action 或 GitLab 片段）。
4. 在 `dita-check.json` 里打开适合项目的检查：用 `orphans` 找过时主题，用 `terms` 管团队用词规范。
5. 基线清空后，去掉基线，让检查守住所有内容。

升级 `dita-check` 时，如果变更日志说某个检查会报告更多（或更少）问题，运行一次 `--update-baseline`，并在同一个提交里审阅基线差异，这样新增的检查发现会经过判断，而不是被悄悄吸收。

## 发布前检查：从头到尾走一遍

示例项目：

```
guide/
  dita-check.json            { "root": ".", "maps": ["maps/guide.ditamap"], "orphans": true }
  maps/guide.ditamap         列出 welcome.dita 和 setup/installation.dita
  topics/welcome.dita        链接到 installation.dita，而它实际在 setup/ 下
  topics/setup/installation.dita
  topics/old-notes.dita      不在任何 map 中
```

**1. 检查。** 退出码是 `1`，发布要等一下。

```
$ npx dita-check
topics/old-notes.dita:1: warning: File is not reached from the maps that were checked: no map lists it and no reached file links to it [unreferenced-file]
topics/welcome.dita:6: error: Referenced topic not found: installation.dita [missing-reference]
topics/welcome.dita:6: warning: Link target is not referenced in any map: installation.dita [unreferenced-link]
3 issues: 1 error, 2 warnings
...
```

**2. 预览修复。** 在允许任何写入之前，先看清每一处修改。

```
$ npx dita-fix links
3 files read; 1 reference to 1 missing file.

Would repair 1 missing file, 1 reference:
  topics/installation.dita -> topics/setup/installation.dita  (1 reference)

Edits:
  topics/welcome.dita:6:24  installation.dita -> setup/installation.dita

Dry run: nothing was written. Run again with --write to apply.
```

**3. 写入，然后再检查一次。** 这次退出码是 `0`。

```
$ npx dita-fix links --write
...
Done. Review the changes with your version control.

$ npx dita-check
topics/old-notes.dita:1: warning: File is not reached from the maps that were checked: no map lists it and no reached file links to it [unreferenced-file]
1 issue: 1 warning
...
```

**4. 处理剩下的问题。** 这个警告不阻止发布，但需要有人作出决定：把 `old-notes.dita` 加进某个 map、删掉它，或列入 `orphans.ignore`。

如果发布内容经过过滤，请检查实际交付的版本：`dita-check maps/guide.ditamap --ditaval <文件>`。报告最后一行说明没有做模式校验，因此构建时仍需要 DITA-OT 或校验器。

## 没有任何 map 到达的主题（`orphans`）

检查从 map 出发，所以没有任何 map 列出、也没有任何地方链接到的 `.dita` 文件永远不会被看到。在 `dita-check.json` 里设置 `"orphans"` 后，`dita-check` 还会在根目录下查找这类文件，并把每个文件作为 `unreferenced-file` 报告在第 1 行：

```json
{ "orphans": true }
```

或者排除那些本就不该进入任何 map 的文件夹和文件：

```json
{ "orphans": { "ignore": ["docs/templates", "docs/draft.dita"] } }
```

细节：

- 只要一个 map 列出了文件、到达的文件链接到它，或者某个 key 定义点名了它，这个文件就算到达，无论某个 DITAVAL 是否把它排除在某次 map 之外。
- 只查找 `.dita` 文件；点开头的文件夹、`node_modules` 和符号链接会跳过。
- “到达”指被本次运行的 map 到达。多 map 运行中，只被一个未点名的 map 使用的文件也会被报告。
- 根目录下某个文件夹无法读取不会中止查找：其他文件夹仍会被报告，该文件夹会报告为 `orphan-scan-incomplete`。
- 某个文件无法读取则会中止查找：只被它链接到的主题会看起来未被引用。
- 如果根目录本身无法读取，运行以退出码 2 失败。

重命名或修复链接之前，先用 `orphans` 运行一次 `dita-check`：`dita-fix` 只能看到本次运行的 map 到达的文件。

## 禁用词（`terms`）

在 `dita-check.json` 里设置 `"terms"` 后，`dita-check` 还会检查正文里的禁用词和短语，并报告应当替换成什么。它通过 `dita-text` 读取文本，所以 key 会被填入、复用内容只在书写处报告一次、被 DITAVAL 排除的内容会被略过。

术语文件是规则的 JSON 数组：

```json
[
  { "lang": "en", "forbidden": ["click on", "clicks on"], "use": "click" },
  { "lang": "en", "forbidden": ["Javascript"], "use": "JavaScript", "case": true },
  { "lang": "zh", "forbidden": ["登陆"], "use": "登录", "allow": ["登陆舰"], "severity": "error" }
]
```

| 字段 | 含义 |
| --- | --- |
| `lang` | 规则的语言。`en` 匹配 `xml:lang` 为 `en`、`en-US` 或其他 `en-*` 的文本块。没有语言的文本块不检查。 |
| `forbidden` | 一个短语，或该规则禁止的所有形式的列表。不做词干处理。 |
| `use` | 检查发现里给出的替换词。 |
| `case` | `true` 表示精确匹配；默认忽略大小写。用于 `iOS` 或 `JavaScript` 这类名称。 |
| `allow` | 包含禁用文本但本身正确的较长短语，或这类短语的列表；在这些短语内部不报告。与禁用词完全相等的短语会被当作错误。 |
| `severity` | `"warning"`（默认）或 `"error"`。 |

值得知道的匹配规则：

- 文本和术语先做 NFKC 规范化；先去掉软连字符和零宽字符。全角和半角形式视为同一个词。
- 汉字术语会在一串字符内部匹配（中文没有空格），这也是需要 `allow` 的原因。其他术语只按整词匹配；相邻的汉字不会把拉丁词延长。两个汉字之间的空白会被忽略。
- 不支持日语、韩语和泰语：后面跟着助词、或者不写空格的术语通常匹配不到。
- 代码块和类代码行内元素（`codeph`、`filepath`、`cmdname`、`varname`、`apiname`、`option`、`parmname`、`userinput`、`systemoutput`）不检查。`uicontrol` 会检查，所以被当作真实 UI 标签引用的禁用词会在引用标签的地方报告。
- 正文里的 URL 会跳过，包括作为链接文本出现的裸域名。
- 一条规则在一个文本块里匹配多次只算一条检查发现，只有次数大于一时消息里才带计数。检查发现的类别是 `terminology`，消息里不含路径或行号。
- 这个版本不检查 map 标题（`topicmeta`）。
- 工具本身不带任何术语表：每个项目自带自己的列表。

术语文件和 `dita-check.json` 一样被严格读取：不是 JSON 的文件、类型错误、未知键或格式错误的规则都会以退出码 2 结束，并指出文件和规则。所有读取 `dita-check.json` 的工具都接受 `terms` 键，所以同一份配置在 CI 和 `dita-fix`、`dita-text`、`dita-search`、`dita-mcp` 里都能用。

设置了 `terms` 时，`dita-check` 会为了构造文本流再读一遍项目；大项目上这会体现在运行时间上。`scripts/perf` 里的性能检查已为此预留预算。

## Profiling 偏好（`profiling`）

`reportProfilingPreferences` 把内容里的 profiling 属性与项目允许的取值做比较。它默认关闭；在 `checks` 里开启，并在 `profiling` 里写明项目允许什么：

```json
{
  "checks": { "reportProfilingPreferences": true },
  "profiling": {
    "attributes": { "audience": ["admin", "user"], "platform": [] },
    "singleValue": ["platform"]
  }
}
```

| 字段 | 含义 |
| --- | --- |
| `attributes` | 每个 profiling 属性映射到它允许携带的取值。空列表表示定义该属性但不限制取值。 |
| `singleValue` | 一次只允许携带一个取值的属性。 |

检查会报告什么（类别都是 `profiling-preference`）：

- 列表未定义的属性：警告，消息里给出属性和所在元素。
- 属性列表之外的取值：警告，消息里给出属性和取值。
- 单值属性携带了多个取值：警告。
- 检查开启但没有配置任何属性：一条 info 级别的检查发现，说明偏好未配置。

有两处与 Oxygen 一致的例外：`@rev` 从不按偏好判断；某个属性被 subject scheme 枚举时，scheme 的取值取代配置的列表，被 scheme 拒绝的取值是 `subject-scheme-violation` 类别的错误。

这个键和文件其余部分一样被严格读取：未知的键、空的属性名、不是字符串列表的取值、空的 `singleValue` 条目，都会以退出码 2 结束，并指出文件和键。所有读取 `dita-check.json` 的工具都接受 `profiling`，所以同一份配置在 CI 和 `dita-fix`、`dita-text`、`dita-search`、`dita-mcp` 里都能用；真正运行这项检查的是 `dita-check` 和 `dita-mcp`。

## 一次运行多个 map

`dita-check a.ditamap b.ditamap` 在一次遍历中检查两个 map，所以 `a` 链接到、而只有 `b` 列出的主题不会被报告为未被引用。重复的 id 和 key 按出版物判断，因此英文 map 和中文 map 可以一起检查；内容引用循环同样按出版物判断，另一个 map 对某个 key 的不同定义既不会掩盖也不会凭空产生循环。使用不同 DITAVAL 文件的 map 不能共用一次遍历；每个 DITAVAL 文件各自运行，这些 map 彼此看不到对方。两个运行都报告的检查发现只打印一次。配置写法见[项目、根目录与配置](02-projects-and-config.md#多个-map-与-ditaval)。

### 四个 map、两个品牌：完整示例

`acme-docs` 发布两个品牌（`acme`、`oem`），每个品牌有两个构建目标（`web`、`pdf`）。这就有四个 map，与两个品牌 DITAVAL 文件配对：

- `maps/acme-web.ditamap` 和 `maps/acme-pdf.ditamap` 使用 `filters/acme.ditaval`；
- `maps/oem-web.ditamap` 和 `maps/oem-pdf.ditamap` 使用 `filters/oem.ditaval`。

两个 map 共用一个 DITAVAL 没有问题，而且正是它让 acme 的两个目标留在同一次运行里。完整的 `dita-check.json`：

```json
{
  "root": ".",
  "maps": [
    { "map": "maps/acme-web.ditamap", "ditaval": "filters/acme.ditaval" },
    { "map": "maps/acme-pdf.ditamap", "ditaval": "filters/acme.ditaval" },
    { "map": "maps/oem-web.ditamap", "ditaval": "filters/oem.ditaval" },
    { "map": "maps/oem-pdf.ditamap", "ditaval": "filters/oem.ditaval" }
  ]
}
```

`dita-check` 会这样处理它：

- **按 DITAVAL 分组。** 它运行两次遍历：两个 acme map 一起在 `filters/acme.ditaval` 下，两个 oem map 一起在 `filters/oem.ditaval` 下。两组看不到对方的内容。
- **按出版物判断重复。** 只有当同一个根 map 同时到达两个条目时，重复的 id 或 key 才会被报告，因此 acme 和 oem 的 map 可以使用相同的 id 或定义相同的 key，而不会误报 `duplicate-id` 或 `duplicate-key`。在 acme 的那次运行里，`acme-web` 和 `acme-pdf` 仍然是两个出版物：共用一次运行并不会让一个 map 的 id 变成另一个 map 的。
- **共享的检查发现只打印一次。** 两次运行都报告的检查发现（例如两个品牌都到达的某个主题）在报告里只出现一次。
- **查找孤立主题时不加过滤器。** 开启 `orphans` 时，查找会不加过滤地读取全部四个 map，所以任何 map 列出的主题都不算孤立主题。DITAVAL 决定的是每次运行检查什么，而不是什么算作已到达。
- **命令行上保留配对关系。** `dita-check maps/acme-web.ditamap` 会用这一个 map 替换配置里的 `maps`，但由于配置给它们配了对，该 map 仍然沿用 `filters/acme.ditaval`。可以用 `--ditaval <file>` 为这一个 map 覆盖它；`--ditaval` 不能和命令行上的多个 map 一起使用。

通过同一份 `dita-check.json`，Agent 看到的画面相同：`check` 遵循同样的分组并应用 DITAVAL，`project_diagnostics` 列出每个已配置 map 及其 DITAVAL，并按组分别运行，发现的 `.ditaval` 文件报告在 `filters` 下（只是提示，从不猜测配对）。仍有两处不同：术语检查只由 `dita-check` 负责，`project_diagnostics` 不应用 `baseline` 和 `orphans.ignore`。它的摘要报告什么见[与 AI Agent 协作](05-ai-agent.md#project_diagnostics-返回什么)，限制见[需要知道的限制](05-ai-agent.md#需要知道的限制)。

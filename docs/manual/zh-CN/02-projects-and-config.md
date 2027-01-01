<!-- source: docs/manual/02-projects-and-config.md @ fb2ac7f77f470f5bcabfdb4c9e6c28bb207ce22d -->

[English](../02-projects-and-config.md) | 简体中文

# 项目、根目录与配置

这一章解释工具眼中的“项目”是什么、它们如何决定能读取哪些文件，以及它们共用的配置文件。读一遍就够；之后遇到的大多数意外都源自这些规则。

## 工具眼中的项目

一次运行从一个或多个 **map** 出发，并沿着它们遍历。map 能到达的一切都属于这次运行：

- `topicref` 或其他引用列出的主题；
- `conref`、`conkeyref` 或 `conrefend` 引入的主题和元素；
- 键定义（`keydef`）指名的文件；
- 从另一个 map 中引用的 map。

大多数工具不会读取任何 map 都到不了的主题。`dita-check` 在设置了 `orphans` 时会查找这类文件；`dita-mcp` 有 `unreferenced` 工具；`dita-fix links` 只检查可达文件内部。这就是孤立主题可能放上几个月都没人发现的原因。

map 就是出版物。使用不同 DITAVAL 的两个 map 是两个不同的出版物：能看到 DITAVAL 排除内容的那个 map 不会把内容交给另一个。凡是依赖 map 的规则（key 的含义、重复的 id 和 key、文本值），工具都按出版物分别判断。

## 读取根目录

所有工具都只在**根目录**内读取。根目录按以下顺序决定：

1. 命令行上的 `--root <dir>`。
2. `dita-check.json` 里的 `root`。
3. 第一个 map 上方最近的带 `.git` 的文件夹（也就是仓库）。
4. map 不在任何仓库里时，取第一个 map 所在的文件夹。

实际效果是：

- 根目录之外的文件会被当作**不存在**：指向它的引用会在写出该引用的位置报告为缺失，被拒绝的文件会在提示里点名（JSON 输出里则是 `refused`）。作为参数传入的 map 或 DITAVAL 也必须在根目录内。
- 根目录内指向根目录外的符号链接同样会被拒绝。
- 不在仓库里时，回退值是 map 自己的文件夹，它常常比项目窄（`maps/` 旁边还有 `topics/`）。这时如果没有指定根目录，工具会打印警告，说明项目指名的文件没有被读取。请用 `--root` 指定整个项目的文件夹。
- 没有指定根目录且不在仓库里时，`dita-fix` 和 `dita-mcp` 会多做一步：在读取前把根目录扩大，以覆盖 map 指名且实际存在的文件，所以 `maps/` 与 `topics/` 并列的布局通常不加 `--root` 也能用。上面说的拒绝和警告适用于其他工具，对 `dita-fix` 和 `dita-mcp` 则只在某个被指名的文件连扩大后的根目录都覆盖不到时出现，例如被移动主题的旧路径。
- 您亲手指定的根目录不会被二次猜测，也不会收到相关警告。

在仓库里，根目录通常就是仓库根目录，很少需要另行设置。如果文档目录位于一个更大的仓库内部，请把 `root` 设为报告里路径应当相对的文件夹。

## 路径与文件名大小写

- 报告中的路径都相对于根目录，任何操作系统上都使用 `/`。
- 文件名在所有系统上都按 Linux 的方式比较大小写。在 Windows 和 macOS 上 `Intro.dita` 可以按 `intro.dita` 打开；工具会把它报告为缺失文件并指出大小写不对，这样您在本机上的检查或基线与 Linux 上的 CI 结果一致。

## 多个 map 与 DITAVAL

- `--map` 可以给多次，`maps` 也可以在 `dita-check.json` 里写多条。
- 共用同一个 DITAVAL 的 map 会放在一起遍历。一个 map 链接到、另一个 map 列出的主题，在多 map 运行里不会被报告为未被引用。
- 重复的主题 id 和重复的 key 按**出版物**判断：同一项目的英文 map 和中文 map 可以一起检查而不会误报重复，因为没有任何根 map 同时到达二者。
- 一次遍历只使用一个 DITAVAL。使用不同 DITAVAL 文件的 map 会拆成多次运行，彼此看不到对方。建立在一次遍历之上的单 map 工具（例如 `dita-mcp` 的 `where_used`）遇到使用不同 DITAVAL 的一组 map 时会拒绝执行，而不是猜测。
- `--ditaval <file>` 只作用于命令行上随它指定的那一个 map。如果多个 map 需要不同的 DITAVAL，就把每个 map 写成 `dita-check.json` 里的对象：

```json
{
  "maps": [
    "docs/guide.ditamap",
    { "map": "docs/admin.ditamap", "ditaval": "docs/admin.ditaval" }
  ]
}
```

命令行上指定的 map 如果配置文件里也列出了，会沿用配置给它的 DITAVAL，因此手动写 map 不会悄悄检查与 CI 不同的内容。显式给出的 `--ditaval` 会覆盖它。两个品牌、四个 map 的完整示例见[在 CI 中检查项目](03-ci-checks.md#四个-map两个品牌完整示例)。

## key 按 map 生效

key 只有在定义它的 map 里才有意义。当工具询问某个 key（`dita-mcp` 的 `key_lookup` 或 `list_keys`），或把 key 填入文本（`dita-text`、`dita-search`、`dita-corpus`）时，map 就很关键：

- 同一个主题被两个 map 发布时，会分别在两个 map 的键空间里读取。如果两次得到的文本相同，只报告一次；如果某个 key 在另一个 map 里意思不同，两个版本都会报告，并各自标明所属 map。
- key 作用域会给限定名加前缀（`p.name`）。裸 key 需要一个不在任何作用域内的定义；只存在于某个作用域里的定义会连同其作用域一起列出，这样差一点就命中的 key 也能看见。
- 如果 DITAVAL 排除了某个 key 的定义，这个 key 就不存在了，改用该名称的下一个定义。

## 共用配置文件：`dita-check.json`

`dita-check.json` 从命令运行所在的文件夹读取，或从 `--config` 指定的路径读取；文件里的 `root` 和 `maps` 键不会改变加载的是哪个配置文件。它被严格读取：未知的键、未知的检查名、空的 `maps` 或 `terms`，或者类型不对的值，都会以退出码 2 结束，并指出文件和键名。这是有意为之：拼写错误不应该悄悄把您本想关掉的检查留在开启状态。

```json
{
  "root": ".",
  "failOn": "warning",
  "baseline": "dita-check-baseline.json",
  "maps": [
    "docs/guide.ditamap",
    { "map": "docs/admin.ditamap", "ditaval": "docs/admin.ditaval" }
  ],
  "checks": { "reportUnreferencedLinks": false, "reportMultipleRefs": true },
  "profiling": { "attributes": { "audience": ["admin", "user"] }, "singleValue": ["platform"] },
  "orphans": { "ignore": ["docs/templates"] },
  "terms": ["terms.json"]
}
```

| 键 | 含义 | 适用的工具 |
| --- | --- | --- |
| `root` | 允许读取和写入的范围。 | 所有工具 |
| `maps` | 一个路径，或带 `map` 及其 `ditaval` 的对象。 | 所有工具 |
| `checks` | 按核心检查名设置 `true` 或 `false`；未写出的检查保持默认。 | `dita-check`、`dita-mcp` |
| `profiling` | 项目允许的 profiling 属性与取值（见[在 CI 中检查项目](03-ci-checks.md#profiling-偏好profiling)）。 | `dita-check`、`dita-mcp` |
| `failOn` | `"error"`（默认）或 `"warning"`。 | `dita-check` |
| `baseline` | 基线文件的路径（见[在 CI 中检查项目](03-ci-checks.md#基线)）。 | `dita-check`（读取）；`dita-mcp` 重命名工具（仅警告） |
| `orphans` | `true` 或 `{ "ignore": [...] }`：同时查找没有任何 map 到达的主题。 | `dita-check` |
| `terms` | 术语文件的路径或路径列表。 | `dita-check` |

文件里的路径相对于配置文件所在文件夹。`checks` 下的检查名就是 `@dita-viewer/core` 使用的名称：`batchValidate`、`checkNonDita`、`reportOutsideMapFolder`、`reportUnreferencedLinks`、`reportMultipleRefs`、`checkDuplicateTopicIds`、`reportDuplicateKeys`、`reportUnreferencedKeys`、`reportUnreferencedReusable`、`reportTableProblems`、`identifyProfilingConflicts`、`reportProfilingPreferences`。`includeRemote` 为 `true` 时会被拒绝：网页链接从不测试，任何操作都不会访问网络。

### 配置与命令行的优先级关系

- 优先级是：命令行指定的内容（`--map`、`--root`、`--ditaval`、`--config`）高于 `dita-check.json`，后者高于第一个 map 所在的仓库，最后才是不在仓库时的 map 文件夹。
- 命令行上给出的 map 会**替换**配置文件里的 `maps` 列表，而不是追加。
- 命令行上指定的 map 如果配置文件里也列了，会沿用配置中的 `ditaval`；`--ditaval` 可以覆盖。
- 所有读取该文件的工具都会拒绝未知键。旧版工具遇到新版本写入的键时会以 2 退出；请升级工具。

### 给 `dita-mcp` 的说明

- 配置只在服务器启动时读取一次。修改 `dita-check.json` 后要重启服务器。
- `failOn` 和 `orphans` 会被接受并做类型检查，然后被服务器忽略；术语检查属于 `dita-check`。
- `baseline` 只由重命名工具读取，用于在重命名留下过时条目时发出警告；它永远不会被改写。
- 不指定 `--config` 时，服务器在启动时所在的文件夹里查找 `dita-check.json`。如果该文件夹不是项目目录，请用 `--config`，这样重命名警告才基于正确的配置。

## 非 UTF-8 文件

GBK、UTF-16 或其他编码的 map 或主题会得到 `dita-check` 的 `non-utf8-file` 警告。这类文件会被 `dita-text`、`dita-search` 和 `dita-corpus` 跳过，`dita-fix` 既不搜索也不改写它。工具从不转换编码。请把它另存为 UTF-8，并让 XML 声明里的 `encoding` 与之一致。

## 库：如果您要自行构建工具

有两个包是库而不是命令，只有在您基于它们编写自己的工具时才需要关注：

- `dita-project` 提供共用的项目加载逻辑：根目录检测、读取边界、DITAVAL 读取、路径报告，以及 Linux 风格的文件名大小写；`dita-check` 和 `dita-mcp` 运行的检查也在其中。
- `dita-refactor` 提供共用的修改逻辑：链接修复或重命名的修改计划，以及在根目录内执行该计划、逐个原子替换文件、失败时恢复已写文件的写入器。

两者的 README 都有说明：[dita-project](../../../packages/dita-project/README.md) 和 [dita-refactor](../../../packages/dita-refactor/README.md)。有一点值得知道：每个进程一次只能处理一个项目，因为 core 的读取根目录是进程级全局状态。

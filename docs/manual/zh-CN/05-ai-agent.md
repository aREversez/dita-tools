<!-- source: docs/manual/05-ai-agent.md @ fb2ac7f77f470f5bcabfdb4c9e6c28bb207ce22d -->

[English](../05-ai-agent.md) | 简体中文

# 与 AI Agent 协作

`dita-mcp` 是一个 [MCP](https://modelcontextprotocol.io) 服务器：它让 AI Agent 向 DITA 项目提问，并且在明确选择开启后，执行一小部分修改。它和命令行工具使用同一套遍历和同一份 `dita-check.json`，所以 Agent 和 CI 看到的是同一个项目。

## 连接客户端

服务器通过 stdio 使用 MCP 协议，需要 Node 20 或更高版本，不需要预先安装任何东西：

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

常用服务器参数：

| 参数 | 含义 |
| --- | --- |
| `--root <dir>` | 服务器可以读取（开启 `--allow-write` 时也可以写入）的范围。 |
| `--map <file>` | 调用没有指定 map 时遍历的默认起点；可以重复给出。 |
| `--config <file>` | 要读取的配置文件，代替服务器启动文件夹里的 `dita-check.json`。 |
| `--allow-write` | 注册 `rename_apply` 和 `links_apply`。需要 `--root`，或 `dita-check.json` 里的 `root`。 |

不指定 `--config` 时，服务器在启动时所在的文件夹里读取 `dita-check.json`，且只在启动时读取一次。如果那里没有，每次调用会读取它所指项目的配置：从第一个 map 所在文件夹向上到根目录，取最近的一个。如果调用没有指定 map，且根目录本身及其上方都没有配置（例如根目录是一个聚合文件夹），服务器会向下最多查三层子文件夹：找到唯一一个配置就采用；找到多个时不会擅自选择，而是在 `no map` 错误里列出这些配置文件，供调用指明其中一个项目的文件夹或 map。`search` 用 `config` 和 `filters` 报告生效的配置文件和 DITAVAL。仅做读取时这些都不是必需的：Agent 可以在调用里传 map，可以是绝对路径，也可以相对于客户端的工作区文件夹（MCP 的 `roots` 能力），再不然相对于服务器的启动文件夹。

没有根目录时，调用可以指定服务器用户能读取的任何 map，所以如果某篇文档诱导 Agent 去读另一个路径，Agent 就会得到那个路径的答案。在意这一点时请传 `--root`：根目录之外的内容不会被读取，调用可以把根目录收窄，但不能放宽。

## 每个客户端把配置放在哪里

各客户端的区别在于 MCP 服务器 JSON 放在哪个文件里，以及期望哪个顶层键。下表的位置已在 2026 年 12 月对照各客户端的官方文档核实过；如果您的客户端之后有变化，请以它的文档为准，而不是这张表。

| 客户端 | MCP JSON 放在哪里 | 说明 |
| --- | --- | --- |
| VS Code | 工作区：项目里的 `.vscode/mcp.json`。用户配置：运行 **MCP: Open User Configuration**（远程窗口则是 **MCP: Open Remote User Configuration**）——见 [VS Code 文档](https://code.visualstudio.com/docs/copilot/customization/mcp-servers)。 | 顶层键是 `servers`，不是 `mcpServers`；里面的服务器对象与上面相同。 |
| Claude Desktop | macOS：`~/Library/Application Support/Claude/claude_desktop_config.json`。Windows：`%APPDATA%\Claude\claude_desktop_config.json`——见 [MCP 文档](https://modelcontextprotocol.io/docs/develop/connect-local-servers)。 | 顶层键是 `mcpServers`。修改后要重启应用。 |
| Cursor | 项目：`.cursor/mcp.json`；全局：`~/.cursor/mcp.json`——见 [Cursor 文档](https://cursor.com/help/customization/mcp)。 | 顶层键是 `mcpServers`。两个文件会合并，同名时项目文件优先。 |
| Qoder CN | 用户级：`~/.qoder-cn/mcp.json`，从 **MCP 服务 > 我的服务 > 添加** 打开——见 [Qoder CN 文档](https://docs.qoder.cn/user-guide/guide-for-using-mcp)。 | 顶层键是 `mcpServers`；保留里面已有的条目。 |

表里没有列出的客户端，请查阅它自己的官方 MCP 文档，确认配置文件和顶层键；里面的服务器对象（`command`、`args`）到哪里都一样。

三个容易白耗一小时的坑：

1. **调用里找不到相对路径的 map。** 没有根目录时，服务器会先在客户端报告的工作区文件夹（MCP 的 `roots` 能力）里找相对 map，再在它启动时所在的文件夹里找。很多客户端两者都不报告。请改在提示词或调用里传绝对 map 路径，或者一次性设好根目录——在 `args` 里加 `--root <dir>`，这样相对 map 路径就会以它为基准，或者在 `dita-check.json` 里写 `root`。
2. **改了 `dita-check.json` 或服务器参数却好像没生效。** 参数和启动时给定的配置只读取一次，改动后要重启 MCP 服务器或客户端会话。根据调用的根目录或 map 找到的配置则每次调用都会重新读取。
3. **`npx` 启动的 `dita-mcp` 不是您测试的那个版本。** 公司内部的 npm 镜像、缓存或预装的副本，都可能让 `dita-mcp` 解析到另一个版本。请固定版本，例如 `"args": ["-y", "dita-mcp@<version>"]`，或者在项目里安装后把 `command`/`args` 指向本地那份副本。

## 哪个工具回答什么问题

| Agent 的问题 | 工具 | 说明 |
| --- | --- | --- |
| 在我打开这个项目之前，它是什么样子？ | `project_diagnostics` | 配置、map、发现的 `.ditaval` 文件（`filters`）、文件计数、问题摘要，以及建议的下一步调用。有没有 map 都能用。 |
| 哪里坏了？ | `check` | 与 `dita-check` 相同的检查、相同的 `dita-check.json` 开关。过滤参数：`severity`、`category`、`filePrefix`。分页返回。 |
| 在我修改或删除这个文件之前，谁指向它？ | `where_used` | 每一处引用所在的文件、行号、类型和引用方式。 |
| 这个文件指向哪些东西？ | `refs_of` | 反方向。 |
| 哪些文件没有被任何 map 包含？ | `unreferenced` | 默认跳过编辑器临时文件、DITAVAL 文件和版本控制文件夹。DITAVAL 不适用。仅被 CSS、`.opt` 或 HTML 引用的文件会单独列在 `referencedOutsideDita` 里并附上引用来源，不能直接删除。 |
| 这个 map 里有什么？ | `map_outline` | 按遍历顺序列出导航元素及其文件、行号、标签和 key。 |
| 这个 key 在这个 map 里是什么意思，用在哪里？ | `key_lookup` | 定义的作用域、目标和文本，以及使用处和未定义的使用。 |
| 这个 map 定义了哪些 key？ | `list_keys` | 在 `key_lookup` 之前做发现；可选 `prefix`。 |
| 这句话在哪里，读者看到的是什么样？ | `search` | 已填入 conref 和 key，已应用 DITAVAL，支持英文和中文。 |
| 重命名会改什么，具体改在哪里？ | `rename_preview` | 精确的文本修改；对单个文件或文件夹还给 `planDigest`。 |
| 缺失的链接可以怎么修，哪些需要人工决定？ | `links_preview` | 以数据形式给出 `dita-fix links` 的计划；可写时还给 `planDigest`。 |
| 应用那次重命名 / 链接修复 | `rename_apply`、`links_apply` | 只有在 `--allow-write` 时才注册；摘要必须仍然是最新的。 |

指向 `.gitmodules` 中声明的 git submodule 的引用会以 `kind: "submodule"` 列在 `left` 里，并附上候选；submodule 之外的同名文件是另一个文件，所以从不按名称修复。`.gitmodules` 会在缺失文件的上层目录中查找，因此 root 位于仓库子目录时同样有效。

每个列表都分页：`limit`（默认 50，最多 500）和 `offset`；回答里会给出 `total`、`hasMore` 和 `nextOffset`。回答中的路径相对于根目录并使用 `/`；参数中的路径也相对于根目录（`root` 本身以及尚无根目录时的 map 除外）。

### `project_diagnostics` 返回什么

`project_diagnostics` 是不熟悉项目时的第一个调用。除了解析出的根目录、配置和 map，它还会报告：

- `analysis.findings`：按严重级别和类别统计的数量，以及最多五条 `examples`——每个类别一条。类别按最严重级别优先排序（这样 error 不会被大量的 warning 挤掉），然后按检查发现数量、再按名称排序；每条示例是该类别在最严重级别下按遍历顺序出现的第一条检查发现。
- `filters`：同一次项目扫描找到的 `.ditaval` 文件：数量 `count`、最多二十条排好序的相对 `paths`，以及这次扫描是否 `complete`。如果 `count` 大于 `paths` 的条数，说明有些没有列出。它只是提示存在哪些过滤器，不是 map 与 DITAVAL 的配对关系：工具不会猜测或改动任何已配置的 map/DITAVAL 配对。
- `next`：针对本次答案里的检查发现和 map 建议的具体 MCP 调用（如 `check`、`unreferenced`、`map_outline`）。

这里不运行术语检查，也不应用 `baseline` 和 `orphans.ignore`；见[需要知道的限制](#需要知道的限制)。

## 效果好的会话示例

**“我想删掉一个旧主题。”** 让 Agent 对该文件调用 `where_used`，再对出现的任何 map 调用 `refs_of`。如果 `where_used` 返回 `reachable: false`，说明没有 map 发布它；删除前先判断它算不算孤立主题。`unreferenced` 会列出这类文件；仅被根目录下 CSS `url()`、`.opt` 或 HTML 文件引用的文件会出现在 `referencedOutsideDita` 里，因为发布构建可能仍需要它们。

**“为什么这段内容渲染出来的产品名不对？”** 对发布该主题的 map 里的 key 调用 `key_lookup`：可以看到定义、作用域、keyref 显示的文本、每一处使用，以及有多少处使用没有匹配到定义。可以先用 `list_keys` 找到准确的 key 名称。

**“这个 map 坏了吗？”** 用 `check`（可选地过滤 `severity: "error"`），或者用 `project_diagnostics` 快速了解一个不熟悉的仓库。

**“文档里哪里说了 X？”** `search` 返回读者最终看到的文本块，`breadcrumbs` 给出每一条发布路径。索引在第一次使用时构建；根目录下任何 `.dita`、`.xml`、`.ditamap`、`.bookmap` 或 `.ditaval` 文件的大小或修改时间变化时，整个索引都会重建。

**“安全地重命名这个主题。”** 调用 `rename_preview`，传 `renames: [{ "from": ..., "to": ... }]`。读一遍修改和警告。如果服务器开启了 `--allow-write`，用相同的 `from`、`to` 和预览返回的 `planDigest` 调用 `rename_apply`。如果这期间有任何变化，服务器会拒绝；重新取一次预览。

## 写入路径

默认情况下所有工具都是只读的：服务器打开并遍历文件，从不写入、移动或删除任何内容。`rename_preview` 返回文本修改；应用修改是客户端的责任。

开启 `--allow-write` 后：

- 必须指定根目录限制（`--root` 或 `dita-check.json` 里的 `root`）；没有它服务器不会启动。
- `rename_apply` 只接受一个已存在的文件或文件夹，从不接受批量。服务器会重新遍历、重新计算完整计划，比较计划和源文件的摘要，如果有变化就拒绝。对于文件夹，摘要覆盖其中的每个条目，所以新增、删除或修改文件都会被拒绝；包含符号链接的文件夹，或者目标已经存在时，一开始就不会得到摘要。
- `links_apply` 的流程相同：调用 `links_preview`，保存它的 `planDigest`，再用同一个摘要和相同的 `acceptCase` 调用 `links_apply`。服务器会根据现在的文件重新计算修复计划，只有摘要一致时才写入。客户端不发送任何修改内容。
- 写入走 `dita-refactor` 的根目录限制、文件变更检查和带回滚的写入器，与 `dita-fix` 是同一条路径。

启用写入的服务器配置示例：

```json
{
  "mcpServers": {
    "dita": {
      "command": "npx",
      "args": ["-y", "dita-mcp", "--allow-write", "--root", "/path/to/your/project"]
    }
  }
}
```

**这是需要主动开启的便利功能，不是安全沙箱。** 路径检查和写入之间仍然存在检查与使用之间的时间窗口（TOCTOU）：另一个对项目有写权限的进程可以在校验和操作之间抢先改动路径。不要把开启写入的服务器暴露给不受信任的客户端或恶意项目内容。

## 与 CI 共用同一份配置

`dita-mcp` 读取与 `dita-check` 相同的 `dita-check.json`。`maps`（每项可带 `ditaval`）和 `checks` 作用于 `check` 及其他读取工具，因此 Agent 对“哪里坏了”的回答与 CI 一致。`failOn` 和 `orphans` 会被服务器接受并忽略；服务器不做术语检查——那属于 `dita-check`。`baseline` 只由重命名工具读取，用于在条目会重新变成新问题时发出警告；它不会被改写。

调用或命令行指定的 map 如果配置文件里列出了，会沿用配置里的 DITAVAL，因此指名该 map 不会悄悄看到不同的内容；调用里的 `ditaval` 会覆盖它。

## 需要知道的限制

- 每个服务器进程同时只处理一个项目；调用会排队，所以两个调用不会重叠。`@dita-viewer/core` 的读取根目录是进程级全局状态。
- 除 `search` 外，每次调用都会重新遍历项目；`search` 保留一份索引（文件变化时重建）。如果变化前后的文件大小和修改时间都相同，就看不到这次变化。
- 一次遍历只使用一个 DITAVAL。`where_used`、`key_lookup` 和 `rename_preview` 遇到使用不同 DITAVAL 的一组 map 时会拒绝；`check` 和 `project_diagnostics` 会按组分别运行来处理它们。
- 不做 schema 校验；core 只检查引用和一致性。
- 路径旁的 `topicTitle` 是本次遍历所对应出版物中显示的标题（已填入 key、已应用 DITAVAL），因此同一文件在不同 map 或 DITAVAL 下标题可能不同。`unreferenced` 是例外：没有 map 能到达这些文件，因此给出的是文件中原样书写的标题。
- `project_diagnostics` 是概览：检查发现的示例上限为五条，每类一条，最严重级别优先；`filters` 列出发现的 `.ditaval` 文件，但不把它们与 map 配对；不运行术语检查，也不应用 `baseline` 和 `orphans.ignore`。
- `rename_preview` 和 `rename_apply` 会警告 `dita-check.json` 的键和基线条目仍然指向被重命名的路径；它们不会改写这些内容。

完整的工具 schema 和故障排查表见 [dita-mcp README](../../../packages/dita-mcp/README.md)。

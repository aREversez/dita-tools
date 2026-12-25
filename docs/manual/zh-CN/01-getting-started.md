<!-- source: docs/manual/01-getting-started.md @ fb2ac7f77f470f5bcabfdb4c9e6c28bb207ce22d -->

[English](../01-getting-started.md) | 简体中文

# 入门

有两条路可以开始：配置一次 `dita-mcp`，在对话里向 AI Agent 提问（见[让 Agent 来做](#让-agent-来做)）；或者自己运行命令行工具，从[在一个真实 map 上跑一次](#在一个真实-map-上跑一次)开始。

## 准备工作

- Node 20 或更高版本。
- 一个 DITA 项目：至少有一个 `.ditamap`，以及它引用的主题。除此之外不需要别的东西，也不需要安装编辑器或 DITA-OT。
- 所有命令都通过 `npx` 运行，因此可以直接试用，不必先把工具装进项目。

这些工具检查引用和一致性，**不**做 DTD 或 RELAX NG schema 校验；这部分仍交给构建里的 DITA-OT 或 schema 校验器。

## 让 Agent 来做

不必先学任何命令，也能了解项目的状况。把 `dita-mcp` 加进编辑器或 AI 客户端的 MCP 配置一次，之后在对话里提问即可：Agent 会挑选工具，您只需阅读答案。

最小的只读配置（不带 `--allow-write`）：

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

大多数客户端可以直接使用这段配置；VS Code 的顶层键叫 `servers`，而不是 `mcpServers`。各客户端把配置文件放在哪里，见[与 AI Agent 协作](05-ai-agent.md#每个客户端把配置放在哪里)。

如果客户端不会告诉服务器当前打开的是哪个工作区文件夹，就用 `--root` 把项目文件夹指定一次。此后提问里的相对 map 路径都会基于它来解析：

```json
{
  "mcpServers": {
    "dita": {
      "command": "npx",
      "args": ["-y", "dita-mcp", "--root", "/path/to/your/project"]
    }
  }
}
```

服务器连接好之后，用日常说法提问就行。下面三个问题可以直接照抄，把 `topics/old.dita` 和“重置密码”换成您自己的文件和任务：

1. **“在我们对这个项目做任何改动之前，请先给我一份项目诊断，告诉我最常出问题的是什么，并给出例子。”** 这个问题会用到 `project_diagnostics`：对根目录、配置、map 和检查发现做一次只读概览。好的回答会说明用了哪个根目录和哪些 map，列出最常见的问题类别并各给一个文件和行号（最多五条示例，每类一条，error 优先），还会建议下一步该调用什么。
2. **“在我删除 topics/old.dita 之前，请用 where_used 告诉我有哪些地方引用了它，以及是否有 map 发布它。”** 这个问题会用到 `where_used`。好的回答会说明是否有 map 能到达该文件（`reachable`），并列出每一处引用所在的文件、行号、引用类型和引用方式；如果没有任何地方引用它，也会明确说明。
3. **“请用 search 找出我们在哪里告诉读者如何重置密码，并显示发布面包屑。”** 这个问题会用到 `search`。好的回答会引用命中的文本块及其文件和行号，并给出面包屑（breadcrumb，指从 map 标题到该主题的发布路径，例如 `Guide > Accounts > Resetting a password`），包括被复用文本的出处。

默认情况下，所有工具都是只读的。不加 `--allow-write` 时，Agent 可以读取项目并回答问题，但不能修改、移动或删除文件。准备让它修复链接或重命名文件时，请看[与 AI Agent 协作](05-ai-agent.md)及其[写入路径](05-ai-agent.md#写入路径)。

## 在一个真实 map 上跑一次

假设项目如下：

```
acme-docs/
  maps/guide.ditamap
  topics/welcome.dita
  topics/setup/installation.dita
```

在项目目录下运行检查，直接指定 map：

```
npx dita-check maps/guide.ditamap
```

如果一切正常，它会打印 `no issues`，同时说明检查了什么、没有检查什么。如果发现问题，每一行的格式是 `file:line: severity: message [category]`，退出码为 `1`：

```
topics/welcome.dita:7: error: Referenced topic not found: installation.dita [missing-reference]
1 issue: 1 error
note: 1 finding is a broken file reference that dita-fix links may be able to repair
  see what it would change: dita-fix links --map maps/guide.ditamap   (--write makes the changes)
```

早点了解这组输出的两点会有帮助：

- 每条检查发现都在方括号里带一个**类别**（`missing-reference`、`undefined-key`、`terminology` 等）。类别是稳定的，脚本和基线都以它为依据。
- 如果某个断掉的引用可能可以修复，`dita-check` 会告诉您哪条命令能展示修复方案。下一步就是：

```
npx dita-fix links --map maps/guide.ditamap
```

`dita-fix links` 在明确要求之前不会写入任何文件。它会打印修复计划、带行列号的修改，并在所有断掉的引用都能修复时以 `0` 退出，有需要人工决定的问题时以 `1` 退出，命令本身失败时以 `2` 退出。要应用这份计划：

```
npx dita-fix links --map maps/guide.ditamap --write
```

## 或者从配置文件开始

每条命令都重复写 `--map maps/guide.ditamap` 很麻烦。可以在项目目录里放一个 `dita-check.json`：

```json
{
  "maps": ["maps/guide.ditamap"]
}
```

现在 `dita-check`、`dita-fix links`、`dita-text`、`dita-search` 和 `dita-mcp` 不用加参数就能找到同一个 map。这个文件是可选的；每条命令同样可以用显式的 `--map`、`--root` 和 `--ditaval` 指定。所有键的说明见[项目、根目录与配置](02-projects-and-config.md)。

## 五个常用命令

| 目标 | 命令 |
| --- | --- |
| 找出哪里坏了 | `npx dita-check` |
| 先看修复方案，不实际修改 | `npx dita-fix links` |
| 安全地移动或重命名文件 | `npx dita-fix rename <from> <to>` |
| 搜索某句话出现在哪里 | `npx dita-search query "some words"` |
| 导出文本，用于翻译或术语工作 | `npx dita-text --out feed.jsonl` |

`dita-mcp` 不是在终端里直接输入的，而是由 MCP 客户端启动。见[与 AI Agent 协作](05-ai-agent.md)。

## 用安装代替 `npx`

`npx` 每次都会获取最新版本，试用时没问题，但用在 CI 里就不合适了。在 CI 中请固定您测试过的版本：

- 作为文档仓库的开发依赖：`npm install --save-dev dita-check`（也可以是 `dita-fix`、`dita-text` 等）。
- 或者在 CI 工作流里写：`npx dita-check@0.12.0 maps/guide.ditamap`，GitHub Action 则用 `dita-check-<version>` 标签。工作流片段见 [dita-check README](../../../packages/dita-check/README.md#in-ci)。

每个包单独构建、测试和发布，并且把它依赖的其他包固定到确切版本。

## 如果看到关于根目录的警告

这些工具只在**读取根目录**（read root）内读取文件：如果 map 在某个仓库里，根目录就是该仓库（map 上方最近的带 `.git` 的文件夹）；不在仓库里时，则是 map 所在的文件夹。如果 map 放在 `maps/`、主题放在 `topics/`，而项目又不在任何仓库里，`dita-check`、`dita-text`、`dita-search` 和 `dita-corpus` 会把根目录保持在 `maps/`，拒绝读取这些主题并打印警告说明情况。`dita-fix` 和 `dita-mcp` 则会把推测出的根目录扩大，以覆盖 map 指到且实际存在的文件，所以这种目录结构通常不加 `--root` 也能用；只有当某个被指名的文件连扩大后的根目录都覆盖不到时（例如被移动主题的旧路径），它们才会警告。

解决办法始终一样：用 `--root` 指定整个项目的文件夹（或在 `dita-check.json` 里设置 `"root": "."`）。这是最常见的初次踩坑；细节见[项目、根目录与配置](02-projects-and-config.md#读取根目录)。

## 接下来

- 不先修完所有历史问题，就在 CI 中启用检查：[在 CI 中检查项目](../03-ci-checks.md#adopting-the-check-in-an-existing-project)。
- 判断配置文件是否适合您的仓库：[项目、根目录与配置](02-projects-and-config.md)。

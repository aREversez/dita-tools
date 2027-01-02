[English](../README.md) | 简体中文

# dita-tools 中文手册

这本手册适合谁：它面向需要在真实 DITA 项目里使用 dita-tools 的文档维护者。无论您是维护 CI、修复断链和重命名文件，还是让 IDE 里的 AI Agent 协助查阅引用、key 和文本，都可以按任务直接翻到对应章节：每一章先说明工具是做什么的、什么时候该用、会改动什么，以及它说“不”时该怎么办。

## 这些工具不做什么

| 任务 | 工具 | 它做什么 | 它代替不了什么 |
| --- | --- | --- | --- |
| 构建前检查项目 | `dita-check` | 检查源文件中的引用、key、重复 id、禁用词 | 模式校验和构建本身（DITA-OT、RELAX NG 校验器）；译文检查 |
| 修复与重命名 | `dita-fix` | 同名文件只有一个时改指向它；重命名时改写引用 | 修复未定义的 key 或 id；在多个候选中做选择；版本控制 |
| 让 Agent 干活 | `dita-mcp` | 回答关于项目的问题；只有带 `--allow-write` 时才写入 | 您对改动的审查；校验 |
| 查找文本 | `dita-search` | 关键词搜索和分块 | 语义搜索；索引服务器 |
| 提取文本 | `dita-text` | 从主题中提取文本块 | map 中的标题；图片里的文字 |
| 配对两种语言 | `dita-corpus` | 按 `@id` 或位置配对文本块，其余列出 | 句子对齐、TMX 输出、评判译文 |

各工具的具体限制见其[包 README](../../../README.zh-CN.md#工具)。

## 章节

| 章节 | 内容 |
| --- | --- |
| [入门](01-getting-started.md) | 不用安装直接运行工具；让 AI Agent 上手；五分钟修好一个断掉的 map。 |
| [项目、根目录与配置](02-projects-and-config.md) | 读取根目录、map、DITAVAL、key，以及所有工具共用的 `dita-check.json`。 |
| [在 CI 中检查项目](03-ci-checks.md) | `dita-check` 报告什么、基线、术语规则、孤立主题和 CI 输出格式。 |
| [修复链接与重命名文件](04-repair-and-rename.md) | `dita-fix links` 和 `dita-fix rename`：何时修复、何时询问，以及会写入什么。 |
| [与 AI Agent 协作](05-ai-agent.md) | 连接 `dita-mcp`、各客户端的配置位置、哪个工具回答什么问题，以及需要主动开启的写入路径。 |
| [文本、术语与翻译](06-text-and-translation.md) | 文本流（`dita-text`）以及把两种语言配对成翻译记忆库（`dita-corpus`）。 |
| [搜索与检索分块](07-search-and-chunks.md) | 按读者的视角查询项目、保存索引，以及 `dita-search chunks`。 |
| [故障排查与术语表](08-troubleshooting.md) | 退出码、跨工具的常见错误，以及本手册使用的术语。 |

## 从哪里开始

- **第一次使用：** 读[入门](01-getting-started.md)，再读[项目、根目录与配置](02-projects-and-config.md)。只想让 IDE 里的 AI 助手帮您查项目，可以直接从入门里的[让 Agent 来做](01-getting-started.md#让-agent-来做)开始。
- **为文档仓库维护 CI：** 读[在 CI 中检查项目](03-ci-checks.md)。
- **又有人把链接弄坏了：** 读[修复链接与重命名文件](04-repair-and-rename.md)。
- **想让 Agent 参与进来：** 读[与 AI Agent 协作](05-ai-agent.md)。
- **本地化或内容工具链：** 读[文本、术语与翻译](06-text-and-translation.md)和[搜索与检索分块](07-search-and-chunks.md)。
- **遇到报错：** 读[故障排查与术语表](08-troubleshooting.md)。

## 翻译说明

- 每个译文章节顶部都有一行 HTML 注释，记录英文源文件路径和翻译时的提交哈希（例如 `<!-- source: docs/manual/01-getting-started.md @ ... -->`）。英文原文更新后，请对照差异复核译文并更新哈希。
- 代码块、命令、参数、路径、JSON 键值、工具名、类别名和示例输出保持英文原文，未作翻译。
- 常用术语的译法见[术语表](08-troubleshooting.md#术语表)。

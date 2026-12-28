# 维护者手册

给不熟悉 TypeScript 的维护者：项目由什么组成、一次运行经过哪些步骤、出问题时打开哪个文件。内容依据 `dev` 分支 `bb2d9cc` 的源码编写（2026-12-26）。代码变化后以代码和测试为准。

## 阅读顺序

| 文档 | 回答的问题 | 什么时候读 |
| --- | --- | --- |
| [01 项目总览](01-project-overview.md) | 这是什么，现在到哪了，往哪走 | 先读，约 5 分钟 |
| [02 系统架构](02-system-architecture.md) | 8 个包如何配合，一次检查经过什么 | 准备改功能前 |
| [03 包指南](03-package-guide.md) | 每个包负责什么，改哪个文件 | 遇到具体问题时查 |
| [04 DITA 处理规则](04-dita-domain-model.md) | key、conref、DITAVAL、根目录怎么处理 | 结果与 Oxygen 或预期不一致时 |
| [05 端到端流程](05-workflows.md) | 命令行和 Agent 各怎么走完一轮 | 想亲手试一遍时 |
| [06 测试与证据](06-testing-and-evidence.md) | 哪些结论有什么证据 | 判断能否相信某个功能时 |
| [07 安全模型](07-safety-model.md) | 读写边界和写入保证 | 允许工具写文件前 |
| [08 版本与发布](08-release-and-versioning.md) | 怎么升级版本和发布 | 发布前 |
| [09 设计决策](09-decisions.md) | 哪些做法看起来像缺陷，其实是有意的 | 打算“修正”某个行为前 |

文档的维护规则见 [documentation-policy.md](documentation-policy.md)。

## 不懂 TypeScript，怎么看这个仓库

维护项目不需要先学 TypeScript。按下面的顺序看，大多数问题到第 3 步就能回答。

1. **`packages/<包名>/CHANGELOG.md`**：每个版本改了什么，用自然语言写的。
2. **`packages/<包名>/README.md`**：选项、输出、限制、排障。
3. **测试名**：`packages/<包名>/test/*.test.ts` 中每个 `test('...')` 的引号内是一句英文，描述一条行为保证。不用读测试代码。
4. **源码文件顶部的注释**：多数文件开头用几段英文说明它做什么、为什么这样做。通常读完注释即可，不必读下面的代码。
5. **代码本身**：需要时让 Agent 解释某个函数。

看源码时会遇到的几个写法：

| 写法 | 意思 |
| --- | --- |
| `import { x } from 'dita-project'` | 从另一个包取功能 `x`，这表示两个包之间有依赖 |
| `export function f(...)` | 这个函数可以被别的文件使用 |
| `interface X { ... }` | 描述一种数据有哪些字段，本身不执行任何操作 |
| `async` / `await` | 需要等待的操作（主要是读文件） |
| 字段名后的 `?` | 这个字段可以没有 |

`src/` 是源码，`dist/` 是构建结果（不要手改），`test/` 是测试。

## 让 Agent 改代码时怎么验收

[AGENTS.md](../../AGENTS.md) 要求重要任务结束时给出 Maintainer Change Brief。重点看四项：**Behaviour change**（用户会看到什么变化）、**Safety impact**（读写边界是否变了）、**Verification evidence**（实际跑了什么）、**Decisions for the maintainer**（需要你决定什么）。证据级别的含义见 [06](06-testing-and-evidence.md)。

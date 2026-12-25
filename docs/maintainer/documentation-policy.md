# 文档维护策略

本文规定本仓库各类文档的职责、读者、语言和更新规则，以及代码变更时必须检查哪些文档。Agent 的行为准则见根目录
[AGENTS.md](../../AGENTS.md)，协作流程见 [AGENT_PROTOCOL.md](../AGENT_PROTOCOL.md)，文档建设的阶段安排见
[documentation-plan.md](../plans/documentation-plan.md)。

## 1. 文档分类与职责

| 类别 | 位置 | 读者 | 语言 | 职责 | 事实来源 |
| --- | --- | --- | --- | --- | --- |
| 用户入口 | `README.md`、`README.zh-CN.md` | 潜在用户、首次使用者 | 英文源 + 中文 | 项目是什么、选哪个工具、最小示例、工具与库总表、开发与发布概览 | 各包 `package.json`、CLI 实际行为 |
| 用户手册 | `docs/manual/`、`docs/manual/zh-CN/` | 需要使用工具的文档维护者 | 英文源 + 中文译本 | 按任务说明何时用、怎么用、会改什么、做不到什么 | 各包 README、CLI 实际输出 |
| 包参考 | `packages/*/README.md` | 使用者、集成者 | 英文 | 每个包的全部选项、输出、保证、限制、排障 | 该包源码与测试 |
| 发布说明 | `packages/*/CHANGELOG.md`、`packages/*/RELEASING.md` | 使用者、发布者 | 英文 | 版本变化与单包发布步骤 | 该包版本与发布工作流 |
| 维护者文档 | `docs/maintainer/` | 项目维护者 | 中文 | 系统架构、包职责、领域模型、工作流、证据、安全模型、设计决策 | 源码、测试、真实项目记录 |
| Agent 文档 | `AGENTS.md`、`docs/AGENT_PROTOCOL.md` | 在本仓库工作的 Agent | 英文 | 行为准则、协作流程、报告要求 | 本仓库工作方式 |
| 过程记录 | `docs/roadmap.md`、`docs/plans/*-plan.md`、`docs/acceptance-runbook.md` | 维护者、Agent | 英文（计划） | 当前状态、历史设计与验收记录 | 代码、测试、真实运行记录 |
| 状态数据 | `docs/status.json` | 维护者、Agent、`docs:check` | JSON | 已跟踪功能的发布版本与证据状态的结构化来源 | 各包 `package.json`、`CHANGELOG.md`、真实项目记录 |

边界约定：

- 用户入口只给概览和入口链接，不复制包参考的完整选项表；包 README 是选项与报错的权威参考；手册负责任务顺序与取舍；维护者文档负责"为什么这样设计"和系统现状。
- 计划文档是带日期的快照，不当作当前事实；当前状态以 `docs/roadmap.md`、源码与测试为准。
- 同一事实只在一个权威位置详述，其他文档链接过去。

## 2. 代码变更 → 文档检查表

每次行为变更提交前逐项检查；不适用的项在提交说明或 Maintainer Change Brief 中说明原因。

| 变更类型 | 必须检查/更新的文档 |
| --- | --- |
| CLI 选项、默认值、输出、退出码 | 该包 `README.md`、`CHANGELOG.md`；根 README 与 `README.zh-CN.md` 中相关示例；`docs/manual/` 对应章节及 `zh-CN` 译本 |
| MCP 工具新增、改名、参数或返回结构变化 | `packages/dita-mcp/README.md`、`packages/dita-mcp/CHANGELOG.md`；`docs/manual/05-ai-agent.md` 与 `zh-CN/05-ai-agent.md`；根 README 的 Agent 示例（如涉及） |
| `dita-check.json` 键或校验规则变化 | `packages/dita-check/README.md`、`docs/manual/02-projects-and-config.md` 与 `zh-CN` 译本、各读取工具的 README；`scripts/config-contract.test.cjs` |
| 报错信息文字变化 | 该包 `README.md` 的 Troubleshooting 表、`docs/manual/08-troubleshooting.md` 与 `zh-CN` 译本；`scripts/troubleshooting.test.cjs` |
| 新增/删除/重命名 package，或包依赖、构建顺序变化 | 根 README 与 `README.zh-CN.md` 的工具/库表、"How the packages fit together"、开发与发布说明；各包 `README.md`、`RELEASING.md`；`docs/plans/distribution-plan.md` 版本表；`scripts/build-graph.test.cjs`、`scripts/discovery.test.cjs` |
| 读取边界、写入保证、回滚或 MCP 写入协议变化 | `packages/dita-refactor/README.md`、`packages/dita-mcp/README.md`；`docs/manual/04-repair-and-rename.md`、`05-ai-agent.md` 及 `zh-CN` 译本；[07-safety-model.md](07-safety-model.md) |
| 版本号升级或发布 | 各包 `CHANGELOG.md` 的带日期条目；当前使用文档（根 README、`README.zh-CN.md`、手册、包 README）中的版本固定示例；`docs/roadmap.md` 版本表**与状态叙述**；`docs/status.json` 中相关 feature 的 `released` 与证据状态；`docs/plans/distribution-plan.md` 版本表；见第 4 节发布清单 |
| 真实项目验收结果变化 | `docs/roadmap.md` 对应条目；[06-testing-and-evidence.md](06-testing-and-evidence.md)；不把合成 fixture 结果写成真实项目验证 |
| 包职责、依赖关系、主要流程或 DITA 处理规则变化 | [维护者手册](README.md)的对应章节（[02](02-system-architecture.md)、[03](03-package-guide.md)、[04](04-dita-domain-model.md)、[05](05-workflows.md)） |
| 新增、移动或重命名文档 | 所有链接到它的文档、README 索引、`docs/manual/README.md` 与 `zh-CN/README.md`；运行 `npm run docs:check` |

## 3. 更新规则

1. **同一次提交。** 代码与需要更新的文档放在同一次提交，避免"先合代码、以后再补文档"。
2. **无需更新要说明。** 提交说明或 Change Brief 写明"文档无需更新"及原因。
3. **用户文档双语同步。** 根 README、`docs/manual/` 变更时，英文源与中文译本一起改；`docs/manual/zh-CN/` 每章首行保留
   `<!-- source: docs/manual/<file> @ <commit> -->`，大改译文时更新提交哈希。
4. **维护者文档用中文，Agent 文档用英文。** `docs/maintainer/` 面向维护者，用中文，不要求英文译本；`AGENTS.md`、`docs/AGENT_PROTOCOL.md` 以及其他仓库文档（含 `docs/plans/*-plan.md`）用英文。
5. **证据标注。** 文档中的结论注明依据（源码、测试文件、脚本、真实项目记录）；区分已验证与推测。
6. **状态同步。** 版本或验收状态变化时同时更新 `docs/roadmap.md` 的版本表和叙述段落，以及 `docs/status.json`（例如"已发布/未发布""仅有合成证据/已真实项目验收"）。
7. **报错引用。** README 排障表引用的报错文字必须与代码一致；改写报错时同步更新表格。

## 4. 发布清单（文档部分）

在版本号升级与发布提交中：

1. 各包 `CHANGELOG.md` 把 `Unreleased` 改为带日期的版本条目。
2. 更新当前使用文档（根 README、`README.zh-CN.md`、`docs/manual/` 与 `zh-CN/`、`packages/*/README.md`）中出现的版本固定示例（如 `dita-check@0.13.0`）。
3. 更新 `docs/roadmap.md` 的版本表**和**状态叙述，以及 `docs/status.json` 中相关 feature 的 `released` 与证据状态；检查是否还残留"未发布/在 dev 上"等旧描述；更新 `docs/plans/distribution-plan.md` 的版本表。
4. 运行 `npm run docs:check` 与 `npm run verify`。
5. 发布步骤本身见各包 `RELEASING.md`；未经维护者许可不发布、不升级版本。

## 5. 自动检查

### 当前入口

- `npm run docs:check`：独立运行全部文档检查，失败时以非零退出码结束。
- `npm test` 与 `npm run verify`：根 `package.json` 的 `test` 脚本包含 `scripts/docs.test.cjs`，因此现有 CI（Linux/macOS/Windows，Node 20/22）自动执行这些检查。检查不进入各 package 自己的 `npm test`，保持单包测试独立。

### 当前检查项（`scripts/docs-check.cjs`）

| 检查 | 内容 |
| --- | --- |
| Markdown 链接 | `README.md`、`README.zh-CN.md`、`AGENTS.md`、`docs/**/*.md`、`packages/*/README.md`、`RELEASING.md`、`CHANGELOG.md` 中的相对链接目标存在；带锚点的链接在目标 Markdown 的标题 slug 中存在 |
| 发布与证据状态 | `docs/roadmap.md` 版本表与各包 `package.json` 一致且不缺少或多出包；`docs/status.json` 字段有效、`released` 版本存在于对应包 `CHANGELOG.md`；roadmap 正文（含表格行）中已发布 feature 不得再写 not yet released / implemented on dev 等未发布表述，证据或验收未完成时不得声称真实项目验证完成 |
| 用户手册 | `docs/manual/README.md` 与 `zh-CN/README.md` 列出的章节文件存在；中英文章节集合一致；中文各章有合法的 `source` 注释 |
| 根 README 表格 | 英文与中文 README 的工具表只列有 `bin` 的包，库表只列无 `bin` 的包，且覆盖全部 workspace 包 |
| MCP 工具列表 | `packages/dita-mcp/README.md` 的 `## Tools` 标题与 `server.ts` 注册的工具一致；每个工具在 `docs/manual/05-ai-agent.md` 与 `zh-CN/05-ai-agent.md` 中被提到 |
| 版本固定与示例 | 当前使用文档（根 README、`README.zh-CN.md`、`docs/manual/`、`packages/*/README.md`）中 `dita-*@x.y.z` 的版本等于对应包 `package.json` 版本；`npx dita-*` 示例指向有 `bin` 的 workspace 包。`docs/plans/`、CHANGELOG 与过程文档属于历史记录，不参与版本固定检查 |

`docs/status.json` 是发布与证据状态的结构化数据：`features` 数组的每项包含 `name`、`label`、`package`、`released`（版本号或 `null`）、`evidence`（`source-only`、`unit`、`integration`、`synthetic-fixtures`、`real-project`、`user-feedback`）和 `realProjectAcceptance`（`open` 或 `done`）。`checkRoadmap` 用它核对 roadmap 正文与版本表，避免只检查表格而漏掉"表格已发布、正文未发布"的矛盾。

### 尚未自动检查（逐步补充）

- 文档示例命令在 fixture 上实际运行并比对输出；
- CLI 选项级别与 MCP schema 字段级别的契约核对；
- 外部链接可达性（不在 CI 中访问网络）；
- 中文译本的语义陈旧程度（目前靠 `source` 注释与人工复核）；
- 文档中反引号内示例路径（如 `docs/guide.ditamap`）的存在性，因为这些是虚构示例；
- 历史记录（`docs/plans/`、CHANGELOG、`RELEASING.md` 等）中旧版本示例的语义核对；这些文档不参与版本固定检查。

### 新增检查的规则

- 使用 Node 内置模块与仓库现有脚本，不引入新依赖；
- 保持快速、离线、跨平台，不依赖构建产物；
- 每项检查附带临时目录负例测试（`scripts/docs.test.cjs`），证明检查在问题出现时会失败；
- 同步更新本表与 `scripts/docs-check.cjs` 中的检查清单。

## 6. 文档变更的验收

- 仅文档变更：运行 `npm run docs:check` 与 `node --test scripts/docs.test.cjs`。
- 代码与文档混合变更：运行 `npm run verify`。
- 发布提交：按第 4 节清单逐项确认。

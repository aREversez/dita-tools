# 06 测试与证据

依据：`packages/*/test/`、`scripts/`、`docs/roadmap.md`、`docs/status.json`、CI 工作流（`bb2d9cc`）。

## 证据级别

从弱到强：读代码推断 < 单元测试 < 集成测试 < 合成项目运行 < 真实项目验证 < 用户反馈。合成结果不得表述为真实项目结论。

## 自动检查

| 检查 | 守住什么 | 何时运行 |
| --- | --- | --- |
| `packages/*/test/` | 各包行为 | `npm test`、CI |
| `scripts/integration.test.cjs` | 工具之间结果一致 | 同上 |
| `scripts/config-contract.test.cjs` | 五个配置读取器一致 | 同上 |
| `scripts/build-graph.test.cjs` | 依赖与构建顺序一致 | 同上 |
| `scripts/discovery.test.cjs`、`troubleshooting.test.cjs` | README 入口与引用的报错文字 | 同上 |
| `scripts/docs.test.cjs` | 链接与锚点、版本与状态数据、章节、README 表格、工具列表、版本示例 | 同上 |
| `npm run check:pack` | 打包后的产物能安装使用 | CI 的 `pack` 任务、发布工作流 |
| `npm run perf` | 约 3000 个 topic 上的计数和耗时 | 手动 |

CI 在 Linux、Windows（Node 20、22）和 macOS（Node 22）上运行 `npm run verify`。

**`docs:check` 通过不等于文档正确。** 它按固定英文短语匹配 roadmap 中的状态表述，只能发现部分矛盾；不检查中文译文内容是否过时，也不检查 `status.json` 是否漏记功能。发布时仍需人工阅读。

## 功能与证据

| 功能 | 现有证据 | 真实项目记录 |
| --- | --- | --- |
| `dita-search` 排序 | 测试 + 真实项目基线（recall@5 0.92，MRR 0.795） | 有 |
| `dita-corpus` 按位置配对 | 测试 + 真实项目上 223 对全部正确 | 有 |
| 单语术语检查 | 测试 + 在 DITA-OT 文档和一套中文手册上试跑 | 有 |
| `project_diagnostics` | 合成 fixture 测试 + 真实项目运行（2026-12-26，2026-12-27 证据核对） | 有，见 [external-test-results.md](../testing/external-test-results.md) |
| 出版物标题 `topicTitle` | 合成 fixture 测试 + 与 Oxygen、DITA-OT 已发布页面标题对照（2026-12-27 证据核对） | 有，见 [external-test-results.md](../testing/external-test-results.md) |
| 写任务（`dita-fix` 的 `links`、`rename` 与 MCP 预览/应用工具） | 测试 + 三个真实项目克隆上的运行（2026-12-27，2 个发现，之后均已修复） | 有，见 [external-test-results.md](../testing/external-test-results.md) 的 Round 2 |

2026-12-27 的核对（抽样核对源码行、独立复检、从原始记录重算表格数字、独立走查文件复现盘点计数）是当时流程下的一次性工作。流程已在同日简化，见 [external-acceptance-plan.md](../plans/external-acceptance-plan.md) 第 2、6 节：真实项目运行作为开发工具，Agent 保存关键结果，发现问题就建最小复现测试，修复后运行测试并回归同一真实项目，简短记录项目、commit、发现和修复结果即可；不再要求独立复检、逐项重算表格数字或把旧状态从 `NEEDS REVIEW` 改成 `CHECKED`。范围与限制见 [external-test-results.md](../testing/external-test-results.md)。同日另做了植入缺陷测试：`dita-check` 检出 24/33，漏掉全部 9 处 `conref` 循环（`CHECK-CONREF-LOOP-1`；已修复并用一份克隆复验）。同日还在三个 batch-1 项目的克隆上用发布包跑了写任务（`dita-fix links`/`rename` 与 `dita-mcp` 的预览、应用工具），记录了 2 个发现（随后均已修复）；写运行未使用 DITAVAL，也未覆盖 Windows 和 `dita-corpus` 配对，详见同一文档的 Round 2。

未列出的功能：有测试，但本表没有核实它们的真实项目记录，不能据此推断有或没有。过往验收结论见 [roadmap](../roadmap.md) 的 History 一节。

## 某条保证由哪个测试证明

| 保证 | 测试文件 |
| --- | --- |
| `dita-check` 与 `dita-mcp` 的检查规则一致 | 两者调用同一份代码；`dita-project/test/checks.test.ts`、`scripts/integration.test.cjs` |
| 读取不越出 root | `dita-project/test/readBoundary.test.ts`、`dita-mcp/test/ceiling.test.ts` |
| 写入失败可回滚、不越界 | `dita-refactor/test/apply.test.ts` |
| Agent 写入必须匹配预览 | `dita-mcp/test/writeProtocol.test.ts` |
| 非 UTF-8 文件不被改坏 | `dita-refactor/test/encoding.test.ts`、集成测试 |
| 文本导出格式不变 | `dita-text/test/golden.test.ts` |
| 语料不错配 | `dita-corpus/test/pair.test.ts` |

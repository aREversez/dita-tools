# 02 系统架构

依据：各包 `package.json` 与 `tsconfig.json`，`packages/*/src/`（`bb2d9cc`）。

## 依赖关系

箭头读作“被……依赖”。

```
@dita-viewer/core（外部）
        │
  dita-project ──► dita-refactor ──► dita-fix
        │                 └────────► dita-mcp
        ├──► dita-text ──► dita-check
        │         ├──────► dita-corpus
        │         └──────► dita-search ──► dita-mcp
        ├──► dita-check
        ├──► dita-fix
        └──► dita-mcp
```

改动底层包时要考虑上层。发布顺序也按这个方向：`dita-project` 最先，`dita-mcp` 依赖的 `dita-refactor` 和 `dita-search` 要先于它发布。`npm run release` 会按依赖自动排序。

## 一次 `dita-check` 经过什么

以 `packages/dita-check/src/` 为例（第 4 步的检查运行在 core，与编辑器共用）：

1. `cli.ts`：读命令行参数，找 `dita-check.json`（`config.ts`）。
2. `plan.ts`：合并两者。优先级：命令行 > 配置文件 > 默认值。
3. `check.ts` 确定根目录，用 `dita-project` 建立读取边界和大小写严格匹配，并预读 DITAVAL（读不了或不是 DITAVAL 立即失败）。
4. core 的 `runCheckSet`（`@dita-viewer/core`，与 VS Code 扩展共用，见 core 的 `CHECK-PARITY.md`）：按 DITAVAL 分组，每组一次 `crawlMaps`，严格 DITAVAL、UTF-16 解码、不可读记录、`runChecks`、出版物内重复过滤、跨 run 去重。内容引用循环检查通过 `CheckSetEnv.conrefCycles` 交给 core 的规则。
5. 之后按需执行孤立文件扫描（`orphans.ts`，必要时再补一次无过滤遍历）和术语检查（`terminology.ts`，它通过 `dita-text` 再读一遍项目）。
6. 应用基线（`baseline.ts`），输出报告（`format.ts`、`report.ts`），返回退出码（`exitCodes.ts`）。

退出码：`0` 通过，`1` 有问题，`2` 工具本身失败。

## 读和改分开

- **读正文**：`dita-text`。`dita-search`、`dita-corpus` 和术语检查都经过它。
- **改项目**：`dita-refactor`。`dita-fix` 和 `dita-mcp` 都用它生成计划、执行写入，因此两边写出的结果逐字节相同（`scripts/integration.test.cjs` 保证）。
- **查结构问题**：`dita-check` 和 `dita-mcp` 的检查运行都是 core 的 `runCheckSet`（`dita-project` 负责加载项目：根、读取边界、DITAVAL、路径、文件名大小写）。

## 有意和无意的重复代码

改代码前要知道这几处，只改一份就会造成工具之间结果不一致。

| 重复内容 | 位置 | 靠什么发现不一致 |
| --- | --- | --- |
| 一次检查的前后步骤（参数校验、确定根目录、读取边界、标题归属、整理结果）；分组、遍历、去重已在 core 的 `runCheckSet` | `dita-check/src/check.ts` 与 `dita-mcp/src/check.ts` | 两仓库的 rule-parity 夹具测试（夹具随 core 发布，单一来源）、集成测试（DITAVAL、编码、标题等场景），以及跨仓库 parity job（`.github/workflows/parity.yml` + `scripts/parity-cross-repo.mjs`：用同一份 core 构建跑扩展的生产 runner 和 `checkMaps`，对同一夹具 diff） |
| `dita-check.json` 的读取 | 五个包各有 `config.ts` | `scripts/config-contract.test.cjs` |
| 遍历项目 | `dita-fix`、`dita-mcp`、`dita-text` 各有 `crawl.ts` | 各包测试与集成测试 |

检查规则本身和一次完整的检查运行（开关预设与解析、严格 DITAVAL、大小写、UTF-16、不可读记录、出版物内重复、去重）只有一份，在 core（`runChecks` / `runCheckSet`，契约与有意差异见 core 的 `CHECK-PARITY.md`）。`dita-project` 的 `checks.ts` 委托 core 的 `build` 预设与选项解析，只保留构建工具更窄的开关列表（没有 `includeRemote`），运行本身直接用 `runCheckSet`；`checkAdditions.ts` 只剩类别/消息常量和 `normPath`。改 core 的规则会同时改变两个工具和编辑器的结果，要按“输出变化”处理：core 发次版本，两个工具都写 CHANGELOG 并升级精确 pin。有一处是故意不同的：读不了的文件，`dita-check` 报成一条错误级问题，`dita-mcp` 放在 `unreadable` 和 `warnings` 里。

## 进程级状态

core 的读取范围（`setReadRoots`）对整个进程生效。命令行工具一次只处理一个项目，影响不大。MCP 服务器是长期进程，所以用 `exclusive.ts` 把调用排队，一次只处理一个。

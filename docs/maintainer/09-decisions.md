# 09 设计决策

依据：`dev` 分支 `cd64fee`（2026-12-28）。这里只记**看起来像缺陷、实际是有意为之**的决定：你或某个 Agent 很可能顺手“修掉”它。改动下面任何一条之前，先读理由；改了就同时改本页。

每条的“何时重新考虑”是建议，不是承诺。

## 1. `rename` 不应用 DITAVAL，`links` 应用

- **看起来像**：两个命令对 `--ditaval` 的处理不一致。
- **理由**：改名改的是源文件，影响所有版本的构建。某个 DITAVAL 排除掉的内容里的引用也必须改，否则换一个 DITAVAL 构建就断链。`links` 只处理当前构建里实际会出现的引用，与 `dita-check` 的报告口径一致。
- **依据**：`packages/dita-fix/README.md`；测试 `packages/dita-fix/test/rename.test.ts`（"rewrites the references in content the DITAVAL leaves out"）。
- **何时重新考虑**：一般不需要。

## 2. 写入只保证单个文件原子替换，不保证跨文件原子

- **看起来像**：缺少事务；进程中途被杀会留下部分修改。
- **理由**：普通文件系统没有“一次替换多个文件”的操作。现在的做法是：逐个原子替换，写入出错时把已写的文件恢复原样。进程被强制终止时无法恢复，这时靠版本控制回退。
- **依据**：[07 安全模型](07-safety-model.md)；`packages/dita-refactor/README.md`；测试 `packages/dita-fix/test/rename.test.ts`（"puts back …"）。
- **何时重新考虑**：出现实际的半途中断事故，或要支持不在版本控制里的项目。

## 3. `rename` 不改写基线文件

- **看起来像**：改名后 `dita-check` 把旧问题当新问题报，工具“漏改”了基线。
- **理由**：基线和 `dita-check.json` 一样是项目自己维护的文件。计划只给出警告，说明基线里有多少条记录指向旧路径，由人决定怎么改。
- **依据**：`packages/dita-refactor/src/baseline.ts` 顶部注释；测试 `packages/dita-fix/test/rename.test.ts`（"leaves the baseline alone"）。
- **何时重新考虑**：改名后手工更新基线成了经常性负担。

## 4. 术语检查不带默认词表

- **看起来像**：装好就用不了，应该内置一些常见规则。
- **理由**：试跑 27 条草拟规则时，一条不适用的写作风格规则产生了大部分噪声。借来的规则比没有规则更糟，词表应由各项目自己提供。
- **依据**：[terminology-plan](../plans/terminology-plan.md)；`packages/dita-check/README.md`。
- **何时重新考虑**：有多个项目确实共用同一份词表时，可以作为示例文件提供，仍不默认启用。

## 5. 只排除根目录顶层的构建输出文件夹

- **看起来像**：`out`、`dist`、`build`、`temp` 在深层目录里没有被排除，像是漏了。
- **理由**：顶层的这些文件夹通常是构建产物，不应作为断链修复的目标。更深层的同名文件夹可能就是正文目录（例如讲“build”的主题），排除它会让工具看不到真实内容。
- **依据**：`packages/dita-refactor/src/files.ts` 中 `OUTPUT_FOLDERS` 的注释；测试 `packages/dita-fix/test/links.test.ts`（"a topic folder called build further down stays"）。
- **何时重新考虑**：某个项目的构建输出固定写在子目录里，且造成了错误修复。

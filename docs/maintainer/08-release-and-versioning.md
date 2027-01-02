# 08 版本与发布

依据：`scripts/release.cjs`、`scripts/bump-core.cjs`、`.github/workflows/release-*.yml`、各包 `RELEASING.md`（`bb2d9cc`；发布前的依赖源码检查为 `d926b4a`）。发布和升级版本只由维护者决定。

## 版本规则

- 包之间以及对 `@dita-viewer/core` 的依赖都写精确版本，不用 `^` 或 `~`。
- 改变工具“报告、说出或写出什么”的变化发 minor 版本，不发 patch。
- 每个包单独编版本号，有自己的 `CHANGELOG.md`。

## 升级 core

```
npm run bump-core -- <版本号>
npm run verify
```

脚本改写各包的版本并让 npm 更新 `package-lock.json`。`--dry-run` 只显示将要改什么。新版本必须已经在 npm 上。

## 发布步骤

1. 改版本号和依赖版本；各包 `CHANGELOG.md` 的 `Unreleased` 改为带日期的版本条目。
2. 按 [documentation-policy.md](documentation-policy.md) 第 4 节更新文档。
3. `npm run verify`，提交并推送。
4. `npm run release -- --dry-run`：检查全部条件并打印发布顺序，不打标签。
5. `npm run release`：找出 npm 上还没有的版本，按依赖顺序打标签、推送，并等上一组发布成功。

每个标签触发对应包的发布工作流：检查标签与版本一致，运行 `npm run verify` 和 `check:pack`，然后用 npm 的 OIDC trusted publishing 发布（仓库里不保存 npm token）。

## 失败时

- 脚本在推送第一个标签前做完所有检查，检查失败则什么都不推送。
- 其中一项：某个包依赖一个已发布的版本，而该依赖的 `src` 在打标签后又改过，则拒绝发布。处理办法是给依赖也提升版本号并更新依赖版本。原因：依赖方是用 workspace 源码测试的，用户装到的却是 npm 上的旧版本。
- 工作流失败或超时：在 GitHub 上重跑工作流，再执行一次 `npm run release`。已发布的包会跳过。
- 已发布的版本号不能重用。
- 第一次发布一个新包需要额外的一次性设置，见该包的 `RELEASING.md`。

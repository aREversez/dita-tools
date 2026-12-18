# Changelog

All notable changes to `dita-project`.

## 0.1.0 - 2026-12-18

First version. It holds what `dita-check`, `dita-fix`, `dita-mcp` and `dita-text` each carried a copy of, now in one
place: `findRoot`, `enforceRoots`, `readCrawlFilter`, `reportPath`, `insideRoot`, `samePath`, `exactCase`,
`asOnDisk`, `exactExists`, `spellingOnDisk`, `rootNote` and `fitRoot`. The code is the code of the copies; where the
copies differed (the closing clause of the root warning, the scope and crawl that `fitRoot` runs) the tool passes
its own in.

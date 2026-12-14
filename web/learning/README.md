# 专项练习

打开 `web/site/index.html`，从三科顶栏选择「专项练习」。也可直接打开 `web/site/learn.html`。浏览器需支持 WebAssembly。所有脚本、公式和数据均为本地文件。原有真题、整卷练习与考试评分保留原入口。

## 内容与交互

| 科目 | 单元 | 题量 | 来源 |
|---|---:|---:|---|
| 数学分析 | 47 | 300 | `custom-quiz-data.json`、`methods.tsv` |
| 线性代数 | 40 | 100 | `linalg-custom-quiz-data.json`、`linalg.tsv` |
| C 语言 | 30 | 271 | C 站生成题库、题型复习映射和题解 |

数学 TSV 每行依次为笔记 ID、短标题、提示、方法、易错点。前三步提示按考点复用，完整答案与解法来自每道原题。C 站从已有题型映射读取方法和关联题，同题可按多个关联知识点找到，章节按主归属统计。尚未关联题型的两套期末回忆卷保留在 C 语言随堂测验的原卷入口，缺题位不计入专项练习。修改题量后需检查 `verify.cjs` 中的预期数量。

- 选择、判断题自动核对。填空、证明等主观题核对答案后自评。C 编程实训可在浏览器中运行，也保留手动核对和自评。
- 阅读模式展开讲解。自测模式点击提示或直接看解析都会给本轮记上辅助标记，重新作答后清除本轮标记。借助提示答对不会解除旧错题。选项顺序随新作答重排，刷新保留同一份草稿。
- 侧栏显示手动掌握单元数和未订正题数。手动待复习与自动到期是两项独立条件。筛选应用于选题时，提交后保留当前题供复盘，再次筛选刷新范围。
- 进度在当前浏览器保存，键以 `minner:learning:v1:` 开头，区分课程、题目、单元、草稿。首次访问可读取同源下已有数学题进度和 C 题型掌握、错题集合，不回写原键。不同浏览器、不同离线文件路径或在线地址不保证共享进度。从「章节与进度」导出 JSON，再到另一浏览器或地址手动导入。导入仅补充未记录的题目和单元状态，不包含草稿。
- 可直达 `learn.html#course=linalg&id=LA-001`、`learn.html#course=c&unit=matrix-pointer`。旧版带 `subject` 的链接依然定位到对应科目。未指定科目或题号时默认进入数学分析。搜索、抽题和章节进度限定在所选科目。

## C 语言编程实训

进入「专项练习 → C 语言 → 编程实训」，或打开 `web/site/learn.html#course=c&kind=lab`。68 道题共 101 组公开样例。原来 16 题有样例，另 52 题的补充样例存放在 `c-lab/examples.json`，另有 6 道函数题的 14 组边界输入在 `c-lab/boundaries.json`。额外 4 个函数测试主程序在 `drivers.mjs`。这些题仍计入原有的 271 题。

- 自测模式保留代码和标准输入，阅读模式可试改参考代码，改动仅在本页暂存。Ctrl / ⌘ + Enter 使用当前输入运行。非空输入末尾缺少换行时自动补齐。函数题可以直接写函数定义，测试主程序可展开查看。
- 「检查全部样例」逐组重新实例化程序。Rust 检查退出码和标准输出，统一 CRLF 和 LF，允许末尾差一个换行，保留行内空格与空行。通过后先查看解析并自评。仅通过样例不会移除错题。公开样例通过只说明这些输入的结果相符，仍须检查边界条件和未定义行为。
- 「逐步演示」展示 Rust 生成的循环累加、数组指针和递归调用栈三个固定示例。任意代码的运行结果请在编辑器下方查看。
- 每次运行按需载入本地 `c-toolchain.js` 并创建独立 Worker。使用 [XCC](https://github.com/tyfkda/xcc) 与 [browser_wasi_shim](https://github.com/bjorn3/browser_wasi_shim) 在浏览器编译运行。工具链面向 Wasm32，C 标准库支持有限，指针宽度和平台相关行为可能与本机不同。代码和输入不上传。程序仅可使用白名单中的 WASI 接口，临时文件保存在内存中，无宿主文件和网络接口。
- 编辑器与输入各限 16000 字符。编译限时 6 秒，运行每批限时 3 秒，程序线性内存上限 32 MiB，栈预留 1 MiB，每组标准输出与错误输出合计最多 32 KiB。停止、编辑或换题会终止运行。此功能仅供本地练习，不承担在线评测或运行不可信服务器任务。

### 更新工具链

构建直接读取 `c-lab/vendor`，日常构建无需 npm 或联网。`xcc.json` 是 [wccfiles.zip](https://tyfkda.github.io/xcc/wccfiles.zip) 中各文件按原路径编码的 Base64，原包 SHA-256 为 `33040cfbebc9183015e22149fd2ead0362c35e4485026d62c9fc55290aa26522`。`vfscanf.c` 基于上游 `465449d`，补充字符读取与输入结束处理。两个项目的许可证随脚本分发。更新 WASI 兼容层时在 `web/learning/c-lab` 执行以下命令，并同步许可证。

```sh
npm ci --ignore-scripts
npx --no-install esbuild node_modules/@bjorn3/browser_wasi_shim/dist/index.js --bundle --minify --format=iife --global-name=Shim --outfile=vendor/shim.js
```

## 构建与验证

在仓库根目录执行。先安装 Rust 工具链和目标，首次构建需要 Cargo 依赖。C 题库变更后按根 README 重新构建 C 资源。

```sh
rustup target add wasm32-unknown-unknown
node web/build-site.mjs --reuse-c-assets
cargo test --locked --manifest-path docs/architecture/unified-learning/Cargo.toml
cargo clippy --locked --manifest-path crates/review-engine/Cargo.toml --all-targets -- -D warnings
cargo clippy --locked --manifest-path crates/review-engine/Cargo.toml --lib --target wasm32-unknown-unknown -- -D warnings
node web/learning/verify.cjs
node web/learning/verify-header.cjs
node web/learning/verify-c.cjs
node web/learning/verify-review.cjs
```

最后四步需 Playwright 和 Chromium，也可以设置环境变量 `PLAYWRIGHT_MODULE` 和 `CHROME_BIN` 指向已安装的模块与浏览器。测试运行在隔离的浏览器上下文中，覆盖三科入口、辅助答对、独立订正、按科目筛选、草稿和 320 px 全题库渲染。检查渲染与数据结构不等同于逐题验算数学结论。

构建适配器 `build.mjs` 读取仓库中受信任的预生成脚本和原始 JSON。Rust 校验整个 Catalog 并在发布目录替换前核对命中数量。`bridge.js` 在浏览器和 Node 共用 WebAssembly，操作 0 载入索引，1 查询公开字段，2 更新复习状态，3 校验导入的记录，4 比对程序输出，5 生成分步演示。主题、公式与 C 站资源随统一站点构建，单独的 `web/dist` 只提供数学原站。

## 本地只读 API

```sh
cargo run --locked --manifest-path crates/review-engine/Cargo.toml --bin review-api -- web/site/learn-data.js --serve
```

不带 `--serve` 时只校验并退出。监听地址限定 `127.0.0.1:3817`，可使用 `GET /v1/courses/c/questions/mid26-2-1`、`GET /v1/courses/linalg/units/part-29` 和 `POST /v1/search`。搜索请求示例为 `{"course":"calculus","entity":"question","level":"L2","q":"极限"}`，最多返回 50 条。当前只读服务未连接账户与持久库，含个人过滤条件的请求返回 401。网页直接调用同一份 Rust 核心的本地版本。公开离线包内含答案，只适合个人复习。

[完整方案与沙箱边界](../../docs/architecture/unified-learning/README.md)

## 评审修复与离线发布验证

首页只载入科目概况，进入某科时再载入该科内容。专项入口通过 `learn-index.js` 保留三科身份清单，按当前科目载入 `learn-{course}.js`，数学题库与 C 编译器分别按需载入。完整 `learn-data.js` 保留供本地命令行校验。所有数据入口都是带内容指纹的经典脚本，支持直接双击。

当前标签的筛选由浏览器历史状态保存。刷新和从笔记后退可恢复队列，另有按科保存的「继续上次范围」。复制地址不会分享搜索词和错题状态。切换标签时同步标记，保存草稿前核对版本。发现冲突时，先把本页改动复制出来，再刷新核对另一标签保存的版本。跨设备迁移请使用专项进度导出。

`web/calculus-ids.json` 和 `web/linalg-ids.json` 分别登记稳定 ID 和题干 SHA-256。调整显示顺序无需更改登记。新增题须分配未使用的 ID，并登记该题干指纹。退役 ID 保留为 `retired`，不再分配。改变题意时须先审阅记录迁移，更新 `check-identities.py` 基线并在变更说明中明确旧 ID 的处理。`question-hints.json` 按题号覆盖三级提示中的思路、关键一步和易错点，无覆盖时沿用单元方法。

在仓库根目录运行 `python web/check-identities.py`、两份题库验证脚本和统一构建，再运行 `python web/check-package.py`。它把本次 `web/site` 打包并解压，在断网 Chromium 和本机 HTTP 子目录下各跑四套测试，校验文件 SHA-256，全部通过后输出 `review-offline.zip` 与 `review-sha256.json`。Pages 使用同次构建的 `web/site`。GitHub Actions 的 `static-check.yml` 只校验并归档，正式发布需另行操作。浏览器测试覆盖模拟移动视口，不等同于真机、Edge、Safari 或读屏器实测。

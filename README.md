# MinnerLee 的课程复习簿

数学分析、线性代数与 C 语言的复习网站。三科从同一首页进入，按课程查阅笔记、练题和复盘。

- [在线复习](https://minnerlee.github.io/university-exam-review/)
- [下载 v2.1.0 三科离线版](https://github.com/MinnerLee/university-exam-review/releases/download/v2.1.0/university-exam-review-v2.1.0.zip) · [版本说明](https://github.com/MinnerLee/university-exam-review/releases/tag/v2.1.0)
- [数学分析笔记](notes/calculus-exam-review-notes.md) · [线性代数笔记](notes/linear-algebra-review.md)
- [C 语言学习笔记](courses/c/notes/c-study-notes.md) · [指针七讲与 19 道例题](https://minnerlee.github.io/university-exam-review/c/review.html#pointer-cases) · [二维数组实训](courses/c/notes/c-matrix-practice.md) · [原 C 语言站与往期版本](https://github.com/MinnerLee/c-review-notes/releases)
- [线代 100 道自编题配额与样题](docs/linalg/custom-quiz-report.md)
- [线性代数历年真题](exams/linalg/README.md) · [分步解析](exams/linalg/solutions.md)
- [构建、目录与新科目接入](web/README.md)

完整解压离线包后双击根目录的 `index.html`。下方的构建步骤仅供修改源码时使用。

三科导航中的[专项练习](web/learning/README.md)支持按章节、难度和复习状态选题，切换阅读与自测，并在当前浏览器保留草稿。检索和复习调度使用 Rust 编译的 WebAssembly。[C 语言编程实训](https://minnerlee.github.io/university-exam-review/learn.html#course=c&kind=lab) 支持在浏览器中编写、运行程序并检查公开样例，离线版也可用。

## GitHub Pages 静态版

[专项练习](https://minnerlee.github.io/university-exam-review/learn.html)与笔记、例题库共用科目菜单和主题设置。网站无需注册或启动本地服务，进度只存当前浏览器。在「章节与进度」可导出或导入专项练习记录。切换网址或浏览器前请先导出，草稿留在原浏览器。

GitHub Pages 使用 `gh-pages` 分支根目录，部署内容为 `web/site/` 的完整构建产物（包括 `.nojekyll`）。不发布数据库、服务端程序或本地配置。

## 构建三科离线版

在仓库根目录运行以下命令，然后双击 `web/site/index.html`。分享时打包整个 `web/site/`。

```sh
rustup target add wasm32-unknown-unknown
npm --prefix courses/c/scripts ci
node web/build-site.mjs
```

两种构建方式都需要 Cargo 和 `wasm32-unknown-unknown` 目标。使用仓库已生成的 C 语言题库、讲义和 Rust WebAssembly 时，可运行 `node web/build-site.mjs --reuse-c-assets`。修改 C 语言数据或 Rust 核心后，请用完整构建命令重新生成这些文件。

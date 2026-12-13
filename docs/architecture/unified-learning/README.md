# 三科共用的知识单元、练习流程与 Rust 服务设计

建议先打通一条能验收的路径。学生在数学分析中学完黎曼和，点「学完就练」直接进入相关题，作答、看提示、核对解析，再回到原小节。换到线代或 C 语言，只改变题材和答题控件。课程导航、进度规则、解析顺序都保持一致。

**交付边界**　本文保留初版设计。现有网页已接入[专项练习](../../../web/learning/README.md)，示例与网站共用 crates/review-engine。以下原型说明以设计时为准。Rust 已能解析示例、校验引用、查询公开内容、按个人状态过滤并计算复习日期。SQLite 文件提供约束示例。现有网站、正式题库、发布配置和用户数据均未迁移。以下标为「规划」的接口仍需实现和联调。

## 1. 统一信息架构与强类型 Schema

### 1.1 学生看到的层级

| 层级 | 数学分析 | 线性代数 | C 语言 |
|---|---|---|---|
| 学科 | 数学分析 | 线性代数 | C 语言 |
| 教材章 / 教学模块 | 一元函数积分学及其应用 | 矩阵 | 数组、矩阵与结构体 |
| 可独立验证的知识单元 | 由等分点认出黎曼和 | 判断含参矩阵的秩 | 由指针偏移定位数组元素 |
| 关联题库 | 求和式极限 | 秩下降的参数条件 | 读程序、判断越界 |

目录沿用各科教材、讲义原顺序。过长的小节可分成多个知识单元，验收标准是「能否用一道题检查一个动作」。标签是横向筛选条件，教材章节承担顺序。`前置单元`必须同科且无环，跨科联系用单独的推荐边。例如线代行变换可关联 C 二维数组交换两行，进度分别记录。

- 顶栏固定为学科选择、考点笔记、例题库、随堂测验、搜索。换科保留当前模块，清空不兼容的章节与标签，恢复目标科自己最近的位置。全科搜索结果始终标课程。
- 左栏只显示章与单元，行尾显示章进度。正文从规则读到例题。右栏只放本页段落锚点和「学完就练」。手机端将两栏放入目录抽屉，当前单元保持可见，正文不插逐题长目录。
- 点知识点标签打开题库，预选学科和单元。筛选栏依次提供章节、单元、标签、难度、题型、掌握程度、待复习、未订正。不同维度取交集，多个标签全部满足。去掉条件时保留其余筛选。无结果显示哪些条件生效，提供逐项撤销。只有题目有难度。
- 建议路由 `#c/units/array-offset` → `#c/bank?unit=array-offset&level=L1` → `#c/questions/demo-offset`。公开筛选可分享，私有状态存本地会话。用历史记录保存列表滚动点、选项和返回焦点。跳题先渲染目标单元、展开对应折叠项，再按稳定 ID 定位并留出粘性顶栏高度。
- 保留 `#calculus/topics`、`#linalg/part-29/point-3` 等锚点，以及 `c/index.html`、`c/review.html`、`c/exam.html` 的旧链接。通过带课程的别名表解析，保留原 query/hash。跨页面切换要更换实际文档地址，返回后按路由重置下拉框。

### 1.2 内容目录与单一来源

建议逐步迁入以下结构。目录仅作规划，试点先读旧源文件，避免出现两套同时维护的正文。

```text
content/
  catalog.json                 # 课程、章顺序、单元顺序、展示名和内容版本
  aliases.json                 # 旧链接、旧进度键 → 课程 + 实体类型 + 稳定 ID
  {calculus,linalg,c}/
    units/<chapter>/<id>.md    # 一个可验证动作
    questions/<chapter>.json   # 每题一个主单元，关联单元可有多个
    papers/<paper-id>.json     # 引用题目 ID、卷面顺序、分值、来源页
    assets/                    # 扫描题、配图、文本替代、代码样例
```

当前 `web/subjects.json` 登记两门数学课，`web/build.mjs` 构建数学资料，`web/build-site.mjs` 合并 C 站。保留原构建入口，先增加导入适配器。已有 `web/quiz-facets.rs` 和 `courses/c/crates/rust-core/src/{bank,search,session}.rs` 可作为筛选及答题行为的回归依据。旧版标识无需重编号。

| 来源 | 转换到统一契约 | 避免丢失的内容 |
|---|---|---|
| `web/custom-quiz-data.json` | 300 题，L1/L2/L3 为 97/144/59。`topic` 查别名表，数字 `level` 映射 L1–L3 | `options[].text` 作展示值，`reason` 按选项 ID 保留到解析侧，原始解答留档 |
| `web/linalg-custom-quiz-data.json` | 100 题，40/40/20。优先 `conceptId`，核对 `section` 与 `topic` | 旧 `LA-xxx`、公式源和笔记锚点 |
| `courses/c/data` 与 C Rust 题库 | `basic/intermediate/advanced` → L1/L2/L3，`blank` → `fill`，`code-blank` → `code_blank` | `stage/source/points/answers` 与多空顺序。`missing` 题只进入补全清单 |
| 历年卷、图片题、手写证明 | 题目与试卷分离。共用同一道题的不同题号指向同一 ID | 原卷、页码、图片和题干替代文本。阅读与交卷后在站内核对解析 |

`written` 先人工区分计算、证明和简答，读程与改错也须有明确题型依据。缺难度、缺题干或缺分步解析的内容继续在旧阅读入口可用，生成待补列表，不伪造提示或推断为基础题。样例仅演示单答案，迁移多空、部分得分、原卷评分和选项理由前，扩展为带版本的 `AnswerSpec` 与 `Rubric`。迁移门槛包含逐题核对旧 ID、选项、答案集合与来源。

### 1.3 作者与程序共享的契约

[数分示例](fixtures/calculus.md) · [线代示例](fixtures/linalg.md) · [C 示例](fixtures/c.md) · [三道示范题](fixtures/questions.json) · [完整 Rust 定义](../../../crates/review-engine/src/lib.rs)

Frontmatter 用 `---` 包裹严格 JSON，正文保留 Markdown、TeX 和代码围栏。示例中整行的块标记为保留语法，代码围栏内也不能原样使用。关联练习由题库反查，作者无需把题目再抄进笔记。

```markdown
---
{"schema":1,"course":"c","chapter":"arrays","id":"array-offset","title":"数组下标与指针偏移","prerequisites":[],"tags":["指针","数组"]}
---
<!-- block:rule -->
在有效范围内，`p[i]` 等价于 `*(p+i)`。
<!-- block:model -->
设 `p` 指向数组的第二个元素。
<!-- block:example -->
若 `int a[]={2,5,8}; int *p=a+1;`，读取 `p[1]` 得到什么？
<!-- block:reasoning -->
`p+1` 指向 `a[2]`，值为 8。
<!-- block:warning -->
`p+2` 是尾后地址，读取 `p[2]` 会导致未定义行为。
```

核心字段摘录如下。编译版本还定义了 `Course`、`Kind`、`Level`、`Key` 和反序列化约束。

```rust
pub struct KnowledgeUnit {
    pub meta: UnitMeta,
    pub rule: String, pub model: String, pub example: String,
    pub reasoning: String, pub warning: String,
}
pub struct Question {
    pub schema: u8, pub course: Course, pub id: String, pub unit: String,
    pub related: Vec<String>, pub title: String, pub kind: Kind, pub level: Level,
    pub tags: Vec<String>, pub source: String, pub prompt: String,
    pub options: Vec<String>, pub explanation: Explanation,
}
pub struct Explanation {
    pub hint: String, pub step: String, pub answer: String,
    pub solution: String, pub pitfall: String,
}
```

唯一键为 `(course,entity,id)`。`schema` 只表示格式版本，另用 `content_version` 固定一次发布的内容快照。改标题与章序不改 ID。题意或评分发生实质变化时标记新修订，旧答卷继续引用原快照。`unit` 定义进度归属，`related` 用于发现和回看，防止多标签重复计数。

## 2. 跨学科组件映射表

沿用 `web/dist/reader.css` 的阅读排版和 `reader.js` 的兼容增强。新内容按显式块类型渲染，旧正文继续兼容已有标题识别。两端共用 `StudyBlock` 容器，类型决定标题、图标、强调色和自测时可见的部分，内层渲染器决定公式、代码或表格布局。

| 抽象组件 | 数分、线代 | C 语言 | 统一交互 |
|---|---|---|---|
| Rule | 定义、定理、引理、适用条件 | 语法、类型规则、前置条件 | 蓝色细边，条件紧邻结论，可定位、收藏 |
| Model | 分割区间、矩阵主元、线性变换图 | 数组格、偏移量、对象生命周期 | 图下附等价文本或表格。键盘也能逐格查看 |
| Source | KaTeX 行间公式、增广矩阵 | C 高亮代码、行号、关键行 | 同一工具栏，复制 TeX 或纯代码，局部横向滚动、放大和返回 |
| Example | 一个明确的推导问题 | 读程、改错、补函数 | 题干常显，自测只隐藏要推断的部分 |
| Trace | 等价变形、初等行变换 | 变量跟踪、指针移动 | 上一步 / 下一步，定位对应公式行或代码行 |
| IO | 已知条件与目标值、代入验算 | 标准输入、预期输出、实际输出 | 宽屏并排，窄屏上下排。空输入明确显示，保留空格与换行。预期结果可单独解锁 |
| Warning | 反例、漏解、条件缺失 | 越界、失效指针、未定义行为（UB） | 琥珀警示。标出触发条件、后果与改法。涉及答案时随解析揭示 |
| Practice | 选择、填空、计算、证明 | 选择、读程、多空、改错、编程 | 固定题首、同一答题区和解析区。L1 基础、L2 进阶、L3 压轴均配文字 |
| Explanation | 推导、最终答案、易错点 | 核心语句、输出、错误原因与修正 | 提示 → 关键一步 → 完整解析。可收起并保留已解锁进度 |

**排版与可访问性**　正文建议 16–18 px、行高 1.8、最大 44em，深浅主题共用边框与语义色变量。代码用等宽字体、行高 1.65，行号独立于复制内容，高亮行同时有定位标记。公式保留 KaTeX 数学字体和辅助语义，行内公式跟随基线，超长公式可独立换行并在局部滚动。父网格使用 `minmax(0,1fr)`，内容列 `min-width:0`。宽块具备可见焦点与名称，320 px 下只滚动块本身。动效尊重减少动态效果设置。

**C 专用细节**　内存图标清对象名、相对偏移、单位与有效范围。`a[0] | a[1] ← p | a[2] | 尾后` 一眼能看出 `p[1]` 在界内。若题目问解引用尾后地址的结果，显示「行为未定义」和具体语句，停止给出唯一标准输出。标注代码行时校验行号范围。IO、指针格和代码行信息可扩充为版本化结构字段，当前示范用 Markdown 表格、围栏和说明文字承载。

## 3. 核心交互设计方案

### 3.1 自测模式

1. 阅读时规则、直觉、例题和讲解连贯展示。标题旁切换「自测」后保留当前位置、学科、当前公式和草稿。正文仅渲染规则、模型、例题题干与输入，收起推导、输出、答案和含剧透的警示。模型中若含答案，作者要移至推导区。
2. 每个被遮区域呈现一个有说明的按钮，例如「显示第 2 步」或「核对输出」。展开只影响本块。使用原生 `button`、`aria-expanded`、`aria-controls` 和可见焦点，回车与空格等价。重新收起时焦点回到触发按钮。
3. 解锁键为 `session + course + entity + id + block`，本次重做换 session。返回阅读恢复原文。自测时不把隐藏内容注入可访问性树、复制按钮、标题、图片替代文本或搜索摘要。在线受控考试只在服务端允许时返回解析。离线资料适合自主练习，源码可读，不能承诺防作弊。
4. 从「学完就练」进入时立即打开对应题卡，带上回看路径。切回笔记不清空草稿，切换学科不复用上一科未提交的题目。章节卡只显示相关题数和少量推荐。

### 3.2 阶梯式解析

| 阶段 | 统一规则 | 黎曼和 | 指针偏移 |
|---|---|---|---|
| 先作答 | 显示题干和输入区，自动保存草稿 | 写极限值和理由 | 预测程序输出 |
| 思路提示 | 点一下给方向，不展示最终值 | 分母中提取最高次幂 | 圈出 p 当前指向的元素 |
| 关键一步 | 只展示一个可继续推导的动作 | 分出宽度 `1/n` 与高度函数 | 把 `p[1]` 写成 `*(p+1)` |
| 完整解析 | 答案在前，再给分步过程、陷阱和对应笔记 | `π/4`，解释为何原函数是 arctan | 输出 `8`，解释越界边界 |
| 复盘 | 独立重做、加入待复习或回到原文 | 返回黎曼和定义 | 返回数组布局图 |

- 练习可跳到完整解析，先保存草稿并记为使用辅助。收起不会抹掉已看记录。整卷模式交卷前隐藏所有辅助入口，服务端同样检查模式。
- 选项按稳定选项 ID 判定，多空按题目规则逐项判。计算与证明展示得分点，学生核对后自评，标记为自评。代码输出是否忽略结尾换行由题目声明。编译失败、超时和基础设施错误分别显示，设施错误不增错题次数。
- 练习交卷后可全部在站内查看。缺少可用解析时明确标出待补内容，不使用下载链接替代。提示和关键步骤由作者审定，避免把答案第一句机械截断作为提示。

### 3.3 进度闭环

学生看到「已掌握」「待复习」「错题」。数据层拆为 `mastery=new|learning|mastered`、`review` 手动待复习、`wrong` 未订正。另存累计判错次数 `mistakes` 和到期时间 `due_at`。待复习筛选只查手动标记，「今日复习」合并已到期项与手动项并去重。

| 动作 | 当前状态 | 复习调度 |
|---|---|---|
| 浏览、看解析 | 不自动掌握，记录本次辅助 | 不凭点击增加间隔 |
| 作答错误 | learning，wrong 开启，历史判错加一 | 1 天后复习 |
| 手动标错 | learning，wrong 开启，不增加判错次数 | 1 天后复习 |
| 借助提示做对 | learning，已有错题保持未订正 | 间隔回到 1 天 |
| 独立重做正确 | 关闭 wrong，保留历史与手动待复习 | 按 1、3、7、14、30 天延长，到期前重复刷不延长 |
| 手动掌握 | 未订正时提示先独立重做。其他情况允许标记 | 没有计划时次日复习。可独立取消待复习 |

[纯函数实现](../../../crates/review-engine/src/schedule.rs) 使用服务端 UTC 秒数，间隔是可替换的产品初值。自评与自动判题的来源在事件中区分。同一份提交只结算一次，是否独立由该次辅助记录判定。按学科和实体隔离进度。

**侧栏计数**　章进度 = 已掌握的唯一主单元数 / 该章有效单元数。例题进度另列主归属题的已掌握数和未订正数。做对一道题不会把整节自动改成已掌握。章节无题时隐藏题目比例。例题重做成功，右侧未订正 2 → 1，章掌握 3/8 保持不变，手动标记单元后才变 4/8。前端先用同一规则更新当前题、侧栏和列表，失败时显示待同步，冲突时按服务端确认快照重算。

**旧记录迁移**　数学沿用 `web/dist/subject-storage.js` 的 `minner-math-review:<subject>:*` 迁移入口。把 `done` 留为已完成，`saved` 对应待复习，`recent` 留作最近阅读，只有明确掌握记录迁为 mastered。C 端 `c-review-notes.read.v1`、`pattern-mastery.v1`、`exam.{seen,mistakes,favorites,session}.v1` 分别保留阅读、题型掌握、见过、错题、收藏和草稿语义。题型掌握不能批量推断成单题掌握。按旧键和旧 ID 生成幂等迁移记录，导入前预览，未知别名列出待匹配项，校验通过后再启用新读路径，旧键保留。

## 4. Rust 后端架构与 API 设计

### 4.1 部署与模块

**推荐 Rust 模块化单体，另设隔离的编译执行服务。** 在线用 Axum + Tokio，Serde 约束输入、输出 DTO，SQLx 接单机 SQLite。初期一台有持久卷的实例，启用 WAL、限制写并发、备份并演练恢复。出现持续写竞争、需要多副本或托管高可用时，再用 PostgreSQL。选择依据是实际锁等待与延迟，不按学科拆微服务。

[GitHub Pages 提供静态托管](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)。建议继续发布静态站和离线 ZIP。在线 API 另行部署，优先在自有域名下反向代理到同源 `/api`，Pages 直连时仅允许明确的受信前端源。离线版只读构建时挂载的 `globalThis` 数据，禁止从 `file://` 拉本地 JSON 或账号接口。离线进度允许本机导出、在线登录后预览导入。[不同本地路径的 localStorage 行为不能假定一致](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage)。

| 模块建议 | 责任 | 依赖方向 |
|---|---|---|
| `review-schema` | 课程、稳定 ID、作者模型、公开 DTO、版本升级 | 纯 Rust + Serde |
| `review-ingest` | 旧源适配、Frontmatter、Markdown 语法树、资源检查、发布清单 | 依赖 schema，可独立跑 CLI |
| `review-search` | 只读公开索引、标签、关联题、过滤器 | 只读内容快照，用户状态由请求注入 |
| `review-study` | 会话、作答判定、辅助记录、状态转移与调度 | 纯逻辑优先，可复用到现有 C/WASM 工程 |
| `review-store` | SQLx 事务、事件、快照、错题、到期查询 | 实现领域层的存储接口 |
| `review-api` | Axum 路由、会话鉴权、限流、追踪、错误映射 | 组合以上模块 |
| `runner` | 独立任务队列与沙箱执行器 | 只接收受限作业，不持有用户库权限 |

**内容流水线**　构建阶段让 Rust 读取源文件，先以 Serde 拒绝未知字段、非法枚举及版本，再检查重复 ID、缺块、空解析、选项重复、正确答案归属、跨科误引、前置循环。样例只解析限定格式的 Markdown 槽位，选项按文字校验。下一阶段用 pulldown-cmark 识别围栏和表格，生成带源位置的块节点，校验章目录、媒体与别名，转义代码和不可信 HTML、限定链接协议，复用现有 KaTeX 与数学校验脚本做渲染和内容验算。每个诊断携带源文件、题号、字段与行号。构建失败保留上次有效快照。

同一快照输出两种包。离线包含分科 JS、题图、公式、解析和索引。在线有公开内容与私有解析两份投影，服务只在启动时校验版本并加载，不在请求中重新解析 Markdown。HTTP 接口使用显式白名单，完整作者模型不实现 Serialize。公开站和可下载离线包中的题目不能充当保密考试题。若需要正式考试，单独管理从未进入公开包的试题与评分数据。

### 4.2 检索与参考性能

[索引实现](../../../crates/review-engine/src/search.rs)　对 ID、标题、标签、规则、直觉、题干做 NFKC 规范化与小写化。保留原文用于展示。为单字符和相邻双字符建去重倒排表，按查询中最短倒排表取候选，再检查各词连续出现及结构化过滤条件。题目继承主单元标签。单元过滤覆盖主单元与关联单元，章过滤只看主章。提示、解答、推导、易错点不进公开索引。`q` 以空白分词，词间 AND，标签按规范名精确匹配。请求指定章节或单元时必须指定学科。

样例按目录顺序返回前 50 项。生产建议将作者定义的标签别名、TeX 命令及代码标识符加到专用字段，支持区分大小写的代码精确搜索。排序依次考虑 ID 精确、标题、标签、正文，再按课程顺序和稳定 ID 打破平局。分页游标绑定内容版本、筛选摘要与用户快照版本。候选量增加后对类别与状态采用位图交集。只有真实语料评测显示不足时再引入 Tantivy 和中文分析器。

**一次可复测的实验**　[probe.rs](examples/probe.rs) 将 3 个示例各复制 3,333 次并改变 ID，共 3 单元、9,999 道模拟题。Release 模式本次建库约 181 ms，每条查询预热 50 次、测量 500 次。只测内存查询函数。重复文本多且前 50 条提前停止，不能据此推断生产吞吐。

| 查询 | 返回数 | 本次 P95 |
|---|---:|---:|
| 黎曼和，限题目 | 50 | 1.8 µs |
| 指针 printf，L1，数组和读程序 | 50 | 3.6 µs |
| 矩阵，L1 | 0 | 14.2 µs |
| demo-rank-3332 | 1 | 5.7 µs |

上线前用去重后的真实笔记、试卷及 C 代码测冷启动、峰值内存、长尾零结果、跨科大集合、错题交集。建议先以固定机器、20 并发、10 分钟混合负载下服务端 P95 小于 50 ms 为目标，单独记录鉴权、SQL、查询与序列化耗时。该目标尚未实测。

### 4.3 HTTP 契约

[Axum 路由](../../../crates/review-engine/src/api.rs) 目前可在进程内用 Tower 调用，未绑定端口。所有下列路径均相对于 API 根路径。样例只提供前三条，个人过滤所需的 Progress 由测试在单次请求中注入。

| 方法与路径 | 请求和响应要点 | 进度 |
|---|---|---|
| `GET /v1/courses/{course}/units/{id}` | 返回 meta、rule、model、example、关联题 ID | 样例 |
| `GET /v1/courses/{course}/questions/{id}` | 返回题干、选项、题型、来源和标签，省略 explanation | 样例 |
| `POST /v1/search` | 请求体为 Filter，返回 `items[]`。个人过滤需认证快照 | 样例 |
| `GET /v1/catalog` | 返回三科章序、标签、别名及 content_version，支持 ETag | 规划 |
| `POST /v1/sessions` | 模式 read/practice/exam，传筛选条件或 paper_id，固定题序和版本，返回 session_id | 规划 |
| `PUT /v1/sessions/{sid}/drafts/{qid}` | 草稿、草稿版本，返回新版本，不判分 | 规划 |
| `POST /v1/sessions/{sid}/reveals` | 目标 Key 与 stage，返回当前授权的 hint/step/full 或单元 reasoning/warning，并记录辅助行为 | 规划 |
| `POST /v1/sessions/{sid}/attempts` | attempt_id、题号、作答、评分类型。练习返回判定或自评清单，整卷只返回收件确认 | 规划 |
| `POST /v1/sessions/{sid}/submit` | 幂等交卷，返回成绩、待自评项和可查阅的解析范围 | 规划 |
| `POST /v1/me/events` | 单条手动标注或离线自评事件，返回 seq、revision 与最新状态 | 规划 |
| `GET /v1/me/changes?after=42&limit=100` | 本人变更快照与 next_cursor，按服务端提交序号递增 | 规划 |
| `GET /v1/me/chapters?course=c` | 章掌握数、分母、未订正与今日到期数 | 规划 |
| `GET /v1/me/mistakes`、`GET /v1/me/due` | 按课程、章、单元过滤，后者按到期时间与题号分页 | 规划 |
| `POST /v1/runs`、`GET /v1/runs/{id}` | 异步提交 C 作业和读取本人结果，受功能开关控制 | 规划，默认关闭 |

下列查询命中示例中的 C 读程题，要求当前用户同时处于学习中、手动待复习和未订正。撤去三个个人字段即可匿名测试。

```json
{"q":"指针 printf","course":"c","chapter":"arrays","unit":"array-offset","entity":"question","level":"L1","kind":"trace","tags":["数组","读程序"],"mastery":"learning","review":true,"wrong":true}
```

```json
{"items":[{"key":{"course":"c","entity":"question","id":"demo-offset"},"chapter":"arrays","unit":"array-offset","title":"从当前指针位置读数组","tags":["指针","数组","读程序"],"kind":"trace","level":"L1"}]}
```

```rust
pub fn router(catalog: Arc<Catalog>) -> Router {
    Router::new()
        .route("/v1/search", post(search))
        .route("/v1/courses/{course}/units/{id}", get(unit))
        .route("/v1/courses/{course}/questions/{id}", get(question))
        .layer(DefaultBodyLimit::max(16 * 1024))
        .with_state(catalog)
}
```

公开 `Arc<Catalog>` 可共享。个人数据只从认证中间件注入，所有资源按本人作用域校验，跨账号访问会话、草稿、作业均拒绝。生产约定 401 未登录，403 考试未交卷或无权揭示，404 不存在，409 旧版本或幂等冲突，422 字段非法，429 频率超限。错误体包含 code、field、request_id 和可显示信息。个人响应禁止共享缓存，日志不写源码、答案与令牌。

### 4.4 同步、错题与复习调度

[SQLite 约束示例](progress.sql) 持久化事件与当前投影。以下为手动事件和对应回执示例。用户身份取自已认证的会话。

```json
{"event_id":"ev-019","device_id":"desktop-a","content_version":"demo-1","key":{"course":"c","entity":"question","id":"demo-offset"},"base_revision":3,"action":{"type":"review","enabled":true}}
```

```json
{"seq":42,"revision":4,"state":{"mastery":"learning","review":true,"wrong":true},"mistakes":1,"due_at":1797120000}
```

1. 前端先在本地事务中写待发送事件与乐观快照。按目标键顺序发送，断网重试复用 event_id。用设置值表达意图，避免重复切换。在线提交的判分与辅助记录由服务端产生，拒绝客户端伪造 `graded`。离线自评单独标注来源。
2. 服务端开启事务，查询 `(user_id,event_id)`。规范化请求摘要相同则重放原回执，不同返回 409。按 `(user_id,course,entity,target_id)` 读版本。新记录从 0 开始，版本不符返回当前快照。校验会话、内容版本与权限，再调用 `Record::apply`。
3. 条件更新投影并将事件与回执一起写入同一事务，成功后才确认。作答另以 `(user_id,session_id,attempt_id)` 去重。并发唯一键冲突时回滚后复查，避免重复判错。SQL 文件只包含事件与投影，账户、作答、草稿和内容快照表为下一阶段。
4. 客户端按服务端游标增量拉取，落地后推进游标。旧版本冲突先取新快照，独立作答保留为不同尝试，冲突的手动标注向用户展示差异，确认后用新事件重新提交。避免以客户端时间覆盖另一设备记录。用户切换时隔离本地队列与缓存。

### 4.5 C 在线编译与运行边界

**先做读程、改错和预制跟踪，再按部署能力开放运行。** 静态页面与公开 API 进程都不直接执行用户程序。离线版保留题干、手动预测、预制跟踪、标准输出和解析。运行服务缺席时隐藏运行按钮，不阻断答题。

- 接口接收题目 ID、源码、允许的语言标准及有限 stdin，返回 202 和 run_id。状态包含 queued、compiling、running、finished、compile_error、timeout、resource_limit、infra_error。返回截断的 stdout、stderr、耗时、退出分类和可公开样例结果，禁止用户传编译选项、文件路径或命令。
- 编译和执行都按不可信工作负载对待。独立工作节点、短生命周期隔离环境、只读工具链、临时目录、无外网、无宿主目录或业务密钥。编译也须限制 CPU、墙钟、内存、进程数和输出，队列按账户及全局限流。超时强制回收整个作业环境，隐藏用例与参考答案留在外部判题器。
- 课程只需标准输入输出时，可以隔离编译到 WASI，在受限 Wasmtime 实例运行。只授予必要能力，单独配置线性内存、燃料或 epoch 中断，并对宿主 I/O 加外部超时。参考 [Wasmtime 安全模型](https://docs.wasmtime.dev/security.html) 与 [执行中断说明](https://docs.wasmtime.dev/examples-interrupting-wasm.html)。
- 依赖本机 ABI、指针宽度或系统调用的题目需固定工具链和目标平台。若采用 [Firecracker](https://firecracker-microvm.github.io/)，应准备支持 KVM 的 Linux 节点和独立的运维审查。首版可仅开放预制示例。WASI 与本机运行结果不能混用，同一段代码偶然运行成功也无法证明不存在 UB。
- 正式开放前完成租户隔离、资源回收、队列过载、数据清理和隐私审查。示例代码未启动编译器、沙箱或监听服务。

### 4.6 试点与验收

| 顺序 | 交付范围 | 验收条件 |
|---|---|---|
| 1 | 三科各一个单元，旧源适配与离线包 | 旧锚点可达，双击可打开，引用和 KaTeX 无新增错误。迁移差异逐题可查 |
| 2 | 共用阅读、题卡、筛选、分步解析 | 两种主题、320 px 和桌面端，自测无剧透，键盘可操作。学完就练与回看准确定位 |
| 3 | 在线只读与状态同步 | 真实语料检索达标，双设备重试不重复计数，交卷前越权请求失败，静态版独立可用 |
| 4 | 受控运行试点 | 隔离与配额验收通过后逐步开放。开关关闭时完整保留手动学习流程 |

在本目录复核样例。首次使用需准备 Rust 工具链和锁文件所列依赖。缓存充分时可加 `--offline`。

```sh
cargo fmt --all -- --check
cargo test --locked
cargo clippy --locked --all-targets -- -D warnings
cargo run --release --locked --example probe
```

[契约测试](tests/contract.rs) 和 [调度测试](tests/schedule.rs) 覆盖三科路由、严格解析、非法关联、答案投影、中文与全角字符检索、身份隔离、错题重做和重复刷题。它们不替代真题数学验算、真实浏览器、全库性能和在线服务安全测试。

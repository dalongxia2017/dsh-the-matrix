# The Matrix · 矩阵雨幕 — 插件说明

> 适用于 DeepSeek Harness `0.3.0-rc.3`（Web GUI / desktop profile）。本页同时作为插件元信息 `meta.detail` 指向的详情文档。

## 1. 它是什么

TheMatrix（包名 `dsh-the-matrix`）为每个会话新增一个可选视图 **The Matrix**（`conversation.view`，id `thematrix`，order `50`）。它不替换默认 `对话` 视图，而是在会话视图区铺开一块全幅雨幕背景——宿主底部输入框（composer）浮在雨幕之上，前面的对话正文不由本视图渲染：

- **雨幕**：Canvas2D 自上而下的字符雨。**雨滴字形来自模型自产的三类文本，并按来源分流着色**——正常回答取可见文本（`blocks[].kind === 'text'`），沿用当前舞台语义色；思考过程取推理块（`blocks[].kind === 'reasoning'`），固定紫色（`#7C4DFF` 系）；工具调用取 `tool-call` 节点的工具名与模型生成的原始参数（`name` / `argsRaw`），固定橙色（`#EA7317` 系）。主层、远景层、脉冲与静态帧都按所属雨流分别取字并分别烘焙图集（跳过空白与控制字符），没有任何装饰字形；用户消息、工具执行结果/输出/错误与图片不进入雨幕；雨滴与脉冲都从「待落队列」按文本到达顺序取字，**取走即从队列移除，绝不循环复用：每个字符只下落一次**。每列有亮头、渐淡拖尾和底部 80px 渐隐消散；一列落出屏幕底端后，其字符随即从画布消失。待落字符与正在下落的字符全部清空后，雨滴全部消失（只剩当前语义色的舞台与背景激光网格；空闲或已完成回复时为绿色）；之后新的模型输出再按所属雨流带来新的字符，同样只落一次。新到达的文本还会以 7 次/秒（每帧最多 24 字）的脉冲下落，24 字预算在活跃雨流间公平轮转。打开或切换到已有会话时，会话里已有的回答、思考与工具调用文本会按各自雨流直接灌入雨幕（不播脉冲）；**会话没有任何模型文本时，雨幕不绘制任何文本字符/脉冲**。同一页面内切到「对话」或别的会话再切回时，三条雨流只续落离开时各自尚未落完的字符（内存账本按流保存，不重播已落完的部分）；整页刷新后按会话历史重新开始。
- **背景激光网格（Phigros 风格）**：整个雨幕画布先铺一层两族发光曲线交织的透视晶格（`src/client/engine/LaserGrid.ts`）。世界坐标以视口高为单位、间距 0.09，经焦距 1.55 的透视投影与三组行波（列向、行向、对角向）加径向镜头项位移后，弯成略带弧度、更平缓的菱形网格；生成范围超出视口 2.05 倍，保证手机竖屏、超宽屏与矮横屏都不露边。线条用同心放射渐变着色（中心亮头 → 亮 → 中 → 深）并做核心加内晕/外晕的 1–3 次 `lighter` 矢量描边；约 6% 的交点按确定性哈希成为热点，以按颜色缓存的径向光斑精灵加亮芯小点缓慢明灭（最多 22 个）。网格颜色随当前语义调色板以 `mixColor(from, to, blend)` 逐帧插值；没有 LLM 文本或雨滴落尽时网格照常缓慢流动（起伏幅度已于 2026-12-18 晚收窄约 40%，见 §4，因此线条只轻微弯动）。
- **活动阶段反馈（2026-12-18 加入）**：对话/思考中（蓝色）且模型忙碌时，舞台顶部中央浮现一个小型状态胶囊（「思考中」「生成中」「处理中」「准备调用工具 · 工具名」「调用工具 · 工具名 +N」「重试中 · 第 n 次」，以及工具刚结束时的「工具完成 / 工具失败 · 工具名」短暂提示），同时配一层很轻的氛围（思考/处理中时顶部光晕缓慢呼吸；准备/调用工具时一条细横向扫描线；调用工具与重试时轻微脉冲）。活动胶囊只读节点的状态/阶段/名称/并行数等结构字段，**从不读取思考正文、工具参数与工具输出**；思考正文与工具参数由独立的三色雨流读取（见上），不进入胶囊。工具失败只做 1.6 秒的蓝色文字提示与一次性弱脉冲，绝不把舞台切红（舞台保持蓝色进行中态）；待审核与终态报错时胶囊和氛围都隐藏；模型空闲（已完成回复）时完全不渲染。减少动态时氛围隐藏、胶囊保留静态文字。
- **完成结果回执（2026-12-19 加入）**：一轮回复实时完成、舞台回到绿色空闲态时，在 The Matrix 舞台内浮出深色玻璃科技感结果窗（`CompletionPanel`，与黄色审核面板同为舞台内按需浮层）。窗口只呈现模型最终返回的**正文原文**（最后一个 settled 的可见 `assistant-step` 中 `blocks[].kind === 'text'` 的全部文本，按原顺序拼接，保留空白与 Markdown 字面标记）；不显示指标、清单、思考正文、工具调用/结果或任何额外摘要。它是展示层，不改变四色语义与雨流、不写会话或配置；首次挂载/切会话不重放历史，但本页实时完成过的结果在同页切走再切回时可按会话快照恢复（未收起恢复窗口、已收起恢复入口）。用户收起后同一结果**不会自动复弹**，舞台右上角保留精致的「查看结果 / View result」悬浮按钮，只有主动点击它（或键盘 Enter/空格）才重新打开刚才的同一结果；新一轮回复或进入审核/报错后入口隐藏。
- **空闲时只留背景与输入框**：`MatrixView` 渲染雨幕舞台（网格底、`<canvas>` 字符雨、状态色罩、错误闪幕）与按需的活动胶囊/氛围；不再渲染对话正文阅读带、空态占位文字与常驻 HUD，`.tm-scrim` 也不再有径向压暗（仅保留待审核态的黄色色罩）。需要阅读或复制正文时切回宿主默认「对话」视图；实时完成的回复可按需浮现结果窗，收起后仅在右上角保留一个可手动重看的悬浮入口。
- **四色语义**：空闲或已完成回复（绿，`idle`）、对话/思考中（蓝，`active`）、待审核（黄，`review`）、报错（红，`error`）共享同一雨幕舞台，由时间驱动的状态机平滑过渡。模型空闲且无待决交互时画面只有全幅绿色雨幕与宿主输入框；模型思考、生成、调用工具、重试或处理中时舞台转为蓝色，并在顶部中央多出活动胶囊与轻量氛围；待审核面板与错误卡片在宿主产生相应状态时浮现在黄色/红色雨幕之上；实时完成的回复另在空闲绿色舞台上浮出完成结果面板。

## 2. 视觉规格

| 角色 | 空闲 / 已完成 idle（绿） | 对话 / 思考中 active（蓝） | 待审核 review（黄） | 报错 error（红） |
|---|---|---|---|---|
| 背景渐变 | `#020D08 → #062015` | `#02060D → #061425` | `#141003 → #2B2406` | `#130305 → #26060B` |
| 顶部光晕 | `rgba(34,197,94,.20)` | `rgba(30,144,255,.22)` | `rgba(250,204,21,.20)` | `rgba(255,44,68,.20)` |
| 网格线 | `rgba(110,231,183,.07)` | `rgba(125,211,252,.06)` | `rgba(253,224,71,.08)` | `rgba(255,93,112,.07)` |
| 雨 深/中/亮/亮头 | `#0B5A3A / #10B981 / #34D399 / #D1FAE5` | `#0B3F8C / #1E90FF / #38BDF8 / #CFF6FF` | `#7A5D06 / #EAB308 / #FDE047 / #FEF9C3` | `#7C1222 / #E0243D / #FF4258 / #FFD7DD` |
| 背景激光网格配色（中心→边缘：亮头→亮→中→深） | `#D1FAE5 → #34D399 → #10B981 → #0B5A3A`，核心 1.3px + 同色系光晕 + 光斑 | `#CFF6FF → #38BDF8 → #1E90FF → #0B3F8C`，核心 1.3px + 蓝色光晕 + 光斑 | `#FEF9C3 → #FDE047 → #EAB308 → #7A5D06`，核心 1.3px + 黄色光晕 + 光斑 | `#FFD7DD → #FF4258 → #E0243D → #7C1222`，核心 1.3px + 红色光晕 + 光斑 |
| 文字 / 强调（面板与错误卡片使用） | `#EAFFF4 / #6EE7B7`（accent `#34D399`） | `#EAF7FF / #7DD3FC`（accent `#38BDF8`） | `#FFFCEB / #FDE047`（accent `#FACC15`） | `#FFF1F2 / #FF5D70` |
| 代码块底 | `rgba(3,22,15,.84)` | `rgba(3,16,29,.82)` | `rgba(32,26,4,.84)` | `rgba(36,6,11,.92)` |
| 面板底 / 边框 | `rgba(6,28,19,.94)` / `rgba(110,231,183,.45)` | `rgba(8,22,40,.94)` / `rgba(125,211,252,.45)` | `rgba(28,22,4,.95)` / `rgba(253,224,71,.55)` | `rgba(24,4,8,.96)` / `rgba(255,93,112,.60)` |
| 状态色罩（`.tm-scrim::after` 的 `--tm-mask`） | 无（透明） | 无（透明） | `rgba(250,204,21,.26)` 淡黄色 | 无（入场 90ms 红闪幕 ≤.12） |
| 活跃列密度 | 0.55N | 0.70N | 0.35N | 0.80N |
| 雨速倍率 | ×0.85 | ×1.15 | ×0.55 | ×1.45 |
| 拖尾长度 | 12–28 格 | 12–28 格 | 16–30 格 | 8–18 格 |
| 远景层 | 0.25N，速度 ×0.5 | 0.25N，速度 ×0.5 | 0.15N，速度 ×0.5 | 0.25N，速度 ×0.5 |
| 特殊动效 | — | — | — | 8% 雨柱 ±2px、2–4Hz 抖动；入场 120ms 撕裂，之后每 8–12s 一次 ≤100ms；入场红闪幕 90ms |
| 状态图形（面板/卡片/保留 HUD 图标） | 六边形 + 中心圆点 | 六边形 | 空心菱形 | 八边形 + 中心圆 |

- 字号：雨幕等宽字体栈 `"JetBrains Mono","Cascadia Mono",Consolas,"Microsoft YaHei UI","Noto Sans Mono CJK SC",monospace`，主层 14px / 格 16×18px（<720px 用 11px / 12×15px）；错误标题 26px/650（窄屏 22px）；审核标题 20px/600。阅读带的行标签/正文与 HUD 的样式仍保留在 `matrix.css` 中，但当前视图不渲染它们。
- 错误卡、审核面板文字对比度满足 WCAG AA（≥4.5:1）；需要浮层表达的状态同时用颜色 + 形状/图标 + 文案表达，空闲时不着文字。
- 活动胶囊（仅对话/思考中舞台且模型忙碌时渲染，沿用进行中蓝色令牌）：顶部中央 `top: clamp(14px, 2.4vh, 26px)`、圆角全包、底色 `var(--tm-code-bg)`、描边 `var(--tm-panel-border)`、文字 `var(--tm-panel-text)` + 6px 蓝色圆点 + 可选 `+N`；文案 12px/500；不接收指针事件、不可聚焦。氛围层仅使用 `--tm-accent` / `--tm-hud`：顶部径向光晕在思考/处理中约 2.6s 呼吸（不透明度 0.025–0.095）、重试时约 1.8s 呼吸；工具准备/执行时细扫描线 3.6s 自上而下扫过；工具执行/重试/结束一次性脉冲（≤0.10）。`motion.reducedMotion` 或系统偏好下氛围隐藏，仅保留静态胶囊。
- 完成结果面板（`.tm-completion-layer`，z-index 19，低于审核面板 20 与错误卡片 30）：舞台内全幅遮罩为深色半透明背幕叠加主题色径向微光，居中玻璃面板宽 `min(660px, calc(100vw - 32px))`、上限 `min(calc(100% - 48px), 620px)`、圆角 20px；底部为深蓝黑渐变、边框取当前主题 accent 的 38% 混色、外发光与 `backdrop-filter: blur(22px) saturate(1.25)`；面板内部以 `::before` 铺 28px 暗色细网格并只在左上透出，`::after` 为顶部中央一道高光细线；头部含六边形对勾徽记（54px、主题色描边与柔光、外环慢转）、等宽小字 `TRANSMISSION COMPLETE` 与标题「最终结果」；正文区仅一个 `.tm-completion-text`（15.5px / 1.82 行高、`white-space: pre-wrap`、长词折行）承载模型原文，可滚动但不自动滚动；底部左侧点阵微光、右侧「复制文本」「收起」两枚胶囊按钮，主按钮用亮色渐变深字。进出场 480ms/220ms，顶部细流光 5.2s 循环，复制反馈高亮 1800ms。≤640px 改为底部抽屉（宽 100%、最高 84%、底部圆角、缩小间距和标题）。减少动态下扫光、轨道旋转、进出位移动画全部停用，静态保留终端态。
- 收起后的重开入口（`.tm-completion-reopen`，z-index 18，位于舞台右上角 `top:20px; right:clamp(16px,2.4vw,28px)`，低于结果层与审核/报错）：深色玻璃胶囊，46px 高、13px 圆角、accent 46% 边框、顶部高光与外发光、`backdrop-filter: blur(16px) saturate(1.25)`；内含 32px 对勾徽记、13px 半粗「查看结果」标签与 23px 上右箭头底座，hover 提亮、focus-visible 外轮廓、active 微下移；出现时 360ms 淡入/轻微上浮/去模糊一次。≤640px 收紧为 42px 高、top/right 12px、紧凑字号；减少动态下静态终态。

## 3. 状态触发与切换

### 3.1 空闲 / 已完成回复（idle，绿色）

无待决审核、无活跃终态错误，且 `activity.kind === 'idle'`（模型没有在思考、生成、准备/调用工具、重试或处理；包括回复已完成与尚未提问的空闲状态）。舞台为深绿底 + 绿色雨 + 绿色发光激光网格：雨速 ×0.85、密度 0.55、拖尾 12–28 格。视图中只有全幅雨幕背景与宿主底部输入框：没有对话正文、空态占位、常驻 HUD 或活动 DOM，也没有压暗雨幕的径向遮罩。

### 3.2 对话 / 思考中（active，蓝色）

无待决审核与终态错误，但 `activity.kind !== 'idle'`（`thinking` / `generating` / `tool-preparing` / `tool-running` / `retrying` / `processing`，见 §3.5）。舞台平滑转为深蓝底 + 蓝色雨 + 蓝色发光激光网格：雨速 ×1.15、密度 0.70、拖尾 12–28 格。顶部中央显示活动胶囊与轻量氛围（见 §3.5）；工具失败与自动重试仍属于进行中阶段，保持蓝色，不切红。

### 3.3 待审核（review，黄色）

舞台为深金底 + 黄色雨 + 黄色发光激光网格（雨速 ×0.55、密度 0.35、拖尾 16–30 格、远景 0.15N），`.tm-scrim` 叠加淡黄色色罩（`rgba(250,204,21,.26)`）；其余浮层沿用黄色系调色板。

来源只有宿主原生的待决交互，不解析模型文本：

1. **审批**：宿主审计事件 `approval/asked {id, toolName, callId?, reason?}` → `approval/decided {id, outcome}`。插件 Host 端注册 `thematrix` 会话投影把这些事件折叠为 `pending` 列表（按 id 去重，`turn/end` 清空残留）。内置 `approvalState` 投影不含 pending，故需自建。
2. **提问 / 计划确认**：宿主 `userQuestions` 投影 `active: PendingUserQuestion[]`（`AskUserQuestionItem { id, question, detail?, header?, options?, multiSelect? }`；计划确认以 `detail` 为计划 markdown 的 question 出现）。

两者经 `buildReviewItems` 合并：审批在前、提问在后。`pending` 一旦变化（批准/拒绝/回答/取消）由宿主事件驱动移除；不做乐观退出。面板只读展示：审批显示工具名与原因；提问显示问题、选项（非交互列表）、计划详情（可滚动 `pre`）。唯一按钮「前往处理」通过点击宿主标签条上的第一个标签（固定的 `chat`）跳回对话视图处理；如标签不可用则在面板内提示手动切换。

### 3.4 报错（error，红色）

只有宿主判定的**终态失败**才把整场切红：

- Chat 节点 `turn-error { message, code?, turn, step, seq, time }`（由 `turn/end` 的 `reason.kind === 'error'`、aborted 的 sign-out、interrupted 产生；`completed / blocked / max-tokens / forked` 不产生）。
- 会话打开失败 `useSession().openError`（id `session-open`）。

规则：

- 取最后一个可见 `turn-error`；如果它之后出现任何可见的 `model-retry` / `assistant-step` / `user` / `steering`，说明失败已被新一轮尝试取代→不再标红。错误不会按计时器自动清除。
- 自动重试（`model-retry { inFlight: true }`）绝不切红，雨幕保持蓝色进行中态（自动重试本身也是 active 阶段）（当前视图不渲染阅读带，因此也不显示"正在自动重试"行）；`REQUEST_ERROR / RATE_LIMIT / OVERLOADED` 被归类为可重试。
- 工具执行报错（tool-result 的 `isError`）是局部信息，不进入舞台级错误。
- 错误卡片固定在舞台顶部 24px 居中（`min(720px,100vw-32px)`，最高 `min(420px, 100% - 48px)`、内容区可滚动；≤720px 时 `min(42%, 240px)`），含：八边形图标 + 标题（"输出中断" 或会话打开失败标题）+ 错误码 chip、原始错误消息（宿主已本地化/脱敏的文本，原样展示，不编造原因）、`第 turn 轮 · 第 step 步` 与时间、重试中提示、操作条（复制技术详情 / 收起）、技术详情 `<details>`（确定性 JSON，默认折叠由 `error.detailsExpanded` 决定）。错误卡片自身即状态标识；「收起」先播 220ms 退场动画再移除卡片。
- 去重 id `turn:<turn>:<step>:<seq>` / `session-open`；「收起」只影响当前视觉强调，不删除宿主错误记录；新的错误 id 会重新显示。

### 3.5 优先级与组合

`activeError > pendingReviews > isActive > idle`（红 > 黄 > 蓝 > 绿）。审核面板独立于底色：报错红底时面板仍显示，卡片在上层（z 30 > 面板 20）。卡片高度随长消息换行而变，插件实测卡片高度写入根元素 `--tm-error-height`（`ResizeObserver` 跟踪）：桌面端面板 `top: calc(24px + var(--tm-error-height) + 12px)` 并同步扣减 `max-height`；≤640px 面板固定在底部抽屉并按同一变量扣减最大高度，因此窄屏下错误卡与审核抽屉不重叠。面板 `top/max-height` 有 220ms 过渡（减少动态时禁用）。报错 → 审核（如错误被取代且仍有待决项）走 `error>review` 380ms 主题 / 600ms 雨；审核 → 报错 260ms / 420ms；审核面板保持打开、不重播入场。

### 3.6 活动阶段反馈（驱动蓝/绿判定，2026-12-18）

活动阶段直接决定蓝/绿舞台：`deriveActivity` 判定为 `idle` 时舞台为绿色（idle），其余任何阶段（`activity.kind !== 'idle'`）舞台为蓝色（active）；待审核与终态错误优先级更高，不受影响。活动阶段同时补充「agent 正在做什么」的反馈：由纯选择器 `deriveActivity({ order, getNode, sessionRunning, retry })` 从可见 chat 节点快照派生，`describeActivity` 生成胶囊文案。

| 活动阶段 | 判定（按优先级从高到低） | 舞台反馈 |
|---|---|---|
| 调用工具 `tool-running` | 可见 `tool-call` 节点（含嵌套 `subCalls`）中 `phase === 'start'` 的调用；同 callId 的 `start` 优先于 `preparing`；`toolCount > 1` 时胶囊右侧显示 `+N` | 「调用工具 · 原始工具名」胶囊 + 顶部光晕一次性脉冲 + 细横向扫描线 |
| 准备调用工具 `tool-preparing` | 仅存在 `phase === 'preparing'` 的调用 | 「准备调用工具 · 原始工具名」胶囊 + 弱光晕 + 细横向扫描线 |
| 重试中 `retrying` | 宿主 `model-retry.inFlight === true`（`scanErrors` 已排除被后续尝试取代／终态的情况）；次数取 `current ?? attempts`，无正整数时省略次数 | 「重试中 · 第 n 次」胶囊 + 约 1.8s 光晕呼吸；舞台保持正常蓝，绝不切红 |
| 思考中 `thinking` | 最近一个可见运行中 `assistant-step` 的最后一个有效块是 `reasoning`（不读其文本），或该步骤尚无任何有效块 | 「思考中」胶囊 + 顶部光晕约 2.6s 缓慢呼吸 |
| 生成中 `generating` | 同一有效块是 `text` 且 `text.length > 0` | 「生成中」胶囊（无氛围） |
| 处理中 `processing` | 运行中步骤的最后有效块是工具调用占位且当前没有可见活动工具节点，或 `session.running === true` 但无法细分阶段 | 「处理中」胶囊 + 顶部光晕约 2.6s 缓慢呼吸 |
| 空闲 `idle` | 以上都没有 | 舞台为绿色空闲态；不渲染胶囊与氛围，只剩雨幕与输入框 |

- 工具结束短暂提示：可见 `tool-result` 节点的 `callId` / `isError` 变化时，胶囊在 **1600ms** 内显示「工具完成 · 工具名」或「工具失败 · 工具名」并配一次性弱脉冲；首次挂载或会话切换只记基线不闪；若此时处于工具执行/准备或重试阶段，仍优先显示运行中状态。`isError` 只是局部反馈：文字与氛围仍沿用进行中蓝色，不切红，也不写入舞台级错误。
- 显示条件：仅 `mode === 'idle' || mode === 'active'` 且 `presentation` 有值时渲染（即无待决审核与终态错误）；待审核（`review`）或终态报错（`error`）时隐藏胶囊与氛围并清除短暂提示计时器。胶囊 `role="status" aria-live="polite" aria-atomic="true"`、`pointer-events:none`、不可聚焦；氛围层 `aria-hidden="true"`。文案走 i18n（`activity.*`，中英文键一致），工具名原样显示，不做截断以外的改写。
- 隐私边界：选择器只读 `assistant-step.status`、`blocks[].kind` 与 `text.length`，只读工具节点的 `phase` / `kind` / `callId` / `name` / `isError` / `subCalls`（绝不解引用 `args`、`argsRaw`、`content`、`error`、`call`），不读取 `reasoning.text`。不改动 `RainEngine` / 会话账本 / `VisualStateController`，不新增配置项。
- 减少动态：`.tm-root.tm-reduced` 下 `.tm-activity-fx { display: none }`，胶囊保留静态文字；工具结束提示仍由 JS 计时器在 1600ms 后隐藏，不做位移动画。

### 3.7 完成结果回执（`completion.ts` / `CompletionPanel` / `MatrixView`，2026-12-19）

**何时弹出。** 纯选择器 `selectCompletion(order, getNode, options?)`（`src/shared/completion.ts`）只读可见 chat 节点：`options.sessionRunning === true` 时直接返回 `undefined`；遍历时 `user` / `steering` 开启新一轮并清空候选与工具位置，记录其后最后一个可见 `assistant-step` 的下标 `finalIndex` 与最后一个可见 `tool-call` 的下标 `lastToolIndex`。若 `finalIndex < lastToolIndex`（最后输出仍是工具调用，之前的 settled 文本只是中间步骤）返回 `undefined`；否则仅当该 step `status === 'settled'` 且 `assistantText(node).trim() !== ''` 时返回 `{ id: 'assistant:<nodeKey>', text }`。运行中、被中断、仅有 `reasoning` / `tool-call` / 图片块、空/纯空白正文以及仍遗留的上一轮结果都不算；`text` 原样返回，不裁剪、不拼接额外标题。`useMatrixModel` 进一步在 `activity.kind !== 'idle'`（思考/生成/工具准备或执行/重试/处理中）时不产生 completion，否则 `useMemo(() => selectCompletion(order, getNode, { sessionRunning: session.running === true }), [order, getNode, chat, activity.kind, session.running])` 暴露可选 `completion`。

`MatrixView` 用 `liveCompletion` / `dismissedCompletionId` 两个内存状态加模块级 `completionLedger = createCompletionLedger()`（LRU 8 个会话，key `sessionId ?? 'none'`）管理展示：`completionTrackRef` 在首次挂载与 `sessionId` 变化时先记录当前 `completion?.id` 为基线，再尝试 `completionLedger.load(sessionId)`——只有本页此前实时完成过、且当前派生 id 与快照 `result.id` 一致时才恢复 `liveCompletion` 与 dismissed（未收起恢复打开、已收起恢复右上角入口）；否则清空 live/dismissed，打开一个已经完成的旧会话不会补弹历史。同一会话内出现新的完成 id 才记为实时完成并 `save(sessionId, { result, dismissed: false })`；`completion` 变 `undefined`（新一轮/进行中）时 `clear(sessionId)` 作废旧快照。展示规则由纯函数 `deriveCompletionVisibility({ mode, current: model.completion, live: liveCompletion, dismissedId: dismissedCompletionId })` 派生 `{ open, reopenable }`：只有 `mode === 'idle'` 且当前 `completion.id` 仍等于实时完成的 `live.id` 才可展示；未收起时为 `{ open:true, reopenable:false }`，用户收起当前结果后为 `{ open:false, reopenable:true }`，非 idle、旧结果或无实时完成时两者均为 false。新一轮开始（`completion` 变为 `undefined`）、进入 `review`、进入 `error` 时浮层关闭且入口隐藏，若当时有完成候选会记入 dismissed 并保存快照，避免错误被收起后把较早的 interim 结果当成功重新弹出。点背幕、按 Esc 或点「收起」都只记录当前 id、保存 `dismissed: true` 快照并清空公告；此时不会自动复弹，只在右上角显示「查看结果」按钮，用户点击后把 `dismissedCompletionId` 重置为 `null`、保存 `dismissed: false`，同一结果重新 `open:true` 并重播进入动画与读屏公告；再次收起入口仍在，直到下一轮实时完成或离开 idle。

**窗口内容与操作。** `CompletionPanel` 是受控展示组件：`open`、`completion?`、`t`、`onDismiss`。关闭时保留上一次结果约 220ms 以播离场动画；切换结果/会话重置复制反馈与计时器，卸载清理计时器。面板 `role="dialog" aria-labelledby="tm-completion-title"`，背幕 `aria-hidden`；正文区 `role="region" tabIndex={0}` 可键盘滚动；按钮具 `aria-live="polite"` 的复制反馈。复制调用 `navigator.clipboard.writeText(shown.text)`，成功显示「已复制」，失败或剪贴板不可用显示「复制失败」，均在 1800ms 后恢复，不改变结果文本。捕获阶段 `window` 的 Escape 监听在打开时注册、关闭/卸载移除。窗口内只出现标题、正文原文与两项操作，不显示 token 数、耗时、步骤、交付清单或模型名称；界面文案均走 `completion.*` i18n（中英文各 9 键）。收起后 `CompletionReopen` 以原生按钮渲染在右上角：复用六边形对勾徽记为图标，显示「查看结果 / View result」标签与上右箭头，带 `title` 与 `aria-haspopup="dialog"`，只由用户点击/Enter/空格调用 `onReopen`；它不是假按钮，也不会自行弹出。

**边界。** 浮层不抢焦点、不修改宿主 DOM、不持久化已读/关闭状态、不新增配置项，也不阻断待审核或报错：`review` / `error` 下 `completionOpen` 与可重开性均为 false，审核面板（z 20）与错误卡片（z 30）始终在完成层（z 19）之上。宿主视图若在回复进行中才挂载，或本页从未实时完成过该会话，已有结果按基线处理，只在宿主「对话」视图阅读；这个限制避免把历史记录误当成刚完成的任务。若本页曾实时完成，`completionLedger` 快照让同页切到「对话」/别的会话再切回时仍能恢复同一最终结果或重开入口（id 必须仍匹配）；整页刷新后快照消失，不补弹历史。面板与收起入口只在内存中持有当前实时完成的最终文本与收起状态，不额外请求、不写日志；重新打开只重置内存中的 dismissed id 并同步快照，不会把历史回复变成新完成。

## 4. 转场与动效

| 转场 from→to | 主题色 ms | 雨参数 ms |
|---|---|---|
| idle→active | 420 | 600 |
| active→idle | 620 | 700 |
| idle→review | 460 | 600 |
| review→idle | 440 | 600 |
| idle→error | 260 | 420 |
| error→idle | 560 | 700 |
| active→review | 360 | 520 |
| review→active | 360 | 520 |
| active→error | 240 | 360 |
| error→active | 420 | 560 |
| review→error | 260 | 420 |
| error→review | 380 | 600 |
| 同态 | 0（不重播） | — |

- 主题色：OKLab 逐通道混合当前插值调色板 → 目标调色板，写入根元素 `--tm-bg-a…--tm-mask` 并驱动 Canvas 两层交叉淡化与背景渐变更色。转场中途目标改变时，以当前插值结果为新的起点并按新转场时长重定向，不回到端点。
- 雨参数（速度、密度、拖尾长度、远景密度等）：数值线性插值，统一 `cubic-bezier(0.4,0,0.2,1)`。
- 缓动：settle `(0.16,1,0.3,1)`、enter `(0.22,1,0.36,1)`、standard `(0.4,0,0.2,1)`、exit `(0.4,0,1,1)`。
- 面板：进入 320ms（延迟 100ms，`+12px→0`，`scale .985→1`），退出 180ms；模态背幕 180ms 淡入；错误卡片进入 260ms（`+6px→0`），退出 220ms。退出动画期间保留最后一批 items 作为内容，避免空白闪烁。
- 背景激光网格动画：不是静态贴图，每帧用 `timeSec = nowMs / 1000` 实时求值。三组行波（列向 `k 2.7 / ω .42`、行向 `k 4.6 / ω .34`、对角 `k 3.1 / ω .5`）与镜头项让透视片层持续起伏，线条随之弯曲滑动。当前振幅为 `waveXAmp .18 / waveYAmp .14 / crossAmp .09 / lens .13`（2026-12-18 晚起，较初版 `.3 / .24 / .16 / .2` 收窄约 40%），波动更平缓，角速度与波长不变；热点按各自相位与 0.9–2.6 rad/s 的角速度正弦明灭。所有分量都是 `timeSec` 的连续函数，无阶段切换、无接缝；窗口尺寸变化后下一帧直接按新视口求值，无跳变。减少动态时以固定 `LASER_GRID.stillTimeSec = 1.7` 绘制静止的一帧网格。
- 减少动态（`motion.reducedMotion: on` 或 `system` + 系统偏好）：CSS 关闭全部装饰动画/过渡，隐藏闪幕；JS 侧 `RainDriver` 停连续 rAF，改画一张确定性静态文本雨帧（字形同样按回答/思考/工具三流分别着色，无文本时只剩静态网格；无泛光、无抖动、无撕裂）；画面中不再有任何「^」光标或滑动元素。流式文本到达时即时重绘静态帧，`VisualStateController.finish()` 立即落到目标态。状态变化仅做即时切换；活动氛围层隐藏（`.tm-activity-fx{display:none}`），活动胶囊只做静态文字更新。
- 禁止 >3Hz 闪烁：当前视图实际播放的装饰动画只有报错抖动（2–4Hz，但幅度仅 ±2px 且仅作用于 8% 雨柱）、偶发撕裂（每 8–12s 一次、每次 ≤100ms）、背景激光网格（缓慢流动与光斑明灭）；无全屏爆闪。阅读带的光标/解码动画随阅读带一起不再渲染。

## 5. 性能与降级

- 字形图集：不再有装饰字形图集。每条雨流分别烘焙自身文本中出现过的不同字符（回答跟随舞台调色板，思考紫/工具橙为固定色），每 128 个不同字符为一块 4 行变体图集（deep/mid/bright/head；远景层复用 deep/mid 两行），每条雨流上限 1200 个不同字符；新增字符时只重画受影响的那一块，且有 400ms 节流（首块立即构建）；每帧仅 `drawImage` 精灵，`lighter` 叠加，不使用逐字 `fillText`/`shadowBlur`。每条雨流的图集缓存只保留当前/目标两套调色板，切换完成后释放旧调色板。
- `TextRainBuffer`（`src/client/engine/TextRainBuffer.ts`）是每条雨流雨滴字形的待落队列（`RainEngine` 为 `text` / `reasoning` / `tool` 各持一个缓冲）：按到达顺序保存尚未被取用的该流文本（跳过空白/控制字符，待落上限 65536 字符，超出后丢弃最旧的待落字符）；`take(count)` 一次性取走队首并移除（数量不足时只返回剩下的，不回绕）；`pending()` 返回待落队列的只读快照，`at(position)` 只按待落队列取模（供静态帧确定性寻址）；已取走的字符永远不会回到队列，但仍保留在唯一字符索引中供图集查找，新不同字符使 `version` 递增以触发图集增量重绘；空缓冲且没有在落字符 = 模型尚未返回或已全部落完 → 引擎在清屏后直接返回，画布空白。
- 一次性下落：`RainEngine.step()` 在待落文本非空时给空雨滴（`content === null`，不可见）补载 `take(trail)` 并把雨滴重置到屏幕上方（`y = -trail*cellH - random*cellH*2`），让新文本完整下落，不会半空冒出或被即将退场的雨滴吞掉；`draw()` 以 `hasContent()`（存在带文本的雨滴或脉冲）决定是否继续绘制；`remainingStreams()` 返回按三条雨流分别汇总的「在落雨滴字符 + 在落脉冲字符 + 待落队列」快照（`remainingText(stream)` 为单流只读版本），`RainDriver.remainingStreams()` 透传，供 `MatrixView` 的会话账本按流保存。逐帧发射预算 24 字在活跃雨流间公平轮转分配（`drainCursor`），雨滴补载与脉冲也按有字的雨流轮转选择（`fillCursor` / `pulseCursor`）；每条雨流各自保证字符只落一次。
- 会话账本（`src/client/MatrixView.tsx` 模块级 `rainLedgers`，最多 `MAX_RAIN_LEDGERS = 8` 个会话，LRU）：`MatrixView` 卸载（切换视图或会话）时把 `driver.remainingStreams()` 与该会话已见的各雨流来源文本（`texts` 以 `stream:nodeKey` 为键）存入账本并清除 `feed.primed`；重新挂载时若有账本，逐流把剩余的 `remaining[stream]` 经 `driver.seedText(text, stream)` 续入雨幕并恢复已见文本，再拾取视图离开期间新增的消息；没有账本（本页首次打开该会话）才把会话历史里已有的可见回答、思考与工具调用文本逐流全部灌入。账本只驻留内存、不续存，整页刷新后从历史重新开始。
- 粒子为对象池式数组，超额时标记 `retiring` 自然消亡而不瞬删；帧内生成上限 24 字；单 rAF，离屏（IntersectionObserver）或页面隐藏（`pauseWhenHidden`）时停止；`document.fonts` 就绪/变更时重建图集；窄屏 DPR 受档位限制 ≤2。雨滴在文本到达前可能已创建但内容为空（不绘制），文本一出现即在下一帧补载内容。
- 激光网格（`src/client/engine/LaserGrid.ts` 纯几何 + `drawLaserGrid`）不新增 rAF、不用滤镜或位图素材：每帧按视口求值一次片层（1920×1048 约 42 列 + 23 行、每条 45 个采样点），把全部折线合成一条复合路径后 `stroke()` 1 次（仅核心）或 3 次（外晕、内晕、核心），再用按颜色缓存的 128px 径向光斑离屏图（每种颜色一张，最多缓存 24 色）画最多 22 个热点，无逐帧分配增长；中/低档或 `glow: off`、减少动态时只保留核心描边与小亮点。
- 画质档：

| 档位 | DPR 上限 | 密度倍率 | 泛光 | 远景层 | 抖动/撕裂 | 额外帧限 |
|---|---|---|---|---|---|---|
| high | 2 | ×1 | 开（auto） | 开 | 开 | — |
| medium | 1.5 | ×0.8 | 关 | 关 | 开 | — |
| low | 1 | ×0.5 | 关 | 关 | 关 | 30fps |

`quality: auto` 从 high 开始；仅当用户配置 `fpsCap: 60` 时把原始帧时送入调速器：2s 滚动窗口内 ≥20 个样本、跨度 ≥1.5s、平均帧时 >22ms（约 <45fps）→ 降一档并清空样本；同一会话内不自动回升。固定 `high/medium/low` 不自动切换。

## 6. 可访问性

- Canvas `aria-hidden`、`pointer-events:none`；`.tm-backdrop`、`.tm-scrim`（仅状态色罩）、闪幕与活动氛围层同样 aria-hidden 且不拦事件；空闲或已完成回复时没有需要读屏或键盘操作的插件文本/控件，交互全部交给宿主的输入框与标签条；忙碌时仅顶部活动胶囊通过 `role="status"`、`aria-live="polite"`、`aria-atomic="true"` 播报阶段变化，且 `pointer-events:none`、不可聚焦。
- 待审核时显示只读审核面板（菱形图标 + 标题 + 数量 + 形状区分的徽标 + 文案），报错时显示错误卡片（八边形图标 + 标题 + 错误码 + 消息），状态同时用颜色、图形与文字表达，不靠颜色单独传达；空闲且无待决项时不显示常驻文字（对话/思考中忙碌时仅活动胶囊）。
- 审核面板 `role="dialog"` + `aria-label="待审核内容"`；`review.presentation: modal` 时加 `aria-modal="true"` 与背幕、焦点移入面板并在面板内循环；默认 floating 不抢焦点；所有按钮可 Tab 聚焦并有 `:focus-visible` 外轮廓。新审核项到达时通过 `.tm-sr`（`aria-live="polite"`）播报数量；错误卡片 `role="alert" aria-atomic="true"`。
- 完成结果面板 `role="dialog"`，由可见标题「最终结果 / Final result」标注；正文区可 Tab 聚焦以键盘滚动，复制/收起是原生按钮并带 `:focus-visible`；打开时通过既有 `.tm-sr[aria-live="polite"]` 播报「回复已完成，最终结果已展示。」，复制成功/失败在按钮内 `aria-live="polite"` 反馈。Esc、遮罩点击与「收起」均可关闭；收起后主题右上角保留可 Tab 聚焦的原生「查看结果 / View result」按钮（`aria-haspopup="dialog"`、`title` 与 `:focus-visible`，Enter/空格触发），重新打开同一结果时再次播报，不自动抢焦点或自动复弹；不自动移动用户焦点，不改变宿主输入区。减少动态下停止流光、旋转和位移，保留静态面板、入口与颜色对比。
- `TranscriptLane`（正文阅读带）与 `StatusHud` 已不再由 `MatrixView` 渲染，其无障碍约定随组件保留但不在当前视图中生效。
- 减少动态见 §4。

## 7. 配置

见 README「配置」表。要点：所有值经 `normalizeConfig` 归一化——错误类型回退默认、越界数值限幅、未知枚举/颜色回退；Host `Config` 叶子均为带 `.default()` 的 `z.any()` 可选字段，便于在宿主配置编辑器中呈现描述。**外观组 `appearance`（speedScale / densityScale / glyphScale / glow / colors.idle|active|review|error / grid.waveAmplitude|waveSpeed|spacingScale）是 volatile 配置**：在 DSH 插件页打开 The Matrix 详情 → 配置（`plugins.row.config` slot，key `dsh-the-matrix#dsh-the-matrix`，由 `src/client/components/MatrixConfigPage.tsx` 渲染）即可用滑块/数字框/取色器修改，点「保存并应用」后经 `Host settings.mutate → configEditor.edit` 持久化到 profile `cordis.patch.yml` 的该行 `config.appearance`，同时由 Loader 的 volatile 热更新提交进运行中的引用、经 `settings/document-updated` 推给客户端的 `useLiveConfig`，**不重载插件、不重置雨幕/账本**即生效：颜色以 220ms OKLab 渐变切换到由主色派生的调色板（默认值即内置四色，完全不变）；`glyphScale` 清空图集并按新格子/字号重排雨滴；网格三项只改激光网格投影参数（振幅/速度/间距），不触碰雨滴。非法输入（空、非数字、越界、非 `#RRGGBB`）在页面内校验并阻止保存；「放弃修改」回到已保存值，「恢复默认值」把草稿填为默认（仍需保存才落盘）。其余组（`motion` / `quality` / `review` / `error`）仍是普通配置，修改后由 DSH 重载插件生效并随投影初始状态下发；`settings.describe()` 只投影 volatile 字段。**界面语言**：插件全部文案默认简体中文（`DEFAULT_LOCALE = 'zh-CN'`），不跟随系统/浏览器语言；配置页标题右侧提供「中文 | English」切换（`config.language.*` 键，`role="group"` + `aria-pressed`），偏好存入本机 `localStorage['dsh-the-matrix.locale']`，经 `createLocaleStore()` + `createLiveTranslator()` 动态翻译，`MatrixBoundView` 与 `MatrixConfigBoundPage` 用 `useSyncExternalStore` 订阅，切换即时重渲染配置页与 MatrixView 且不重置草稿；语言是客户端本机偏好，不写入 Host Config/profile。

## 8. 数据与隐私

- 只读：不写会话日志、不追加事件类型、不调用审批/提问的提交接口；Host 只注册一个只读投影 `thematrix`（对无关事件返回同一引用，不产生发布）。
- 数据边界与雨幕来源：`assistantText` 只取 `blocks[].kind === 'text'`；思考雨流另由 `assistantReasoningText` 取可见 `reasoning` 块文本；工具雨流由 `toolCallText` 取可见 `tool-call` 节点（含递归 `subCalls`）的工具名与模型生成参数文本（运行中取 `argsRaw`，结果节点取 `call.name` + `call.argsRaw`，缺省回退 `name`）；工具结果节点的 `content` / `error`、`args`（PartialArguments 内部结构）、`other` 块、用户消息、图片与 `visibility: 'hidden'` 的节点均不进入雨幕。当前视图不渲染对话正文。雨幕文本与工具参数只在客户端内存与 Canvas 中使用，不写日志、不外发。活动阶段反馈（`src/shared/activity.ts`）仍只读结构字段：`assistant-step` 的 `status` / `blocks[].kind` / `text.length`，以及工具节点的 `phase` / `kind` / `callId` / `name` / `isError` / `subCalls`；不读取 `reasoning.text`、工具参数（`args` / `argsRaw`）、工具输出（`content` / `error`）或 `call`（雨流抽取由 `src/shared/rainSources.ts` 负责，与活动选择器分离），活动文案只包含阶段名、工具名与并行数量，不包含任何推理/参数/输出文本，仅显示于顶部胶囊（不进雨幕）。
- 审核详情只在客户端内存中渲染；不进雨幕文字、不写入 console；切换会话/卸载即清空；无遥测、无外部网络请求。
- 完成结果面板只显示 `selectCompletion` 从可见节点取得的最终 `text` 块原文，仅在客户端内存中显示或由用户主动点「复制文本」写入剪贴板；收起后的入口、`liveCompletion` 与 dismissed id 同样只驻留内存；不读取/展示 `reasoning`、工具参数、工具输出、隐藏节点或会话日志，不新增存储键，也不发送到网络。
- `dispose()`：rAF、ResizeObserver、IntersectionObserver、matchMedia 监听、visibilitychange、document.fonts 监听、样式节点全部清理；WebGL 未使用，无额外 GPU 上下文泄漏。

## 9. 兼容性与已知限制

- 针对 DSH `0.3.0-rc.3` 的 `conversation.view` slot、Chat 节点快照、`sessionProjections`、`userQuestions`、`approval/asked|decided`、`turn/end` 与 `data-conversation-composer-overlay` 布局开关实现；升级宿主后请按 [compatibility.md](compatibility.md) 复验。
- 黄色待审核/红色报错状态需要宿主真实产生待决交互或终态失败才能实机触发；本地不伪造。2026-12-18 四色改造中，空闲绿色（会话「工具与思考状态反馈」）与进行中蓝色（仍在执行工具的主会话，顶部含插件活动胶囊）已在真实 DSH 窗口截图确认；黄色与红色未在本次真实触发，其配色、转场与判定由 palette / motion / visual-state-controller / state 单测及静态样式审查覆盖。活动阶段胶囊/氛围由 15 条 `activity` 单测与真实 GUI 中捕捉到的 `Running tool · cua +1` 胶囊佐证（氛围层为轻微光晕，仍以样式审查为主）。三色雨流（回答/思考/工具）由 7 条 `rain-streams` 单测覆盖，但尚未在真实 DSH 窗口做视觉复验（桌面访问授权超时）。
- 「前往处理」依赖宿主标签条 DOM（`[data-conversation-tabs] button[role="tab"]`）；无法点击时提示用户手动切换，不提供假动作。
- 完成结果面板仅对视图打开后实时完成、且整轮已回到 idle 的回复弹出；会话仍 running、活动阶段非 idle 或最后可见输出是 `tool-call` 时，中间步骤的 settled 文本不会被当成最终结果。首次挂载/刷新时不补弹历史完成；同页切到「对话」或别的会话再切回时，只有当前最终 id 与本页内存快照一致才恢复（未收起恢复窗口、已收起恢复右上角「查看结果」入口），整页刷新后快照消失、不持久化。收起后不自动复弹；新一轮开始或进入审核/报错后入口隐藏并作废旧快照，不对未在本页实时完成的历史结果提供重开入口。它只按纯文本呈现最终正文（保留 Markdown 字面标记，不做富文本渲染），剪贴板写入失败时只显示「复制失败」。文本派生（含 `sessionRunning` 与工具调用在后的 interim 排除）、可见性规则（打开/仅重开/隐藏）与快照/LRU 由 `tests/unit/completion.test.ts` 13 条覆盖；真实 DSH 桌面窗口中的弹出、滚动、复制、收起、重开、切回恢复与退场因桌面访问授权超时（`APP_ACCESS_TIMED_OUT`）尚未实机复验。
- 当前视图不渲染对话正文（无阅读带/无行 DOM），因此不存在正文虚拟化与正文 Markdown 渲染差距；正文阅读请使用宿主「对话」标签页。画质自动降档不回升；仅 Web GUI。
- 报错与审核并存时的面板位置按错误卡实测高度动态计算（根元素 `--tm-error-height`）。
- 首轮 UI/UX 评审（只读）的布局与无障碍发现已在 2026-12-17 修复：审核面板高度改用相对舞台的百分比并随错误卡高度让位、窄屏错误+审核不再重叠、错误卡上限提高到 420px、模态审核面板焦点移入/陷阱/恢复、错误卡 220ms 退场动画、审核面板位置过渡、技术详情 JSON 自动折行。其中与 HUD、正文阅读带、行动画相关的修复随视图简化不再渲染（相关组件与样式仍保留在源码中）。
- 2026-12-17 视图简化：`MatrixView` 不再渲染 `TranscriptLane`（前面的对话正文）、`StatusHud`（常驻 HUD）与空态占位；`RainStage` 的 `.tm-scrim` 去掉径向压暗遮罩，只保留审核/报错色罩与错误闪幕；正常态只剩全幅雨幕背景与宿主底部输入框。雨滴内容与喂入逻辑（LLM 可见文本、历史灌入 + 流式增量、空白缓冲不绘制）完全不变；待审核面板与错误卡片按需保留。
- 2026-12-17 雨滴内容改造：雨幕全部字形（含远景、脉冲、静态帧）改为只取 LLM 返回文本，删除基础装饰字形图集；无 LLM 返回时画布空白；移除 `appearance.contentGlyphRatio` 配置；历史可见 LLM 文本在挂载/切换会话时直接灌入雨幕，流式增量仍经排队与脉冲进入；其余密度/速度/拖尾/转场/抖动/撕裂/减少动态规则不变。
- 2026-12-17 一次性雨滴改造：`TextRainBuffer.take()` 改为一次性 FIFO（取走即移除、不回绕），新增 `pending()`；`RainEngine` 以 `hasContent()` 决定是否绘制空白舞台、`step()` 为空雨滴补载文本并重置到屏幕上方、新增 `remainingText()`；`RainDriver` 透传 `remainingText()`；`MatrixView` 增加模块级内存会话账本，切走再切回只续落未落完的字符、已落完不重播；`renderStill()` 在待落队列为空时用正在下落的字符构成确定性静态帧。其余密度/速度/拖尾/配色/转场/抖动/撕裂/减少动态规则不变。
- 2026-12-18 背景「^」光波：新增 `src/client/engine/ChevronWave.ts`（几何、阶段机、静态帧）与 `tests/unit/chevron-wave.test.ts`；`RainEngine` 在 `step()` 推进光波、`draw()` 于雨滴之前以 `lighter` 模式绘制矢量光波（无文本/文本落完时仍显示），`renderStill()` 绘制固定静态光波，`resize()` 同步重映射几何；光波颜色随 `from/to` 调色板插值，三态与转场保持统一配色。不新增任何配置项；未改动雨滴、HTML 浮层与既有动效令牌。实机截图（含审核橙态）确认配色与运动正常。
- 2026-12-18 活动阶段反馈（Plan A）：新增纯选择器 `src/shared/activity.ts`（`deriveActivity` / `describeActivity`，只读节点结构字段）与 `tests/unit/activity.test.ts`（15 条）；`useMatrixModel` 暴露 `activity`；新增 `ActivityStatus.tsx`（顶部状态胶囊）、`ActivityFx.tsx`（轻量氛围层）、`activity.*` 中英文 14 个键；`MOTION.toolFlashMs = 1600`；`MatrixView` 在正常态忙碌时显示胶囊与氛围、待审核/报错时隐藏、工具结束/失败短闪 1600ms；`tokens.css` / `matrix.css` 增加活动令牌与样式，减少动态隐藏氛围。无新增配置项，不改雨幕引擎与会话账本。build / typecheck / lint（53 文件）/ 76 单元测试 / e2e 7 项产物烟测全绿；真机 GUI 因桌面访问审批超时（`APP_ACCESS_TIMED_OUT`）尚未验证胶囊/氛围的真实宿主表现。
- 2026-12-18 背景改版（Phigros 风格激光网格 + 「^」光标，依用户澄清）：新增 `src/client/engine/LaserGrid.ts`（`LASER_GRID`、`laserGridFrame`、`drawLaserGrid`）与 `tests/unit/laser-grid.test.ts`（7 条）；`RainEngine.draw()` 在 `lighter` 模式下依次绘制激光网格 → 「^」光标 → 雨滴，并移除“无雨且无光标即早退”的旧分支（网格常驻）；`renderStill()` 以固定时刻绘制静态网格后再画静态光标与静态雨字；`RainDriver`、`ChevronWave.ts` 未改动，无新增配置项。build / typecheck / lint（55 文件）/ 83 单元测试 / e2e 7 项产物烟测全绿；`lib/client.js` 157.8→166.3 KB（170287 字节）。真实 DSH GUI 多帧确认弯曲霓虹网格铺满舞台并持续流动、交点光斑明灭、「^」光标在网格之上沿 淡入上升→高位→下降变暗→静息→再生 循环；`docs/screenshots/normal.png` 已更新。
- 2026-12-18 晚 移除「^」光标并收缓网格起伏：依用户要求删除 `src/client/engine/ChevronWave.ts` 与 `tests/unit/chevron-wave.test.ts`（7 条）；`RainEngine` 移除 `wave` 字段、`step()` 推进、`resize()` 同步、`drawChevron()` 绘制、静态帧光标与 `dispose()` 复位，`draw()` 仅在 `lighter` 下依次绘激光网格 → 雨滴；`LaserGrid` 振幅常量下调约 40%（`waveXAmp .3→.18`、`waveYAmp .24→.14`、`crossAmp .16→.09`、`lens .2→.13`），波长与角速度不变；`tests/unit/laser-grid.test.ts` 新增 `ambient wobble stays gentle while the lattice still flows`（该文件共 8 条）。build / typecheck / lint（53 文件）/ 77 单元测试 / e2e 7 项全绿；`lib/client.js` 166.3→157.3 KB（161054 字节）。真实 DSH GUI 重载后连续截图 f0–f4（约 46s）与 g0/g1（相隔约 3–4s）：画布上只有平缓弯曲的蓝色激光网格与 LLM 文字雨滴，整段周期内无任何「^」光标或向上箭头，帧间线条位置/弯向仍缓慢变化；`docs/screenshots/normal.png` 已更新为 g0 实机帧（无箭头）。
- 2026-12-18 晚 四色语义改造（依用户要求）：`MatrixMode` 由 `normal | review | error` 改为 `idle | active | review | error`；`deriveMode` 增加 `isActive`（`activity.kind !== 'idle'`），优先级 **error > review > active > idle**；`palette.ts` 改为四套调色板 `IDLE_PALETTE`（绿）/ `ACTIVE_PALETTE`（原正常蓝）/ `REVIEW_PALETTE`（黄，原橙改黄）/ `ERROR_PALETTE`（红）；`motion.ts` 的 `THEME_MS`/`RAIN_MS` 改为四模式 16 键、`MODE_RAIN` 改为四模式（idle .85/.55、active 1.15/.70、review .55/.35、error 1.45/.80），删除 `targetDensity`/`targetSpeedMul`；`VisualStateController` 与 `RainDriver` 移除 `setStreaming`，`MatrixView`/`useMatrixModel` 以 activity 派生模式；活动胶囊/氛围仅在 idle/active 且有 presentation 时渲染；`StatusHud`（保留组件）与 i18n `hud.*` 改四模式，`tokens.css` 首帧默认调色板改绿色，`matrix.css` 仅改注释；tests 的 state/palette/motion/visual-state-controller 更新并新增语义色相与四模式节奏断言，合计 80 条。build / typecheck / lint（53 文件）/ 80 单测 / e2e 7 项全绿；`lib/client.js` 161054→160409 字节（约 156.6 KB）。真实 GUI（1920×1048，重载后）：空闲会话「工具与思考状态反馈」的 The Matrix 视图为深绿舞台 + 绿色发光激光网格 + 绿色 LLM 文字雨滴（无活动胶囊）；仍在执行工具的主会话为深蓝舞台 + 蓝色网格 + 蓝色文字雨滴，顶部有插件自身的活动胶囊（`Running tool · cua +1`，英文界面）；Pillow HSV 统计（x 600–1800、y 300–820、步长 3）空闲帧 green 3878 / blue 0，进行中帧 blue 3792 / green 0，两帧亮白像素均为 0。`docs/screenshots/normal.png` 更新为绿色空闲实机帧（1007699 字节），新增 `docs/screenshots/active.png` 蓝色进行中实机帧（905729 字节，左上含宿主标签悬停预览缩略图）。黄色待审核与红色报错未在本次真实触发，由单测覆盖。
- 2026-12-18 三色雨流（依用户要求）：新增 `RAIN_STREAMS` / `RainStream` 类型、`src/shared/rainSources.ts`（`assistantReasoningText` / `toolCallText` / `collectRainSources` / `rainTextDelta` / `rainSourceId`，只取可见节点的回答、思考、工具名与 `argsRaw`，不读工具结果 `content` / `error`）、`RainTint` / `REASONING_TINT` / `TOOL_TINT` / `streamTint`（回答跟随舞台语义色，思考固定紫 `#3B1E8A / #7C4DFF / #B794FF / #F3E8FF`，工具固定橙 `#8A3B0C / #EA7317 / #FBAA5C / #FFF1DC`）；`RainEngine` 改为三套 `TextRainBuffer`、按流轮转补载/脉冲/图集与静态帧，`remainingStreams()` 按流汇总；`RainDriver` 按流队列与公平轮转排字；`MatrixView` 账本改为按流剩余 + `stream:nodeKey` 来源文本；`GlyphAtlas.buildContentSheet` 改吃 `RainTint`。新增 `tests/unit/rain-streams.test.ts` 7 条（抽取/嵌套与循环/差量/三色/三流一次性下落），合计 87 条单测；build / typecheck / lint（55 文件）/ 87 单测 / e2e 7 项全绿；`lib/client.js` 160409→168297 字节（约 164.4 KB），`lib/index.js` 41075 字节。真实 GUI 三色雨流效果待桌面授权后复验。
- 2026-12-18 晚 插件配置 GUI（外观实时可调）：`src/shared/config.ts` 的 `MatrixConfig.appearance` 新增 `glyphScale`（0.5–2，默认 1）、`colors.idle/active/review/error`（`#RRGGBB`，默认 `#10B981/#1E90FF/#EAB308/#E0243D`）与 `grid.{waveAmplitude,waveSpeed}`（0–3，默认 1）、`spacingScale`（0.5–2，默认 1）；`normalizeConfig` 增加 `unwrapVolatile` 与十六进制校验回退。`src/host/index.ts` 把整个 `appearance` 声明为 `z.object({...}).volatile()` 并新增 `ctx.inject(['settings'], child => child.effect(() => child.settings.configure({auto:false}, ctx.fiber)))` 声明自带配置页。`src/shared/palette.ts` 新增 `recolorPalette(base, primary)`（主色等于内置 `rainMid` 时返回原对象；否则在 OKLab 中按色相/彩度派生整套调色板）与 `palettesFromColors(colors)`（四个全默认时返回 `PALETTES` 同一引用）。`VisualStateController` 新增 `PALETTE_SWITCH_MS = 220`、`setPalettes(next, now)` 与构造参数 `palettes`；`LaserGrid` 新增 `LaserGridParams` / `LaserGridTuning` / `tuneLaserGrid`，`project` / `laserGridFrame` / `drawLaserGrid` 接受 `params`（默认 `LASER_GRID`；分母下限 `Math.max(focal*0.3, focal+dz)` 与 `amp > 1e-6` 的 `near` 保护）；`RainEngine.configure` 接受 `glyphScale`（清空图集并 `resize` 重排）与 `laser`；`RainDriver.setConfig` 仅在 `quality` 改变时重建 `QualityGovernor`，实时外观经 `configureEngine()` + `controller.setPalettes(...)` 应用，减少动态经新增 `paintStatic()` 立即重绘静态帧。新增 `src/client/config/appearanceDraft.ts`、`src/client/config/configForm.ts`、`src/client/hooks/useLiveConfig.ts`、`src/client/components/MatrixConfigPage.tsx`、`src/client/styles/config.css`，`src/client/index.tsx` 注册 `plugins.row.config`（key `dsh-the-matrix#dsh-the-matrix`）并用 `configForms.get('dsh-the-matrix')` + `whileServed` 订阅，`MatrixView` 通过 `useLiveConfig` 把实时 appearance 合并进 `RainDriver.setConfig`；中英文 i18n 新增 `config.*` 键。新增 `tests/unit/appearance-config.test.ts` 11 条（调色板派生、`setPalettes` 过渡/重定向、`tuneLaserGrid` 倍率/限幅/零振幅、`laserGridFrame` 参数敏感性、草稿往返/ops/校验/实时合并），config 测试 6 条，合计 101 条；`scripts/e2e.mjs` 适配 `Volatile` 外观。build（`lib/client.js` 212.1 KB、`lib/index.js` 43.4 KB）/typecheck/lint（60 文件）/101 单测/e2e 7 项全绿。真实 GUI（DSH 0.3.0-rc.4，1077×808）：插件页 The Matrix 行出现「配置」按钮 → 配置页含 Rain（speed / density / glyph size / glow）、Stage colours（四色）、Background laser grid（wave amplitude / wave speed / grid spacing）与 Save & apply / Discard changes / Restore defaults；把 glyphScale 设为 1.5、idle 主色设为 `#FF6BD6`、waveAmplitude 2.5、waveSpeed 2、spacingScale 1.4 后保存：状态显示 "Saved and applied live."，profile `cordis.patch.yml` 仅写入被改字段（原有 `motion.reducedMotion: off` 保留）；不重载插件，空闲会话 The Matrix 舞台即时变为深洋红底 + 粉色雨滴/激光网格（思考紫/工具橙不变）、字形约 1.5 倍、网格更稀疏且波动更明显；进行中会话的蓝色不受只改 idle 色影响。随后 Restore defaults → Save & apply：空闲舞台恢复原始深绿外观，profile 留下显式默认值（无害）。
- 2026-12-18 晚 插件界面中文化（依用户反馈配置页显示英文）：根因是旧 `detectLocale()` 依据 `navigator.languages`，桌面窗口为 en-US 导致整插件界面英文。重写 `src/client/i18n/index.ts`：`DEFAULT_LOCALE = 'zh-CN'` 中文优先，`detectLocale(storage)` 只读本机已保存偏好，缺失/非法/异常回退中文；新增 `createLocaleStore()`（`get/set/subscribe`，写 `localStorage['dsh-the-matrix.locale']`，无效值与重复值忽略，存储异常容错）与 `createLiveTranslator(store)`；`MatrixConfigPage` 新增必填 props `locale`/`onLocaleChange`，标题右侧渲染 `role="group"` 的「中文 | English」切换按钮（`aria-pressed`），`config.css` 增加 `.tm-config-head-row`/`.tm-config-lang`/`.tm-config-lang-button` 样式（含 `:focus-visible` 与减少动态关闭过渡）；`client/index.tsx` 在 `apply` 创建 store 与 live translator，`MatrixBoundView`/`MatrixConfigBoundPage` 用 `useSyncExternalStore` 订阅并传递；`zh-CN.ts`/`en-US.ts` 两表同步新增 `config.language`、`config.language.zh-CN`、`config.language.en-US`；`locale/zh.json` 与 `locale/en.json` 的元描述同步更新为四色语义+可配置。语言偏好只是客户端本机设置，不写入 Host Config/profile。新增 `tests/unit/i18n-locale.test.ts` 7 条（字典键一致、中文优先检测、存储持久化/去重/取消订阅/容错、无效值忽略、live translator 跟随切换、插值与缺键回退），合计 108 条单测；build（`lib/client.js` 220,728 字节≈215.6 KB、`lib/index.js` 44,440 字节≈43.4 KB）/ tsc / lint（61 文件）/ 108 单测全绿。真实 GUI（DSH 0.3.0-rc.4，1077×808，系统 en-US）：重载后插件 → The Matrix → 配置，页面默认即简体中文（标题「The Matrix · 外观配置」、分组「雨幕 / 状态配色 / 背景激光网格」、按钮「保存并应用 / 放弃修改 / 恢复默认值」、状态「当前显示的是已保存的数值」），「中文」按钮为选中态；点 English 后页面立即变为「The Matrix · Appearance / Interface language / Save & apply / Showing the saved values」等英文，再点中文立即切回；配置页最终停留在中文界面。
- 2026-12-19 完成结果回执（依用户 m00197/m00248/m00295）：新增 `src/shared/completion.ts`（`selectCompletion` 只取最新一轮 settled 可见助手步骤的最终 `text` 块原文）与 7 条单测、`src/client/components/CompletionPanel.tsx`（舞台内玻璃浮层，仅显示正文原文、复制与收起，支持 Esc/遮罩，aria dialog），`useMatrixModel` 增加 `completion`；`MatrixView` 以挂载/会话基线 + live id + dismissed id 保证只在实时回复完成且舞台回到 idle 时弹出，review/error 自动让位且不回弹旧 interim；中英文各新增 8 个 `completion.*` 键；`motion.ts`/`tokens.css` 新增 completion 5200/480/220/1800 等令牌；`matrix.css` 追加约 504 行 `.tm-completion*` 深色玻璃+accent 描边+点阵网格+六边形对勾+扫光样式，≤640px 底部抽屉、reduced 静态降级；`scripts/e2e.mjs` 增加完成窗 bundle marker 与文档/验收清单要求。无新增配置项，不改雨流引擎、审核或错误逻辑。验证：TS strict 通过、lint 64 文件通过、115 条单元测试全通过、build 产出 `lib/client.js`（240.6 KB）与 `lib/index.js`（43.4 KB）；真实 DSH 窗口视觉验证因 CUA `APP_ACCESS_TIMED_OUT` 尚未完成。
- 2026-12-19 完成结果重开入口（依用户 m00617「收起之后，能不能再加一个弹出」并选择保留「查看结果」入口）：`src/shared/completion.ts` 新增 `deriveCompletionVisibility({ mode, current, live, dismissedId })` 纯函数，把「自动弹出」与「手动重开」拆成 `{ open, reopenable }`；`CompletionPanel.tsx` 新增 `CompletionReopen` 组件（右上角原生按钮，复用六边形对勾徽记 + 「查看结果 / View result」标签 + 上右箭头，`aria-haspopup="dialog"`），`MatrixView` 在收起后渲染该入口、点击时 `setDismissedCompletionId(null)` 手动重开并重播入场/公告；i18n 两表各新增第 9 个键 `completion.reopen`；`matrix.css` 追加约 170 行 `.tm-completion-reopen*` 玻璃胶囊样式（z-index 18、46px 高、360ms 淡入上浮一次、hover/focus/active、≤640px 紧凑化、reduced 静态）；`tests/unit/completion.test.ts` 增加 2 条可见性状态机测试（共 9 条，全套 117 条）；`scripts/e2e.mjs` 增加 `data-tm-completion-reopen` 与 `completion.reopen` 产物标记及真实 GUI 重开验收项。只有当前实时完成且被手动收起的结果才显示入口，不自动复弹、不为历史会话提供入口；review/error/新一轮/切会话时入口隐藏。验证：build（`lib/client.js` 253,481 字节≈247.5 KB、`lib/index.js` 44,440 字节）/ tsc / lint（64 文件）/ 117 单测 / e2e 7 项全绿；真实 DSH 桌面交互复验仍受 `APP_ACCESS_TIMED_OUT` 阻塞。
- 2026-12-19 完成结果终态与切回恢复优化（依用户 m00855：全部输出完成后才读取最终文本、切窗口回来仍可看到）：`selectCompletion(order, getNode, options?)` 新增 `sessionRunning` 短路，并记录 `finalIndex` / `lastToolIndex`，最后可见输出为 `tool-call` 时返回 `undefined`，避免把 settled 的中间步骤当最终结果；`useMatrixModel` 仅在 `activity.kind === 'idle'` 且 `session.running !== true` 时派生 completion。`src/shared/completion.ts` 新增 `CompletionSnapshot` / `CompletionLedger` / `createCompletionLedger(maxSessions = 8)`（本页内存、LRU、`sessionId ?? 'none'`）；`MatrixView` 用模块级 `completionLedger` 在新完成/收起/重开/review/error 时保存 `{ result, dismissed }`，新一轮 clear，首次挂载或切会话时仅当当前最终 id 与快照一致才恢复 live/dismissed——同页切到「对话」或别的会话再切回可继续看到同一完成窗或「查看结果」入口，整页刷新仍不补弹历史。`tests/unit/completion.test.ts` 增加 4 条（共 13 条，全套 121 条）：sessionRunning 门控、工具调用在后的 interim 排除与后续最终文本替换、快照保存/恢复/clear、LRU 淘汰。`scripts/e2e.mjs` 增加 `createCompletionLedger` 标记与“进行中/interim 不弹、切回恢复”的真实 GUI 验收项。无新增配置项，不改雨流、审核、错误与既有视觉。验证：build（`lib/client.js` 256,073 字节≈250.1 KB、`lib/index.js` 44,440 字节）/ tsc / lint（64 文件）/ 121 单测 / e2e 7 项全绿；真实 DSH 桌面切回复验仍受 `APP_ACCESS_TIMED_OUT` 阻塞。

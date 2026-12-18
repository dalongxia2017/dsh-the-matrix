# The Matrix · 矩阵雨幕

> 面向 DeepSeek Harness Web 的可选会话视图插件：把 AI 输出呈现为《黑客帝国》式代码雨，并用同一舞台表达 **空闲或已完成回复（绿）/ 对话或思考中（蓝）/ 待审核（黄）/ 报错（红）** 四种状态。

已验证环境：DeepSeek Harness `0.3.0-rc.3`（desktop profile，Web GUI）。

![空闲 / 已完成回复态（绿色，真实 DSH GUI 截图）](docs/screenshots/normal.png)

![对话 / 思考中态（蓝色，真实 DSH GUI 截图）](docs/screenshots/active.png)

## 特性

- **雨落成文 · 三条彩色雨流**：深绿黑舞台（`#020D08 → #062015`），Canvas2D 字符雨自上而下滚落，带渐隐拖尾、亮头与底部消散。**雨滴只由模型自产的文本构成，按来源分三条雨流着色**——正常回答的可见文本（`blocks[].kind === 'text'`）沿用当前舞台语义色；思考过程（`blocks[].kind === 'reasoning'`）用固定紫色（`#7C4DFF` 系）；工具调用的工具名与模型生成的原始参数（`tool-call` 节点的 `name` / `argsRaw`）用固定橙色（`#EA7317` 系）。主层、远景层、脉冲与减少动态时的静态帧都按所属雨流分别取字、分别烘焙图集，不再有片假名/装饰字形；用户消息、工具执行结果/输出/错误与图片不进入雨幕。会话里没有任何模型文本时雨幕画布保持空白，模型一开始返回文字，字符就按所属雨流逐个进入雨幕。**每个字符只下落一次（三条雨流各自独立）**：字符从该流的待落队列取出即被移除，不再循环复用；全部落出屏幕底部后该流回到空，新的模型输出再带来新的字符。同一页面内切到「对话」或别的会话再切回时，只续落尚未落完的字符（内存账本按流保存，不重播已落完的部分）；整页刷新后重新开始。**模型空闲（回复已完成或尚未提问）时只显示全幅绿色雨幕背景与宿主底部输入框（composer）；模型思考、生成、调用工具、重试或处理中时舞台平滑转为蓝色，并在顶部中央额外显示活动状态胶囊与轻量氛围**：不渲染前面的对话正文、空态占位文字与常驻 HUD，雨幕也不再被径向压暗遮罩压暗；待审核面板与错误卡片仍按需浮现在雨幕之上。
- **Phigros 风格激光网格背景**：整个舞台背景铺满两族发光曲线交织成的透视晶格（弧形菱形网格），线条是调色板亮头/亮色构成的霓虹核心加同色系柔光晕，交点亮成柔和光斑并缓慢明灭；透视片层由三组行波缓慢推动（2026-12-18 晚起起伏幅度较初版收窄约 40%，更平缓），线条随之轻微弯曲流动，每帧连续求值、循环没有接缝。网格颜色随语义调色板插值（空闲/已完成绿色、对话/思考中蓝色、待审核黄色、报错红色），没有 LLM 文本时照常循环。
- **活动状态反馈（忙碌时）**：对话/思考中（蓝色）且模型忙碌时顶部中央出现小型状态胶囊——「思考中」「生成中」「处理中」「准备调用工具 · 工具名」「调用工具 · 工具名（+N 并行）」「重试中 · 第 n 次」，工具刚结束时短暂显示「工具完成 / 工具失败 · 工具名」；配合很轻的舞台氛围（思考/处理中顶部光晕缓慢呼吸 2.6s、重试 1.8s、工具准备/执行细横向扫描线 3.6s、工具执行/重试/结束一次性弱脉冲）。活动胶囊只读取节点状态/阶段/名称/并行数等结构字段，不读思考正文、工具参数与输出（思考正文与工具参数只进入上方所述的独立彩色雨流，不进入胶囊，也不进入日志）；工具失败只做 1.6s 蓝色提示、不切红（舞台保持蓝色进行中态）；待审核与终态报错时隐藏；模型空闲时完全不渲染；减少动态时氛围隐藏、胶囊文字保留。
- **待审核 · 审核态（黄色）**：检测到宿主原生待决交互（工具审批 `approval/asked`、`userQuestions.active` 中的用户提问与计划确认）时，舞台平滑过渡为暖黄色（深金底 + 黄色雨 + 黄色激光网格，雨速放慢、密度降低），并弹出只读审核面板（审批项 / 问题项 / 选项列表 / 计划详情）。面板不提供批准、拒绝、回答按钮；唯一动作「前往处理」跳回宿主对话标签页处理。
- **报错 · 错误态（红色）**：只有宿主判定的终态失败（`turn/error` 节点或会话打开失败）才把整场切为红色：雨速加快、8% 雨柱轻微抖动、入场一次 120ms 撕裂与 ≤12% 的 90ms 红闪幕；顶部错误卡片展示标题、错误码、原始错误消息、轮次/步骤/时间、可复制的技术详情，并提供收起。自动重试中（`model-retry`）不会把舞台切红，雨幕保持蓝色进行中态。
- **连贯转场**：语义目标变化时，`VisualStateController` 以 OKLab 逐通道混合四套调色板（空闲绿、对话/思考中蓝、待审核黄、报错红，避免跨色相混出脏灰），并以数值插值混合雨参数；中途目标再次改变时从当前插值进度重定向，不回到起点；相同目标不重播入场。转场时长表见下文。
- **性能与降级**：每条雨流各自把唯一字符预渲染到离屏图集（每 128 个不同字符一块、按需只重画有新字的块；回答跟随当前舞台两套调色板，思考紫与工具橙为固定色）并逐帧 `drawImage`、单 rAF、DPR ≤ 2、离屏/不可见暂停、auto 画质档按 2s 滚动帧时均值 >22ms 自动降档且不回升、支持 30/60fps 上限、`prefers-reduced-motion`/强制减少动态时停雨幕（改为确定性静态文本雨帧，仍按三色显示模型文本）、不闪屏。激光网格每帧约 60–80 条折线（每条 45 个采样点）的 1–3 次矢量描边，外加最多 22 个按颜色缓存的光斑精灵 `drawImage`（外晕/光斑只在开启泛光时绘制，中/低档只画核心线）；全部无滤镜、无额外计时器，随主循环一起暂停/恢复。
- **无障碍**：canvas、背景层与活动氛围层 `aria-hidden`；活动胶囊 `role=status`、`aria-live=polite`、`aria-atomic=true`、不可聚焦且不拦截鼠标（`pointer-events:none`），仅对话/思考中舞台的忙碌阶段渲染；审核面板与错误卡片以「图形 + 文字 + 颜色」表达状态（空闲时按设计不显示任何插件文字）；审核新增项 `aria-live=polite`；错误卡片 `role=alert`；键盘可达控件与 `:focus-visible`；卡片与面板文字对比度 ≥ WCAG AA。
- **隐私与数据边界**：不解析模型文本关键词、不采集遥测/日志；进入雨幕的只有模型自产的可见回答、思考文本与工具调用名/原始参数（三条雨流，分别着色）；不读工具执行结果（`content` / `error`）、`visibility: 'hidden'` 节点、用户消息与图片；活动胶囊只读节点结构字段（阶段、工具名、是否报错、并行数量），不读思考正文与工具参数。审核详情仅驻留内存，不进雨幕、不落盘；切换会话或卸载即清除。

## 安装

在已运行 DSH 的会话中，通过插件管理器安装本目录（绝对路径）：

```
plugin_manager action:"install_bundle" target:"C:\Users\cshrimp\Desktop\project\TheMatrix"
```

或手动把本包放入 DSH 插件目录并在 profile 中引用（不推荐手写 profile）。

安装后无需重启：打开任一会话，标签条上出现 **The Matrix**（`conversation.view` id `thematrix`，order 50），点击即可。默认 `对话`（Chat）视图保持不变；空白会话不渲染视图标签，创建首条消息后可见。

## 使用

| 状态 | 视觉 | 触发 |
|---|---|---|
| 空闲 / 已完成回复 idle（绿色） | 深绿黑舞台 + 全幅绿色雨幕 + 绿色发光激光网格 + 宿主底部输入框（不渲染前面的对话正文与常驻 HUD）；没有活动胶囊 | 模型不在运行（`activity.kind === 'idle'`，回复已完成或尚无问题）、无待决审核、无终态错误 |
| 对话 / 思考中 active（蓝色） | 深蓝黑舞台 + 全幅蓝色雨幕 + 蓝色发光激光网格 + 宿主底部输入框；顶部中央多一个活动状态胶囊与轻量氛围 | `deriveActivity` 判定为 thinking / generating / tool-preparing / tool-running / retrying / processing（`activity.kind !== 'idle'`），且无更高优先级的审核或报错 |
| 待审核 review（黄色） | 深金舞台 + 黄色雨 + 黄色发光激光网格 + 只读审核面板（桌面居中浮层，≤640px 底部抽屉） | 有 pending approval 或 `userQuestions.active`（授权、提问、计划确认等待处理） |
| 报错 error（红色） | 红色舞台 + 红色雨 + 红色发光激光网格 + 顶部错误卡片 + 技术详情 | 最后一个可见 `turn-error` 未被后续尝试取代，或 `openError` |

优先级：**终态错误（红） > 待审核（黄） > 对话/思考中（蓝） > 空闲或已完成（绿）**。工具执行失败（`tool-result.isError`）与自动重试（`model-retry.inFlight`）不会切红：前者只做 1.6s 蓝色提示，后者属于进行中阶段，舞台保持蓝色。审核面板可见性独立于底色：即使背景因错误变红，待审核面板仍显示（错误卡片在其上方，不遮挡按钮）。

## 配置

**图形界面配置（推荐）**：在 DSH 左侧打开「插件」，进入「The Matrix · 矩阵雨幕」详情页，点击「配置」即可在表单里调整**雨幕与背景外观**（雨速、密度、字形大小、泛光、四种状态的主色、激光网格的波动幅度/速度/间距）。点「保存并应用」后数值立即作用于当前雨幕并持久化到 desktop profile 的 `cordis.patch.yml`（刷新页面或重启 DSH 后仍保留），**无需重载插件**；「放弃修改」丢弃未保存的草稿，「恢复默认值」把表单还原成内置默认外观。保存前会校验数字范围与 `#RRGGBB` 颜色格式，无效项就地报错且不会提交。插件界面（配置页、活动胶囊、审核/错误浮层）**默认简体中文**，不跟随系统语言变英文；配置页标题右侧可切换「中文 / English」，选择保存在本机浏览器 `localStorage` 的 `dsh-the-matrix.locale`（仅客户端偏好，不写入 profile 配置），切换语言不会改动已填写的草稿或已保存数值。

外观组（`appearance`）由 Host 以 schemastery `.volatile()` 声明，DSH 设置服务把实时值推给正在运行的客户端雨幕与插件配置页；其余组（`motion` / `quality` / `review` / `error`）仍写在 `cordis.patch.yml` 的 `insert[].config`（或宿主配置编辑器）里，修改后重载插件生效。所有值都会被归一化：无效值回退默认，越界数值限幅；未在界面里改动的字段不会写入配置。

| 键 | 取值 | 默认 | 作用 |
|---|---|---|---|
| `appearance.speedScale` | 0.5–1.5 | 1.0 | 雨速倍率 |
| `appearance.densityScale` | 0.4–1.0 | 1.0 | 雨幕密度倍率 |
| `appearance.glyphScale` | 0.5–2.0 | 1.0 | 字形与雨滴格子的尺寸倍率（大于 1 更大、每列可容纳的字符更少；网格间距不随之改变） |
| `appearance.glow` | `auto` / `on` / `off` | `auto` | 亮头泛光（low 档与 reduced 强制关） |
| `appearance.colors.idle` | `#RRGGBB` | `#10B981` | 空闲/已完成（绿）舞台的主色：雨幕中段色与激光网格核心色；其余雨色/背景/面板色由主色统一派生 |
| `appearance.colors.active` | `#RRGGBB` | `#1E90FF` | 对话/思考中（蓝）舞台的主色 |
| `appearance.colors.review` | `#RRGGBB` | `#EAB308` | 待审核（黄）舞台的主色 |
| `appearance.colors.error` | `#RRGGBB` | `#E0243D` | 报错（红）舞台的主色 |
| `appearance.grid.waveAmplitude` | 0–3 | 1.0 | 背景激光网格的起伏/弯曲强度倍率（0 = 平直晶格） |
| `appearance.grid.waveSpeed` | 0–3 | 1.0 | 网格行波流动速度倍率（0 = 静止） |
| `appearance.grid.spacingScale` | 0.5–2.0 | 1.0 | 网格间距倍率（大于 1 更稀疏） |
| `motion.reducedMotion` | `system` / `on` / `off` | `system` | 减少动态：停雨幕/解码/抖动/撕裂/闪幕；激光网格冻结为静态画面；活动氛围隐藏（胶囊保留静态文字）。`system` 跟随系统 `prefers-reduced-motion`，Windows 关闭「动画效果」时会整场静止（不下落），需在插件配置中显式设为 `off` 才启用下落动画 |
| `motion.pauseWhenHidden` | boolean | `true` | 页面不可见时暂停 rAF |
| `motion.fpsCap` | `30` / `60` | `60` | 帧率上限 |
| `quality` | `auto` / `high` / `medium` / `low` | `auto` | 画质档（见下） |
| `review.presentation` | `floating` / `modal` | `floating` | 审核面板是否带模态背幕 |
| `error.detailsExpanded` | boolean | `false` | 错误技术详情默认展开 |

```yaml
# cordis.patch.yml 示例：在 insert 条目上追加 config
- insert:
    - id: dsh-the-matrix
      name: dsh-the-matrix
      config:
        appearance:
          speedScale: 1.1
          densityScale: 0.9
          glyphScale: 1.2
          glow: auto
          colors:
            idle: "#22D3A6"
            active: "#1E90FF"
            review: "#EAB308"
            error: "#E0243D"
          grid:
            waveAmplitude: 1.4
            waveSpeed: 1.0
            spacingScale: 1.0
        motion:
          fpsCap: 60
          reducedMotion: system
        quality: auto
```

颜色说明：默认四个主色与原内置四套调色板的中段雨色一致，此时调色板与改动前逐字节相同、不做任何派生；把某个状态的主色改成其他 `#RRGGBB` 后，插件在 OKLab 空间里以该主色为基准协调派生这个状态的深/亮/亮头雨色、背景、泛光、网格、面板与文字色，只影响观感，不改变四色语义优先级、审核/报错来源与面板内容。思考雨流（固定紫）与工具调用雨流（固定橙）保持独立配色，不随主色变化；错误闪幕与撕裂节奏不受配色影响。减少动态或 `low` 画质导致雨幕静止/降档属于既有降级规则。

画质档：`high` DPR≤2 / 密度×1 / 泛光 / 远景层 / 抖动撕裂；`medium` DPR≤1.5 / 密度×0.8 / 关泛光与远景；`low` DPR=1 / 密度×0.5 / 30fps / 全关动态效果。`auto` 从 high 起步，滚动窗口（2s、≥20 帧、跨度≥1.5s）平均帧时 >22ms 时降一档，同会话不回升。

## 转场与动效令牌

| 转场 | 主题色 ms | 雨参数 ms |
|---|---|---|
| idle → active | 420 | 600 |
| active → idle | 620 | 700 |
| idle → review | 460 | 600 |
| review → idle | 440 | 600 |
| idle → error | 260 | 420 |
| error → idle | 560 | 700 |
| active → review | 360 | 520 |
| review → active | 360 | 520 |
| active → error | 240 | 360 |
| error → active | 420 | 560 |
| review → error | 260 | 420 |
| error → review | 380 | 600 |
| 同态 | 0（不重播） | — |

缓动：`settle cubic-bezier(0.16,1,0.3,1)`、`enter cubic-bezier(0.22,1,0.36,1)`、`standard cubic-bezier(0.4,0,0.2,1)`、`exit cubic-bezier(0.4,0,1,1)`。审核面板进入 320ms（延迟 100ms）、退出 180ms；错误卡片进入 260ms、退出 220ms；闪幕 90ms。活动胶囊：工具结束/失败提示 1600ms、思考/处理中呼吸 2600ms、重试呼吸 1800ms、扫描线 3600ms；减少动态下氛围隐藏、胶囊仍静态显示。阅读带/行入场（480ms）与逐字解码（14ms 步进、封顶 220ms）的组件与样式仍保留在源码中，但当前视图不渲染它们。四态雨参数：空闲/已完成回复（idle）速度 ×0.85、密度 0.55；对话/思考中（active）×1.15、密度 0.70；待审核（review）×0.55、密度 0.35；报错（error）×1.45、密度 0.80。活动胶囊仅在 idle 与 active 两种舞台的忙碌阶段渲染。

## 开发

```powershell
$node = "C:\Users\cshrimp\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
& $node scripts/build.mjs          # lib/client.js + lib/index.js
& $node scripts/build.mjs --watch  # 仅 watch 编译，不启动服务器
& $node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json
& $node scripts/lint.mjs
& $node --test --test-isolation=none --experimental-strip-types "tests/**/*.test.ts"
& $node scripts/e2e.mjs            # 产物烟测 + 实机验收清单
```

也可以 `pnpm run check` 一次跑完 build / typecheck / lint / test（PATH 无 node/pnpm 时先补全 DSH 运行时路径）。

目录结构与模块职责、状态机约定、已验证的 DSH API 事实与协作红线见 [agents.md](agents.md)；更长的插件说明见 [docs/DETAIL.md](docs/DETAIL.md)；兼容性记录见 [docs/compatibility.md](docs/compatibility.md)。

## 已知限制

- **正常态不显示对话正文**：按当前版本的设计，The Matrix 视图空闲时只渲染全幅雨幕背景（其后由宿主浮出输入框；忙碌时顶部多一个活动状态胶囊与轻量氛围），前面的对话文本、空态占位与常驻 HUD 都不再渲染；雨滴来自三条彩色雨流——正常回答（舞台语义色）、思考过程（固定紫）与工具调用的名称/参数（固定橙）；历史文本与工具调用在挂载/切换会话时按流灌入雨幕，流式增量继续进入雨幕，每个字符只落一次，全部落完后画布空白。需要阅读、复制历史对话请切回宿主默认「对话」标签页。
- 黄色待审核态与红色错误态依赖宿主真实产生待决交互或终态失败才会出现，本地开发中不会伪造；2026-12-18 四色改造中空闲绿色与进行中蓝色已实机截图确认（见 docs/screenshots/normal.png 与 active.png），黄色与红色由调色板、转场、状态派生与视图控制器的单元测试及静态审查覆盖（当前 108 条单元测试，含外观配置 11 条与界面语言 7 条）。首轮 UI/UX 评审的 P1/P2 问题（窄屏报错与审核重叠、审核面板高度、错误卡高度、模态焦点管理、错误卡退场、长 JSON 折行、审核面板避让过渡）已修复并保留；其中与 HUD/正文阅读带相关的问题随视图简化不再出现。
- 雨滴字形上限：每条雨流分别最多为 1200 个不同字符烘焙字形精灵，超出该数量的罕见字符不会出现在对应雨流（正文不受影响）；每条雨流的待落队列各最多保留 65536 个字符，超出后最旧的待落字符被丢弃（不影响已落入雨滴的字符）。空白字符与控制字符不作为雨滴显示。
- 一次性雨滴的会话账本只存在内存中、最多记录 8 个会话（LRU）；整页刷新或应用重启后，当前会话会按历史回答、思考与工具调用文本重新落一次（三条雨流各自续落）。雨滴一旦落出屏幕底部即消失，不保留、不回滚。
- `appearance.contentGlyphRatio` 已随「雨滴只使用模型自产文本（回答/思考/工具调用）」一并移除；旧配置中的该键会被忽略。
- 背景激光网格是环境动画（网格起伏约十余秒一个明显周期；2026-12-18 晚起默认行波与镜头幅度较初版收窄约 40%，起伏更平缓），默认值即原固定节奏；可在插件配置页「Background laser grid」或 `appearance.grid.{waveAmplitude,waveSpeed,spacingScale}` 里调整波动强度、流动速度与间距并实时生效（见「配置」）。它跟随雨幕循环一起暂停/恢复，并在减少动态时冻结为静态网格。它不使用任何 LLM 文本，也不影响雨滴的一次性消费。
- 三色雨流依赖宿主 chat 节点结构：回答取 `assistant-step.blocks[].kind === 'text'` 的文本，思考取 `kind === 'reasoning'` 的文本，工具取 `tool-call` 节点（含递归 `subCalls`）的 `name` 与模型生成的 `argsRaw`（工具结果节点取 `call.name` + `call.argsRaw`，缺省回退 `name`）。`preparing` 阶段只有工具名可显示，参数需等宿主进入 `start` 或结果节点出现 `argsRaw`；不读取 `PartialArguments` 内部结构，也不读取工具执行结果 `content` / `error`。没有单独开关或配置项。
- 三色雨流（回答=舞台语义色 / 思考=固定紫 / 工具=固定橙）已由 `tests/unit/rain-streams.test.ts` 7 条单元测试覆盖抽取、前缀差量、颜色区分与三流一次性下落；运行态临时诊断确认思考/工具文本确实进入三条流，且三者剩余字符随时间下降（诊断已移除）；桌面截图复验仍因访问授权超时待确认。若 Windows 关闭「动画效果」，插件默认 `motion.reducedMotion: system` 会按无障碍策略冻结整场雨幕（不会下落），需在 DSH 配置中把该插件设为 `off`。
- 活动状态反馈依赖宿主 chat 节点结构（`assistant-step.blocks[].kind`、`tool-call.root.phase` / `tool-result`、`model-retry.inFlight`）；仅在对话/思考中（active）舞台且模型忙碌时显示，无单独开关或配置项；工具结束/失败提示固定 1600ms（首次挂载/会话切换不闪），待审核或终态报错时隐藏。真实宿主下已在 1920×1048 窗口捕捉到活动胶囊（`Running tool · cua +1`，英文界面文案）：主会话执行工具时舞台为蓝色并显示胶囊；轻量氛围层为低幅度光晕/扫描线，由 15 条 `activity` 单测与静态样式审查覆盖。
- 「前往处理」依赖宿主标签条的 DOM 结构（`[data-conversation-tabs] button[role="tab"]`），宿主升级后需复验；若标签被折叠/找不到会改为面板内提示。面板本身不提供任何审批动作。
- 画质自动降档后同会话不会自动回升；切换配置后重置。
- 当前视图不渲染对话正文，因此不存在正文 DOM 体量与虚拟化问题；每条雨流的待落队列各最多保留 65536 个字符、各自最多 1200 个不同字形（超出该数量的罕见字符不会出现在对应雨流）。`src/client/components/TranscriptLane.tsx`、`StatusHud.tsx` 及其样式仍保留在仓库中但不再被 `MatrixView` 引用或打包。
- 仅支持 Web GUI（desktop profile 的 Electron 窗口与浏览器）；移动端窄屏样式已适配（≤720px 字号/格子、≤640px 审核抽屉），但未在真机验证。

## 许可

[MIT](LICENSE)

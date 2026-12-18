# agents.md — TheMatrix 插件协作指南

> 适用仓库：`C:\Users\cshrimp\Desktop\project\TheMatrix`（npm 包名 `dsh-the-matrix`）
> 已验证环境：DeepSeek Harness `0.3.0-rc.3`（历史基线）与 `0.3.0-rc.4`（2026-12-18 晚配置 GUI 验收，desktop profile）、Node `v24.22.3`、pnpm `11.28.5`
> 最近核对日期：2026-12-19（新增完成结果浮层及收起后的「查看结果」重开入口；自动验证见 §8，真实桌面视觉复验仍受 `APP_ACCESS_TIMED_OUT` 授权超时阻塞）。发现与本文不一致的 API / 命令 / 限制时，以实测为准并同步更新本文件与 `docs/compatibility.md`。

---

## 1. 项目定位与目标

TheMatrix 是一个 DeepSeek Harness Web 插件：把当前会话的 AI 输出呈现为《黑客帝国》式代码雨，并用同一舞台表达四种语义状态——**空闲或已完成回复（绿）/ 对话或思考中（蓝）/ 待审核（黄）/ 报错（红）**。

- 以用户显式选择的会话视图（标签页 `The Matrix`，slot `conversation.view`，id `thematrix`，order `50`）存在，不替换默认 `chat` 视图，不改动宿主外壳、侧栏、输入区与主题。
- **纯雨幕背景 + 宿主输入框（2026-12-17 起；2026-12-18 四色；2026-12-18 晚三色雨流）**：雨幕中落下的字形来自模型自产的三条彩色雨流——可见回答文本（`blocks[].kind === 'text'`，沿用舞台语义色）、思考文本（`blocks[].kind === 'reasoning'`，固定紫）与工具调用名称/原始参数（`tool-call` 的 `name`/`argsRaw`，固定橙），进入 Canvas2D 雨幕（下落 + 拖尾 + 到底消散）；没有任何装饰字形，用户消息、工具结果/输出/错误与图片不进入雨幕，会话中还没有任何模型文本时雨幕画布保持空白。The Matrix 视图**不再渲染前面的对话正文**（`TranscriptLane`）、空态占位与常驻 `StatusHud`；模型空闲（回复已完成或尚未提问）时只剩全幅绿色雨幕背景与宿主底部输入框，模型思考/生成/准备或调用工具/重试/处理中时舞台转为蓝色并在顶部中央额外显示活动胶囊与轻量氛围（见 §5.8；`data-conversation-composer-overlay` 让宿主把 composer 浮在雨幕之上），`.tm-scrim` 也不再有径向压暗；需要阅读/复制正文请用宿主默认「对话」视图。
- 空闲或已完成回复 = 深绿黑舞台 + 绿色字符雨 + 绿色激光网格 + 宿主输入框（无活动胶囊）；对话 / 思考中（模型在思考、生成、准备/调用工具、重试、处理中）= 深蓝黑舞台 + 蓝色字符雨 + 蓝色激光网格 + 宿主输入框 + 顶部活动胶囊与氛围；待审核（授权、提问、计划确认等待处理）= 深金舞台 + 黄色雨 + 黄色激光网格 + 只读审核面板；报错 = 红色舞台 + 红色雨 + 醒目错误卡片。审核面板与错误卡片仍是按需出现的浮层（不是常驻 UI）。
- 四色语义切换由时间驱动的 `VisualStateController` 平滑插值（OKLab 调色板混合 + 雨参数数值插值），中途目标改变时从当前插值进度重定向，不回到起点；相同目标不重播。
- 雨幕只承担氛围与模型自产文本（回答/思考/工具调用）的视觉映射；正文、表格、代码全文的阅读由宿主「对话」视图负责。`src/client/components/TranscriptLane.tsx` 与 `StatusHud.tsx` 作为保留组件留在仓库中，但**不再被 `MatrixView` 引用或打包**，除非用户明确要求恢复阅读带/HUD，否则不要重新渲染它们。

### 1.1 非目标与红线

- 不实现第二套对话/审核系统；不代用户批准、拒绝、回答任何待决交互，不记忆"总是允许"。
- 不解析模型文本关键词来推断审核；审核只来自宿主原生的待决交互。
- 不把可自动重试的请求错误、工具报错、未展示工具输出当作战场级异常或雨幕素材；思考文本与工具调用名/参数自 2026-12-18 晚起按用户要求进入独立彩色雨流，但仍不进入活动胶囊。
- 不修改宿主 DOM / 宿主 CSS / 宿主包内部模块；不 `require('@deepseek-ai/dsh-client-*')`；不写 `document.body`。
- 不默认外发遥测或日志；审核详情只在内存中，不进入雨幕、不进日志，切换会话或卸载即清除。
- 不引入 WebGL / GSAP / Matrix 库；唯一运行时依赖是 `@deepseek-ai/schemastery`（打包进 Host 产物）。
- 不频繁闪烁或全屏爆闪：错误闪幕至多 12% 透明度、90ms、仅在进入报错时一次；错误态撕裂每 8–12s 一次、每次 ≤100ms。

---

## 2. 目录结构与模块职责

```
package.json / tsconfig.json / cordis.patch.yml / icon.svg / LICENSE
locale/{zh,en}.json        插件元信息（meta.title / description / detail）
scripts/build.mjs          用原生 esbuild CLI 构建 lib/client.js（cjs 包装）与 lib/index.js（esm）
scripts/lint.mjs           自研规则扫描（禁 any、debugger、document.body 等）
scripts/e2e.mjs            产物烟测 + 实机验收清单（见 §8）
docs/{DETAIL,compatibility}.md
src/index.ts               Host 入口：re-export host/index.ts
src/host/
  index.ts                 name / inject / Config（schemastery）/ apply → normalizeConfig → 注册投影
  matrixBridge.ts          在 ctx.effect 内注册 `thematrix` 会话投影（失败仅 warn，不阻塞宿主）
  reviewBridge.ts          审核辅助：approval 列表 + userQuestions → ReviewItem[]（只读）
  errorBridge.ts           终态 turn-end 分类、可重试判定、ErrorIncident 构造（纯函数）
  protocolView.ts          wire 读取守卫与归一化（readMatrixWire / isMatrixWireState）
src/shared/                纯 TS、零依赖、可被 Node 直接单测
  types.ts                 MatrixMode / RAIN_STREAMS / RainStream / ApprovalView / PendingUserQuestionView / ReviewItem / ErrorIncident / RetryInfo / RawChatNode / TranscriptEntry / MatrixModel
  state.ts                 模式优先级派生、审核项合并（approval id = `approval:<id>`，question id = `question:<callId>`）
  selectors.ts             从 chat 节点快照派生可见行、流式状态、终态错误、重试；只读取 text 块
  rainSources.ts           雨流来源抽取：assistantReasoningText / toolCallText / collectRainSources / rainTextDelta / rainSourceId（回答、思考、工具名+argsRaw 三流；只读可见节点，不读工具结果 content/error 与 args）
  activity.ts              活动阶段派生 deriveActivity（思考/生成/工具准备/执行/重试/处理中/空闲）与状态胶囊文案 describeActivity；只读结构字段
  completion.ts            完成结果派生 selectCompletion（只取最新一轮 settled 可见 assistant-step 的最终 text 块原文，不读 reasoning/tool）与 deriveCompletionVisibility（idle 下当前实时结果未收起则 open、已收起仅 reopenable；非 idle/过期结果均隐藏）
  palette.ts               四套调色板（IDLE 绿 / ACTIVE 蓝 / REVIEW 黄 / ERROR 红）、RainTint / REASONING_TINT / TOOL_TINT / streamTint（回答=舞台语义色、思考固定紫、工具固定橙）、sRGB↔OKLab、OKLab 混色、CSS 变量写入、recolorPalette（按自定义主色派生整套调色板）与 palettesFromColors（默认四色返回内置 PALETTES 同一引用）
  motion.ts                缓动曲线、THEME_MS / RAIN_MS（四模式 16 键）/ MOTION 令牌、MODE_RAIN（idle/active/review/error）/ RAIN_BASE、雨参数插值
  config.ts                DEFAULT_CONFIG / CONFIG_LIMITS / DEFAULT_STAGE_COLORS / DEFAULT_GRID_TUNING / normalizeConfig（错误回退、越界限幅、不抛异常；unwrapVolatile 读取 DSH 的 Volatile 引用）
  protocol.ts              `thematrix` 投影状态折叠（approval/asked → pending、approval/decided 移除、turn/end 清空）
src/client/
  index.tsx                插件客户端入口：注入作用域样式、注册 conversation.view、注册 plugins.row.config 配置页（key `dsh-the-matrix#dsh-the-matrix`）并订阅 configForms('dsh-the-matrix')
  MatrixView.tsx           视图根组件：模型派生、driver 生命周期、错误收起、文本喂雨、公告、活动胶囊/氛围、实时完成结果展示基线/收起/手动重开；渲染 RainStage + 仅 idle/active 的忙碌活动反馈 + 按需的 CompletionReopen/CompletionPanel/ErrorBanner/ReviewPanel
  hostNav.ts               「前往处理」：点击宿主标签条中的对话标签（不保证成功则提示）
  hooks/useMatrixModel.ts  用宿主的 useChat / useSession / useProjection 组装 MatrixModel，并以 selectCompletion 派生可选 completion
  hooks/useReducedMotion.ts  系统/强制减少动态偏好
  hooks/useLiveConfig.ts   useSyncExternalStore 订阅 Host 的 ConfigForm，把实时 appearance 合并到投影里的基础配置
  config/appearanceDraft.ts  外观配置页的纯逻辑：草稿↔配置、数字/颜色校验、生成 set 操作、未保存变更检测
  config/configForm.ts     插件配置页的 DSH configForms 契约类型与 isConfigFormsLike/isConfigFormLike 守卫、mergeLiveConfig
  i18n/{zh-CN,en-US,index}.ts  中文优先的文案字典、占位符替换、locale store（localStorage 持久化）与 live translator（无 React 依赖，可单测）
  engine/
    VisualStateController.ts  时间驱动四色视觉状态机（纯 TS，可单测；idle/active/review/error）
    RainDriver.ts             Canvas 生命周期、rAF 调度、可见性/离屏/字体/尺寸、质量降档、CSS 变量、静态帧、三流 pending 队列（emitText/seedText/remainingStreams）与 24 字公平排字
    RainEngine.ts             雨滴粒子池、列布局、三流 TextRainBuffer/GlyphAtlas/脉冲/静态帧（buffers、fillCursor、pulseCursor、remainingStreams）、撕裂、底部渐隐、背景激光网格绘制
    LaserGrid.ts              Phigros 风格激光网格：确定性透视弯曲晶格几何 laserGridFrame（行波 + 镜头项 + 热点）、drawLaserGrid（放射渐变复合路径描边 + 按颜色缓存的光斑精灵）（纯几何可单测，不消费雨滴文本）
    TextRainBuffer.ts         每条雨流的文本缓冲（RainEngine 持 text/reasoning/tool 三份）：一次性 FIFO 待落队列（take 取走即移除、不回绕；每流≤65536 待落字符；不同字符索引上限 1200 终身保留），pending()/at() 只读待落队列，新字形版本号驱动图集增量重绘
    GlyphAtlas.ts             每条雨流各自的文本字形精灵图集（buildContentSheet 吃 RainTint：回答跟随舞台四角色，思考紫/工具橙为固定色；每 128 个不同字符一块 4 行变体 deep/mid/bright/head），drawImage 而非逐字 fillText
    quality.ts                high/medium/low 档位、帧时降档调速器
  components/
    RainStage.tsx            .tm-backdrop / canvas.tm-rain / .tm-scrim / 错误闪幕
    ActivityStatus.tsx       顶部活动胶囊（仅 idle/active 的忙碌阶段渲染；role="status"、aria-live="polite"；不可聚焦）
    ActivityFx.tsx           活动氛围层（仅 idle/active 的忙碌阶段；呼吸/扫描线/脉冲；aria-hidden；减少动态隐藏）
    MatrixConfigPage.tsx     插件配置页（rain speed/density/glyph size/glow、四态主色、网格波动/速度/间距；保存并应用/放弃/恢复默认；summary 槽仅一行描述）
    StatusHud.tsx            保留组件（当前视图不渲染）：左上角状态徽标
    TranscriptLane.tsx       保留组件（当前视图不渲染）：内部滚动阅读带、行入场/解码动画、重试行
    ReviewPanel.tsx          只读审核面板（浮动/模态、底部抽屉），唯一按钮「前往处理」
    ErrorBanner.tsx          错误卡片：标题/代码/原文消息/元信息/复制/收起/技术详情
    CompletionPanel.tsx      回复完成结果浮层（CompletionPanel）与收起后的右上角「查看结果」悬浮入口（CompletionReopen）：舞台内深色玻璃科技风，仅显示最终正文原文；复制/收起/遮罩/Esc，减少动态静态降级；只有用户主动触发 onReopen 才重开
  styles/
    tokens.css               .tm-root 字体、缓动、时长、默认调色板 CSS 变量
    matrix.css               全部 .tm-* 作用域样式（约 1900 行；含未被渲染的 .tm-lane*/.tm-hud*/.tm-empty* 保留规则与 .tm-completion* 完成浮层、.tm-completion-reopen* 重开入口样式）
    config.css               配置页专用 .tm-config* 作用域样式（与宿主主题无关、减少动态关闭过渡）
tests/unit/*.test.ts        Node 内置 test runner 单元测试（117 条，含 appearance-config.test.ts 11 条、i18n-locale.test.ts 7 条、completion.test.ts 9 条）
```

**依赖方向**：`shared`（零依赖）← `host`（仅纯 TS 工具 + schemastery）、`shared` ← `client/engine`（纯 TS 状态机/质量档，除 RainDriver/RainEngine 外无 DOM）← `client/components` ← `MatrixView` ← `client/index.tsx`。`client` 不读原始会话日志、不导入 `src/host`。`src/client/i18n` 可被 `shared`、`host`、`client` 引用时注意别引入 React/DOM。

---

## 3. 开发与运行命令

本机 PATH 默认没有 node/pnpm，使用 DSH 自带运行时：

```powershell
$node = "C:\Users\cshrimp\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
$pnpm = "C:\Users\cshrimp\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\pnpm\bin\pnpm.mjs"
```

| 目的 | 命令 |
|---|---|
| 安装依赖 | `& $node $pnpm install`（若 esbuild 构建脚本被 pnpm 11 忽略没关系；本仓库用原生 CLI，不依赖其 JS API） |
| 构建（一次性） | `& $node scripts/build.mjs` → `lib/client.js` + `lib/index.js` |
| 开发（watch 编译，不启独立服务器） | `& $node scripts/build.mjs --watch` |
| 类型检查 | `& $node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` |
| 代码规范扫描 | `& $node scripts/lint.mjs` |
| 单元测试 | `& $node --test --test-isolation=none --experimental-strip-types "tests/**/*.test.ts"` |
| 产物烟测 | `& $node scripts/e2e.mjs` |
| 全量检查 | `pnpm run check`（= build + typecheck + lint + test） |

**沙箱注意**：本环境禁止带管道的 `child_process.spawn`（`EPERM`），因此 `scripts/build.mjs` 用 `spawnSync(binary, args, { stdio: 'inherit' })` 直接执行 esbuild 原生二进制；`node --test` 必须带 `--test-isolation=none`（否则每个测试文件的子进程 spawn 会 EPERM）。esbuild 的 JS API（`import('esbuild')`）在此沙箱不可用，勿改回。

**安装 / 重载到运行中的 DSH**（桌面 profile `desktop`，Web GUI `http://127.0.0.1:60653`）：

1. 构建后调用 `plugin_manager`：`action: "install_bundle"`, `target: "C:\\Users\\cshrimp\\Desktop\\project\\TheMatrix"`（首次或改了 manifest 后）。成功返回 `application: "applied"`。
2. 重载客户端：`action: "set_plugin"`, `target: "include:dsh-the-matrix"`, `enabled: false` 再 `enabled: true`（用裸包名会报 `unknown-plugin`）。重载后视图标签页会回到宿主默认「对话」，需要再次点击 `The Matrix` 标签（宿主不提供公开的编程切换视图 API）。
3. 真实 GUI 验证只能用桌面窗口（`cua`），本会话 `systemInput: false`、`browser: false`。`cua.getApp` 传 exe 全路径 `C:\Users\cshrimp\AppData\Local\Programs\DeepSeek Harness\DeepSeek Harness.exe`；`win.click` 前先 `await app.activate()` 等约 1s；先点中性区域再点目标。`win.scroll` 走 window-message 路由，对内部滚动容器有效。标签悬停预览缩略图是宿主行为，截图残留时忽略/移开指针。

---

## 4. 编码规范与约束

- TypeScript strict + `noUncheckedIndexedAccess` + `verbatimModuleSyntax` + `allowImportingTsExtensions`；import 相对路径必须带 `.ts`/`.tsx` 扩展名；类型导入用 `import type`。
- 禁止显式 `any`、`as any`、`@ts-ignore`、`eslint-disable`、`debugger`、`eval`、`document.body` / `document.head`、`dangerouslySetInnerHTML`；`src/` 内禁止 `console.log/debug/info/trace`（Host 侧失败仅允许 `console.warn` 一条摘要，不含会话内容）。`scripts/lint.mjs` 会扫描并在违规时退出 1。
- 2 空格缩进；无 tab 缩进；无行尾空白；文件以换行结束。
- 纯逻辑（状态派生、选择器、配置、调色板、动效令牌、投影折叠、质量档）必须放 `src/shared` 或可测的无 DOM 模块，并配单元测试；组件尽量薄。
- React 函数组件 + hooks；样式全部走 `className="tm-…"`，禁止行内视觉样式以外的全局 CSS；CSS 变量统一 `--tm-*`；不得选择器命中 `.tm-root` 之外的元素。
- 文案一律走 i18n（`t('key')`，键同时存在于 `zh-CN.ts` 与 `en-US.ts`）；不得在 JSX 中硬编码用户可见文本（HUD 的 `THE MATRIX` 等装饰性品牌字样在内）。
- 渲染中不得直接读 `document`；副作用放 `useEffect` / `useLayoutEffect`，并在清理函数里释放监听器、观察器、rAF、定时器、Canvas 引用。
- 组件 props 字段一律 `readonly`；对外协议类型用判别联合（`kind`），不用宽泛 `object`。
- 注释解释"为什么"，不复述代码；中文或英文均可，保持一致。
- 数据安全：`assistantText` 只取 `blocks[].kind === 'text'`；`userText` 只取文本块；`reasoning` / `tool-call` / `image`（仅以 `▣` 占位）等不进入正文（保留组件）；雨幕来源另由 `src/shared/rainSources.ts` 提供三条彩色雨流，不读工具结果内容/错误、`args` 内部结构、隐藏节点与图片；错误消息原样透传，不编造原因。

---

## 5. 状态机与核心模块约定

### 5.1 语义模式（`src/shared/state.ts`）

- `MatrixMode = 'idle' | 'active' | 'review' | 'error'`（idle 绿：空闲或回复已完成；active 蓝：对话/思考/工具/重试/处理中；review 黄：待审核；error 红：报错）。
- `deriveMode({ hasPendingReviews, hasActiveError, isActive })`：优先级 **activeError > pendingReviews > isActive > idle**（红 > 黄 > 蓝 > 绿），返回 `'error'` / `'review'` / `'active'` / `'idle'`。`isActive` 由 `useMatrixModel` 以 `activity.kind !== 'idle'` 传入（见 §5.8）。
- 审核面板可见性 `isReviewPanelVisible({ hasPendingReviews })` **独立于底色**：只要 `reviewItems.length > 0` 面板就显示（包括报错红底时，错误卡片在上层、面板按其下让位）。`MatrixView` 用 `ResizeObserver` 把错误卡实测高度写入根元素 `--tm-error-height`；`matrix.css` 在 error 态据此设置面板 `top: calc(24px + var(--tm-error-height, 0px) + 12px)` 并扣减 `max-height`，≤640px 底部抽屉同样按该变量扣减。
- 相同模式事件不重播入场；重复目标不重启转场（`VisualStateController.setTarget` 返回 `false`）。

### 5.2 审核来源与归并

- 来源一：宿主审计事件 `approval/asked {id, toolName, callId?, reason?}` → `approval/decided {id, outcome}`。Host 自定义投影 `thematrix`（`createMatrixProjection`）折叠为 `MatrixProjectionState.pending: ApprovalView[]`；`stateVersion = 1`；`apply` 对无关事件、重复 asked、未知 decided 返回**同一引用**；`turn/end` 清空残留 pending（审批只存在于打开的轮次内）。
- 来源二：宿主 `userQuestions` 投影的 `active: PendingUserQuestion[]`（用户提问与计划确认都以 question 形式出现）。
- Client 的 `useMatrixModel` 通过 `useProjection('thematrix')` 与 `useProjection('userQuestions')` 读取两者，`buildReviewItems` 合并：approval 在前（阻塞工具执行），open question 在后；`approval:<id>` / `question:<callId>` 为稳定 id。
- 审核面板只读：无批准/拒绝/回答按钮，不出现假按钮。唯一动作「前往处理」调用 `goToHostChat`：在视图根内找到 `[data-conversation-tabs]` 的第一个 `button[role="tab"]`（宿主固定 chat 为首位）；已是选中态直接返回 true，否则 `.click()`；找不到则面板内显示 `review.goUnavailable` 文案。不使用 `openView('chat', focus)`（宿主 chat 视图定义没有 `accepts`，该调用无效）。

### 5.3 报错来源与终态判定

- 舞台级红色只来自宿主已经判定的终态失败：`turn-error` chat 节点（由 `turn/end` 的 `reason.kind === 'error'`、aborted 的 sign-out、interrupted 产生），或会话打开失败 `useSession` 的 `openError`（id 固定 `session-open`）。
- `scanErrors`：取最后一个可见 `turn-error`；若其后出现任何可见的 `model-retry` / `assistant-step` / `user` / `steering`，视为被新一轮尝试取代→不红。错误不会按计时器自动清除。
- 自动重试中（`model-retry` 且 `inFlight === true`）**绝不把舞台切红**，雨幕保持蓝色进行中态（自动重试本身也是 active 阶段）；当前视图不渲染阅读带，因此不再显示局部"正在自动重试"行（`RetryRow` 仅保留在未被引用的 `TranscriptLane.tsx` 中），重试状态由宿主默认「对话」视图呈现，`scanErrors(...).retry` 仍供错误卡片显示 `error.retryNote`；`errorBridge.isRetryableTurnEnd` 对 `REQUEST_ERROR / RATE_LIMIT / OVERLOADED` 归类为可重试。
- 工具报错（tool-result 的 `isError`）是局部信息，不进入舞台级 incident。
- 去重 id：`turn:<turn>:<step>:<seq>` 或 `session-open`。用户「收起」只影响视觉强调（`dismissedErrorId`），不删除宿主错误记录；新一轮报错产生新 id 时重新出现。重试按钮默认不渲染（仅当确知宿主可用动作时传入 `onRetry`——当前 model 不提供，故不出现）。
- 技术详情 `<details>` 默认折叠状态由 `error.detailsExpanded` 决定；内容为 `formatErrorDetails(incident)` 的确定性 JSON；可一键复制（`navigator.clipboard.writeText`，失败提示 `error.copyFailed`）。

### 5.4 视觉状态机（`VisualStateController`）

- 时间驱动：`setTarget(next, now)` 记录 `from = 当前插值后的调色板/雨参数`；`THEME_MS[from>to]` 与 `RAIN_MS[from>to]` 取自 `src/shared/motion.ts`（四模式 16 键）。主题色 ms：idle>active 420、active>idle 620、idle>review 460、review>idle 440、idle>error 260、error>idle 560、active>review 360、review>active 360、active>error 240、error>active 420、review>error 260、error>review 380；雨参数 ms：idle>active 600、active>idle 700、idle>review 600、review>idle 600、idle>error 420、error>idle 700、active>review 520、review>active 520、active>error 360、error>active 560、review>error 420、error>review 600；同模式 0。缓动统一 `EASINGS.standard = cubic-bezier(0.4,0,0.2,1)`。
- 四种模式各自只有一个雨节奏：`desiredRainParams(mode) = MODE_RAIN[mode]`（idle ×0.85/密度 0.55、active ×1.15/0.70、review ×0.55/0.35、error ×1.45/0.80）。`VisualStateController` 不再有 `streaming` 字段、`setStreaming` 方法或 `targetDensity`/`targetSpeedMul` 目标函数；`RainDriver` 也不再暴露 `setStreaming`。`MatrixView` 仅在 `deriveMode` 结果变化时调用 `driver.setMode(mode)`。
- `finish()` 立即到目标（减少动态、首帧、重连重建）。
- `snapshot(now)` 返回 `{ target, theme:{from,to,blend}, rain, themeActive, rainActive, enteredErrorAt, revision }`；完成时惰性清空定时器。"进入 error"时间戳用于 120ms 入场撕裂与一次 90ms 闪幕。
- 颜色插值在 OKLab 中逐通道混合（`mixColor/mixPalette`），端点原样返回，避免跨色相（如绿→黄→红、蓝→黄）混出脏灰；颜色过渡只作用于 Canvas 雨幕与背景激光网格、CSS 变量驱动的舞台背景/色罩，以及按需浮层（审核面板、错误卡片）的文字与边框（`--tm-text-color-ms: 160ms` 仍定义在 tokens.css，供保留组件使用）。

### 5.5 雨幕引擎约定（`RainDriver` / `RainEngine` / `GlyphAtlas` / `quality.ts`）

- 单一 rAF 循环；`dt = min(0.1, (now-last)/1000)`；画布 DPR = `min(devicePixelRatio, tier.dprCap)`。`fpsCap`（30/60）逐帧限流；auto 档在 `fpsCap:60` 下把原始帧时喂给 `QualityGovernor`：滚动窗口 2s、≥20 帧、跨度 ≥1.5s、均值 >22ms → 降一档（high→medium→low），同会话不自动回升；low 档额外锁 30fps。
- 档位：high `dprCap 2 / density×1 / glow / farLayer / jitter / tear`；medium `1.5 / ×0.8 / 关 glow / 关 farLayer / 保留 jitter+tear`；low `1 / ×0.5 / 全关 / 30fps`。`appearance.glow` 为 `auto|on|off`，low 档与 reduced 强制关。
- 性能：字形预渲染到离屏图集——不再有装饰字形图集；每条雨流分别烘焙自身文本中出现过的不同字符（`GlyphAtlas.buildContentSheet(tint, chars, options)` 吃 `RainTint`，`streamTint(palette, stream)`：text 用当前舞台四角色，reasoning 固定紫，tool 固定橙；每 128 个不同字符一块 4 行变体 deep/mid/bright/head，远景层复用 deep/mid 两行，每流上限 `RAIN_TEXT_MAX_UNIQUE = 1200` 个唯一字符，`CONTENT_CHUNK_GLYPHS = 128`）。新增字符时只重画受影响的那一块，`CONTENT_REBUILD_MS = 400` 节流（首块立即构建）；图集缓存 `Map<Palette, Record<RainStream, AtlasSet>>` 每条雨流只保留当前/目标两套调色板，切换完成后释放旧调色板；glow 变化、字体就绪/变更、字号/DPR 变化时清空缓存。每帧只 `drawImage`；`globalCompositeOperation = 'lighter'`；`ResizeObserver` 处理尺寸；`IntersectionObserver` 离屏暂停；`visibilitychange` 隐藏时（`pauseWhenHidden`）停 rAF；`prefers-reduced-motion` 或强制 on 时 `RainDriver` 直接 `renderStill()` 静态文本雨帧并 `finish()`。
- 雨滴：雨速/密度/拖尾完全由当前四色模式决定（见 §5.4）——idle（空闲/已完成）0.55N、速度 ×0.85、长 12–28 格；active（对话/思考中）0.70N、×1.15、长 12–28 格；review（待审核）0.35N、×0.55、长 16–30 格、远景 0.15N；error（报错）0.80N、×1.45、长 8–18 格、8% 雨柱 ±2px 2–4Hz 抖动、入场 120ms 撕裂 + 之后每 8–12s 一次 ≤100ms 撕裂。idle/active/review/error 的远景密度分别为 0.25N/0.25N/0.15N/0.25N（速度 ×0.5）；主层基准速度 110–210px/s（×模式倍率），远景 55–110px/s；每列 ±15% 参差；格子 16×18（窄屏 <720px：12×15，字号 11）。底部 80px 渐隐带。**雨滴字形来自三条模型文本雨流（回答=舞台语义色，思考=固定紫，工具调用名/原始参数=固定橙），每条雨流各自保证每个字符只下落一次（2026-12-17 起；2026-12-18 晚三色）**：没有任何装饰字形，也没有"真实字符占比"配置；`RainEngine` 持 `buffers: Record<RainStream, TextRainBuffer>`（text/reasoning/tool 各一），`emitText(text, stream)` 进对应缓冲，`drop.stream`/`pulse.stream` 记录颜色来源，补载与脉冲以 `fillCursor`/`pulseCursor` 在有待落文本的雨流间轮转（`takeStreamText` / `nextPendingStream`）；`remainingStreams()` 按流汇总、`remainingText(stream='text')` 兼容旧接口；以下队列规则对每条雨流分别成立：`TextRainBuffer` 是待落队列——跳过空白（`/\s/u`）与控制字符（<0x20、0x7f），按到达顺序保存尚未被取走的字符（待落上限 `RAIN_TEXT_MAX_CHARS = 65536`，超出时 `push` 丢弃最旧的待落字符）；`take(count)` 为一次性 FIFO：`count >= length` 时返回全部并把队列清空，否则 `splice(0, count)`；数量不足时只返回剩下的、不回绕、不重复。新不同字符加入唯一索引（≤`RAIN_TEXT_MAX_UNIQUE = 1200`）时 `version` 递增触发图集增量重绘；**已取走的字符不再回到队列，但永久保留在唯一索引中**（`indexOf` 用于查在落字符的精灵）。`pending()` 返回待落队列的 `slice()` 快照（不消费），`at(position)` 只按待落队列循环取模（供 `renderStill()` 确定性寻址）。主层与远景层的 `drop.content` 均取自 `take(trail)`，`pulse()` 在待落队列非空时取 `take(trail)` 字符、为空时直接返回；`renderStill()` 在待落队列非空时按列从 `at()` 取字，待落队列为空时把正在下落的 `drop.content` 与 `pulse.chars` 拼成 `inFlight` 并按同样列几何取模出图；两者都没有可绘字符时清屏后直接返回。**空文本/全部落完 = 画布空白**：`draw()` 清屏后用 `hasContent()`（存在 `drop.content !== null` 的雨滴或 `pulse.chars !== null` 的脉冲）判断，没有则直接 return；`hit` 等逻辑不变。多流下 `hasPendingText()` 在任一雨流有待落字符时为真，`renderStill()` 逐流收集有字来源（待落队列优先，否则在落 drops/pulses），按列在来源间轮转分色（单流时几何与旧版一致）。
- 一次性消费与空雨滴补载：`step()` 在移动之前，若待落队列非空，则遍历 `content === null` 的雨滴，`take(trail)` 得到 chunk 后赋值并重置 `drop.y = -drop.trail * this.cellH - Math.random() * this.cellH * 2`——这些雨滴在无文本时不可见，重新从屏幕上方开始下落，保证新到字符完整经过整屏，不会半空冒出或被即将落出底部的雨滴吞掉；`resetDrop(drop, initial)` 在雨滴落出底端重生时 `drop.content = takeText(trail)`（队列空则 `null`，不可见地继续循环）。`remainingStreams()`（`RainEngine`）返回 `Record<RainStream,string>`：每条雨流分别按 drops 顺序拼接该流 `drop.content` + 该流存活 `pulse.chars` + 该流 `buffers[stream].pending()` 的快照，已落出屏幕底部的字符不在其中；`RainDriver.remainingStreams()` 直接透传（`remainingText(stream)` 为单流兼容接口）。所有原有密度/速度/拖尾/亮头/颜色/转场/撕裂/抖动/减少动态规则不变。
- 文本喂雨与会话账本：`MatrixView` 在模块级保存 `rainLedgers: Map<string, RainLedger>`（`RainLedger { remaining: Record<RainStream,string>; texts: ReadonlyMap<string,string> }`，`ledgerKey(sessionId) = sessionId ?? 'none'`，最多 `MAX_RAIN_LEDGERS = 8` 个会话，`loadRainLedger` 命中时重插以刷新 LRU，`saveRainLedger` 写入快照并淘汰最旧 key）。driver 创建 effect（依赖 `[sessionId]`）在 cleanup 中：若 `feedRef.current.session === sessionId`，`saveRainLedger(ledgerKey(sessionId), driver.remainingStreams(), feed.texts)` 并置 `feed.primed = false`，然后 `driver.dispose()`。feed effect（依赖 `[model.order, getNode, streaming, sessionId, model.session.running, model.chat]`）：会话变化时重置 `feed.session/texts/primed`；`!feed.primed` 时先置 true，driver 为 null 则返回；`loadRainLedger` 未命中（本页首次显示该会话）则用 `collectRainSources(order, getNode, streaming, sessionRunning)` 收集可见的回答/思考/工具调用来源（`id = stream:nodeKey`），把每个 `source.text` 记入 `feed.texts` 并逐条 `driver.seedText(source.text, source.stream)`（直接入对应 `TextRainBuffer`，不进 pending 队列、不触发脉冲），然后 return；命中账本则恢复 `feed.texts`，逐流当 `ledger.remaining[stream] !== ''` 时 `driver.seedText(ledger.remaining[stream], stream)`（已落完的不重播），并继续向下走常规循环以拾取视图离开期间新增的来源。常规循环中：遍历来源（空文本不产生来源）；新来源记入 `feed.texts`，`source.live` 走 `driver.emitText(text, stream)`，否则 `driver.seedText(text, stream)`；已有来源文本变化时用 `rainTextDelta(previous, text)`（前缀增长→后缀、缩短→null、改写→整段），非 null 才 `driver.emitText(delta, stream)`。工具调用文本来源 `src/shared/rainSources.ts` 只读可见节点的回答 `text` 块、`reasoning` 块、`tool-call` 的 `name`/`argsRaw`/`call.name`/`call.argsRaw` 与 `subCalls`；不读工具结果 `content`/`error`、`args`、用户消息、图片与隐藏节点。`driver.emitText` 按流进 `pending[stream]`（每流上限 `MAX_PENDING_TEXT = 120000` 截尾），运行中每帧预算 `RAIN_BASE.maxCharsPerFrame = 24` 字在活跃雨流间公平轮转（`drainText` 的 `drainCursor`），经 `engine.emitText(chunk, stream)` 入引擎并触发 `pulse`；未运行时立即 drain；减少动态下 `emitText`/`seedText` 直接入引擎并重绘静态帧；切到 reduced 时先把各流 pending flush 进引擎再重绘。账本只驻留内存、不续存，整页刷新后当前会话按历史重新开始。
- **Phigros 风格激光网格（`LaserGrid.ts` + `RainEngine.draw`，2026-12-18 起；同日接入外观配置）**：独立于 LLM 文本的常驻环境动画，不消费/不产生雨滴文本；节奏/弯曲/间距可由 `appearance.grid.*` 调整（`tuneLaserGrid(tuning, base=LASER_GRID): LaserGridParams` 生成生效参数，`laserGridFrame(width, height, timeSec, params=LASER_GRID)`、`drawLaserGrid(ctx, {..., params})` 与 `RainEngine.laser` 都接受它；默认 `LASER_GRID` 数值与行为不变）。`LASER_GRID` 常量：`spacing 0.09`、`focal 1.55`、`waveXAmp .18 / waveXK 2.7 / waveXSpeed .42`、`waveYAmp .14 / waveYK 4.6 / waveYSpeed .34`、`crossAmp .09 / crossK 3.1 / crossSpeed .5`、`lens .13 / lensRadiusMax 3.2`、`samples 44`、`coverage 2.05`、`hotFraction .06 / hotSeed 7919 / maxHotNodes 22 / hotRadiusMin 24 / hotRadiusSpan 60`、`coreWidth 1.3 / coreAlpha .58`、`haloWidth 4.2 / haloAlpha .16`、`glowWidth 11 / glowAlpha .065`、`stillTimeSec 1.7`。纯几何 `laserGridFrame(width, height, timeSec)` 返回 `{ lines, hotNodes, columns, rows }`：世界坐标以视口高 H 为单位，列线 X=i·spacing、行线 Y=j·spacing，生成范围 halfH=coverage/2、halfW=coverage·max(.5, aspect/2)；每点 `dz = waveXAmp·sin(X·waveXK + t·waveXSpeed) + waveYAmp·sin(Y·waveYK − t·waveYSpeed) + crossAmp·sin((.8X+Y)·crossK + t·crossSpeed) + lens·min(X²+.7Y², lensRadiusMax)`，`m = focal/Math.max(focal*0.3, focal+dz)`，`x = w/2 + X·H·m`、`y = h/2 + Y·H·m`、`near = amp>1e-6 ? clamp01(.5 − dz/(2·amp)) : 0.5`（amp=waveXAmp+waveYAmp+crossAmp；分母下限与 near 保护避免 amplitude 调大后翻转/NaN）；每条折线 `samples+1 = 45` 点。热点：交点在 `hash01(i,j,hotSeed) < hotFraction` 时入选，投影后位于视口 ±40px 内才保留；`phase = hash01(…+1)·2π`、`speed = .9 + hash01(…+2)·1.7`、`twinkle = .5+.5·sin(t·speed+phase)`、`size = .55 + hash01(…+3)·.85`、`radius = 24 + 60·size`、`intensity = clamp01((.45+.4·size)·(.4+.6·twinkle)·(.45+.55·near))`；按 `intensity·radius` 降序取前 22。`drawLaserGrid(ctx, { width, height, timeSec, from, to, blend, glow, params? })`：`deep/mid/bright/head = mixColor(from.rainX, to.rainX, blend)`；以中心 (w/2,h/2)、半径 `hypot(w,h)·.62` 的放射渐变（停靠 0=head、.5=bright、.84=mid、1=deep）作为核心描边色；全部折线合成一条复合路径（`trace()` 每次 `beginPath` + `moveTo/lineTo`）后 `stroke()`：`glow` 为 true 时先 11px 外晕（bright，alpha .065）再 4.2px 内晕（bright，alpha .16），最后 1.3px 核心（渐变，alpha .58）；`glow` 为 false 时只画核心（渐变，alpha ×1.15、宽 1.5）。热点：`glow` 时用模块级 `nodeSprites: Map<string, HTMLCanvasElement>` 按 bright 颜色缓存的 128px 径向光斑精灵（透明→亮，中段 .6/.16，最多 24 色后清空；Node 无 document 时返回 null 跳过）`drawImage`（alpha = intensity），再画亮芯小圆点（半径 `1.2 + radius·.04`，head 色，alpha = intensity·.85）；`glow` 为 false 时仅画 intensity ≥ .32 的 1.2px 小亮点（alpha = intensity·.55）。函数内 `save()/restore()` 平衡，不改调用方的 `globalCompositeOperation`。`tuneLaserGrid` 规则：`waveAmplitude`（0–3）乘 `waveXAmp/waveYAmp/crossAmp/lens`；`waveSpeed`（0–3）乘 `waveXSpeed/waveYSpeed/crossSpeed`；`spacingScale`（0.5–2）乘 `spacing`；非有限值回退 1 再限幅。`RainEngine.configure({..., glyphScale, laser})`：`glyphScale` 默认/非法→1，变化时清空图集并在已有尺寸时 `resize(this.width,this.height)` 重新布局（`cellW/cellH/fontSize = 基准(窄屏或普通) × glyphScale`）。
- `RainDriver.setConfig`：仅当 `config.quality` 实际变化时才重建 `QualityGovernor`（行为改变/换档时回到新档起步）；实时外观（速度/密度/字形大小/泛光/颜色/网格参数）只走 `configureEngine()` + `controller.setPalettes(...)`，不重挂视图、不动会话账本。
- **「^」光标：已于 2026-12-18 晚依用户要求移除**：删除 `src/client/engine/ChevronWave.ts` 与 `tests/unit/chevron-wave.test.ts`；`RainEngine` 移除 `wave` 字段、`resize()` 同步、`step()` 推进、`draw()` 中的 `waveFrame`/`drawChevron` 调用与整个 `drawChevron()` 方法、`renderStill()` 中静态光标绘制、`dispose()` 中 `wave.reset()`（同时移除 `RainEngine` 对 `mixColor` 与 `ChevronWave` 的 import）。现在 `draw()` 清屏后总是以 `lighter` 先画激光网格（`timeSec: nowMs/1000`，`glow: this.glowSetting`），再在 `hasContent()` 时依次绘制雨滴图层（`drawWorld`），最后复位；`renderStill()` 只画固定时刻静态网格 + 静态文本雨字（若有）。不再有任何向上箭头或光标描边；网格起伏比初版更平缓（振幅常量见上）。

### 5.6 视图布局与动画令牌（`MatrixView` / `matrix.css` / `motion.ts`；阅读带 `TranscriptLane` 为保留组件）

> **当前状态（2026-12-17 视图简化后；2026-12-18 加入活动反馈与四色语义）**：`MatrixView` 渲染 `RainStage`（`.tm-backdrop` 网格 + `.tm-scrim` 仅保留 `::after` 色罩 `var(--tm-mask)`，已去掉径向暗化），并在 `mode === 'idle' || mode === 'active'` 且 `describeActivity` 有结果时额外渲染顶部中央的活动胶囊 `ActivityStatus` 与氛围层 `ActivityFx`（见 §5.8）；按需渲染 `ErrorBanner` / `ReviewPanel`（含 `.tm-review-layer`）与 `.tm-sr` 公告。`mode === 'idle'`（空闲或已完成回复）时画面 = 全幅绿色雨幕（Canvas 内含持续循环的 Phigros 风格激光网格）+ 宿主底部 composer（`data-conversation-composer-overlay`），无 HUD、无正文阅读带、无空态占位、无活动 DOM；`mode === 'active'`（对话/思考中）时雨幕转为蓝色并额外在顶部中央显示状态胶囊与轻量氛围；`review` 为黄色、`error` 为红色。根节点带 `tm-mode-${mode}` 与 `data-tm-mode={mode}`。以下 `.tm-lane*` / `.tm-hud*` / `.tm-empty*` / `.tm-row*` 条目描述的是仍保留在 `TranscriptLane.tsx`、`StatusHud.tsx` 与 `matrix.css` 中但**不被引用、不打包**的约定，除非用户明确要求恢复。


- 根节点 `data-conversation-composer-overlay` 让宿主把 `.scrollBody` 变为裁切盒、`.viewArea` 变为 `flex:1 1 0; min-height:0; overflow:hidden`、composer 绝对定位浮在视图底部。**这个属性不能删**，否则 `.tm-root{height:var(--dsh-conversation-viewport-height,100%);max-height:100%}` 会退化为内容高度，雨幕无法铺满视图区。
- 阅读带（保留组件，当前不渲染）：曾是视图内部的滚动容器（`.tm-lane`），padding `58px 24px 200px`（顶部给 HUD、底部给宿主 composer 浮层）；顶部 `.tm-lane-top` 54px 渐隐、底部 `.tm-lane-fade` 80px 渐隐。
- 自动跟随：`nearBottom` 判定 `scrollHeight - scrollTop - clientHeight < 96`；首次/流式更新/内容尺寸变化（`ResizeObserver` 观察 `.tm-lane-inner`）时若近底则滚到底；用户向上阅读历史时绝不强行拉回。
- 行动画：新行 `.tm-row-enter{animation: tm-line-enter 480ms var(--tm-ease-settle) both}`（`translateY(-18px)`+`blur(2px)`→0，opacity 0→1）；同批新行 `stagger = lineDelayMs(index)`（40ms 递增、封顶 220ms）；首屏/切换会话/非流式的历史节点用 `'static'` 不播入场。
- 解码：`DecodedText` 对运行中 assistant 新增文本按码点拆 `span.tm-decode-char`，每字 `animationDelay = min(i*14, 220)ms`，`tm-char-in` 240ms；超过 160 字符的片段整段渲染不再逐字；文本非前缀增长（重写）重置为静态。
- 关键令牌：`panelEnterMs 320`（延迟 100ms，+12px→0，scale .985→1）、`panelExitMs 180`、`backdropMs 180`、`cardEnterMs 260`（+6px→0）、`cardExitMs 220`、`flashMs 90`、`textColorMs 160`、`mountFadeMs 240`、`decodeStep 12–18`（实现取 14ms 步进）、`trailFade 420–650`、`trailDrop 60–140px`。
- 减少动态（`motion.reducedMotion: on` 或 `system` + 系统偏好）：根加 `.tm-reduced`，CSS 全局 `animation:none !important; transition:none !important`，隐藏闪幕，隐藏活动氛围层（`.tm-activity-fx{display:none}`）而活动胶囊保留静态文字，面板/卡片保持终点态；JS 侧 driver 停雨幕/解码/抖动/撕裂/扫光，状态只做即时或 ≤120ms 透明度变化。
- 报错卡片 `.tm-error` 绝对定位于舞台顶部 24px 居中（宽 `min(720px,100vw-32px)`、`max-height min(420px, calc(100% - 48px))`、左侧 4px 红条、内容区 `.tm-error-main` 可滚动），`role="alert" aria-atomic="true"`；「收起」先加 `.tm-error-leave` 播 220ms `tm-card-out` 再通知父级移入 `dismissedErrorId`。审核面板 `.tm-panel` 桌面居中浮层（`min(560px,100vw-32px)`、`top 10%`、`max-height min(calc(100% - 10% - 16px),720px)`，相对舞台百分比而非 `vh`）；≤640px 变底部抽屉（`max-height min(86%,100%)`），按钮区固定在面板 footer 始终可见；`top/max-height` 有 220ms 过渡。`review.presentation: 'floating' | 'modal'` 控制是否渲染 `.tm-review-backdrop` 与 `aria-modal`。
- 无障碍：Canvas 雨幕、`.tm-backdrop`/`.tm-scrim` 与活动氛围层均 `aria-hidden="true"`；空闲或已完成回复（idle）时视图内没有任何插件文本或可聚焦控件，忙碌时仅顶部活动胶囊输出文字（`role="status"`、`aria-live="polite"`、`aria-atomic="true"`、`pointer-events:none`、不可聚焦），对话内容的读屏由宿主「对话」视图负责；待审核/报错语义只出现在按需浮层——错误卡片 `role="alert" aria-atomic="true"`（八边形 + 标题 + 原文），审核面板 `role="dialog"`（菱形 + 标题 + 数量），审核新增项经 `.tm-sr[aria-live=polite]` 公告数量；`floating` 审核面板不抢焦点，`modal` 打开时焦点移入面板、Tab 在面板内循环、`focusin` 越界拉回、关闭后恢复原焦点（不改宿主 DOM）；焦点可见轮廓 `:focus-visible`；浮层文字对比度按设计令牌满足 AA。保留组件 `StatusHud` 的 HUD「形状 + 文字 + 颜色」与 `.tm-row-tag` 读屏可见约定仅在其被恢复渲染时生效。
- 纯文本呈现（保留组件）：`DecodedText` 原样渲染 `assistantText`（保留 Markdown 标记），未接入富文本/Markdown 解析或代码高亮；当前正常态不渲染正文，阅读由宿主「对话」视图负责，因此不再是本视图的可见差距。

### 5.7 i18n 与文案

- `src/client/i18n/index.ts`：插件界面**默认简体中文**（`DEFAULT_LOCALE = 'zh-CN'`），不再跟随 `navigator.languages`。导出 `type Locale = 'zh-CN' | 'en-US'`、`LOCALES`、`DEFAULT_LOCALE`、`LOCALE_STORAGE_KEY = 'dsh-the-matrix.locale'`、`isLocale()`；`detectLocale(storage = defaultStorage())` 只读取本机 localStorage 中合法的已保存偏好，缺失/非法/读取异常回退 `zh-CN`；`createLocaleStore(storage = defaultStorage(), initial?)` 返回 `{ get, set, subscribe }`（`set` 忽略无效值与相同值、写 storage 包 try/catch、通知订阅者；`subscribe` 返回取消函数；方法为箭头闭包可安全脱离对象传递）；`translate(locale, key, params)`、`createTranslator(locale)` 纯函数；`createLiveTranslator(store)` 返回 `t(key, params) => translate(store.get(), key, params)`，随 store 变化。`client/index.tsx` 的 `apply` 只创建一次 `localeStore` 与 live `t`，`MatrixBoundView` / `MatrixConfigBoundPage` 用 `useSyncExternalStore(localeStore.subscribe, localeStore.get, localeStore.get)` 订阅，使 MatrixView（活动胶囊、审核/错误浮层）和配置页切换语言时即时重渲染且不重置草稿；`MatrixConfigPage` props 含 `locale` 与 `onLocaleChange`，标题右侧渲染 `role="group"` 的「中文 | English」按钮（`aria-pressed`、`.tm-config-lang-button*`）。语言偏好仅是浏览器本机客户端设置，不属于 Host `Config`，不写入 `cordis.patch.yml`。缺键回退英文再回退 key 本身；`zh-CN.ts` 与 `en-US.ts` 键集合必须一致（含 `config.language`、`config.language.zh-CN`、`config.language.en-US`）。

### 5.8 活动阶段反馈（`activity.ts` / `ActivityStatus` / `ActivityFx`，2026-12-18 起）

- 决定蓝/绿舞台：`deriveActivity({ order, getNode, sessionRunning, retry })` 返回 `{ kind, tool?, toolCount, retryAttempt?, latestToolResult? }`；`kind ∈ idle | thinking | generating | tool-preparing | tool-running | retrying | processing`。`useMatrixModel` 以 `isActive: activity.kind !== 'idle'` 传给 `deriveMode`（active 蓝、idle 绿；审核/报错优先级更高）。优先级：已启动工具 > 准备中工具 > 自动重试（`inFlight`）> 最近一个可见运行中 `assistant-step` 的最后一个有效块（reasoning→thinking、非空 text→generating、空 text/图片等跳过、tool-call→processing）> `session.running` 回退 processing > idle。`useMatrixModel` 以 `scan.retry` 传入重试信息；`describeActivity(activity, toolFlash, t)` 生成胶囊文案，idle 且无闪示时返回 `undefined`。
- 只读结构字段：`assistant-step` 的 `status`、`blocks[].kind`、`text.length`（绝不读 `reasoning.text`）；`tool-call` 的 `data.root` 递归 `subCalls` 只读 `phase` / `kind` / `callId` / `name` / `isError` / `subCalls`，绝不读 `args` / `argsRaw` / `content` / `error` / `call`。工具调用按 `callId` 去重（无 callId 用节点序 + 遍历序合成），`start` 不被同 callId 的 `preparing` 覆盖，同 callId 的 running 遮蔽 result；顶层 tool-result 的 seq 视为最大，最晚结果即 `latestToolResult`（id `tool:call:<callId>` 或 `tool:anon:<order>:<seq>`）。（注：雨流抽取由 `src/shared/rainSources.ts` 独立负责，会按用户 2026-12-18 晚的要求读取可见 `reasoning.text` 与 tool-call `name`/`argsRaw`；本选择器仍不读这些字段。）
- UI：仅 `mode === 'idle' || mode === 'active'` 且 `describeActivity` 有结果时显示——顶部中央 `.tm-activity` 胶囊（`ActivityStatus`，`role="status" aria-live="polite" aria-atomic="true"`、`pointer-events:none`、不可聚焦；工具名原样显示、并行 `+N`）与 `.tm-activity-fx` 氛围层（`ActivityFx`，aria-hidden）。`thinking` / `processing`：顶部光晕缓慢呼吸 2600ms；`tool-preparing`：轻横向扫描线 3600ms + 弱光晕；`tool-running`：扫描线 + 一次性脉冲；`retrying`：1800ms 呼吸；工具结束/失败：由 `latestToolResult.id` 变化触发 1600ms 一次性脉冲与胶囊「工具完成 / 工具失败 · name」，首次挂载或会话切换只记 baseline 不闪，失败只用进行中蓝色文字、绝不切红；进入 review/error 时立即隐藏胶囊与氛围并清 flash 计时器，回到 idle/active 时若无活动则隐藏。模型空闲（`activity.kind === 'idle'`）时 `describeActivity` 返回 undefined，不渲染任何活动 DOM；舞台本身为绿色「雨幕 + 宿主输入框」。
- 令牌与降级：`MOTION.toolFlashMs = 1600`；CSS 变量 `--tm-activity-flash-ms:1600ms`、`--tm-activity-breathe-ms:2600ms`、`--tm-activity-retry-ms:1800ms`、`--tm-activity-scan-ms:3600ms`；`.tm-activity-fx` 在 `.tm-reduced` 下 `display:none`，胶囊保留静态文字；动画幅度低（光晕 opacity .025–.095、脉冲 ≤.10），不借用待审核黄/报错红语义色；沿用当前（active 蓝 / idle 绿）调色板变量 `--tm-accent` / `--tm-hud` / `--tm-panel-*`。无新增配置项；不改 `RainDriver` / `RainEngine` / 会话账本。
- 文案：`zh-CN.ts` / `en-US.ts` 的 14 个 `activity.*` 键（thinking / generating / processing / toolPreparing(Named) / toolRunning(Named) / toolSucceeded(Named) / toolFailed(Named) / more / retrying / retryingNamed），两表键集合必须一致。

### 5.9 完成结果回执（`completion.ts` / `CompletionPanel` / `MatrixView`，2026-12-19 起）

- 纯派生：`src/shared/completion.ts` 导出 `interface CompletionResult { readonly id: string; readonly text: string }` 与 `selectCompletion(order: readonly string[], getNode: RawNodeLookup): CompletionResult | undefined`。遍历可见节点；`user` / `steering` 清空当前轮，记录最后一个可见 `assistant-step`，仅当 `assistantStatus(node) === 'settled'` 且 `assistantText(node).trim() !== ''` 时返回 `{ id: \`assistant:${key}\`, text }`；`text` 为所有 `blocks[].kind === 'text'` 按顺序拼接的原文，不裁剪空白/换行或 Markdown 字面标记，绝不读取 `reasoning` / `tool-call` / 图片 / 工具结果。最新步骤运行中、被中断、只有推理/工具或空白正文时返回 `undefined`。`useMatrixModel` 用 `useMemo(..., [order, getNode, chat])` 派生并只在有结果时在模型上暴露 `completion?`。另导出 `interface CompletionVisibilityInput { readonly mode: MatrixMode; readonly current?: CompletionResult; readonly live?: CompletionResult; readonly dismissedId: string | null }`、`interface CompletionVisibility { readonly open: boolean; readonly reopenable: boolean }` 与 `deriveCompletionVisibility(input): CompletionVisibility`：仅当 `mode === 'idle'`、存在实时完成的 `live.id` 且 `current?.id === live.id` 才可展示；`dismissedId === live.id` 时 `{ open:false, reopenable:true }`，否则 `{ open:true, reopenable:false }`；非 idle、历史基线或已被新轮取代的结果均 `{ open:false, reopenable:false }`。
- 触发边界（`MatrixView`）：用 `liveCompletion` 与 `dismissedCompletionId` 两个内存状态；`completionTrackRef` 在首次挂载与 `sessionId` 变化时仅记录当前 `completion?.id` 为基线并清空 live/dismissed，因此历史已完成回复、切会话、刷新都不补弹。同会话出现新完成 id 才 `setLiveCompletion`。由 `deriveCompletionVisibility({ mode, current: model.completion, live: liveCompletion, dismissedId: dismissedCompletionId })` 得出 `{ open: completionView.open, reopenable: completionView.reopenable }`。新一轮开始、进入 `review` 或 `error` 时浮层自动关闭且不显示重开入口；进入 review/error 时把当前完成 id 记入 dismissed，避免较早的 interim 正文误弹成功态。同一已收起的实时结果回到 idle 后仅 `reopenable:true`，用户点击入口 `setDismissedCompletionId(null)` 才重新 `open:true` 并重播入场和 aria 公告，不会自动复弹；再次收起入口仍在；新一轮/切换会话后旧结果不再可重开。`completionView.open` 通过既有 `.tm-sr` 公告 `completion.announce` 并清空旧错误公告；ErrorBanner 之后先渲染条件为 `completionView.reopenable` 的 `<CompletionReopen t={t} onReopen={...} />`，再渲染 `<CompletionPanel key={sessionId ?? 'none'} open={completionOpen} completion={liveCompletion} ... />`，二者都在 ReviewPanel 之前，不改变四色优先级与雨流/审核/错误逻辑，不新增 Host 配置或存储键。
- 组件与无障碍（`src/client/components/CompletionPanel.tsx`）：受控 props `{ open, completion?, t, onDismiss }`；`active = open && completion !== undefined`，关闭时保留 `lastResultRef` 约 `MOTION.completionExitMs` 以播退场后卸载。根 `.tm-completion-layer`（closing 加 `.tm-completion-layer-leave`），背幕 `.tm-completion-backdrop` 点击关闭；`<section role="dialog" aria-labelledby="tm-completion-title" class="tm-completion ...">`，头部 `tm-completion-sigil`（内联 SVG 六边形+对勾）、kicker `completion.kicker` 与标题 `completion.title`；正文 `.tm-completion-body[role=region][tabIndex=0]` 内唯一 `.tm-completion-text` 渲染 `shown.text`；底部复制按钮 `completion.copy` / `completion.copied` / `completion.copyFailed`（`aria-live="polite"`，内联双矩形/对勾/感叹号图标）与主按钮 `completion.dismiss`。复制调 `navigator.clipboard.writeText(shown.text)`，异常/不可用时失败态，1800ms 后恢复；结果/会话变化或卸载重置并清理计时器。`active` 时在 `window` 捕获阶段注册 Escape 监听（`stopPropagation` + `onDismiss`），清理时移除；section 上也有 Escape 处理器。不显示指标、耗时、步骤、指标卡或清单，只显示原文；标题/按钮文案走 `completion.*` 共 9 个键（两表一致，含 `completion.reopen`），`TRANSMISSION COMPLETE` 为两表共享装饰性 kicker。另导出 `CompletionReopenProps { readonly t: Translate; readonly onReopen: () => void }` 与 `CompletionReopen`：返回舞台右上角 `<button type="button" className="tm-completion-reopen" aria-haspopup="dialog" title={t('completion.reopen')} data-tm-completion-reopen="">`，含复用 `CompletionSigil` 的徽记、`completion.reopen` 标签与内联上右箭头 `ReopenGlyph`；仅由用户点击/Enter/空格触发 `onReopen`，不主动弹窗。
- 视觉（`matrix.css` 末尾 `.tm-completion*` 区块，全部 `.tm-root` 作用域）：层 z-index 19 低于 review 20 与 error 30，`pointer-events:none`，背幕 `pointer-events:auto`；深色半透明底 + 主题 accent 径向微光，居中面板 `width:min(660px,100vw-32px)`、`max-height:min(100%-48px,620px)`、圆角 20px、深色玻璃渐变 + accent 38% 描边 + 多层外发光 + `backdrop-filter: blur(22px) saturate(1.25)`；`::before` 28px 暗色细网格径向淡出，`::after` 顶部高光细线；头部对勾徽记 54px 带径向光晕与 14s 轨道环、kicker 等宽 10.5px `.24em` 字距、标题 23px/600；头部细扫光 5.2s 循环；正文 15.5px/1.82、`white-space:pre-wrap`、`overflow-wrap:anywhere`、可滚动 slim accent 滚动条与 focus-visible 内描边；按钮胶囊，hover accent 混色 + 光晕，主按钮亮色渐变深字，失败反馈用 `--tm-rain-head` 不借用报错红；`.tm-completion-enter/leave` 用专用 in/out keyframes（480ms/220ms）。≤640px 变为全宽底部抽屉（最高 84%、底部圆角、紧凑间距/字号/44px 级触控高度）。`.tm-reduced` 下进出/背幕静态、扫光与轨道环停用，保留可读终态。重开入口 `.tm-completion-reopen` 绝对定位右上角 `top:20px; right:clamp(16px,2.4vw,28px)`、z-index 18（低于结果层 19/review 20/error 30），胶囊 46px 高、13px 圆角、深色玻璃渐变/accent 46% 边框/顶部高光/多层阴影/`backdrop-filter:blur(16px) saturate(1.25)`，内含 32px 圆角方形 sigil 徽记、13px/650 标签与 23px 圆角箭头底座；hover 提亮边框与光晕，focus-visible accent 2px 外轮廓，active 微下移；入场 `tm-completion-reopen-in` 360ms 淡入/轻微上浮/去模糊，仅出现时播一次；≤640px top/right 12px、42px 高、紧凑徽记与 12.5px 字；`.tm-reduced` 下静态终态且箭头无位移动画。
- 令牌：`MOTION.completionEnterMs = 480`、`completionExitMs = 220`、`completionCopyFlashMs = 1800`、`completionSweepMs = 5200`；`tokens.css` 对应 `--tm-completion-enter-ms:480ms`、`--tm-completion-exit-ms:220ms`、`--tm-completion-copy-flash-ms:1800ms`、`--tm-completion-sweep-ms:5200ms`。原 `panel*`/`backdropMs` 等令牌与行为不变。
- 测试与文档：`tests/unit/completion.test.ts` 9 条：原 7 条覆盖仅最终 settled visible 正文（忽略 reasoning/tool/image）、多 text 块拼接与空白保留、忽略历史轮与 earlier interim step、steering 开新轮、running/interrupted/新 user 无结果、最终步骤仅 reasoning/tool/空白返回 undefined、hidden/missing/malformed 忽略；新增 2 条覆盖未 dismiss→open、同一 live id 被 dismiss→仅 reopenable、旧 dismissed id 不影响新结果打开，以及 active/review/error、无 live、current 与 live 不一致时均不显示入口。`scripts/e2e.mjs` 额外断言 client bundle 含 `data-tm-completion`、`data-tm-completion-body`、`completion.announce`、`data-tm-completion-reopen`、`completion.reopen`，documentation check 要求 DETAIL 含「完成结果」与「CompletionPanel」，真实 GUI checklist 覆盖完成窗、收起后的「查看结果」入口手动重开、不自动复弹与刷新不重播。说明见 README 特性/动效/已知限制、`docs/DETAIL.md` §3.7、`docs/compatibility.md` §6。

---

## 6. 配置项（Host `Config`，`src/host/index.ts` + `src/shared/config.ts`）

**两条通道**：① **外观组 `appearance` 是 Host 声明的 volatile 配置**（`z.object({...}).volatile()`，`z.any().default()` 叶子；`normalizeConfig` 的 `unwrapVolatile` 负责读 `.get()`），由 DSH 设置服务实时投影给客户端。插件通过 `ctx.inject(['settings'], child => child.effect(() => child.settings.configure({ auto:false }, ctx.fiber)))` 声明自带配置页（DSH 0.3.0-rc.4 实测：不声明策略时 `settings.describe()` 不返回该 namespace / 插件页不出现「配置」按钮）。Client 在 `src/client/index.tsx` 注册 `plugins.row.config` slot（key `dsh-the-matrix#dsh-the-matrix`），用 `ctx.configForms.get('dsh-the-matrix')` 的 `ConfigForm`（`getSnapshot/subscribe/mutate(ops, revision)`）读写；`useLiveConfig` 以 `useSyncExternalStore` 把 `snapshot.value.appearance` 合并到投影里的基础配置上。保存走 `form.mutate([{op:'set', path:['appearance', ...], value}], snapshot.revision)` → Host 校验完整 Config、只写 volatile 路径、经 `configEditor.edit` 持久化到 profile `cordis.patch.yml` 的该行 `config.appearance`，并通过 Loader 的 volatile-only 热更新提交进运行中的 `Volatile` 引用（**不重载插件、不重挂 fiber、不重置雨幕账本**）；DSH 的 `settings/document-updated` 事件触发客户端表单镜像刷新 → `useLiveConfig` → `RainDriver.setConfig`。② 其余组（`motion` / `quality` / `review` / `error`）仍是普通配置：写在 `cordis.patch.yml` 的 `insert[].config`（或宿主配置编辑器）里，修改后由 DSH 重载插件生效，且随 `thematrix` 投影初始状态（及 `configForms` 里的未编辑字段）下发给 Client。

**实时更新链路（外观）**：`RainDriver.setConfig(config)`：画质档未变时不重建 `QualityGovernor`；`configureEngine()` 把 `glyphScale` 与 `tuneLaserGrid(config.appearance.grid)` 交给 `RainEngine.configure({densityScale,speedScale,glyphScale,tier,glowOn,laser})`；`controller.setPalettes(palettesFromColors(config.appearance.colors), now)`（若四个主色全为默认，`palettesFromColors` 直接返回内置 `PALETTES` 同一引用，零行为变化）；颜色/调色板变更以 `PALETTE_SWITCH_MS=220` 的 OKLab 渐变过渡到新调色板（`setPalettes` 递增 revision），正常模式下一帧内由 `tick()` 的 `engine.setAppearance/syncRootTheme` 应用；减少动态时 `paintStatic()` 立刻 `finish + renderStill + syncRootTheme` 写新 CSS 变量。`glyphScale` 变化会清空字形图集并重新按新格子尺寸布局雨滴（`RainEngine.resize(this.width,this.height)`）；`laser` 变化只改网格投影与描边参数，不触碰雨滴。

| 键 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `appearance.speedScale` | 0.5–1.5 | 1.0 | 雨速倍率；越界限幅、非数字回退 |
| `appearance.densityScale` | 0.4–1.0 | 1.0 | 雨幕密度倍率 |
| `appearance.glyphScale` | 0.5–2.0 | 1.0 | 字形与雨滴格子尺寸倍率（乘在 `cellW/cellH/fontSize` 上；窄屏基础值同样被乘） |
| `appearance.glow` | `auto` / `on` / `off` | `auto` | 亮头泛光；low 档与 reduced 强制关 |
| `appearance.colors.idle` / `.active` / `.review` / `.error` | `#RRGGBB` | `#10B981` / `#1E90FF` / `#EAB308` / `#E0243D` | 四态主色（= 内置各态 `rainMid`）；默认值全部命中内置调色板，改为其他颜色后用 `recolorPalette` 在 OKLab 中派生该态整套调色板；仅改外观，不改状态判定/优先级；思考紫/工具橙固定 |
| `appearance.grid.waveAmplitude` | 0–3 | 1.0 | 激光网格波动强度倍率（`tuneLaserGrid`：乘 `waveXAmp`/`waveYAmp`/`crossAmp`/`lens`；0 = 平直） |
| `appearance.grid.waveSpeed` | 0–3 | 1.0 | 网格流动速度倍率（乘 `waveXSpeed`/`waveYSpeed`/`crossSpeed`；0 = 静止） |
| `appearance.grid.spacingScale` | 0.5–2.0 | 1.0 | 网格间距倍率（乘 `spacing`；>1 更稀疏） |
| `motion.reducedMotion` | `system` / `on` / `off` | `system` | 减少动态 |
| `motion.pauseWhenHidden` | boolean | `true` | 页面不可见时暂停雨幕循环 |
| `motion.fpsCap` | `30` / `60` | `60` | 帧率上限（其他值回退 60） |
| `quality` | `auto` / `high` / `medium` / `low` | `auto` | 画质档；auto 会按帧时自动降档且不回升 |
| `review.presentation` | `floating` / `modal` | `floating` | 审核面板是否带模态背幕 |
| `error.detailsExpanded` | boolean | `false` | 错误卡片技术详情默认展开 |

外观可自定义，但以下红线不可配置：四色语义的**优先级与状态含义**（空闲/已完成绿、对话或思考中蓝、待审核黄、报错红；error > review > active > idle；配色只改变观感，默认四色仍是绿/蓝/黄/红）、审核/错误判定来源、审核动作语义（只读+前往处理）、终态错误的显示义务、禁止自动批准/拒绝、禁止把可见输出从雨幕文本中剔除（雨幕只使用模型自产的可见回答、思考文本与工具调用名称/原始参数，按三流着色，不替换为装饰字形）。新增配置只能通过 Host Config schema 声明（客户端不得直接写 profile 文件）；配置页数值/颜色校验在 `appearanceDraft.ts`（纯 TS、可单测），i18n 键 `config.*` 在 zh-CN/en-US 两表必须一致；`MatrixConfigPage` 的 summary 视图只在插件详情行内显示一行 `config.summary`。

---

## 7. 已验证的 DeepSeek Harness API 事实（0.3.0-rc.3；0.3.0-rc.4 补充见下）

这些是实测/读源码核对过的契约，升级 DSH 后需重新验证并更新本表与 `docs/compatibility.md`：

- `conversation.view` slot：`ctx.slots.inject('conversation.view', () => ctx.slots.register({ name:'conversation.view', id, order, label }, Component))`；`label` 可为 `() => string`。注入的 standardProps 含 `useChat, useConversation, useSession, useProjection, sessionId, useMediaQuery, useTheme, ...`；`useChat(selector)` 可选 `s.order` / `s.nodes.get(key)` / `s.nodes.values()`；`useSession(selector)` 有 `running, openError, ...`；`useProjection(key)` 未注册时返回 `undefined`。已占用 view id：`chat / trajectory / stats`。
- Chat 节点形状（Client `useChat` 已派生好）：`assistant-step {status:'running'|'settled'|'interrupted', turn, step, blocks:[{kind:'text',text}|{kind:'reasoning',text}|{kind:'tool-call',…}|…]}`；`user|steering {content:[{type:'text',text}|{type:'image',…}]}`；`model-retry {inFlight, attempts, current, failed}`；`turn-error {seq,time,turn,step,message,code?}`；`tool-call {root}`；其余过程节点（`context` 等）忽略。节点有 `visibility: 'visible'|'hidden'`。
- Host 会话投影：`ctx.sessionProjections.register({ key, stateVersion, stateSchema:{parse}, init(){}, apply(state,event), wire:{ viewSchema:{parse}, view(state) } })` 返回 `Promise<handle>`、`handle.dispose()`；`apply` 纯同步、同引用即不发布；`wire.view` 同引用抑制发布。插件 `inject: ['sessionProjections']`，在 `ctx.effect` 内注册并在清理时 dispose。
- `userQuestions` 投影 wire 形状 `{ active: PendingUserQuestion[], settled }`；`PendingUserQuestion { callId, questions: AskUserQuestionItem[], state:'open'|'continued' }`；`AskUserQuestionItem { id, question, detail?, header?, options?: {label, description?}[], multiSelect? }`。
- 审批审计事件：`approval/asked {id, toolName, callId?, reason?}` 在询问开始时 append；`approval/decided {id, outcome:'allowed-once'|'rejected'|'cancelled'|'unavailable'}` 在结果确定后 append。内置 `approvalState` 投影只有 `{policy, turnOpen}`，因此必须自建 `thematrix` 投影折叠 pending。
- `turn/end {turn, reason}`；`reason.kind === 'error'` → `reason.error {message, code?}`；`completed/blocked/max-tokens/forked` 不是错误。
- 布局：`[data-conversation-scroll]` 是 `.scrollBody`（flex column、默认 `overflow-y:auto`）；其内为 `conversation.session` 的 `.viewArea` 与 `.composerSeat`（`flex:none`、active 阶段 sticky bottom）。视图内任一元素带 `data-conversation-composer-overlay` 时：`.scrollBody` 变裁切盒、`.viewArea` 变 `flex:1 1 0;min-height:0;overflow:hidden`、`.composerSeat` 绝对定位底部；`--dsh-conversation-viewport-height` / `--dsh-composer-height` 写在 scrollBody 上。轨迹等自带滚动的视图使用该机制。
- 标签条：`div[data-conversation-tabs][role=tablist] > button[role="tab"][aria-selected]`；宿主固定 `chat` 为第一个标签；没有公开的可编程切换视图 API（`openView('chat', focus)` 对 chat 无效）。
- 插件包形态：`package.json` `type: module`、`main: ./lib/index.js`、`exports { ".":"./lib/index.js", "./client":"./lib/client.js", "./locale/*.json":"./locale/*.json", "./icon":"./icon.svg", "./package.json":"./package.json" }`、`dsh.bundle.patch: "./cordis.patch.yml"`、`dsh.client: { platform:'web', immediately:true, inject:['@deepseek-ai/dsh-client-ui-conversation'] }`、`engines.dsh: ^0.3.0-rc.3`。
- 客户端 bundle 格式：`window.__ModuleLoader__.load({ id:'dsh-the-matrix', factory(require){ const React=require('react'); const {jsx,jsxs}=require('react/jsx-runtime'); …; return module.exports; } })`；`react` / `react/jsx-runtime` 为 external，其余打包；CSS 作为字符串 `import css from './x.css'`（esbuild `--loader:.css=text`）后注入 `<style data-dsh-the-matrix>` 到 `document.documentElement`，清理时移除；不得写 `document.body`。
- 安装：`plugin_manager action:"install_bundle" target:"<绝对包目录>"`；重载：`set_plugin target:"include:dsh-the-matrix" enabled:false/true`。`@deepseek-ai/schemastery` 为默认导出 `import z from '@deepseek-ai/schemastery'`；本插件所有字段用 `z.any().default(...)` 让 `normalizeConfig` 做类型回退与限幅（`S({})` 会补默认；`z.any()` 不校验类型）。
- Host 裸静态 `import ... from '@deepseek-ai/...'` 由 DSH loader 解析（本插件无此需要，schemastery 已打包）；动态 `await import()` 由 Node 原生解析，找不到宿主包。
- **DSH 0.3.0-rc.4 补充（2026-12-18 实测，插件配置 GUI）**：① 插件自带配置页用 `plugins.row.config`（`@deepseek-ai/dsh-client-ui-plugin-manager` 声明的 root/keyed slot），key 为 `<npm 包名>#<bundle patch 行 id>` = `dsh-the-matrix#dsh-the-matrix`；页面插槽 props `{ view:'summary'|'page', form? }`，`form` 只在设置命名空间 `ns === rowId`（`dsh-the-matrix`，不是 `include:dsh-the-matrix`）存在时由插件页提供 `{ state: ConfigFormSnapshot, mutate }`。② 设置命名空间由 Host `dsh-settings` 的 `SettingsForms.describe()` 产出：只收录带 `.volatile()` 字段且 fiber ACTIVE 的 profile 条目；Host 需在 `apply` 里 `ctx.inject(['settings'], child => child.effect(() => child.settings.configure({ auto:false }, ctx.fiber)))` 声明自带页面（`auto:false` 关闭自动生成表单），否则插件详情页不出现「配置」按钮、`configForms` 镜像也无该 namespace。③ `SettingsForms.mutate` 只接受 volatile 路径（否则报 `Config field "…" is not volatile`），先按完整 Config schema 校验，再经 `configEditor.edit` 写入 profile `cordis.patch.yml`（只写被改字段）；仅 volatile 字段变化的更新由 Loader `_commitVolatile` 原位提交进运行中的 `Volatile<T>` 引用（`config.appearance.get()`）并 emit `loader/volatile-update`，不重挂 fiber；普通字段变化触发插件重载。④ 若要在一个对象上让整组字段可编辑，`.volatile()` 标在该对象上（`z.object({...}).volatile()` → `config.appearance` 是 `Volatile` 引用，`.get()` 得冻结快照）；volatile 节点下不能再嵌套 `.volatile()`（`validateVolatileSchema` 抛错），Host 侧 `normalizeConfig` 的 `unwrapVolatile` 兼容普通对象与 `Volatile` 引用。⑤ 浏览器端 `ConfigForm<Record<string,unknown>>`：`getSnapshot()` / `subscribe(listener)` / `mutate(ops, expectedRevision?) => Promise<boolean>`（true=Host 接受，false=拒绝，传输失败 reject）/ `set` / `unset`；`ConfigFormSnapshot { status:'loading'|'ready'|'unavailable', value, base, user, revision, writable }`；ops 为 `{op:'set', path:['appearance',...], value}` 或 `{op:'unset', path}`；`ctx.configForms.whileServed([ns], register)` 在命名空间出现后注册 slot、消失时清理；也可用 `ctx.remote.settings.mutate(ns, ops, revision)` 直接调用。⑥ 客户端 `settings/document-updated` 事件由 `dsh-client-ui-settings` 镜像监听并刷新，插件页与所有订阅 `ConfigForm` 的组件随之重渲染。⑦ 插件重载仍用 `plugin_manager set_plugin target:"include:dsh-the-matrix" enabled:false/true`；`install_bundle` 对已安装的链接目录会返回 `already-installed`，不是失败。

---

## 8. 测试、验证与完成定义

- `pnpm run check` 必须全绿：build → tsc → lint → 单元测试（当前 117 条，含 completion 新增 deriveCompletionVisibility 边界 2 条，覆盖 selectors / state / config / motion / palette / protocol / quality / host-bridges / VisualStateController / TextRainBuffer / rain-engine-oneshot / laser-grid / activity / rain-streams / appearance-config / i18n-locale / completion）。
- `scripts/e2e.mjs` 做产物烟测（bundle 头尾、Host 导出与 `Config({})` 默认值、`appearance` 为 `Volatile` 引用且 `.get()` 后校验默认 speedScale/densityScale/glyphScale/colors/grid/glow 并断言 `contentGlyphRatio` 已不可配、locale、manifest、文档与资源、无 `.probe/`；客户端 bundle 含 `tm-config`、`plugins.row.config`、`dsh-the-matrix#dsh-the-matrix` 标记），并打印真实 GUI 手工验收清单；它不启动浏览器也不 mock DSH。
- **2026-12-18 晚 插件配置 GUI（外观实时可调）**：`src/host/index.ts` 的 `appearance` 改为 `z.object({...}).volatile()`（新增 `glyphScale`、`colors.idle/active/review/error`、`grid.waveAmplitude/waveSpeed/spacingScale`，叶子仍 `z.any().default()`，`normalizeConfig` 用 `unwrapVolatile` 读 `.get()`）；`apply` 经 `ctx.inject(['settings'], …settings.configure({auto:false}, ctx.fiber))` 声明自带配置页。新增 `src/client/config/appearanceDraft.ts`（草稿/校验/ops 纯逻辑）、`src/client/config/configForm.ts`（ConfigForm 契约与 `mergeLiveConfig`）、`src/client/hooks/useLiveConfig.ts`（`useSyncExternalStore` 合并实时 appearance）、`src/client/components/MatrixConfigPage.tsx`（三组表单：雨幕/状态配色/背景激光网格；保存并应用/放弃修改/恢复默认值；校验错误与只读/加载/不可用状态）、`src/client/styles/config.css`；`src/client/index.tsx` 注册 `plugins.row.config`（key `dsh-the-matrix#dsh-the-matrix`）并订阅 `configForms.get('dsh-the-matrix')`；`src/client/MatrixView.tsx` 通过 `useLiveConfig` 把实时 appearance 传给 `RainDriver.setConfig`。引擎侧：`palette.ts` 加 `recolorPalette`/`palettesFromColors`；`VisualStateController` 加 `PALETTE_SWITCH_MS=220`、`setPalettes(next, now)` 与构造参数 `palettes`；`LaserGrid` 加 `LaserGridParams`/`LaserGridTuning`/`tuneLaserGrid` 与 `project`/`laserGridFrame`/`drawLaserGrid` 的 `params`（默认 `LASER_GRID`）；`RainEngine` 的 `EngineSettings` 加 `glyphScale`/`laser`，`configure` 处理字形缩放并 `resize` 重排，`draw`/`renderStill` 传 `params`；`RainDriver.setConfig` 仅在 `quality` 改变时重建 `QualityGovernor`，颜色走 `controller.setPalettes`，减少动态走 `paintStatic()`，`syncRootTheme` 用 `snap.theme.to`。i18n 两表新增 `config.*` 键。新增 `tests/unit/appearance-config.test.ts`（11 条：调色板派生、`setPalettes` 过渡、`tuneLaserGrid` 倍率/限幅/零振幅、`laserGridFrame` 参数敏感性、草稿往返/ops/校验/合并实时配置等）；config 测试扩展到 6 条。build（`lib/client.js` 212.1 KB、`lib/index.js` 43.4 KB）/tsc/lint（60 文件）/101 单测/e2e 7 项全绿。**真实 GUI 验收（DSH 0.3.0-rc.4 桌面窗口，en-US，1077×808）**：插件页 → The Matrix 行出现「配置」按钮 → 配置页显示 Rain（speed/density/glyph size/glow）、Stage colours（四色）、Background laser grid（wave amplitude/wave speed/grid spacing）及 Save & apply / Discard changes / Restore defaults；改 glyphScale 1→1.5、idle 色 `#10B981`→`#FF6BD6`、waveAmplitude 1→2.5、waveSpeed 1→2、spacingScale 1→1.4 → Save & apply → 状态 "Saved and applied live."，profile `cordis.patch.yml` 只写入这些字段（保留原有 `motion.reducedMotion: off`）；不重载插件，空闲会话的 The Matrix 舞台立即变为深洋红背景 + 粉色雨滴/网格（思考紫、工具橙保持不变），字形约 1.5 倍、网格更稀疏且波动更明显；进行中会话的蓝色舞台不受只改 idle 色影响。随后 Restore defaults → 各字段回到 `1 / #10B981 / 1 / 1 / 1` → Save & apply → 空闲会话恢复原始深绿舞台与默认字形/网格。profile 现保留显式默认值 `appearance.glyphScale:1`、`colors.idle:'#10B981'`、`grid.{waveAmplitude:1,waveSpeed:1,spacingScale:1}`（无害）。
- 2026-12-17 雨滴内容改造：雨幕全部字形（主层/远景/脉冲/静态帧）改为只取 LLM 返回文本，删除基础装饰字形图集与 `appearance.contentGlyphRatio`；无 LLM 返回时画布空白；新增 `tests/unit/text-rain-buffer.test.ts`（8 条）与 config 的旧键忽略测试，合计 51 条；build/tsc/lint/单测/e2e 全绿。
- 2026-12-17 视图简化：应要求去掉前面的对话正文，`MatrixView` 不再渲染 `TranscriptLane`、`StatusHud`、空态占位及错误/重试行；正常态只剩全幅雨幕背景与宿主底部输入框（`data-conversation-composer-overlay` 保留），`.tm-scrim` 去掉径向压暗只留 `::after` 色罩；审核面板、错误卡片与雨滴文本逻辑不变。build/tsc/lint（46 文件）/51 单测/e2e 7 项全绿，`lib/client.js` 141.8→129.0 KB；重载后真实 GUI 两帧截图确认只剩雨幕与输入框、字形仍是 LLM 返回文本；`docs/screenshots/normal.png` 已更新。
- 真实 GUI 验收（`verification.md`）：已完成实机检查（2026-12-17，DSH 0.3.0-rc.3）——插件出现在 `The Matrix` 标签页；**视图简化后重载复验（两帧间隔约 1.5s）**：The Matrix 视图只剩全幅蓝色雨幕（字形为当前会话 LLM 回复里的中文词句、代码标识符与数字，无片假名装饰字形，列在移动，拖尾/亮头/深蓝配色/网格保持）+ 宿主底部输入框，前面的对话正文、空态占位、常驻 HUD 均不渲染，雨幕不被径向压暗，composer 正常浮在底部；`docs/screenshots/normal.png` 已更新为简化后截图（左上角宿主标签悬停预览缩略图属宿主行为）。历史记录：简化前曾验证正文阅读带、HUD 固定左上、内部滚动与自动滚底。**待实机触发的状态**：黄色待审核面板与红色错误卡片需要宿主真实产生待决交互/终态失败才能出现（未在本次会话中自然产生）；其逻辑与样式由单元测试（模式优先级、审核合并、错误终态判定、状态机过渡/重定向/减少动态 finish）及静态样式审查覆盖；「无 LLM 返回时空白」未在真实 GUI 单独触发，由引擎空缓冲提前返回的代码路径与 `TextRainBuffer` 单测覆盖。
- **一次性雨滴实机复验（2026-12-17 23:5x，最新 bundle 约 132.1 KB，DSH 0.3.0-rc.3 桌面窗口）**：① 主会话雨落尽后 The Matrix 画布为空；点「对话」再点 The Matrix 仍为空（账本剩余为空，不重播）。② 打开侧栏会话 `问候` 的 The Matrix 标签（该页首次见它，无账本）：LLM 回复「你好！有什么需要我帮忙的吗？」以单列雨滴整体下落——1.8s 帧列在画面中部、4.3s 帧整句自「你」到「？」横跨一整列可见，之后约 10s 画布完全空白；切到主会话为空白，再切回 `问候` 仍为空白（已落完不重播）。③ 打开 winutil 工作区一个历史较长的会话并点 The Matrix：首次进入为满屏蓝色雨幕，字形取自该会话 LLM 中文回复/代码标识符；雨落中途点「对话」再点 The Matrix，雨幕从剩余未落字符继续下落而非整屏重播（账本续落）。验证中途桌面出现外部输入（宿主把视图切回「对话」并切换了会话），之后未再对窗口发输入。
- 2026-12-17 一次性雨滴改造：`TextRainBuffer.take()` 改为一次性 FIFO（取走即移除、不回绕）并新增 `pending()`；`RainEngine` 新增 `hasContent()`（`draw()` 据此在无在落字符时清屏返回）、`remainingText()`，`step()` 为空雨滴补载 `take(trail)` 并重置到屏幕上方，`renderStill()` 在待落队列为空时用正在下落的字符构成确定性静态帧；`RainDriver` 新增 `remainingText()`；`MatrixView` 新增模块级 `rainLedgers`（LRU，最多 8 个会话），卸载保存 `remaining` + 已见文本、重挂恢复并只续落未落完字符。新增 `tests/unit/rain-engine-oneshot.test.ts`（headless 模拟 4000 步验证「字符多重集不增、长度单调不增、最终为空、新文本再落一次」），`tests/unit/text-rain-buffer.test.ts` 扩到 10 条，合计 54 条；build/tsc/lint（47 文件）/单测/e2e 7 项全绿，`lib/client.js` 129.0→132.1 KB。
- 2026-12-18 背景「^」光波：新增 `src/client/engine/ChevronWave.ts`（`CHEVRON` 常量、`chevronGeometry`、`ChevronWave`、`staticChevron`）与 `tests/unit/chevron-wave.test.ts`（7 条：15 个视口几何自洽、缩放规则、完整周期渐入→上升→触顶反弹脉冲→下降单调淡出→静息→再生且每帧透明度步进 <0.03、阶段边界、大 dt 与细步一致、非正/NaN 忽略、中途 resize 保持相位与进度并适配小屏、静态帧无 NaN）；`RainEngine` 集成（import `mixColor`/`staticChevron` 等、字段 `wave`、`resize()` 调 `wave.resize`、`step()` 调 `wave.advance`、`draw()` 无雨但有光波帧时仍绘制、新增 `drawChevron`、`renderStill()` 先画静态光波、`dispose()` 调 `wave.reset()`）；`RainDriver` 无需改动。build/tsc/lint（49 文件）/61 单测/e2e 7 项全绿；`lib/client.js` 132.1→141.3 KB（`lib/index.js` 40.1 KB）。
- 2026-12-18 背景改版（Phigros 风格激光网格 + 「^」光标，依用户澄清；光标已于同日稍晚移除）：新增 `src/client/engine/LaserGrid.ts`（`LASER_GRID`、`laserGridFrame`、`drawLaserGrid`）与 `tests/unit/laser-grid.test.ts`（7 条：10 种视口×4 时刻全覆盖、每线 45 点有限且片层有界、竖屏 390×844 两族线与热点、确定性与 16ms 步进位移 <20px、热点数量/边界/半径/亮度、非法输入回退、drawLaserGrid 对 glow 开关的描边次数与 save/restore 平衡）；`RainEngine.draw()` 改为 `lighter` 下依次 `drawLaserGrid` → `drawChevron` → `drawWorld` 并移除“无雨且无光标即早退”；`renderStill()` 固定时刻静态网格 + 静态光标 + 静态雨字；`ChevronWave.ts` / `RainDriver.ts` 未改动，无新增配置项。build/tsc/lint（55 文件）/83 单测/e2e 7 项全绿；`lib/client.js` 166.3 KB（170287 字节）、`lib/index.js` 40.1 KB。
- Phigros 风格激光网格实机复验（2026-12-18 00:4x–01:0x，最终 bundle 166.3 KB，1920×1048 桌面窗口；该轮含已移除的光标）：重载后在 The Matrix 视图连续截图（10 帧 + 6 帧 + 4 帧）：深蓝黑背景上铺满两族青白色发光曲线交织的弯曲菱形网格，线条带蓝色柔光晕、交点有明暗不一的光斑，各帧片层持续流动（线条弯向与疏密变化），无露边或异常闪烁；可见发光「^」光标位于网格之上，低位淡入 → 上升至中部偏上 → 高位全亮 → 下移变暗 → 完全消失（静息）→ 再次从下方淡入，循环无硬切；雨滴文字仍以加法混合叠在网格之上可辨。期间窗口有外部交互（右侧打开 DETAIL.md 预览、切回对话视图数帧），未介入；部分帧含宿主标签悬停预览缩略图（宿主行为）。`docs/screenshots/normal.png` 已更新为含网格与光标的最新实机帧（1104743 字节）。窄屏/超宽屏几何仅由 `laser-grid` 单测覆盖，未在真机窄屏设备视觉验证。
- 背景「^」光波实机复验（历史，2026-12-18 00:1x–00:2x，当时 bundle 约 141.3 KB，1920×1048 桌面窗口；后已被上面的网格背景改版取代视觉效果）：重载后点击 The Matrix 标签，首帧即见深蓝雨幕上叠加居中左右对称的发光青白色「^」（顶点在上、双臂下垂、青白核心 + 蓝色柔光晕），雨滴文字同时下落、宿主 composer 在底部、无水平溢出。对同一视图连续取 15 帧（约 93s，间隔 ~0.9s + 截图耗时）：多帧光波处于屏幕不同高度且全亮、其中一帧顶点紧贴视图区上边缘（触顶反弹附近，略宽略亮）、其后多帧位置下移并逐渐变暗至接近消失、有一帧完全不可见（静息或透明端点）、之后再次出现——完整循环无跳变。期间宿主弹出真实审批交互，意外捕捉到橙色待审核态一帧：整场橙底、橙色雨、光波同步变暖橙并保持清晰（该状态仅作视觉取证；审核面板逻辑仍由单测与评审覆盖）。部分帧含宿主标签悬停预览缩略图（宿主行为）；期间外部输入曾把窗口切回宿主「对话」视图数帧后回到 The Matrix，未再发送输入。窄屏/矮横屏几何由 `chevron-wave` 单测覆盖，未在真机窄屏设备上视觉验证；真实 `prefers-reduced-motion` 静态帧未实机触发，由单测 `staticChevron`/`renderStill` 代码路径覆盖。
- 2026-12-18 晚 移除「^」光标并收缓网格起伏（依用户要求）：删除 `src/client/engine/ChevronWave.ts` 与 `tests/unit/chevron-wave.test.ts`；`RainEngine` 移除 `wave` 字段、`advance`、`resize` 同步、`drawChevron`、静态帧光标与 `dispose` 复位；`LaserGrid` 振幅常量下调约 40%（`waveXAmp .3→.18`、`waveYAmp .24→.14`、`crossAmp .16→.09`、`lens .2→.13`），波长/角速度不变；`tests/unit/laser-grid.test.ts` 新增 `ambient wobble stays gentle while the lattice still flows`，共 8 条。build/tsc/lint（53 文件）/77 单测/e2e 7 项全绿；`lib/client.js` 166.3→157.3 KB（161054 字节）。实机（1920×1048，重载后）连续截 f0–f4（约 46s，覆盖多个旧光标周期）与 g0/g1（相隔约 3–4s）：画布上只有柔和弯曲的蓝色激光网格 + LLM 文字雨滴，**整段采样中无任何「^」箭头/光标**；各帧间线条位置与弯向不同，网格继续平缓流动；`docs/screenshots/normal.png` 更新为 g0 实机帧（1076861 字节，无箭头）。
- 2026-12-18 晚 四色语义改造（依用户要求）：`MatrixMode` 改为 `'idle' | 'active' | 'review' | 'error'`；`deriveMode` 增加 `isActive`（`activity.kind !== 'idle'`），优先级 error > review > active > idle；`palette.ts` 四套调色板 `IDLE_PALETTE`（绿）、`ACTIVE_PALETTE`（原正常蓝）、`REVIEW_PALETTE`（黄，原橙改黄）、`ERROR_PALETTE`（红）；`motion.ts` 的 `THEME_MS`/`RAIN_MS` 改为四模式 16 键、`MODE_RAIN` 四模式、删除 `targetDensity`/`targetSpeedMul`；`VisualStateController`/`RainDriver` 删除 `setStreaming`，`MatrixView`/`useMatrixModel` 用 activity 派生模式，活动胶囊/氛围仅在 idle/active 且有 presentation 时渲染；`StatusHud`（保留组件）与 i18n `hud.*` 改四模式、`tokens.css` 首帧默认色板改绿色、`matrix.css` 仅改注释；tests 的 state/palette/motion/visual-state-controller 更新或新增语义断言，共 80 条单测。build/tsc/lint（53 文件）/80 单测/e2e 7 项全绿；`lib/client.js` 157.3→156.6 KB（161054→160409 字节）。真实 GUI（1920×1048，重载后）：空闲会话「工具与思考状态反馈」的 The Matrix 视图整场为深绿舞台 + 绿色发光激光网格 + 绿色 LLM 文字雨滴、无活动胶囊；仍在执行工具的主会话为深蓝舞台 + 蓝色网格 + 蓝色文字雨滴，顶部显示插件自身的活动胶囊（`Running tool · cua +1`，en-US 文案：`activity.toolRunningNamed` + `activity.more`）；Pillow HSV 统计（x 600–1800、y 300–820、步长 3）idle-green：green 3878 / blue 0，active-blue：blue 3792 / green 0，两帧亮白像素均为 0。`docs/screenshots/normal.png` 更新为绿色空闲实机帧（1007699 字节），新增 `docs/screenshots/active.png`（蓝色进行中实机帧，905729 字节，左上含宿主标签悬停预览缩略图）。黄色待审核与红色报错本次未在真实 GUI 触发，由 palette/motion/visual-state-controller/state 单测覆盖。
- UI/UX 评审子代理（只读，2026-12-17，阅读带/HUD 尚在渲染时期）结论：正常态截图达到可交付视觉质量；0 个 P0、6 个 P1、5 个 P2。以下问题已修复并重建（build/tsc/lint/42 tests 全绿，真实 GUI 重载复验正常态）：窄屏错误+审核重叠、审核面板 `vh` 高度在矮窗口裁切主按钮、错误卡 196px 上限、报错态 HUD 被卡片半遮、模态审核焦点管理、发言者标签 `aria-hidden`、HUD 省略、会话切换不复位滚动、错误卡退场与面板避让瞬跳、技术详情 JSON 折行。未采纳（记录为差距）：Markdown 富文本渲染。视图简化后这些修复仍保留在组件/样式中，但阅读带/HUD 不再渲染，当前正常态无插件文本/控件；审核面板焦点管理、错误卡让位等按需浮层逻辑继续生效。评审中"报错+待审核并存"等结论为源码推断，待真实宿主事件触发后复验。
- 每次改动后的最低验证：`node scripts/build.mjs` + `tsc --noEmit` + `node scripts/lint.mjs` + `node --test --test-isolation=none --experimental-strip-types "tests/**/*.test.ts"`；触及客户端/样式后重载插件并实机截图复验。
- 2026-12-18 活动阶段反馈（Plan A）：新增 `src/shared/activity.ts`（`deriveActivity` / `describeActivity`；只读 `phase` / `kind` / `callId` / `name` / `isError` / `subCalls` 与 `blocks[].kind` / `text.length`，不读推理正文、工具参数/输出）、`tests/unit/activity.test.ts`（15 条：idle/fallback、running step 信号与 latest、工具 preparing/running、嵌套 subCalls 去重/循环、匿名调用、结果优先级、retry、隐藏/畸形、describeActivity 与中英文键一致）；`useMatrixModel` 暴露 `activity`；新增 `ActivityStatus.tsx`、`ActivityFx.tsx` 与 14 个 `activity.*` i18n 键；`MatrixView` 在忙碌态显示胶囊 + 氛围（当时以 normal 表示；现为 idle/active）、其余模式隐藏、工具结束/失败 1600ms 短闪；`motion.ts` 加 `toolFlashMs:1600`；`tokens.css` / `matrix.css` 加活动令牌、氛围与胶囊样式、减少动态隐藏氛围。build / tsc / lint（53 文件）/ 76 单测 / e2e 7 项全绿；真机 GUI 因桌面访问审批超时（`APP_ACCESS_TIMED_OUT`）未验证，待授权后复验（胶囊/氛围的视觉与真实宿主阶段事件尚未实机确认）。
- 2026-12-18 晚 三色雨流（依用户要求）：新增 `RAIN_STREAMS` / `RainStream`、`src/shared/rainSources.ts`、`RainTint` / `REASONING_TINT` / `TOOL_TINT` / `streamTint`、`tests/unit/rain-streams.test.ts`（7 条）；`GlyphAtlas.buildContentSheet` 改吃 `RainTint`；`RainEngine` 三套 `TextRainBuffer`（`buffers`）、`Drop/Pulse.stream`、`fillCursor`/`pulseCursor`、`remainingStreams()`；`RainDriver` 三流 `pending` 与 24 字公平排字；`MatrixView` 三流账本（`Record<RainStream,string>` + `stream:nodeKey`）与 `collectRainSources`/`rainTextDelta`。build/tsc/lint（55 文件）/87 单测/e2e 7 项全绿；`lib/client.js` 160409→168297 字节（约 164.4 KB），`lib/index.js` 41075 字节；真实 GUI 三色雨流待桌面授权复验（CUA 超时未驗）。
- **2026-12-18 晚 插件界面中文化（依用户反馈「配置页怎么是英文」）**：根因是旧 `detectLocale()` 依据 `navigator.languages`，而桌面窗口报告 en-US，导致插件全部文案英文。重写 `src/client/i18n/index.ts`：`DEFAULT_LOCALE='zh-CN'` + `detectLocale(storage)` 只读本机已保存偏好（缺失/非法/异常回退 `zh-CN`）+ `createLocaleStore()`（`get/set/subscribe`，写 `localStorage['dsh-the-matrix.locale']`，无效值/重复值忽略，存储异常容错）+ `createLiveTranslator(store)`；`MatrixConfigPage` 新增必填 props `locale`/`onLocaleChange`，标题右侧渲染 `role="group"` 的「中文 | English」切换按钮（`aria-pressed`、`.tm-config-lang-button--active`），加载/不可用/正常三态共享该头部；`config.css` 增加 `.tm-config-head-row`/`.tm-config-lang`/`.tm-config-lang-button`（含 hover、`:focus-visible`、减少动态）；`client/index.tsx` 的 `MatrixBoundView`/`MatrixConfigBoundPage` 用 `useSyncExternalStore` 订阅 `localeStore` 并传 `locale`/`onLocaleChange={localeStore.set}`；`zh-CN.ts`/`en-US.ts` 同步新增 `config.language`、`config.language.zh-CN`、`config.language.en-US`（两表键集合保持一致）；`locale/zh.json`、`locale/en.json` 的 meta.description 同步更新为四色语义+可配置。语言是客户端本机偏好，不写入 Host Config。新增 `tests/unit/i18n-locale.test.ts` 7 条（字典键一致、中文优先检测、store 切换/持久化/去重/取消订阅、存储异常容错、无效运行期值忽略、live translator 跟随切换、占位符插值与缺键回退），合计 108 条单测。build（`lib/client.js` 220,728 字节≈215.6 KB、`lib/index.js` 44,440 字节≈43.4 KB）/ tsc / lint（61 文件）/ 108 单测全绿。**真实 GUI 验收（DSH 0.3.0-rc.4 桌面窗口 1077×808，系统 en-US）**：重载后插件 → The Matrix → 配置，页面默认全部简体中文（标题「The Matrix · 外观配置」、分组「雨幕 / 状态配色 / 背景激光网格」、按钮「保存并应用 / 放弃修改 / 恢复默认值」、状态「当前显示的是已保存的数值」），「中文」按钮为选中态；点 English 后页面立即变为「The Matrix · Appearance / Interface language / Save & apply / Showing the saved values」等英文，再点中文立即切回；配置页最终停留在中文界面。
- **2026-12-19 完成结果回执（依用户要求：在 The Matrix 舞台内部像审核浮层一样，回复完成后弹出高级科技感窗口，只显示最终返回的正文文本）**：新增 `src/shared/completion.ts`（`selectCompletion` 只取最新一轮 settled 可见 assistant-step 的最终 `text` 块原文）、`tests/unit/completion.test.ts` 7 条、`CompletionPanel.tsx`（`role=dialog`、只读原文、复制/收起/遮罩点击/Esc、进入退出保留末次结果）、`MatrixView` 实时完成基线/dismiss/公告逻辑与 8 个 `completion.*` i18n 键、`matrix.css` `.tm-completion*` 深色玻璃/主题 accent 微光/网格/六边形对勾印章/扫光/底部抽屉/减少动态降级、`motion.ts` 与 `tokens.css` 4 个 completion 令牌；仅实时新完成才弹，历史/刷新/切会话不重播，进入 review/error/新一轮自动关闭，不改四色语义或雨流/审核/错误逻辑。验证：build（`lib/client.js` 246,773 字节≈241.0 KB、`lib/index.js` 44,440 字节≈43.4 KB）/ tsc / lint（64 文件）/ 115 单测 / e2e 7 项全绿。另外用 headless Edge 加载实际 tokens/matrix CSS 与同构静态标记做减少动态终态离线预览：1280×900 居中玻璃窗与 500×844 底部抽屉均完整显示、无横向溢出（此预览不包含 React 事件逻辑，不等同于 DSH 实机）。真实 DSH 桌面视觉复验尚未完成：`cua.getApp` 返回 `APP_ACCESS_TIMED_OUT`（未授予访问），不伪造实机截图；需在授权后按 `scripts/e2e.mjs` 完成窗清单复验。
- 完成定义（DoD）：四色语义、转场、配置、降级、无障碍、安全红线与文档全部满足；无 `console.log`、无未清理监听器/rAF；Phase 0 的 `.probe/` 探针目录已删除，不得重新引入仓库。

---

## 9. 后续协作注意事项

- **不要**手写 profile 的 `package.json` / `cordis.patch.yml`，不要往 profile 里 `pnpm add` 本插件；一律走 `plugin_manager`。
- Phase 0 曾用 `.probe/` 解包 DSH 源码核对 API，该目录已删除；如需再次核对宿主源码，请在仓库之外的临时位置解包，不要提交探针产物。
- 改 `package.json` 的 `exports`/`files`/`dsh` 字段后需重新 `install_bundle`；只改 `src/`/`styles/` 只需 build 后 `set_plugin` 重载。
- `client/index.tsx` 的 `id: 'thematrix'` 一旦发布不要更改（它是宿主持久化的视图偏好键）；`label` 从 `view.label` 读取（zh `The Matrix · 雨幕` / en 对应）。
- 新增配置项需同时改：`src/host/index.ts` 的 Config 字段与描述、`src/shared/config.ts` 的 `MatrixConfig`/`DEFAULT_CONFIG`/`normalizeConfig`、`docs/DETAIL.md` 配置表、本文件 §6、单元测试。
- 新增文案需同时改 `zh-CN.ts` 与 `en-US.ts`；新增视觉状态/颜色需走 `palette.ts` 的 `PALETTES` 与 `PALETTE_CSS_VARS`，不要硬编码进组件。
- 修改 `VisualStateController`/`motion.ts` 的时长或令牌时同步 `tokens.css`/`matrix.css` 中对应的 `--tm-*` 变量，并更新本文件 §5.4/§5.6。
- 修改 `scanErrors`/`selectEntries` 的可见性规则后必须跑 `tests/unit/selectors.test.ts`，并确认真实 GUI 中历史回放与错误取代行为未退化。
- 已知可改进项（非阻塞）：`scripts/e2e.mjs` 不含浏览器自动化（本环境 `browser:false`、`systemInput:false`）；「前往处理」与配置页接入依赖宿主 DOM/slot 结构（宿主升级后需复验 `[data-conversation-tabs] button[role="tab"]`、`plugins.row.config` 与 `configForms`）；配置页错误文案依赖 Host 拒绝时返回的英文消息原样显示（`config.failed`）。

---

## 10. 已确认的默认决策

1. 纯雨幕背景 + 宿主输入框（2026-12-17 起；2026-12-18 四色）：空闲或已完成回复时只渲染全幅绿色雨幕背景（雨滴字形取自模型自产的三条彩色雨流——回答、思考、工具调用名/原始参数，无装饰字形，无模型文本则空白）与宿主底部输入框；模型思考/生成/准备或调用工具/重试/处理中时舞台为蓝色并在顶部中央显示活动胶囊与轻量氛围（见 §5.8）；待审核为黄色、报错为红色；不再渲染正文阅读带、空态占位与常驻 HUD。阅读正文/代码由宿主默认「对话」视图负责。审核面板与错误卡片按需浮现在雨幕之上。
2. 首版为独立可选会话视图 `The Matrix`，不改默认 Chat 视图；状态色只覆盖 TheMatrix 舞台。
3. 首版审核来源仅限宿主原生待决交互：审批 `approval/asked` + `userQuestions.active`。
4. 只有宿主判定的终态失败才整场红；可自动重试的请求错误属于蓝色 active 阶段，可恢复工具错误只做局部蓝色提示，都不切红。
5. 审核面板只读 + 「前往处理」；不代提交、不出现假按钮、不记忆"总是允许"。
6. 雨滴内容是模型自产的文本本身：可见回答（舞台语义色）、思考过程（固定紫）、工具调用名称与原始参数（固定橙）三条雨流，不读取工具结果/输出/错误与图片；不再提供"装饰字形/真实字符占比"配置；无模型文本时雨幕空白。
7. 审核面板与错误卡片保留为按需浮层（不改回常驻）；如用户要求连这两类浮层也去掉，再单独处理。
8. 雨滴文本一次性消费（2026-12-17 起）：每个字符从待落队列取走即移除、只下落一次；全部落完后雨幕回到空白，新的模型输出再按所属雨流落新字符；同一页面内切走再切回只续落未落完的字符（模块级内存账本，最多 8 个会话），整页刷新后按历史重新开始。
9. 背景「^」光标（2026-12-18 早先加入；**2026-12-18 晚已依用户要求移除**，`ChevronWave.ts` 与 `chevron-wave.test.ts` 已删除）：曾作为叠加在激光网格之上的向上箭头循环滑动；现背景中不再有该元素。激光网格见决策 11。
10. 活动阶段反馈（2026-12-18 起，Plan A）：活动阶段同时决定蓝/绿舞台（`activity.kind !== 'idle'` → active 蓝，否则 idle 绿），并提供顶部状态胶囊（思考中 / 生成中 / 处理中 / 准备调用工具 / 调用工具（+N 并行）/ 工具完成 / 工具失败 / 重试中）+ 轻量舞台氛围；活动胶囊只读结构字段、不读思考正文与工具参数/输出；思考正文与工具调用名/参数按用户 2026-12-18 晚的新要求进入独立彩色雨流，但不进入胶囊；仅在 idle/active 且无待决审核、无终态报错时显示，待审核/报错时隐藏，模型空闲时无任何活动 DOM；减少动态下氛围隐藏、胶囊保留静态文字；工具失败只做短暂蓝色提示、绝不切红；不新增配置项，不改雨幕引擎与会话账本。
13. 三色雨流（2026-12-18 晚起，依用户要求）：回答/思考/工具调用文本分别着色进入同一雨幕——回答沿用舞台语义色，思考固定紫（`REASONING_TINT`），工具调用固定橙（`TOOL_TINT`）；来源为可见 `assistant-step` 的 `text` 与 `reasoning` 块、可见 `tool-call` 节点（含 `subCalls`）的 `name` 与模型生成的 `argsRaw`（结果节点取 `call.name`/`call.argsRaw`，缺省回退 `name`）；不读工具结果 `content`/`error`、`args` 内部结构、用户消息、图片与隐藏节点；三流各自一次性消费、各自账本与图集、账本最多 8 会话；不新增配置项；活动胶囊仍只读结构字段。
11. Phigros 风格激光网格（2026-12-18 起）：依用户澄清，背景为两族发光曲线交织的透视弯曲霓虹网格（`LaserGrid.ts`，`lighter` 加法混合、随四色语义调色板插值（空闲绿、进行中蓝、待审核黄、报错红）、缓存的交点光斑精灵）；2026-12-18 晚依用户要求**移除「^」光标**并将幅度常量下调约 40%（`waveXAmp .18 / waveYAmp .14 / crossAmp .09 / lens .13`，波长与角速度不变），波动更平缓；网格密度/亮度/节奏为固定设计常量、不新增配置项；无雨、雨滴落完或无文本时仍常驻循环；减少动态时以固定时刻的静态网格呈现；不消费 LLM 文本，也不影响雨滴一次性消费。
12. 四色语义（2026-12-18 晚起，依用户要求）：空闲或回复已完成（模型未在运行、无待决审核、无终态错误）= 绿色（idle）；对话/思考/生成/准备或调用工具/重试/处理中 = 蓝色（active）；出现授权、提问等宿主原生待审核交互 = 黄色（review）；宿主判定的终态报错 = 红色（error）。优先级 error > review > active > idle；颜色在 OKLab 中随转场平滑插值；不新增配置项。

- **2026-12-19 完成结果重开入口（收起后手动查看）**：`src/shared/completion.ts` 新增 `deriveCompletionVisibility({ mode, current, live, dismissedId }) → { open, reopenable }`，把展示规则从组件内联公式提升为可单测纯函数：仅 idle 且当前正文仍是刚刚实时完成的那一条才可展示；未收起时 `open:true`，用户手动收起后仅 `reopenable:true`（不自动复弹）；新一轮、切会话、历史基线、review/error 均隐藏入口。`CompletionPanel.tsx` 新增 `CompletionReopen` 悬浮入口（复用对勾 sigil + 上右箭头，`aria-haspopup="dialog"`），`MatrixView` 用 `CompletionReopen` 在右上角渲染，点击仅清 `dismissedCompletionId` 使同一结果重新打开并重播入场/读屏公告；再次收起入口仍在。`matrix.css` 追加 `.tm-completion-reopen*` 深色玻璃胶囊（z-index 18，右上角，360ms 淡入/去模糊，hover/focus-visible/active，≤640px 42px 紧凑态，reduced 静态）；两表新增第 9 个 completion 键 `completion.reopen`（「查看结果」/「View result」）。`completion.test.ts` 增 2 条 visibility 边界，共 9 条；`scripts/e2e.mjs` 增加 `data-tm-completion-reopen` / `completion.reopen` 产物标记与真实 GUI 清单重开项；README、DETAIL、compatibility 同步。最终验证：build（`lib/client.js` 253,481 字节≈247.5 KB、`lib/index.js` 44,440 字节）/ tsc / lint（64 文件）/ 117 单测 / e2e 7 项全绿；真实 DSH 桌面内的点击重开仍受 CUA `APP_ACCESS_TIMED_OUT` 授权超时限制未实机复验。

# Supervisor · 任务 1 源码摸底 + M0 实现记录

> 环境：DeepSeek Harness Desktop，profile `desktop`，Web GUI `http://127.0.0.1:57651`。
> 已安装包版本以 `@deepseek-ai/dsh-client-ui-sidebar-right` 的 `0.2.2-rc.1` 为参照。
> 本文所有 API 结论来自 `cordis_inspect_query`（Service / Event / Slots / Theme / Config）与随包 README，不是猜测。

---

## 0. 三条铁律的工程落点

| 铁律 | 落点 | M0 现状 |
| --- | --- | --- |
| 空间定力：落位即冻结 | 链接长度（边到边）严格 `10 + 50×steps`；节点半径只做碰撞包裹。一次算完，写入节点后不再改；渲染只做相机投影 | 已实现。假树没有力导向、没有每帧重排 |
| 事实与判断分离 | Host `sessionProjections` 折叠事实；LLM 只做语义评注 | M0 未接事实层；接口已验明，`client.js` 只吃冻结数据 |
| 克制与降级 | 右侧分栏用宿主自己的 right Sidebar / tab 系统；不接管 DOM、不写会话日志 | 已按宿主扩展点接入；不用 `shell.overlay` 兜底 |

---

## 1. 分栏 Slot：**存在**，但不是“给一整块 62:38 画布”

### 1.1 实际结构

```
root
└─ rightbar (single, root)                     ← 右列；被宿主的 right Sidebar 占用
   └─ rightbar.session (single, session)
      ├─ sidebar.right.pane.tab (keyed, session)        ← 插件注册 tab 的“身体”
      ├─ sidebar.right.pane.tab.title (keyed, session)  ← 可选：tab 标题（可实时）
      └─ … guide / document / files / terminal / browser 等内置 tab
```

关键事实：

- `rightbar` 是宿主自己的右列，**不是**留给第三方整块替换的 Slot，`replaceRisk: shadows-shipped-ui`。
- 第三方扩展点是 **tab 类型注册 + keyed slot**，而不是塞一个 div 到 `rightbar` 里。
- 右列的开关由 `ctx.layout.openRightbar(track, fullscreen)` / `ctx.layout.closeRightbar()` 控制；面板宽度由宿主的拖拽分隔条决定（约 280–720px）。**没有“把比例设成 62:38”的 API**，也不应该有：分栏是宿主的几何，插件只占一个 tab。
- `sidebar.right.pane.tab` 的 standard props 含 `sessionId`、`useProjection`、`useTrajectory`、`useChat` 等；tab 身体可以用 `useTabInfo()` 读取 `{ sidebar, panel, tab }`，但 M0 的纯假数据不需要。
- 页面顶部/底部没有额外的“右侧分栏 Slot”；`shell.overlay` 是整框浮层，只作为最终降级，不作为首选。

### 1.2 注册路径（已按此实现）

```js
// 1) 类型：id 是这个实现的身份，kind 是“页面种类”
ctx.sidebarRightTabs.register({
  id: '@local/dsh-supervisor',
  kind: 'supervisor',
  title: () => '监工',
});

// 2) 身体：key 必须等于上面的 id
ctx.slots.register(
  { name: 'sidebar.right.pane.tab', key: '@local/dsh-supervisor' },
  Body,
);

// 3) 打开：会自动展开右列
ctx.sidebarRight.openTab('supervisor');
```

> `ctx.sidebarRightTabs` / `ctx.sidebarRight` 由 sidebar-right 在 `apply` 里通过
> `ctx.reflect.provide(...)` 提供，不是 `@Remote` Service，所以 `Service.listService`
> 目录里看不到它们；这是正常的，公开 README 明确把它们列为扩展面。
> 动态 Client 半体里用 `ctx.get('sidebarRightTabs')` 取，取不到就短暂重试。

### 1.3 对策划书的修正

策划书 4.6 说“默认宽度比 62:38，分隔条可拖拽 280–720px”。**前半句应改为：右列宽度由宿主记录的用户偏好决定，插件不设比例；** 分隔条、收缩、全屏都是宿主行为。插件能做的是：
- 在宽度 < 320px 时进入迷你模式（已在 M0 实现）；
- 不自绘横向分隔条，避免和宿主的分隔条抢交互。

降级结论：**R1“无分栏 Slot”不成立**，不需要右浮层方案；只需保留“宿主没有 sidebar-right 时不做 tab”的软降级。

---

## 2. `sessionProjections`：**存在，且契约正好适合事实层**

### 2.1 注册签名（逐字来自 inspect）

```ts
ctx.sessionProjections.register(definition): Promise<ProjectionHandle<S>>

interface ProjectionDefinition<K, S> {
  key: K
  stateSchema: ZodType<S>
  init(header: SessionHeader, inheritedEventCount: SessionLogOffset): S
  apply(state: S, event: SessionEvent): S      // 纯同步；无关事件必须返回同一引用
  wire?: {
    viewSchema: ZodType<...>
    view(state: S): ...                         // 同一引用 = 不发布
    summary?: boolean
  }
  stateVersion: number
}

interface ProjectionHandle<S> {
  stateOf(session: Session): S
  readerFor(session: Session): () => S
  dispose(): Promise<void>
}
```

配套读取面：

- `snapshot(session, keys?)` → `{ asOfSeq, values }`，同步、一致切面；
- `onChanged(listener)`：每个变化的 client-visible unit 一次；
- `onEventChanged(listener)`：每个提交事件一次，带该事件造成的所有变化；
- `checkpoint(session)` / `restore` / `restoreFloor` / `hydrate`：持久化投影缓存；
- `stateVersion` 变了，旧 checkpoint 会被丢弃并重折；
- `wire.summary` / `SessionProjectionSummaryExcluded<T>` 控制列表摘要是否带这个键。

### 2.2 `wire.view` 到客户端

- Host 侧 `wire.view(state)` 的返回值就是客户端可见值；`viewSchema` 校验后才出网。
- Client 侧 slot 的 standard props 里有 `useProjection`（选择器 hook）；Client 不 fold 事件。
- 另有 `ctx.sessions.refreshProjections(sessionId)` 可主动刷新。
- 现有投影 `turnOutline`、`sessionStats` 已在 summary key 列表中，可直接复用。

### 2.3 对事实层的两个重要修正

1. **`apply` 必须是纯的、同步的、可重放的**。任何“读宿主服务/读文件”的动作都不能放进 `apply`。所以事实层能直接从事件折出来的只有：轮次、工具、用量、模型、消息文本。
2. **文件变更不能只靠 `workspace/changes` 折叠**。该事件确实存在，但它**只带 turn 号**；文件清单在 Host 内存里，由 `ctx.workspaceChanges.summary(sessionId, seq)` 提供，**Session disposal / Host 重启后就没了**。所以：
   - 想“回放零成本”，文件清单要么从持久化的 `tool/call` 参数（write/edit/apply_patch 的路径）重建，要么在 `turn/end` 时读一次 `workspaceChanges.summary()` 并写入插件自己的 sidecar（策划书 6.1 的 `nodes.jsonl` 正好可以存）。
   - 不要承诺“文件列表只靠投影就能跨重启复现”。

`SessionProjectionMap` 可 module augmentation；第三方注册新 key 没问题（Host 侧）。Host-only unit 不写 `wire` 就不会进客户端快照。

---

## 3. LLM：**第三方可调用**，但它是“流式 API”，不是“评注 API”

### 3.1 服务与调用

```ts
ctx.llm  // 硬依赖就 inject: ['llm']

const prepared = await ctx.llm.prepareCall({ provider, model });
for await (const chunk of prepared.stream({
  provider, model,
  system,
  messages,
  maxTokens: 512,
  temperature: 0.2,
  purpose: 'supervisor-annotate',
})) {
  // block-start / text-delta / usage / finish
}
```

- `prepareCall` 把 adapter 代际绑定在一次调用上，适合“评注”这种一次性结构化输出；
- 也可以直接 `ctx.llm.stream(options)`（每次重新解析 adapter）；
- 流总是以唯一的 terminal `finish` 结束：`stop` / `tool-calls` / `max-tokens` / `aborted` / `error`；失败码有 `NO_ADAPTER`、`MISSING_CREDENTIAL`、`AUTH`、`RATE_LIMIT`、`CONTEXT_WINDOW_EXCEEDED`、`QUOTA` 等；
- `ctx.llm.listProviders()`、`listModels(provider)`、`resolveModelInfo(provider, model)` 用来选轻量模型；
- `ctx.agentDefaultModel.currentSelection()` 可以拿用户当前默认模型；
- `purpose` 建议声明（模块增强 `LlmRequestPurposeMap`），但运行期不认识的 purpose 不会被 adapter 拒绝。

### 3.2 关键取舍

- **评注调用走 `ctx.llm` 是“辅助请求”，和会话标题生成同类**：不进 agent loop、不写 Session 事件、不污染对话历史。策划书“不往会话日志塞自定义事件”的要求因此天然满足。
- **代价**：`ctx.llm` 只负责一次 provider attempt，**不重试**；重试由 `@deepseek-ai/dsh-llm-retry` 在 agent 的失败步骤边界做。插件自己的评注队列要自己做一次指数退避重试（策划书 3.7 已写）。
- **结构化输出**：`GenerateOptions` 没有 `response_format` / JSON schema 约束；要靠系统提示 + 自己解析 + schema 校验（zod）。策划书 3.3 的“输出 JSON、失败重试 1 次”仍成立。
- **成本归属**：走用户已配置的 provider / 账号额度；用 `resolveModelInfo` 选小模型能把每轮 1k 输入压到最低。

**结论：R2“LLM 服务不可注入”不成立**。第三方插件可注入 `llm` 并调用；R2 的“设置里填 Key”只在用户没配任何 provider 时才需要。

---

## 4. 存储

- `ctx.storage`（backend registry）与 `ctx.storageDomain`（按 DomainSpec 打开域）都存在；`dsh-storage-json`、`dsh-storage-domain` 已挂载。
- 插件自己的数据有两条路：
  1. 走 `storageDomain.open(spec)`，宿主负责后端/位置；
  2. 按策划书 6.1 直接写 `<项目根>/.dsh-supervisor/`（Host 插件进程写文件，不受工具沙箱的 `workspace-write` 限制，但要做路径校验与文件锁）。
- M0 不写任何磁盘；M1 再定。
- 多窗口并发：宿主没有给插件级文件锁；策划书 6.4 的“文件锁 + nodeId 去重 + 单调 seq”需要自己实现（建议用 `proper-lockfile` 或 `wx` 原子创建锁文件）。

---

## 5. 主题令牌

`Theme.listTokens` 当前只暴露 14 个别名令牌：

```
--dsw-alias-bg-base / bg-layer-1 / bg-layer-2 / bg-overlay
--dsw-alias-border-l1 / border-l2
--dsw-alias-brand-primary
--dsw-alias-label-primary / label-secondary
--dsw-alias-state-error-primary / state-idle-primary / state-success-primary / state-warn-primary
--dsw-specific-sidebar-fill
```

结论：

- 容器、文字、分隔线、按钮全部走这些令牌；不要写死宿主色。
- 节点/边允许自有色板（策划书 4.8 的深/浅两套），但**必须自己判断明暗**：M0 用 `getComputedStyle(root).backgroundColor` 的亮度来选色板，主题切换时自动重算。
- 令牌清单里**没有字体、字号、间距、圆角令牌**；这些要按宿主现有页面“抄”数值，不要发明一套。

---

## 6. Canvas 性能

- 宿主是 Chromium WebView，`requestAnimationFrame`、`devicePixelRatio`、`ResizeObserver`、`matchMedia('(prefers-reduced-motion)')` 都可正常用（M0 已经在这些 API 上跑）。
- 当前环境**没有浏览器控制能力**，无法在本会话里点开 tab 实测 1000 节点 60fps；M0 只交付了这些性能机制：
  - DPR 上限 2；
  - 视口裁剪（节点 ±80px，边 ±200px）；
  - LOD：缩放 < 0.5 关发光、≥ 0.8 徽标、≥ 1.1 标题；
  - 节点数 > 800 自动关外发光；
  - 无节点重排；静态数据只做投影。
- 1000 节点基准建议作为 M1 末尾/ M3 的独立验收项：用一个隐藏的 benchmark 数据源跑 30s，记录帧时间 P95，而不是靠肉眼。

---

## 7. 会话事件名：策划书 3.2 / 6.2 需要改的地方

从 `SessionEventMap`（`dsh-session` 的生成类型）核对：

| 策划书写法 | 实际 | 说明 |
| --- | --- | --- |
| `turn/start` | `{ turn }` | 一致 |
| `turn/end` | `{ turn, reason }` | `reason` 是 `completed / aborted / blocked / error / max-tokens / interrupted / forked`，可直接判失败/取消 |
| `step/start` / `step/end` | `{ turn, step }` | **没有失败/取消字段**；失败从 `tool/result` 和 `turn/end.reason` 取 |
| `user/message` | `UserMessage` | 人类来源看 `source.kind === 'user'`，注入内容的 source 不同 |
| `assistant/message` | `{ turn, step, message, stream, usage?, interrupted? }` | `usage` 是 `TokenUsage` |
| `tool/call` / `tool/result` | 有 | `tool/result` 的失败看 `message.isError` / `error`，不是 `status` |
| `workspace/changes` | 有，但 data 只有 `{ turn }` | 文件清单要走 `ctx.workspaceChanges.summary(sessionId, seq)`，Host-only、重启丢失（见 §2.3） |
| `model/selection` | **不存在** | 用 `request/context`（`provider / model / contextWindow / systemPromptUpdate`）或 `request/header`（`EpochHeader.config`） |
| `usage` 字段 | `inputTokens / outputTokens / totalTokens / cacheReadTokens / cacheWriteTokens / reasoningTokens` | 策划书里的 `cacheTotal` 要改名 |

另外确认：`turnOutline`、`sessionStats` 是真实存在的投影 key，可直接复用；`assistant/message.usage` 足够算 token 成本。

---

## 8. M0 交付：Supervisor 假数据 Demo

### 8.1 文件

```
D:\AI-jiangong\
  supervisor-plugin\
    package.json          # bundle + dsh.client（immediately, inject conversation + sidebar-right）
    cordis.patch.yml
    index.js              # Host 半体：空 apply（M0 不接事实层）
    client.js             # 全部 UI：Canvas 2D + 假数据 + 交互
    locale/en.json zh.json
    icon.svg
  docs/RECON-M0.md        # 本文
```

### 8.2 入口

1. 刷新页面一次（Ctrl+R），让浏览器加载最新的 client 模块。
2. 选中一个**已有会话**（Hero 空态没有右列 surface）。
3. 输入框下方工具栏左侧会出现「监工」小按钮（`conversation.input.left`，order 40）。
4. 点击 → 右列展开，打开「监工」tab。

> 如果右列没有展开，先确认不是 Hero 空态；再检查浏览器控制台是否有
> `[supervisor]` 开头的错误（tab 类型服务未就绪时 open 会重试 6 次，每次 250ms）。

### 8.3 视觉映射（对照策划书）

| 策划书 | M0 实现 |
| --- | --- |
| 纵向长度 = 推进量 | 链接长度（边到边）严格是 `10 + 50×steps`；节点半径只做碰撞包裹，不参与推进量。一次算完，冻结 |
| 横向 = 偏离 | `x = 120×drift`；偏离枝 3 节点横向游走并接回主线 |
| 8 类色板 | 4.8 的深/浅两套原值，按面板背景亮度自动切换 |
| 节点 | 中心亮芯 + 外发光；直径 8–22 按动作量对数归一；工具数角标 / 失败红点 |
| 生长 420ms | 从父节点描边生长，节点 `scale 0.4→1`，ease-out；`prefers-reduced-motion` 降到 120ms |
| 返工 600ms | 从第 19 轮拉外弧回到第 11 轮，琥珀色虚线 + 箭头 + “返工 · 回到第 N 轮”标签 |
| 偏离 520ms | 横向甩出 + 轻微回弹（节点缩放 easeOutBack，位置不动） |
| 达成 1200ms | 工具栏「演示达成」：节点转金、金色光环扩散到目标锚、锚闪 |
| 目标锚 | 金色菱形 + 2.4s 呼吸光环 + 虚线距离 + `剩余 3.5 步 ±1` |
| 里程碑 | 5/10/15/20 步横向虚线 + 左侧小字 |
| LOD | <0.5 关发光/标题，≥0.8 徽标，≥1.1 标题 |
| 1000 节点 | >800 关发光；视口裁剪；不重排 |
| 迷你模式 | 宽度 <320px 只画主干、当前节点、距离 |
| 交互 | 滚轮缩放 20–200%、拖拽平移、点击节点聚焦（前后 1 跳高亮，其余 14%）、Esc 清除、F 聚焦、0 整树、工具栏导出 PNG / 关闭 |
| 悬停 L1 | 类型 + 轮次 + ↑步数 + 标题 + 摘要 + 结论 + 产物 + 风险（≤200 字） |

### 8.4 已实测的宿主装载

- `plugin_manager install_bundle`：`application: applied`，bundle `@local/dsh-supervisor@0.1.0`，profile 内为 junction 指向工作区；
- `conversation.input.left` 的 occupants：`supervisor.open`，`active: true`；
- `sidebar.right.pane.tab` 的 occupants：`@local/dsh-supervisor`，`active: true`。

### 8.5 未完成的验证（必须如实说）

- 没有浏览器控制，**无法在本会话里点击「监工」并截图**；视觉效果需要你打开后确认。
- tab 类型注册走的是公开契约 + 运行时 `ctx.get`；body 已 active，但“点击后 tab 真的打开”这一步没有自动化证据。若点击无反应，请把控制台 `[supervisor]` 日志发我。
- 1000 节点 60fps 没有实测；M0 数据量 27 节点。性能机制已就位，基准测试建议在 M1/M3 用独立 benchmark 做。

### 8.6 M0.1 渲染底盘重构（本轮，按“手感优先”）

这一轮只动渲染引擎和输入层，不改假数据、不改入口、不接真实数据。

- **输入与渲染彻底分离**：`pointerRef` / `wheelRef` 只存最新坐标与增量；`pointermove` / `wheel` 里 **不 setState、不重绘**。RAF 每帧只消费一次：拖拽 1:1 应用相机，缩放围绕光标，点击在选择帧里结算。`pointermove` 用 `getCoalescedEvents()` 取最后一个点。
- **悬停卡片不再进 React 状态**：只有“悬停节点变了”才 `setHoverNode`；卡片位置由 RAF 直接写 `transform: translate3d(...)`，不触发布局。
- **背景**：深色 `#0F172A → #1E293B`，浅色 `#F8FAFC → #E2E8F0`；24px 点阵网格 + 顶部极光 + 暗角。整张背景离屏缓存，只在 resize / 主题切换时重建；主题从 `--dsw-alias-bg-base` 的隐藏探针读实际 RGB（避免 `color-mix()` 解析失败）。
- **节点质感**：径向渐变亮芯（白 → 类型色 → 暗边）+ `shadowBlur` / `shadowColor` 彩色外发光 + 叠加 halo（暗色模式 `lighter`）+ 顶部高光 + 内圈镜头感 + 外圈描边；死亡节点保持灰、虚线、无发光。
- **目标锚**：金色菱形 + 190–320px 极淡径向光晕 + 2.4s 呼吸 + 距离虚线 + 标签胶囊（避免文字直接压在点阵上）。
- **性能阶梯**：>800 节点关发光；>300 节点关 `shadowBlur`；>800 节点走 flat fill（无渐变/阴影/标题/徽标）；视口裁剪；DPR ≤ 2；背景缓存；任何时候不重排节点。拖拽/缩放进行中临时关闭 `shadowBlur`（保留径向 halo），手势结束后 240ms 恢复，避免交互期被模糊核拖慢。
- **帧率自检**：右下角一颗 9px 的 `fps` 读数，直接改 DOM 文本，不经过 React；正常模式呼吸动画期间也能看到真实 RAF 帧率。
- **代码标记**：`makeBody` 顶部的注释块明确写着“M0 性能底盘（提前于 M3；M3 在此基础上增加完整 LOD / 抽屉 / 折叠 / 图标展示 / 复杂交互动效）”；`drawNodes` 顶部也标注了“M0 最小 LOD，完整三档属于 M3”。

**验证边界**：`node --check` 通过；当前环境没有浏览器控制，无法在本会话里真实拖拽测帧率。刷新后请看右下角 fps（正常应为 55–60；若持续低于 50，把浏览器型号/缩放比例发我）以及拖拽是否 1:1 跟手。

### 8.7 M0.2 全息宇宙星空（本轮，按用户复盘后的新视觉）

用户明确推翻了深/浅主题与点阵网格，改为**固定的宇宙仪器面板**。这一轮不再跟随宿主明暗：画布、工具条、悬浮卡片全部固定深色；只有输入框左侧的「监工」入口按钮继续用宿主令牌，避免在浅色宿主里突兀。

- **星空**：初始化生成 240 颗星（200–300 区间），屏幕空间，只在 init / resize 生成坐标；每帧每颗星只做 `alpha = base + amp × (0.5 + 0.5 × sin(ωt + φ))` 和一次 `drawImage`。四色：星蓝 `#9CC4FF`、星紫 `#C3A6FF`、星黄 `#FFE2A8`、冷白 `#E8F1FF`；24 颗亮星带十字星芒。星光贴图预渲染，背景星云/暗角离屏缓存。
- **背景**：固定 `#05070F → #0B1026 → #1A0F33` 渐变 + 紫/蓝星云 + 暗角，不再有主题切换、探针、主题定时器。
- **节点**：删掉球体高光/内圈镜头环；改为“白色高温核 → 类型色 → 透明”的能量核 + `shadowBlur` 强发光 + 1.65R 中层光晕 + 3.2–3.8R 外层扩散（暗色下 `lighter` 叠加）。
- **目标锚**：金色菱形 + 3 圈相位错开的雷达波纹（2.4s，18→138px）+ 6s 慢速旋转的 60° 金色光束 + 大范围金色径向光晕；文字胶囊为深色半透明 + 极细金色描边。
- **玻璃**：顶部工具条 `backdrop-filter: blur(14px)`；悬浮卡片 `blur(10px)`、深色半透明、极细亮边、内高光。画布内的锚点文字无法使用 CSS `backdrop-filter`，因此用“深色半透明胶囊 + 金色细边”模拟同一质感；DOM 卡片才是真 blur。
- **性能**：星数自适应下限 200；拖拽/缩放期间临时关闭节点 `shadowBlur`（保留光晕），240ms 后恢复；DPR ≤ 2；>800 节点 flat fill；右下角 fps 读数。每帧星空成本约 0.6–1.2ms（240 次 sin + 240 次 drawImage），没有坐标重算、没有每帧渐变。
- **验证**：`node --check` 通过；用 fake Canvas 2D + fake RAF 跑了模块求值、`apply` 注册、`resize`、240 星生成、60 帧绘制、`focusCurrent`、`achieve`，无异常（`body smoke OK; fps text = "63 fps"` 是 fake 时钟，不代表真机）。真实视觉仍需刷新后人工验收。

---

## 9. M1 前建议先定的三件事

1. **文件变更的持久化路径**：是从 `tool/call` 参数重建，还是 `turn/end` 读 `workspaceChanges.summary()` 后落插件 sidecar。后者更准，但要接受“重启后没记录就不补”。
2. **评注模型与预算**：`ctx.agentDefaultModel.currentSelection()` 拿默认模型，还是配置里单独指定一个轻量模型；每轮 1k 输入的硬上限写进 Config。
3. **投影 key 与状态版本**：`supervisor` 这个 key 的 `stateVersion` 从 1 开始；节点数组只增不改；落位坐标一旦写入 `layout.json`，后续投影只追加，不重算。

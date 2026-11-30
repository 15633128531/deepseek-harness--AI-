# Supervisor · M2 (LLM 评注) 接入计划

> 状态：M1 step 3 完成后准备；本文件只定义接口与边界，不调用模型。
> 设计原则：事实由 Host 投影折叠，模型只做语义判断；模型失败必须回退到规则值，绝不能阻塞或白屏。

## 1. 目标

每个 `turn/end` 产出一个节点后，让模型对该轮做一次“评注”：

```json
{
  "type": "explore | implement | verify | fix | refactor | document | meta | decide",
  "steps": 0.5,
  "title": "一句话标题",
  "gist": "一句话概要",
  "conclusion": "一句话结论",
  "risk": "可选风险",
  "remaining": 2.5
}
```

`remaining` 是面向目标的剩余步数（0.5 粒度），用于工具栏与锚点；M2 之前客户端显示“剩余 · 待 M2”。

## 2. Host 侧 seam

`index.js` 的 `appendNode()` 已经为每个节点保留：

```js
annotation: null,
```

M2 只在 `turn/end` 写入节点后，将该轮的事实快照交给 `annotateTurn()`：

- 事实：`userText`、`replyText`、`toolNames`、`toolCount`、`failCount`、`files`、`tokens`、`reason`；
- 不发送完整工具输出、不发送未截断的对话，控制上下文体积与隐私；
- 规则 `classifyTurn()` 先给出 `type/steps/...` 作为**兜底值**；模型结果通过 schema 校验后覆盖，失败/超时保留规则值；
- 结果写入 `annotation`，并随 layout store 持久化，刷新后评注不丢。

## 3. 触发与推送

- 触发点：`appendNode()` 之后，异步任务队列（单并发/按 session 串行），避免阻塞 `apply`。
- 存储：`layout.json` 中节点的 `annotation` 字段；与冻结坐标同一事务性快照。
- 推送：优先复用 DSH `sessionProjections` 的投影更新能力；若只能在事件驱动下更新，则：
  1. 先让当前轮节点以规则值渲染（不等待模型）；
  2. 评注完成后写 store，并在下一次投影变更/页面刷新时以 `annotation` 覆盖展示；
  3. M2 实现前需再确认投影服务是否提供非事件驱动的 view 失效接口，不猜测。

## 4. 客户端展示（M2）

- `NodeCard`：若 `node.annotation` 存在，用评注的 `title/gist/conclusion/risk`，否则用规则字段；
- 工具栏/锚点：`remaining` 优先取最新节点 `annotation.remaining`，否则“待 M2”；
- 规则值永远保留在节点上，评注是覆盖层，不破坏事实与冻结坐标。

## 5. 失败与降级

- 模型超时/格式错误/无权限：保留规则值，绝不让节点消失或白屏；
- 评注只影响语义字段，**绝不改 x/y/r**；
- 单轮只评注一次，缓存 key = `sessionId:turn`，防止刷新重复计费。

## 6. 实施顺序

1. 先接 `annotateTurn()` 与 schema/缓存/失败回退；
2. 再确认投影推送路径；
3. 最后接 NodeCard/remaining 展示；
4. 用真实会话回放对比“规则值 vs 评注值”，确认不改坐标。

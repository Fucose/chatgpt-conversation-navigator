# 历史加载与消息导航架构

最后核对：2026-12-17

本文记录当前工作区中历史加载、右侧横条跳转、ChatGPT 原生定位和后台历史分页的实现方式。测试和源码是实现证据；ChatGPT 的内部 React 接口不是稳定公共契约，升级后需要重新实测。

## 运行逻辑

```mermaid
flowchart TD
    A["打开 ChatGPT 会话 /c/:id"] --> B["识别会话身份并载入本地索引"]
    B --> C["扫描 React Fiber，动态发现 webpack 原生模块"]
    C --> D{"原生历史模块可用？"}

    D -- "是" --> E["createNativeAdapter"]
    D -- "否" --> F["DOM 观察与有界滚动回退"]

    E --> G["readSnapshot：turnKey、messageIds、pagination"]
    G --> H["生成右侧横条和“加载全部历史”按钮"]

    H --> I{"用户操作"}
    I -- "加载历史" --> J["createHistoryLoader"]
    J --> K["记录可见锚点 → loadPreviousPage → 等待分页完成"]
    K --> L["接受新快照并恢复阅读锚点"]
    L --> J

    I -- "点击横条" --> M["jumpToIdentity"]
    M --> N["解析 userMessageId / assistantMessageId"]
    N --> O{"turnListApi 可用？"}

    O -- "是" --> P["scrollToKey(turnKey, align: top)"]
    P --> Q{"目标渲染行持续挂载？"}
    Q -- "否" --> R["使用 getEntryGeometry.startPx 做一次受限重入"]
    Q -- "是" --> S["等待目标和列表高度稳定"]
    R --> S
    S --> T{"高度稳定帧？"}
    T -- "是" --> U["执行一次顶部校准；nativeAlignmentComplete = true"]
    U --> V["高亮横条并结束"]
    V --> W["目标之后被回收时结束本次自动恢复"]
    T -- "仍未稳定且恢复未超上限" --> X["重新请求原生定位"]
    X --> P

    O -- "旧 ref 可用" --> V["ref.scrollToMessage(messageId)"]
    V --> Y["DOM 校正 scrollTop 和必要 padding"]
    O -- "原生接口均不可用" --> Z["有界 DOM 搜索"]
    Z --> Y
    Y --> S
```

## 代码与数据流

```mermaid
flowchart TD
    Route["路由与会话 ID"] --> Store["Conversation Index / Store"]
    DOM["DOM 观察与消息 ID"] --> Store

    Fiber["React Fiber"] --> Adapter["createNativeAdapter"]
    Fiber --> Locator["createNativeLocator"]

    Adapter --> Snapshot["readSnapshot / mapNativeEntries"]
    Adapter --> Pagination["loadPreviousPage / pagination 等待"]
    Snapshot --> Store

    Pagination --> Loader["createHistoryLoader"]
    Loader --> Snapshot
    Loader --> Anchor["阅读锚点恢复"]

    Store --> Rail["横条、预览、当前项"]
    Rail --> Jump["jumpToIdentity"]

    Jump --> Locator
    Locator --> NewAPI["turnListApi.scrollToKey"]
    Locator --> OldAPI["ref.scrollToMessage"]
    Jump --> DOMSearch["runDOMSearchFallback"]

    NewAPI --> Geometry["getEntryGeometry：虚拟行被回收时重入"]
    NewAPI --> NativeOwner["nativeScrollOwned"]
    Geometry --> Observer["correctForegroundTarget：稳定前观察"]
    NativeOwner --> Observer
    Observer --> Align["布局稳定后一次顶部校准"]
    OldAPI --> DomCorrection["DOM scrollTop / padding 校正"]
    DOMSearch --> DomCorrection

    Align --> Settle["waitForForegroundSettle"]
    DomCorrection --> Settle
    Settle --> Rail
```

## 主要模块

- `createHistoryLoader`：逐页调用原生历史加载器，去重游标和快照签名，限制停止、错误和重复分页。见 [userscript](../../chatgpt-conversation-navigator.user.js#L477)。
- `findTarget` / `createNativeLocator`：从当前 React Fiber 中找到会话列表，优先使用新 `turnListApi`，否则使用旧 `ref.scrollToMessage`。新路径会在渲染行被回收后用 `getEntryGeometry.startPx` 做一次受限重入。见 [userscript](../../chatgpt-conversation-navigator.user.js#L2089) 和 [createNativeLocator](../../chatgpt-conversation-navigator.user.js#L2475)。
- `createNativeAdapter`：动态发现 webpack 模块，通过原生 AppScope 读取分页状态和 `loadPrevious`，不直接复制页面 Cookie 或绕过缓存。见 [createNativeAdapter](../../chatgpt-conversation-navigator.user.js#L2665)。
- `deriveHistoryControlView`：只在原生状态确认还有旧页、正在加载或可重试时显示历史按钮。见 [deriveHistoryControlView](../../chatgpt-conversation-navigator.user.js#L4937)。
- `correctForegroundTarget`：`nativeScrollOwned` 为真时在布局稳定前只读取几何；稳定后允许一次顶部校准。完成校准后目标再被回收就结束自动恢复。见 [correctForegroundTarget](../../chatgpt-conversation-navigator.user.js#L8378)。
- `locateNativeSearchTarget` / `recoverForegroundTarget`：串行化原生定位，恢复次数上限为 2，避免目标行每次回收都重新触发 `scrollToKey`。见 [locateNativeSearchTarget](../../chatgpt-conversation-navigator.user.js#L8494) 和 [recoverForegroundTarget](../../chatgpt-conversation-navigator.user.js#L8540)。
- `waitForForegroundSettle`：同时要求目标位置和滚动高度稳定；原生路径稳定后只执行一次校准。见 [waitForForegroundSettle](../../chatgpt-conversation-navigator.user.js#L8658)。
- `jumpToIdentity`：在原生定位请求开始前就标记 `nativeScrollOwned`，关闭旧 DOM 校正与原生请求之间的竞态窗口。见 [jumpToIdentity](../../chatgpt-conversation-navigator.user.js#L8719)。

## 2026-12-17：历史模块与回复标题兼容问题

- Windows Edge 的现有项目会话中，动态发现成功找到 webpack runtime 和包含历史分页锚点的 loader。loader 通过 `require.zO(id, 8)` 引入分页选择器，读取形式为 `scope.get(alias.a.d, conversationId)`。`0.5.7` 源码分析器只记录直接 `require(id)` 并识别单层静态成员，得到零个 loader 候选，adapter 返回 `NATIVE_MODULE_SOURCE_UNSUPPORTED`。分页状态因此未知，右侧加载按钮按现有规则隐藏。
- 同一个会话的回复同时存在两种标题标记。使用旧类名或 `data-d-component="title"` 的标题可识别，使用 `Ro3lZr7V` 且无该属性的标题被漏掉。当前回复已成功选中，DOM 含 17 个标题，大纲采集为 0。浏览器取证与验证边界见[诊断交接](../handoffs/2026-12-17-history-and-outline-diagnosis.md)。
- `0.5.8` 解析器支持两个实测的 `require.zO(id, mode)` 模式（2、8），将 `alias.a.export` 解析为底层模块的静态导出。同一个历史模块内，共用分页、AppScope、会话键和 React flush 导出的组件可以共同参与 Fiber 绑定，独立或冲突的模块图仍被拒绝。大纲同时识别旧标记和新版 Markdown 标题类名。见[修复交接](../handoffs/2026-12-17-history-and-outline-fix.md)。

## 2026-12-02：AppScope hook 存储变化

Windows Edge 当前会话中，`v0.5.6` 的原生适配器可成功发现 webpack 模块图、历史组件和 turn-list，但构造时复现 `APP_SCOPE_BINDING_UNAVAILABLE`。故障在 `getCachedScopeWrapper`：它只读取 `hook.memoizedState.current`，当前官网的 AppScope hook 已使用 `useMemo`，包装对象存储为 `hook.memoizedState[0]`，完整状态为 `[wrapper, dependencies]`。

实时模块图为 `M3Kf.a`（历史组件）、`OWtl.a`（AppScope）、`dQRk.j`（会话状态）、`FGJH.c`（分页）、`jfiJ.b`（loader）和 `v7qY.flushSync`。历史组件调用 `Q840.y` 获取 scope；该函数源码明确调用 `useMemo(..., [node, token])`。这些标识仅为本次实测证据，不能硬编码为兼容策略。

数组首项中的 wrapper 通过了既有的全部校验：`scope === scopeToken`、`node.token === scopeToken`、`chain.get(scopeToken.id) === node`，并具有 `get/set/watch/when`。直接读取当前分页得到 `complete=false`、cursor 存在、`isLoading=false`、`hasError=false`。按钮消失是绑定失败后无法确认分页能力的结果。

隔离诊断中仅增加 memo tuple 解包、保留其余原校验，即可成功构造 adapter 并读取 5 个条目的快照，`pagination.available=true`、`canLoadPrevious=true`。没有调用 `loadPreviousPage`、滚动、切换会话或启用完整脚本，真实加载和导航回归尚未验证。诊断对象已清理。

正式修复仅扩展 `getCachedScopeWrapper` 的 wrapper 提取：数组状态取首项，否则读取旧 `ref.current`；后续身份、chain、方法校验和歧义拒绝保持一致。分页轮询也复用该提取函数，所以同时支持新存储形状的绑定重验。回归覆盖 memo 快照、异步分页轮询、无效绑定，以及 ref/memo 两种存储的歧义与 scope 替换拒绝。原源码下新增 memo 回归失败，修复后 native-adapter 的 38 项和全量 172 项测试均通过。

完整工作区脚本在独立 Edge 标签页验证：历史按钮可见且可用，点击后条目从 5 增加到 9，原生历史加载完成后按钮隐藏；原先未挂载的首条用户消息可跳转并稳定在约 `y=60px`，大纲的 3 个标题可展开并点击定位。切换到另一个会话再返回，原生历史绑定均恢复，未出现 AppScope 绑定错误。切换期间曾短暂出现 `ACTIVE_CONVERSATION_NOT_FOUND`，随后既有重试恢复为 ready。

另记录与本次适配无关的已有边界：点击末条消息后，目标已挂载且位于约 `y=530px`，滚动容器已经到底，但横条仍高亮前一条；在未改动的 `HEAD`/`0.5.6` 中也复现（`y=529px`）。此项不阻塞本次历史绑定修复，未修改导航逻辑。测试标签页已关闭，原页面仍停用脚本，大纲偏好保持原值。恢复点见 [2026-12-02 修复交接](../handoffs/2026-12-02-app-scope-binding.md)。

## 2026-11-20 的接口实测

| 接口或路径 | 实测结果 | 当前策略 |
| --- | --- | --- |
| `turnListApi.scrollToKey` | 当前页面存在 | 消息跳转主路径 |
| `turnListApi.getRowElement` | 当前页面存在 | 选择目标行，验证原生定位 |
| `turnListApi.getEntryGeometry` | 当前页面存在，已用于目标行被回收后的原生位置重入 | 新路径辅助接口 |
| `turnListApi.measureTurnBeforePaint` | 当前页面存在，但主动调用造成约 `647px` padding | 当前禁用 |
| `ref.scrollToMessage` | 当前页面不存在 | 仅为旧版本兼容回退 |
| `AppScope + loadPrevious` | 当前页面有效，成功加载一页并完成历史 | 后台加载主路径 |
| `/backend-api/conversations/<id>` | 页面仍在使用，所见请求带分页参数 | 由原生 loader 间接使用，不直接复制 HTTP 调用 |

目前看到的新接口方法包括 `getEntriesInViewport`、`getRowElement`、`getEntryGeometry`、`measureTurnBeforePaint` 和 `scrollToKey`。这些是当前 ChatGPT 前端内部接口，不应视为稳定公开 API。

## 兼容与保留原则

- 新 `turnListApi.scrollToKey` 是当前首选；它接受 `turnKey`、目标行选择器和 `AbortController.signal`。
- 旧 `ref.scrollToMessage` 暂不删除。它成本低，可在旧页面、缓存版本或分阶段发布期间继续工作。
- DOM 有界搜索暂不删除。它是两种原生定位接口都不存在时的最后回退。
- `loadPrevious` 动态发现暂不删除。新 `turnListApi` 只覆盖消息列表和滚动，不覆盖历史分页加载。
- 直接调用 `backend-api/conversations/...` 不替代原生 loader。原生 loader 维护会话状态、分页游标、缓存和分支语义。
- `scrollToKey` 在目标行未挂载时可能只把目标行带入视口，不能保证用户消息位于顶部。
- 原生路径允许在布局稳定后做一次顶部校准，不做逐帧 DOM 校正，也不扩展底部 padding。
- 目标行被虚拟列表回收且原生恢复未达到上限时，使用 `getEntryGeometry.startPx` 重入；校准完成后停止后续自动恢复。

## 故障结论

目标消息不是缺少定位符。当前复现消息在原生模型中具有完整 ID：

- `turnKey`: `9a10003e-51ed-48df-b1e2-c200b78b9456`
- 用户消息 ID: `9a10003e-51ed-48df-b1e2-c200b78b9456`
- DOM 用户消息外层单元携带相同 ID，内层气泡通过父单元关联。

问题由 ChatGPT 虚拟列表的异步高度提交和脚本恢复策略共同造成。`scrollToKey` 可能在目标行高度真正提交前完成，并且目标行未挂载时通常只按估算把目标行带入视口。虚拟列表随后回收目标，旧脚本又立即再次调用原生定位；在该会话中同一目标被重复定位十余次，形成持续重排。

“介绍该开源项目的架构”这一轮的行高约 `10,272px`，目标“如果不用 Nvidia…”这一轮的行高约 `8,840px`。两个超大行之间切换时，虚拟列表会重新估算高度；截图和逐帧记录已经确认，问题不是目标消息 ID 缺失，也不是倒数第三条消息内容本身被业务层重新请求。

补充复现顺序为“第 4 轮 → 第 5 轮”。修正后的追踪中，两次点击只产生两次原生定位；目标行从临时 `y=455px` 进入最终 `y=60px`，列表高度稳定为 `31781`，滚动位置稳定为 `22448`，padding 为空，连续三轮均无额外恢复调用。

修复后的不变量是：原生定位负责进入目标区域；虚拟行被回收时允许一次几何重入；布局稳定后只做一次顶部校准；校准完成后不再为同一个自动跳转持续重试。

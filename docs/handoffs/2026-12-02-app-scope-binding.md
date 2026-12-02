# 交接：AppScope 绑定兼容修复

- 日期：2026-12-02（HKT）
- 范围：先连接 Windows Edge 排查历史按钮消失，随后用户明确要求修改脚本修复 `APP_SCOPE_BINDING_UNAVAILABLE`。
- 阶段：实现、代码审查和验证完成；没有活动实现计划。
- 基线：`main`，HEAD `106912a`，用户脚本仍为 `0.5.6`；调查开始时工作区 clean。当前未提交修改包括脚本、native-adapter 测试、README 和本次排查/修复文档。
- 所有权：worker 完成脚本和测试后已交回所有权；explorer 和 reviewer 均已完成，只读审查无代码阻塞。实时 Edge 验证、文档和最终接受由主代理完成，无活动委派。

## 本地提交检查点（2026-12-02）

- 用户随后授权先 `git commit`，再探索末条消息高亮方案；仅本地提交，不含 push、Tag 或 Gist 发布。
- 提交范围：用户脚本、native-adapter 测试、README、文档入口、架构、2026-12 devlog 和本交接。按规则同步升级脚本元数据/启动日志到 `0.5.7`；前文 `0.5.6` 为实现及 Edge 验证时的版本。
- 版本更新后的提交前验证：Node.js `v24.21.0` 下语法、全量 172 项测试和 `git diff --check` 通过。
- 提交消息：`fix: support memoized AppScope bindings for v0.5.7`。本段为提交前恢复点，恢复时检查本地 Git 日志与工作区，避免重复提交。
- 下一阶段只探索末条高亮根因与候选方案，实验与原始对照保留浏览器和 fixture 证据；正式修复及后续提交边界另行记录。

## 已验证结论

1. Edge 当前 ChatGPT 会话的脚本导航 DOM 不存在。隔离调用当前 adapter 后复现原错误。
2. 模块图发现成功，历史组件为 `M3Kf.a`，AppScope 为 `OWtl.a`。历史组件的当前 route `conversationId` 匹配，原生 turn-list 可识别。
3. 历史组件第一个 hook 的 `memoizedState` 是 `[wrapper, dependencies]`，依赖数组长度为 2；`Q840.y` 的源码确认它通过 `useMemo` 构造 wrapper。
4. `getCachedScopeWrapper`（用户脚本 2117 行起）只检查 `hook.memoizedState.current`，因此漏掉有效 wrapper；`resolveCurrentState` 在 2702 行抛出报告的错误。
5. 数组首项通过全部既有身份/chain/方法校验。原生分页 `complete=false`、cursor 存在、`isLoading=false`、`hasError=false`。
6. 仅在临时隔离诊断副本中扩展 tuple 解包，adapter 构造与 `readSnapshot()` 成功，5 个 entries，`available=true`、`canLoadPrevious=true`。没有调用 `loadPreviousPage`，不据此声称真实分页加载已经验证。
7. 排查时原始 native-adapter 的 32 项测试全部通过，说明原有 ref fixture 未覆盖本次官网变更。

## 已完成的实现

- `getCachedScopeWrapper` 只改变 wrapper 提取：`Array.isArray(state) ? state[0] : state?.current`。新旧存储形状共享原有身份、chain、方法校验和歧义拒绝；轮询绑定重验也自动生效。
- memo fixture 覆盖读取和异步分页轮询；无效 wrapper 拒绝。既有歧义与 scope 替换拒绝测试同时覆盖 ref/memo。
- 新增 memo 回归在旧源码上先失败；源码变更后 native-adapter 的 38 项及全量 172 项测试均通过。
- README 标为未发布；没有改 loader、分页模型、按钮显示规则或导航逻辑。

## 验证和页面状态

- 使用 `connect-windows-edge`、`agent-browser`；修复后的完整脚本临时运行在独立测试标签页，未更改 Tampermonkey 的持久安装或启用设置。
- Node.js `v24.21.0`：`node --test native-adapter.test.cjs`，38 passed；全量 `node --test`，172 passed、0 failed、0 skipped。语法检查和 `git diff --check` 通过。
- Edge 历史加载：按钮初始可见且可用，5 个条目；点击后 9 个条目，日志出现 `History load complete`，按钮以 complete 原因隐藏。
- Edge 虚拟化与大纲：首条用户消息点击前未挂载，点击后挂载且横条 active，目标约 `y=60px`；大纲有 3 个标题，可展开及点击定位。
- Edge 会话切换：切到另一会话，再返回原会话，三次（含初始）native history ready，AppScope 错误数为 0。切换时短暂的 `ACTIVE_CONVERSATION_NOT_FOUND` 经既有重试恢复。
- PRE-EXISTING：末条用户消息进入视口后仍可能高亮前条。修复版目标约 `y=530px`，容器已到底；未修改的 HEAD/`0.5.6` 也复现（约 `y=529px`，5 个横条中的第 4 个 active）。本次未改导航逻辑，不阻塞历史绑定修复。
- 未验证：长期运行、其他前端部署和更多会话的兼容性。
- 测试标签页已关闭，已回到原页面；原页面导航 DOM 仍不存在，脚本仍停用。大纲偏好与测试前一致（open=false、pinned=true）。
- Edge CDP URL 和 tab ID 是临时状态；恢复时重新读取 `DevToolsActivePort` 并验证目标 tab，不要复用过期连接地址。

## 后续边界

- 修复及验证阶段版本为 `0.5.6`；后续本地提交授权与 `0.5.7` 升级见上方提交检查点。尚未推送、Tag 或发布。
- 用户可将工作区脚本更新到 Tampermonkey 后启用并重新加载；Gist 仍未包含此次修复。
- 若后续要求提交或发布，先核对实际 diff 和授权，按仓库约束同步升级元数据及启动日志版本。不要将同版本变更直接发布到已有 Gist 版本。
- 末条高亮问题仅作为后续事项记录，不自动扩展当前修复或继续补丁。

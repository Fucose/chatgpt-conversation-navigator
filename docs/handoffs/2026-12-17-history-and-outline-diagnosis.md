# 交接：历史按钮与回复大纲诊断

- 日期：2026-12-17（HKT）。
- 范围：在用户已停用脚本的 Windows Edge 上排查两个症状。基线为 v0.5.7，正式脚本和测试未改动。

## 历史加载

- 通过 `connect-windows-edge` 与 `agent-browser` 检查现有项目会话。隔离调用原样的 `createNativeAdapter`，返回 `NATIVE_MODULE_SOURCE_UNSUPPORTED`，详细消息为 `The current ChatGPT history module source could not be linked safely.`
- 当前 webpack 模块表约 14,377 个工厂，源码字符数约 3,221 万，低于现有上限。唯一同时含分页查询键和端点锚点的工厂 `ggID` 可分词，导出可识别，`getLoaderCandidates` 返回 0。
- 工厂通过 `a.zO("Kdf9",8)` 创建带惰性 getter `.a` 的 webpack 导入包装器，分页选择器以 `scope.get(h.a.d, conversationId)` 读取。现有 `parseFactorySource` 的导入识别只接收 `a(id)`，`getLoaderCandidates` 也只接受单层成员。多个引用 loader 的工厂同样使用 `a.zO`。应在后续适配时验证 loader、实际挂载组件、选择器和 AppScope 的完整绑定，再验证按钮与真实分页。

## 回复大纲

- 在同一标签页只读调用 DOM turn 采集、当前回复选择、标题采集及工具栏位置计算。采集到 3 个 turn，成功选中当前回复，并得到有效工具栏位置。
- 三条已挂载回复各有 1、39、17 个正文标题。v0.5.7 分别匹配 1、0、0 个。后两条标题全部使用 `Ro3lZr7V`，缺少 `data-d-component="title"`，因此没有通过 `getReplyHeadingEntries` 的现有选择器。当前选中的是有 17 个标题的回复。
- 本轮复现的是大纲条目为空，未通过完整脚本复现整个面板消失。后续修复可验证真实回复正文中不同标记的标题，以及带标题的回复切换。

## 验证与状态

- Node.js v24.21.0 下脚本语法检查通过，`node --test` 共 172 passed、0 failed。
- 页面仍停用，未运行完整用户脚本、触发真实分页、切换会话或更改油猴设置。仅更新调查文档，无版本升级、提交、推送或发布。

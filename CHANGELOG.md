# 更新日志

本文件记录 ExSearch 插件的重要变更。

## [1.1.0] - 2026-12-14

### 新增
- 索引改为按需懒加载：仅在首次打开搜索弹窗（或访问 `#ins-search`）时拉取索引 JSON，避免未搜索访客在首屏下载大体积索引。
- 新增搜索弹窗状态提示（加载中、加载失败与点击重试按钮、无匹配结果提示），并适配夜间模式样式。
- 新增输入框防抖（120ms）与中文输入法组合事件（`compositionstart` / `compositionend`）处理。
- `Action.php` 的 `/ExSearch?action=api` 接口对有效内容哈希响应新增 `ETag`、`Cache-Control: public, max-age=31536000, immutable` 与 304 协商缓存。

### 变更
- 无损缩减索引体积：
  - `json_encode` 启用 `JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES`，大幅降低中文索引体积。
  - 新增 `cleanText()` 清洗正文内容，移除 `<script>` / `<style>` 内容、解码 HTML 实体并折叠多余空白。
  - 移除前端未使用的 `date` 字段，将文章内重复的 `categories` / `tags` 去重提取至索引顶层（前端保持兼容旧版索引格式）。
  - 非静态化写入数据库时自动转义 4 字节字符以兼容旧版 `utf8` 数据表，新建数据表默认字符集改为 `utf8mb4`。
- 限制空关键词时的默认渲染上限（文章 10、页面 10、分类 20、标签 20），避免打开搜索框时一次性渲染全站 DOM。
- 升级前端源码与构建工具链至现代 ES 语法与 Unix LF 换行，使用 `terser` 替代仅支持 ES5 的 `gulp-uglify`，并在 Gulp 5 字体拷贝任务中显式关闭文本编码转换。

### 修复
- 改为先截取预览片段再以纯 DOM `<mark>` 节点渲染关键词高亮，修复特殊正则字符搜索报错及正文含 HTML 字符时的渲染异常问题。
- 修复点击搜索框同时触发 `focusin` 与 `click` 导致重复记录滚动位置的问题。

### 升级说明
- 更新插件后建议在后台执行一次「重建索引」以生成新版瘦身索引（重建前前端仍兼容旧版 JSON 格式）。

## [1.0.0] - 2026-03-15

### 新增
- 新增 `CHANGELOG.md`，用于版本化记录发布内容。
- 新增 `eslint.config.cjs`（Flat Config），完成 ESLint 10 配置迁移。
- 新增 `ExSearchCall(item, ctx)` 的上下文参数：
  - `ctx.url`：目标链接
  - `ctx.element`：当前结果项 DOM 元素
  - `ctx.eventType`：触发方式（`click` / `enter`）
- 新增重复初始化保护（`window.__ExSearchInitialized`），避免 PJAX/重复加载时重复插入搜索弹层。

### 变更
- 插件版本号由 `0.1` 升级为 `1.0`。
- 对齐 Typecho 1.3 运行方式：
  - `Plugin.php` 中 widget 实例化改为 `Typecho\Widget::widget(...)`。
- 调整 Action 鉴权策略（按 action 分流）：
  - `/ExSearch?action=api`：公开只读。
  - `/ExSearch?action=rebuild`：仍需登录。
- 强化 API 返回行为：
  - `key` 为空返回 `[]`
  - 查无索引或数据为空返回 `[]`
  - 未知 `action` 返回 `[]`
- `assets/ExSearch.js` 从 jQuery 实现重写为原生实现：
  - DOM 创建
  - 事件委托
  - 键盘导航
  - `fetch` 拉取索引
  - 搜索结果渲染与跳转
- 在保持原搜索权重/排序逻辑不变的前提下完成实现替换。
- 优化样式，并适配夜间模式：
  - 内置 `.ins-search-container-wrapper` 结构支持
  - 补齐 `body.theme-dark` 下输入框、结果列表、关闭按钮等样式
  - 优化分组列表、预览文案与间距，提升可读性与一致性
  - 修复 placeholder 颜色写法（`#ccc`）
- 升级构建链与 CI：
  - `gulp-sass@6` + `sass`
  - `del@8`
  - `gulp-autoprefixer@10`
  - `gulp-rev@12`
  - GitHub Actions 升级到 Node 20（`actions/setup-node@v4`）

### 移除
- 移除插件运行时 jQuery 注入逻辑。
- 移除 jQuery 配置项 `jq` 的实际行为依赖。
- 删除 `assets/jquery.min.js`。
- 删除旧版 `.eslintrc.json`（迁移到 Flat Config）。

### 修复
- 修复 Typecho 1.3 下 Action 权限策略与访客搜索可用性问题。
- 修复索引为空时 API 地址生成的兜底逻辑。
- 修复 Sass `/` 除法弃用告警（迁移为 `math.div(...)`）。
- 修复 ESLint 旧配置体系带来的升级阻塞，完成 ESLint 10 迁移。

### 兼容性说明
- 本版本不再依赖 jQuery 运行时。
- 本版本不保证 Typecho 1.2 兼容。
- 旧主题自定义回调可继续通过 `item.attr('data-url')` 读取链接；推荐改用 `ctx.url`。

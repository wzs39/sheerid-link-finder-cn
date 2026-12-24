# SheerID 链接助手 (v3.0.0)

面向中文用户的 **桌面端 + 手机端** SheerID 验证链接本地提取工具，提供两种安装形态：
- **Chrome / Edge / Kiwi / 狐猴浏览器扩展版（Manifest V3）**：解压即用，支持工具栏角标。
- **单文件用户脚本版（`sheerid-link-finder-cn.user.js`）**：支持 **iOS Safari（Userscripts / Stay / Tampermonkey）**、**Android Via / XBrowser / Alook / Firefox + Tampermonkey** 等手机浏览器。

---

## v3.0.0 相比 v2.0.0 的主要优化

### 1. 手机端深度适配
- **底部抽屉（Bottom Sheet）布局**：手机竖屏或触屏设备上自动切换为底部弹出抽屉，带顶部拖动条、半透明遮罩（点击空白处关闭）、底部安全区（`env(safe-area-inset-bottom)`）留白。
- **拇指友好触控区**：手机端按钮高度提升至 `40–44px`，主操作“复制链接”铺满主行；输入框字号设为 `16px`，避免 iOS Safari 聚焦时自动放大页面。
- **可拖拽悬浮球**：手机浏览器里扩展图标通常藏在二级菜单中；检测到链接后右下角自动显示 `SheerID · N` 悬浮球，单指点击即开，按住可拖动位置（可在 `⚙` 中关闭）。
- **系统原生分享**：手机/支持的浏览器中新增 `分享` 按钮，直接调起系统分享菜单（建议仅发送到自己的设备或备忘录）。
- **软键盘与屏幕旋转适配**：监听 `visualViewport`，软键盘弹出时自动收缩抽屉高度，避免输入框被遮挡。
- **旧版 WebView 样式兼容**：`CSSStyleSheet` 不可用时自动降级为 Shadow DOM `<style>` 标签。

### 2. 桌面与通用体验优化
- **自动深色模式**：跟随系统 `prefers-color-scheme: dark` 自动切换深色/浅色配色。
- **更完善的剪切板降级**：`navigator.clipboard` 不可用时自动尝试 `document.execCommand("copy")`；仍受限时选中文本并提示长按复制或 `Ctrl+C`。
- **可展开详情**：每条结果支持点击 `详情▾` 查看完整 `programId`、`verificationId` 和回调域名 `redirectHost`（手机上没有鼠标悬停提示也能看全）。
- **更聪明的筛选与提示**：支持完整 24 位项目 ID 精确筛选或**前几位前缀筛选**；启用筛选时 `⚙` 按钮右上角显示提示圆点，空结果页提供一键 `清空筛选`。
- **SPA 动态页面监听**：默认监听页面动态变化（800ms 防抖），自动更新角标与悬浮球数量；如果你手动点了 `×` 关闭面板，后台更新不会反复强行弹窗打扰。
- **扫描能力增强**：除 `<script>`、`a[href]`、`iframe[src]` 外，新增扫描 `data-href` / `data-url` / `data-sheerid-url` / `data-verify-url`，并兼容双重 JSON 转义（`\\u002f`）与常见 HTML 实体（`&#x2F;`、`&#47;` 等）。
- **复制反馈**：点击 `ID` 文本或 `复制 ID` / `复制链接` 均可一键复制，按钮高亮显示 `✓ 已复制`。

---

## 安装方式

### A. 桌面端浏览器（Chrome / Edge）
1. 解压 `sheerid-link-finder-cn-v3.zip`，找到直接包含 `manifest.json` 的文件夹。
2. 打开 `chrome://extensions/` 或 `edge://extensions/`。
3. 开启 **开发者模式** → 点击 **加载已解压的扩展程序** → 选择该文件夹。

### B. 手机端 — 扩展版（Android）
- 支持 **Kiwi Browser**、**狐猴浏览器（Lemur）**、**Edge Canary（Android）** 等支持加载解压扩展的浏览器：
  1. 将解压后的文件夹（或 `.zip`）放到手机本地存储。
  2. 在浏览器的“扩展管理”中开启开发者模式，导入解压目录或 `.zip` 包。
  3. 打开网页后，如果发现验证链接，右下角会直接出现 `SheerID · N` 悬浮球，点击即可弹出底部抽屉。

### C. 手机端 — 用户脚本版（iOS Safari & 几乎所有 Android 浏览器）
使用附带的 `sheerid-link-finder-cn.user.js`：
- **iOS Safari**：安装 App Store 中的 **Userscripts** 或 **Stay** / **Tampermonkey** → 导入 `sheerid-link-finder-cn.user.js` → 在 Safari 扩展权限中启用并允许网站访问。
- **Android 浏览器**：
  - **Firefox / Kiwi / Lemur / Edge**：安装 **Tampermonkey（篡改猴）** 扩展，新建或导入 `sheerid-link-finder-cn.user.js`。
  - **Via / XBrowser / Alook**：在设置 → 脚本 → 添加脚本，粘贴 `sheerid-link-finder-cn.user.js` 完整内容保存。
- 脚本会自动注册菜单命令 **`打开/隐藏 SheerID 链接助手`**，即使页面没有检测到链接也可手动打开查看。

---

## 隐私与安全提示

- 扩展与脚本**完全在本地运行，不发送任何网络请求**，也不读取 Cookie 或上传页面内容。
- 提取出的 `verificationId` 属于**单次核验会话凭证**，请勿公开张贴或转发给不可信的第三方。

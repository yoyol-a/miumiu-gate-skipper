# 缪缪假门直达 · Miumiu Gate Skipper

屏蔽所有「复制粘贴帖子链接 + 关注作者才能解锁」的假门：v2.5.0 起假门根本不弹，打开就是本体。

**不限浏览器**：Chrome、Edge、Firefox、Safari、手机浏览器都能用，装对应浏览器的脚本管理器后一键安装即可；不想装脚本管理器也可以用仓库里的浏览器扩展版。

## 原理

这类 surge.sh / vercel.app / deed.page / pages.dev 等作者自搭门页多为纯前端假门：真实链接藏在页面 HTML 里，粘贴校验只查格式，关注按钮靠纯计时亮起，解锁状态只存在浏览器 localStorage 里、没有任何服务端验证。

v2.5.0 根源解法：脚本在 document-start 抢在页面脚本之前运行，劫持 localStorage 的解锁标记读取——假门一问「解锁了吗」，直接答「已解锁」，门不弹、不用等、不用刷新。少数不用存储标记的勾选型假门，脚本会自动填链接、勾选、模拟关注计时在原地走完；清单型假门解锁后链接全部列出。

脚本只用标准网页 API（`@grant none`），不依赖任何浏览器专有功能，所以各浏览器效果一致。

## 安装（任选一种）

### 方式一：油猴脚本（推荐，自动更新）

先按你的浏览器装一个脚本管理器，再点一键安装链接确认：

| 浏览器 | 脚本管理器 |
|---|---|
| Chrome / Edge（电脑） | [Tampermonkey](https://www.tampermonkey.net/) 或 [Violentmonkey](https://violentmonkey.github.io/) |
| Firefox（电脑/安卓） | Tampermonkey / Violentmonkey / Greasemonkey |
| Safari（Mac/iPhone/iPad） | [Userscripts](https://apps.apple.com/app/userscripts/id1463298887) 或 Stay |
| Edge 安卓 | 扩展里装 Tampermonkey（篡改猴） |
| 其他安卓浏览器 | 支持扩展的浏览器（如 Kiwi、Firefox 安卓）装 Tampermonkey / Violentmonkey |

一键安装：[miumiu-gate-skipper.user.js](https://raw.githubusercontent.com/yoyol-a/miumiu-gate-skipper/main/miumiu-gate-skipper.user.js)

手机上记得在 X 里关掉应用内浏览器（设置和隐私 → 辅助功能、显示和语言 → 显示），让链接用你的默认浏览器打开，脚本才会生效。

### 方式二：浏览器扩展版（不用脚本管理器）

仓库 `extension/` 目录是 Manifest V3 扩展，同一份代码通吃 Chromium 系和 Firefox：

- Chrome / Edge / Brave / Arc 等：打开扩展管理页 → 开启开发者模式 → 加载已解压的扩展程序 → 选 `extension/` 文件夹
- Firefox：`about:debugging` → 此 Firefox → 临时载入附加组件 → 选 `extension/manifest.json`（临时载入重启后失效，长期用建议方式一）


### 国内与手机自带浏览器（QQ / 夸克 / UC / vivo / OPPO / 小米等）

QQ、夸克、UC，以及 vivo、OPPO、小米、华为、三星等**手机自带浏览器都不支持扩展和油猴脚本**，这是浏览器本身的限制，任何脚本都装不进去。三种替代办法：

1. **在线剥链接（最省事）**：打开 https://yoyol-a.github.io/miumiu-gate-skipper/ ，粘贴假门链接就能剥出本体，任何浏览器都能用。
2. **书签版**：把仓库 `bookmarklet.js` 里那行 `javascript:` 代码存为书签，打开假门页后点书签，手动触发跳过（部分页面 CSP 会拦截，拦了就用下面两种）。
3. **换支持扩展的手机浏览器**：Edge 安卓、Firefox 安卓、Kiwi、Via、Alook 都能装油猴/扩展，把它设为默认浏览器，X 关掉应用内浏览器后链接自动走它，全自动跳过。
4. **QQ 浏览器电脑版**：基于 Chromium，扩展管理里可加载仓库 `extension/` 目录；夸克电脑版同理试扩展页加载。


### 安卓 App 版（最适合手机自带浏览器用户）

仓库 `android/` 是安卓 App「缪缪假门直达」：装好后设为默认浏览器，X 里关掉应用内浏览器，点假门链接就自动在 App 里跳过直达本体，不用换浏览器习惯、不用粘贴。APK 由 GitHub Actions 自动构建，在仓库 Actions 页下载 `miumiu-gate-skipper-apk`，或到 Releases 下载。

## 能力

- v2.5.0：假门不弹，打开即本体（document-start 预解锁）
- 高置信本体链接直接跳转，不走流程
- 清单型假门原地解锁，链接全部列出
- 自动填帖子链接（优先剥页面里写死的原帖真链接）、模拟关注/点赞/转发/进群、模拟离开回来与停留计时
- 支持 X / Instagram / Threads 链接格式、勾选确认、年龄确认等变体
- 已解锁页面不乱跳；打赏、计数器、统计链接不误跳
- 轻量快速：缓存扫描、防抖监听、脚本抓取带超时

累计实测约 210 个不同假门站（deed.page、pages.dev、vercel.app、netlify.app、web.app、surge.sh、workers.dev 及自有域名等）。

## 已知限制

- 精确校验原帖链接、要求回复/引用链接的假门可能跳不过
- 拖拽拆礼物、街机小游戏等交互型假门未完全攻破
- 脚本匹配所有页面，仅在识别到假门特征时动作
- 不支持扩展/脚本的浏览器（如微信内置浏览器）无法运行

## 许可

MIT

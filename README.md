# 奶蛙创作工作台

[打开在线工作台](https://pppiamon.github.io/milkyfrog/)

用已有素材和模板制作贴纸，调整背景、文字和构图，保存作品后可以沿用参数继续创作。

## 两种运行方式

- GitHub Pages 在线版在浏览器中合成图片，保存的内容仅保留在当前浏览器。更换设备或清除站点数据前，请先下载需要的作品。
- [KES-Plus.zip](KES-Plus.zip) 提供 KingbaseES 与 KES Plus 版的业务源码、表结构、接口和权限声明。共享数据和账号权限由本机金仓环境管理。在线版不会连接本机数据库。

## 运行和修改

在本目录执行 `python -m http.server 8080` 后，用浏览器打开 [本机工作台](http://localhost:8080/) 即可使用已构建的网页。修改源代码时，用 Node.js 安装依赖 `npm install`，再执行 `npm run build` 生成 `site.js` 和 `site.css`。

| 文件 | 内容 |
| --- | --- |
| [Home.vue](Home.vue) 和 [StudioPage.vue](StudioPage.vue) | 工作台、素材、模板、任务、作品与统计 |
| [browser-store.js](browser-store.js) | 浏览器本地数据库、查询、收藏与作品历史 |
| [render-sticker.mjs](render-sticker.mjs) | 图片校验、背景与文字合成 |
| [catalog.json](catalog.json) | 初始素材、模板版本和示例作品 |
| [studio.sql](studio.sql) | 金仓数据库表、索引、视图、函数、存储过程和触发器 |
| [rest-definitions.json](rest-definitions.json) 和 [access.json](access.json) | 金仓版接口与角色权限声明 |
| [THIRD_PARTY.txt](THIRD_PARTY.txt) | 在线版第三方软件许可 |

## 使用

在「工作台」选择「开始创作」，换主体、模板、文字和背景，点击「生成并保存」。从「作品档案」打开作品可下载图片、查看参数、追溯来源或继续创作。切换到「素材维护者」可以添加本地素材、管理模板版本和查看使用统计。在线版的角色切换用于体验操作，两种身份使用同一份浏览器数据。

仓库仅提供公开示例，不包含平台安装程序、连接凭据、个人任务或数据库备份。

# 奶蛙创作工作台

[打开工作台](https://pppiamon.github.io/milkyfrog/) · [下载本机 KES Plus 工程](https://github.com/pppiamon/milkyfrog/archive/refs/heads/main.zip) · [浏览本机源码](KES-Plus/)

奶蛙创作工作台用素材、模板版本和创作参数记录一张图的制作过程。选中旧作品后，可以更换背景、修改文字或调整构图，保存为新作品并追溯到原来的版本。

## 本机金仓版

[完整工程](KES-Plus/) 使用 KES Plus 和 KingbaseES。运行环境、数据库安装步骤和启动方式见[工程说明](KES-Plus/README.md)。下载仓库 ZIP 后，解压并打开其中的 `KES-Plus` 文件夹。数据库结构、接口定义和初始业务数据位于工程内。

## GitHub Pages 体验版

[在线工作台](https://pppiamon.github.io/milkyfrog/)使用本机工程的素材和模板，首次打开时根据预设图片生成示例作品和关联任务。浏览器通过 IndexedDB 保存新创作。本机金仓数据库与在线体验版分别保存数据，切换设备或清除浏览器数据前请下载需要的作品。

- 在「素材分类」按关键词或标签查找素材。选择「番剧名场面」，点击一幅图开始创作，默认保留原图比例。
- 在「开始创作」选择素材和模板，调整文字、背景、主体大小与位置，点击「生成并保存」。
- 在「作品档案」查看生成参数、下载图片或继续创作。点击「创作任务」查看任务的处理过程。
- 切换为「素材维护者」可以上传图片、编辑素材、保存模板版本。在「资源统计」查看使用情况。

浏览器端的登录和身份切换仅供体验。实际账号与权限由本机版的 KES Plus 管理。

## 前端开发

在仓库根目录执行 `python -m http.server 8080 --bind 127.0.0.1`，然后打开 [本地预览](http://127.0.0.1:8080/)。修改页面或初始数据后，在根目录执行 `npm install`、`npm run build` 和 `npm test`。自动测试用模拟的 IndexedDB 事务验证数据查询、创作、收藏和旧版升级。

| 文件 | 用途 |
| --- | --- |
| [Home.vue](Home.vue) 与 [StudioPage.vue](StudioPage.vue) | 工作台、素材、模板、任务、作品与统计 |
| [browser-store.js](browser-store.js) | 浏览器存储、数据迁移、查询和作品追溯 |
| [render-sticker.mjs](render-sticker.mjs) | 图片校验、背景和文字合成 |
| [catalog.json](catalog.json) | 素材、模板、标签与示例构图 |
| [materials](KES-Plus/public/materials/) | 两个版本共用的图片文件 |
| [THIRD_PARTY.txt](THIRD_PARTY.txt) | 前端第三方软件许可 |

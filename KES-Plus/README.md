# 奶蛙创作管理系统

系统在 KingbaseES V9 与 KES Plus 3.1.7 中运行。奶蛙是示例形象，素材、标签、模板版本和示例作品均可随创作需求扩展。

## 使用

启动 KingbaseES、KES Plus 和随平台提供的网关。打开 http://127.0.0.1:8001/mfStudioBuild/#/home 或双击工程根目录的“启动原生前端.cmd”。本机在 KES Plus 应用管理页为“奶蛙创作管理系统”配置了“运行应用”入口，和工作台快捷方式打开同一个应用。

二次创作者 creator 可收藏公共素材和模板，选择示例继续创作，调整文字与背景，保存个人任务、参数和作品。素材维护者 maintainer 可整理公共素材及分类，维护模板版本，预览并下载试作，查看资源的使用、复用和收藏次数。两类账号都可查看共享示例，个人任务和作品只对创建账号可见。切换身份时先退出当前账号，再用另一账号登录。

## 首次在新电脑安装

1. 在课程版 KES Plus 中建立应用，创建代码为 studio 的空白业务模块。用 KStudio 连接该应用对应的金仓数据库。
2. 使用具有建表、建函数、建立业务角色与登记模块权限的安装账号，完整执行 database/install-kesplus.sql。该脚本创建业务对象和示例数据，登记 6 个菜单和 21 个业务接口，并建立二次创作者、素材维护者角色。只在空模块安装一次。
3. 将工程根目录中的 .ksp 文件换为新应用生成的 .ksp，只保留一份。使用默认的本机平台地址 http://127.0.0.1:54801。用 PowerShell 在工程根目录执行下方命令，将路径替换为本机实际的 KES Plus 安装目录。该目录内应有 bin 和 nginx+ 两个文件夹。

    .\scripts\Publish-KES.ps1 -PlatformRoot 'D:\Kingbase\KESPlus'

4. 双击“启动原生前端.cmd”。用新应用的管理员登录，在用户管理中建立两个普通账号，分别给 creator 分配“二次创作者”角色，给 maintainer 分配“素材维护者”角色。给它们设置独立密码，不分配应用管理员角色。账号凭据由本机管理，源码包不含个人密码。
5. 用 maintainer 上传一张公共素材并保存分类。切换到 creator，收藏素材，选择模板并生成作品。重新登录 maintainer 可以查到该素材的使用次数，个人收藏、参数和作品仍由 creator 管理。

## 代码与数据库

src/views 存放页面入口，src/components/StudioPage.vue 实现业务交互，src/services/studio-api.mjs 调用 KES Plus 接口，src/services/render-sticker.mjs 负责预览与图像合成。public/materials 保存示例图片，kesplus 目录记录平台接口和权限。数据库安装和测试说明位于 database/README.md。

预构建网页位于 native-web，发布时配合 public 使用。修改代码时，在安装了 KES Plus 插件的 VS Code 中打开工程，安装课程依赖，使用 pnpm 8 的 pnpm install 和 pnpm build 重新构建。将生成的 index.html 和 static 文件夹更新到 native-web，再执行发布命令。

# 本地维护与发布

## 常用命令

使用 Node.js 22.12 以上版本，首次检出用 `npm ci` 安装锁定依赖。内容工作台和浏览器测试需要本机 Chrome 或 Edge。

日常推荐先运行 `npm run check`。它会跑单元测试、离线发布预演、隔离工作台测试以及页面回归。源码分支上的 GitHub Actions 使用只读权限执行相同检查。工作流不发布网站。

| 命令 | 用途 |
| --- | --- |
| 双击 `start-manager.cmd` | 启动内容工作台和本地预览，自动打开浏览器 |
| `npm run manage` | 单独运行内容工作台（127.0.0.1:4173） |
| `npm run manage:check` | 在隔离内容副本中检查编辑、导入、草稿恢复与窄屏布局 |
| `npm run images:prepare` | 从已有 Word 原件精确匹配封面和正文图，生成 WebP 与缩略图 |
| `npm run images:art` | 生成城市横幅、主画面和雪夜的响应式 WebP，并从 `themes/next/source/images/avatar.gif` 生成关于页头像缩略图 |
| `npm run perf:check` | 本机限速测首页与长文，各测三次，保存原始读数 |
| `npm run review` | 对已构建的每个 HTML 在手机和桌面宽度截图，生成评分报告 |
| `npm run build` | 同步版本与内容 → 清理构建 → 校验生成结果 |
| `npm test` | 内容保存、冲突、回滚、长文与缓存测试 |
| `npm run visual:check` | Chrome/Edge 的真实视口布局与交互检查 |
| `npm run deploy:check` | 执行发布前构建校验，但不推送 |
| `npm run deploy` | 构建校验后发布静态网站，并检查 Pages 工作流结果 |
| `npm run server -- -p 4002` | 本地 Hexo 预览 |

预览、构建和部署使用进程互斥标记，异常退出的标记会自动清理。运行清理构建或部署前，请关闭正在运行的 Hexo 预览服务，避免两个进程同时操作
`public/` 和 Hexo 数据库。构建完成后再启动预览。不要直接运行旧的 `hexo deploy`
来发布未经校验的 `public/`。

## 版本与部署

版本的唯一编辑入口是 `site-version.json`：`version` 使用 `YYYY.MM.DD-NN`；
影响离线缓存的更新同时增加 `cache`。构建会同步 CSS、主题资源版本与 Service Worker。
版本仍不显示在左上角；线上 `/build-info.json` 可用于排查当前版本和构建来源。

部署从远端当前发布分支创建临时检出，提交新生成文件，使用普通快进推送，**不会 force push**。
如果有人同时发布导致非快进，会安全失败；如果推送成功但 Pages 失败/超时，也会明确报错。
`CNAME` 在本地未生成时会保留远端现有值。

`npm run deploy` 只发布 `_config.yml` 中的静态分支（当前为 `main`），不会替你提交源码。
源码仍需要审核后提交并推送到源码分支（当前为 `master`）。备份、测试截图与本地管理器
不会进入生成网站；管理器界面源文件会随源码仓库保存。

发布记录在 `.content-backups/deployments/<静态提交>.json`。记录包含源码指纹、静态提交和上一个静态提交、工作流验证结果。若发布出错，先检查是否已推送。需要回退时在独立的最新 `main` 检出上对目标发布提交执行 `git revert <静态提交>`，检查生成结果再快进推送，随后修正源码。不要在 `master` 里回退静态提交。

## 内容同步与恢复

内容工作台的 HTML 入口是 `content-manager/public/index.html`，请通过双击启动器访问，
浏览器的 `file://` 页面不能直接写入项目。工作台支持文章正文与元数据、5 个独立页面、
声像、首页精选、站点文案、评论开关，以及 Word/Markdown/文本导入和 JSON 内容包合并。
具体使用说明见 `content-manager/README.md`。

管理台编辑过的文章带有 `body_source: editor` 标记，正文以 `source/_posts` 为准。
自动 Pipeline 会跳过相应的旧源文档，也不会因旧源文档删除而移除文章。
要使用新版 Word 替换正文，请在管理台选择文章后使用“替换当前正文”。
新文章无需在 `example/` 再创建一份文档。管理台保存不推送 GitHub，不触发线上发布。

管理器、构建元数据同步、文档导入和声像封面同步共用 `.content-backups/.lock`。
导入在转换前记录源文档、目标文章和配置，提交时拒绝覆盖期间发生的修改；同一导入进程
中的文档按顺序处理。现有文章的文件名、日期、固定 ID 和 permalink 保持不变。
删除源文档触发的文章删除也会备份。停止监听时等待已排队的文章处理完成。

`pipeline:once` 会处理全部合规文件并汇总失败，存在失败时以非零退出码结束。
图片读取或上传失败时保留原文章。修正文件或网络后重新导入即可。
声像封面同步在联网工作完成后按节目 ID 合并当前配置；如果封面已改动或节目已删除，
本次配置写入会被拒绝，期间保存的其他字段会保留。远端已上传图片可以在重试时复用。

备份目录中的 `manifest.json` 列出了原始文件路径及对应 `.bak` 文件。
恢复前先停止写入进程，再按清单核对和复制所需文件。不要直接删除正在使用的 `.lock`；
若进程异常退出留下锁，应先确认相关进程已结束。备份只保存在本机，不随网站发布。

## 字体与首页开场

首页首屏的黑场可用任意键、触摸或滚轮跳过。系统减少动态、锚点直达与历史返回均直接显示内容。
`npm run effects:check` 用已构建的站点验证黑场、玻璃卡片及桌面悬浮效果。

首页「切换场景」依次显示主画面、雪夜、旧城、雪灯、落日和冰海。选择保存在当前浏览器的 `aike-cover`。
雪夜、雪灯、落日和冰海同时用作站内毛玻璃背景。图片按选择加载，加载失败时保留原画面，可继续切换。
归档、分类、标签、关于、资源和声像各有一幅页头风景。裁切位置由样式中的 `--strip-y` 控制。
旧城沿用 `index_hero_image`，其余静帧取自本机游戏，WebP 文件在 `source/images/zato/`。
新增宽幅风景时，在 `source/js/title-menu.js` 的 `scenes` 中填写固定键、名称和站内图片路径，并更新 `tools/check-effects.js` 的切换顺序。

首页主画面、雪夜、雪灯和冰海会显示向上飘的雪。归档、分类、标签、声像、关于和资源页统一在风景页头使用 `data-snow="strip"`，包括各分类、标签的文章列表和分页。带 Z.A.T.O 标签的文章只覆盖本地封面，打开大图后显示原图。`source/js/rising-snow.js` 仅在标有 `data-snow` 的页面加载。动画在画面离开视口、切到后台或开启系统减少动态时停止。页脚的「飘雪」开关把偏好保存在当前浏览器的 `aike-snow` 中。用 `npm run effects:check` 检查上飘方向、场景切换和站内跳转。

文章封面和正文图按实际显示宽度选择缩略图。读者点图可展开大图，左右方向键切图，放大后方向键移动，按 Esc 回到原处。保留作者原设链接，浏览器不支持弹窗时直接打开本地图片。

本地版使用本机游戏的 `ambi9.mp3`，原件保存在本地 `.content-backups/audio/`。站点只读取 `source/audio/reading.json` 的 `base64` 字段，再由 Web Audio 从内存解码。不要在网页中添加 MP3 直链或下载回退。替换音乐后更新站点版本，避免复用旧数据包。
页面加载完成且首次在前台显示时尝试自动播放，音乐在 6 秒内淡入至 8% 音量。若浏览器限制自动播放，点击正文、「开始阅读」、站内导航、切换场景、翻页按键或顶栏声波按钮可启动。手动暂停会在本机保存 `aike-music-muted`，再次点击声波按钮才解除。切到后台、离开页面或启动声像播放器时立即暂停，返回原标签页不会突然恢复声音。
同一标签页内的翻页、文章和栏目链接保留顶栏与音乐，只更新正文和页面信息。浏览器前进与后退恢复原位置。外链、刷新、跨版本和无法局部加载的页面使用常规导航。新页面需要的交互应监听 `aike:navigate`，在 `aike:before-navigate` 时清理。
用 `npm run audio:check` 在内存中模拟播放与暂停。构建后用 `npm run navigation:check` 在真实浏览器中配合模拟音频检查连续翻页。视觉回归默认静音并拦截音频请求。静态部署也会包含上述本地音画文件，公开前需核对素材授权。

默认站名字标由 `themes/next/layout/_partials/header/wordmark.swig` 绘制。
更换首页标题后自动改用标题字体。站点只加载 `source/fonts/` 内的 WOFF2 子集。
正文字体采用 `font-display: optional`，慢网首次阅读和字库外字符会使用系统无衬线字体，避免阅读中途换行跳动。日常构建无需 Python 或联网下载字体。
常用字由多篇文章共享，每篇再按内容加载补充字形。构建会核对 `source/fonts/_reading.json` 中的文章 ID 与内容校验值。新增或改过的文章在重新生成子集前，使用完整的站点正文字库 `book.woff2`。连续阅读多篇时补充包的累计体积可能超过完整站点字库。

如需扩充字形，先构建，再将下列原始文件与许可证放到同一个临时目录，保留表中名称。
在安装了 fonttools 与 brotli 的 Python 环境中执行 `python tools/subset-fonts.py <临时目录>`，
随后更新站点版本并重新构建。子集使用独立名称，保留原始授权。字体和许可证一起发布。

| 字体来源 | 原始文件 | 许可文件 | 用途 |
| --- | --- | --- | --- |
| [站酷庆科黄油体](https://github.com/google/fonts/tree/main/ofl/zcoolqingkehuangyou) | ZCOOLQingKeHuangYou-Regular.ttf | zcoolqingkehuangyou-OFL.txt | sign，中西文标题与菜单 |
| [Russo One](https://github.com/google/fonts/tree/main/ofl/russoone) | RussoOne-Regular.ttf | russoone-OFL.txt | block，旧版备用，页面不加载 |
| [Special Elite](https://github.com/google/fonts/tree/main/apache/specialelite) | SpecialElite-Regular.ttf | specialelite-LICENSE.txt | type，仅用于归档年份数字 |
| [IBM Plex Sans SC](https://github.com/IBM/plex/tree/master/packages/plex-sans-sc) | IBMPlexSansSC-Regular.ttf | ibm-LICENSE.txt | deck 为摘要子集，book 为文章与关于页正文 |

## 检查范围与边界

构建还检查站内链接、锚点、搜索索引、规范网址、站点地图和发布物资源。内容文件、模板或工具在构建期间改变会中止发布。

视口检查覆盖 320、375、390、430、768、992、1440px，包含首页、首页下方文章、第二页、
关于、标签、分类、资源、归档、声像和长文。截图与 JSON 结果保存在 `artifacts/visual-regression/`。
可用 `TEST_WIDTHS` 选择宽度，用 `CHROME_PATH` 指定 Chrome/Edge。

这不是实际 iOS Safari 或真机跑分。R2 封面、Bilibili 播放器与 Giscus 的联网表现需要
在可访问这些服务的网络下确认；跨域 iframe 的 load 事件不能证明视频已经成功播放。

长文保留完整 HTML，构建时划分阅读段落，不使用固定高度占位来猜测后续内容，
避免目录锚点和阅读进度因占位高度变化而跳动。图片使用浏览器原生懒加载。

Service Worker 只缓存本站的页面、静态文件与图片；页面网络等待上限 4 秒，缓存上限
分别为 30 页、80 个静态资源、60 张图片。评论、播放器、API、跨域请求不进入这些缓存。
## 评审与迭代

`npm run review` 输出 `artifacts/visual-regression/review/index.html`。报告依赖同目录截图，可从本机直接打开。对同一次重构，先执行 `node tools/review-pages.js --first` 记录初稿，再对改后生成站点执行 `npm run perf:check` 和 `npm run review`。另可执行 `node tools/review-pages.js --narrow` 检查全部页面在 320 和 769 像素时的布局。

评分公式和十项验收规则在 `tools/score-pages.js`。逐页评语与对应版本保存在 `tools/page-review.json`，按完整路径匹配。改版后先复核两种视口的截图，再更新评语与版本。没有评语的页面不会自动获得视觉分。报告和测试截图都不会进入发布目录。

在覆盖旧报告之前将其 `scores.json` 存在同级的 `reports-YYYY.MM.DD-NN/` 下，报告会读取最近一个较早版本的评分，按路径展示同页变化。首轮截图和原始基线仍单独保留。

图片工具只生成派生资源。缺少匹配的原件时继续使用已有映射或原 URL。常规构建无需读取 Word。改版更新目录断点或顶部导航高度时，同时测试锚点跳转、续读和键盘焦点。

## Mobile acceptance boundary

`TEST_HEIGHT=440` with `TEST_WIDTHS=390,768` exercises compact viewports in the visual test runner; this approximates limited screen space, not an actual software keyboard or Safari toolbar.
Before a production release, confirm on a physical iOS/Android phone: browser toolbar expansion, portrait/landscape rotation, navigation tapping, search focus without unwanted zoom, and Giscus login/comment input with the keyboard open. Third-party iframe input cannot be validated by same-origin DOM checks. Desktop emulation must not be reported as physical-device verification.

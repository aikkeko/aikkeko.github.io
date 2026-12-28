# 样式维护

`source/_data/styles.styl` 定义字号以外的全局变量、字体栈、公共断点和导入顺序。Gemini 只编译站点自有样式，入口位于 `themes/next/source/css/main.styl`。修改组件时直接修改对应模块。

| 模块 | 负责区域 |
| --- | --- |
| 00-foundation | 导航、页脚、分页、焦点、共享容器 |
| 10-home-editorial | 大图、文章列表、日期与摘要 |
| 20-archive-pages | 归档、分类、标签、站内资源 |
| 30-reading-shell | 文章与关于页正文、封面、目录、书签与进度 |
| 40-cards-media | 播放器、封面失败状态、节目简介 |
| 50-comments-final | 讨论区、站内搜索 |
| 60-responsive | 768px 以下的导航与排版、992px 以下的折叠目录 |

版本只编辑 `site-version.json`。执行 `node tools/style-audit.js` 排查同层重复声明。执行 `npm run check` 检查页面和交互。七档宽度之外，可用 `TEST_WIDTHS` 与 `TEST_HEIGHT` 加测。

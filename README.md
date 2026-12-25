# EasyDoc

![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)
![Windows 10/11](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D6.svg)
![Node.js >= 22.12](https://img.shields.io/badge/Node.js-%3E%3D%2022.12-339933.svg)

> 把文档摊开来看：本地、安静、利落。

EasyDoc 是一款基于 Electron 的本地优先桌面文档阅览器。它帮助用户在一处查看 Word、PDF、文本、Markdown 与图片，并按需导出 PDF 或逐页图片。文件处理在本机完成，不依赖在线服务。

## 产品概览

- **本地优先**：文档读取、预览、转换和导出均在本机完成。
- **覆盖常见格式**：支持 Word、PDF、TXT、Markdown 及多种常见图片格式。
- **阅读与导出**：提供 Word 快速预览与版式预览、PDF 阅读、图片浏览，以及 PDF / PNG / JPG 导出。
- **轻量阅读体验**：采用纸张质感界面，专注于打开、阅读与分享文档。

## 界面预览

| 欢迎页 | Word 快速预览 |
| --- | --- |
| ![EasyDoc 欢迎页](easydoc/docs/screenshots/welcome.png) | ![Word 快速预览](easydoc/docs/screenshots/docx-quick.png) |

| Markdown 阅读 | 图片查看器 |
| --- | --- |
| ![Markdown 阅读](easydoc/docs/screenshots/markdown.png) | ![图片查看器](easydoc/docs/screenshots/image-viewer.png) |

## 仓库结构

```text
.
├── README.md             # 仓库首页：项目概览与导航
└── easydoc/              # EasyDoc 应用源码、配置与项目文档
    ├── src/              # 主进程、预加载脚本与渲染界面
    ├── scripts/          # 构建、测试与资源准备脚本
    ├── docs/screenshots/ # README 展示截图
    └── README.md         # 完整项目说明
```

## 项目文档

应用的安装、运行、开发、测试与打包细节统一维护在项目目录的 README 中，避免在仓库首页重复说明：

**[阅读 EasyDoc 完整项目文档](easydoc/README.md)**

其中包括支持格式与功能说明、Windows 一键准备和打包命令、忽略资源的获取方式、安装包命名、测试方法、数据隐私及已知限制。

## License

[MIT](easydoc/LICENSE) © 2026 EasyDoc

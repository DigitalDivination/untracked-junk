# EasyDoc

![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)
![Windows 10/11](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D6.svg)
![Node.js >= 22.12](https://img.shields.io/badge/Node.js-%3E%3D%2022.12-339933.svg)

> 把文档摊开来看：本地、安静、利落。

**EasyDoc 是一款本地优先的桌面文档阅览器。**使用 Electron 构建，支持快速查看 Word、PDF、纯文本、Markdown 与图片，并将文档导出为 PDF 或逐页 PNG / JPG。文件读取、排版、转换和导出都在本机完成，不依赖在线服务。

界面采用暖米色纸张质感、朱红强调色与自定义标题栏；打开文件即进入阅读区，没有多余的编辑器负担。

| 欢迎页 | Word 快速预览 |
| --- | --- |
| ![欢迎页](easydoc/docs/screenshots/welcome.png) | ![Word 快速预览](easydoc/docs/screenshots/docx-quick.png) |

| Markdown 阅读 | 图片查看器 |
| --- | --- |
| ![Markdown 阅读](easydoc/docs/screenshots/markdown.png) | ![图片查看器](easydoc/docs/screenshots/image-viewer.png) |

## 快速开始（Windows）

需要自行构建时，安装 [Node.js 22.12 或更新版本](https://nodejs.org/)，然后克隆仓库并运行一条命令：

```powershell
git clone https://github.com/<OWNER>/<REPOSITORY>.git EasyDocProject
cd EasyDocProject\easydoc
npm run setup:windows
```

将 `<OWNER>/<REPOSITORY>` 替换为该 GitHub 项目的实际仓库路径。此仓库的应用代码位于仓库根目录下的 `easydoc/` 子目录，因此需要进入该目录后再运行 npm 命令。

`npm run setup:windows` 会依次安装锁文件指定的 npm 依赖、下载并校验官方 LibreOffice MSI、解包本地转换引擎，并构建 EasyDoc。首次准备需要网络和数 GB 可用磁盘空间；依赖及引擎只在本机生成，不会提交到 Git。

准备完成后：

```powershell
npm run dev       # 开发模式
npm run release:windows  # 一键准备依赖、下载引擎并生成 Windows 安装包
```

如果只想运行应用而不把 LibreOffice 放进安装包，可以使用系统已安装的 LibreOffice；也可仅执行 `npm ci` 和 `npm run build`，再运行 `npm run dist`。没有 LibreOffice 时，DOCX 快速预览、PDF、文本、Markdown 和图片功能仍可用，但 Word 版式预览及转换导出不可用。

## 功能特性

- **Word 文档双视图**
  - **快速预览**：基于 `docx-preview` 在渲染进程直接解析 `.docx`，打开即读，无需安装任何转换引擎。
  - **版式预览**：调用本地 LibreOffice 无头模式转换为 PDF，再由内置 PDF.js 渲染，保留页面、表格、字体与分页版式。
  - `.doc` / `.rtf` / `.odt` 直接通过 LibreOffice 转 PDF 预览。
- **PDF 阅读**：基于 PDF.js，按需懒渲染每一页；支持页码跳转、放大 / 缩小、适应页宽、缩放百分比在 100% 与适应页宽之间切换。
- **纯文本与 Markdown**：纯文本自动识别 UTF-8 / UTF-16 / GB18030 编码，以纸张版式呈现；Markdown 支持标题、列表、引用、表格与代码块（禁用原始 HTML，远程图片不加载，链接仅允许 `http(s)` 与 `mailto`）。
- **导出 PDF**：TXT / Markdown 由隐藏窗口的 `printToPDF` 生成；Word 文档由 LibreOffice 生成；PDF 支持“另存 PDF”。保存时自动补全 `.pdf` 扩展名。
- **导出图片**：把 PDF / TXT / Markdown / Word 的每一页渲染为 **PNG**（无损）或 **JPG**（质量 92），支持 **96 / 150 / 300 DPI**、全部页面或自定义页码范围（如 `1-3, 5`），可打包为 **ZIP**（自动补全 `.zip`）或直接写入所选文件夹，命名形如 `文件名-001.png`。
- **图片查看器**：支持 PNG、JPG、JPEG、WebP、GIF、BMP、ICO、SVG、AVIF；同目录图片自动生成缩略图条并可左右翻页，支持缩放、拖拽平移、旋转、全屏、信息面板与“另存为”。
- **本地转换引擎管理**：按“手动指定 → 环境变量 → 应用内置引擎 → 系统安装”顺序自动探测 LibreOffice；可在设置中手动选择 `soffice`、重新自动检测、查看版本与缓存占用、一键清理缓存。未配置引擎时功能优雅降级并给出配置引导。
- **桌面细节**：单实例锁、拖拽文件到窗口打开、命令行 / 文件关联打开、最近打开记录（最多 12 条，可单条移除或清空）、`easydoc://` 自定义协议提供打包后的渲染资源与受控图片访问、严格的上下文隔离与 CSP。

## 本地开发与启动

### 环境要求

- Windows 10 / 11 x64（主要开发与验证平台）
- Node.js **≥ 22.12**（开发与验证使用 v24.14.1）与 npm
- 可选：LibreOffice（用于 Word 版式预览与 Word → PDF / 图片导出；未安装时仍可使用快速预览、PDF、文本、Markdown 与图片功能）

> macOS 与 Linux 的 Electron 运行路径已保留并在打包配置中声明，但本项目尚未在这两个平台上实测；详见[已知限制与验证状态](#已知限制与验证状态)。

### 安装依赖并启动

```powershell
npm ci

# 开发模式：Vite 渲染进程热更新 + esbuild 监听主进程/预加载脚本，重建后自动重启 Electron
npm run dev

# 或者：先构建，再以生产资源启动
npm run build
npm start
```

启动后可点击“打开文件”、按 `Ctrl+O`、把文件拖到窗口任意位置，或在侧栏点击“最近打开”继续阅读。也可以用命令行直接打开文件：

```powershell
npm start -- "D:\docs\示例文档.docx"
```

### 让 Word 版式与导出可用

EasyDoc 本身不内置 LibreOffice，需要任选一种方式提供 `soffice`：

1. **推荐：随包内置引擎（无需管理员权限）**

   ```powershell
   npm run fetch:libreoffice
   ```

   脚本从官方镜像下载 LibreOffice **26.8.4** Windows x64 MSI（约 359 MB），校验 SHA-256 后用 `msiexec /a` 解包到 `resources/engines/win32/libreoffice/`，不会在系统里安装。重启 EasyDoc 后会识别为“应用内置引擎”。详细选项（`--dry-run`、`--force`、`--keep-msi`、`--msi <本地官方MSI>`）与手动准备方式见 [`resources/engines/README.md`](easydoc/resources/engines/README.md)。

2. **使用 winget 安装系统版 LibreOffice**

   ```powershell
   winget install --id TheDocumentFoundation.LibreOffice -e
   ```

   安装完成后在 EasyDoc 右上角点击齿轮（或 `Ctrl+,`）打开设置，点击“自动检测”；如仍显示未找到，手动选择 `C:\Program Files\LibreOffice\program\soffice.exe` 即可。

3. **在应用内手动指定**

   设置 → **选择 soffice 程序……**，选中 `soffice.exe`。选择会被记住；点击“自动检测”可清除手动路径并恢复自动探测。

4. **通过环境变量临时指定**

   ```powershell
   $env:EASYDOC_SOFFICE_PATH = "D:\LibreOffice\program\soffice.exe"
   npm start
   ```

探测优先级：**设置中手动指定 → 环境变量 `EASYDOC_SOFFICE_PATH` → 应用内置引擎 → 系统安装位置 / `PATH`**。其中内置引擎在开发时位于 `resources/engines/`，打包后位于安装目录的 `resources/engines/`。

### 没有 LibreOffice 时能做什么？

| 功能 | 未配置 LibreOffice | 已配置 LibreOffice |
| --- | --- | --- |
| DOCX 快速预览 | 可用 | 可用 |
| DOCX 版式预览 | 不可用，按钮禁用并显示提示条 | 可用 |
| DOCX 导出 PDF / 图片 | 点击后打开设置引导 | 可用 |
| DOC / RTF / ODT 预览与导出 | 显示“需要 LibreOffice 转换引擎”引导 | 可用 |
| TXT / Markdown 预览与导出 PDF / 图片 | 可用 | 可用 |
| PDF 查看、另存 PDF、导出图片 | 可用 | 可用 |
| 图片查看与另存为 | 可用 | 可用 |

## 支持格式

| 类型 | 扩展名 | 预览方式 | 导出能力 |
| --- | --- | --- | --- |
| Word | `docx` | 快速预览；版式预览（需 LibreOffice） | 导出 PDF、PNG / JPG 图片（需 LibreOffice） |
| Word（旧格式） | `doc`、`rtf`、`odt` | LibreOffice 转 PDF 后版式预览 | 导出 PDF、PNG / JPG 图片（需 LibreOffice） |
| PDF | `pdf` | 内置 PDF.js 阅读器 | 另存 PDF、导出 PNG / JPG 图片 |
| 纯文本 | `txt` | 纸张版式预览 | 导出 PDF、PNG / JPG 图片 |
| Markdown | `md`、`markdown` | 渲染预览 | 导出 PDF、PNG / JPG 图片 |
| 图片 | `png`、`jpg`、`jpeg`、`webp`、`gif`、`bmp`、`ico`、`svg`、`avif` | 图片查看器 | 另存为原格式副本 |

## 使用指南

### 打开文件与最近记录

- 点击“打开文件”、按 `Ctrl+O`、拖拽文件到窗口，或使用系统文件关联 / 命令行参数打开。
- 侧栏“最近打开”保留最近 12 个文件；可点击条目重新打开、点击条目上的移除按钮或“清空”。
- 应用为单实例：再次双击文件或传入路径时，会交给已运行的窗口打开；若文件不存在或格式不支持，会弹出错误提示并保留当前文档。
- 不支持编辑、批注或保存回原文件；EasyDoc 是只读阅览与导出工具。

### Word：快速预览与版式预览

- `.docx` 默认进入**快速预览**：标题、段落、加粗、列表、表格与图片等结构由 `docx-preview` 本地解析渲染，打开几乎无需等待。字体替换、分栏、文本框等复杂排版可能与 Microsoft Word 略有差异。
- 当检测到 LibreOffice 后，打开 `.docx` 会在后台先生成版式 PDF；顶部“快速预览 / 版式预览”可随时切换。生成失败时会在顶部显示错误条并提供“重试 / 设置”。
- 首次转换通常需要数秒；转换结果按“内容哈希 + 引擎路径与版本”缓存，同一文件再次打开直接命中缓存；文档内容变化后会重新生成。
- `.doc` / `.rtf` / `.odt` 没有快速预览，只显示版式视图。

### 导出 PDF

- 文档顶部点击 **导出 PDF**（PDF 文档为 **另存 PDF**），或使用菜单快捷键 `Ctrl+Shift+S`。
- 保存对话框默认以“原文件名.pdf”命名；即使去掉扩展名也会自动补上 `.pdf`。PDF 的“另存 PDF”是原样复制，不允许覆盖源文件。
- Word 导出依赖 LibreOffice；未配置时点击导出会打开设置弹窗，而不是静默失败。
- 导出完成后 Toast 提供“显示文件”，可直接在文件管理器中定位结果。

### 导出图片

- 点击 **导出图片**（快捷键 `Ctrl+Shift+E`）。Word 文档会先通过 LibreOffice 生成版式 PDF 再逐页渲染，因此同样需要转换引擎。
- 可选参数：
  - 图片格式：**PNG**（无损）或 **JPG**（质量 92，体积更小）。
  - 分辨率：**96 DPI**（屏幕预览）、**150 DPI**（日常分享，默认）、**300 DPI**（高清印刷）。基于 PDF 页面大小按 `DPI / 72` 缩放渲染，页面为白色背景。
  - 导出页面：全部页面，或自定义范围，如 `1-3, 5`、`1，3；5`；会提示非法格式、起止倒置或超出总页数。
  - 输出方式：**导出为 ZIP**（保存对话框，自动补全 `.zip`）或 **导出到文件夹**（直接写入所选的已有/新建文件夹）。
- 文件命名：`清理后的文件名-001.png`，页码位数至少 3 位（超过 999 页时自动加宽）。单次最多导出 1000 页；单页渲染超过 12000 px 或单张图片超过 80 MB 时会中止并提示降低分辨率。
- 导出过程中会显示逐页进度；完成 Toast 提供“显示位置”。弹窗中的大小估算仅供参考。

### PDF 阅读器

- 页面按需懒渲染，滚动到附近才加载画布，离开视口后释放画布内存。
- 底部悬浮工具条：上一页 / 下一页、当前页码输入（回车跳转）、总页数、缩小 / 放大、缩放百分比、适应页宽。点击百分比按钮可在 100% 与适应页宽之间切换。
- 受密码保护的 PDF 暂不支持打开，会显示对应提示；损坏文件同样会给出错误状态并可重试。

### 图片查看器

- 同目录下的图片按自然排序生成缩略图条（最多 300 张），点击或按 `←` / `→` 切换上一张 / 下一张。
- 快捷键（焦点不在输入框时生效）：`←` / `→` 翻页，`+` / `=` 放大，`-` 缩小，`0` 适应窗口，`1` 查看 100%，`R` 顺时针旋转 90°。
- 鼠标：双击在适应窗口与 100% 之间切换；放大后可拖拽平移；滚轮平移，`Ctrl + 滚轮` 以指针为中心缩放；全屏按钮进入 / 退出全屏；信息按钮显示像素尺寸、格式、文件大小与完整路径。
- “另存为”会复制原始图片文件（不重新编码），默认使用原文件名。

### 设置与缓存

- 打开方式：标题栏齿轮、`Ctrl+,`、应用菜单，或在引擎缺失时直接点击提示中的“配置引擎”。
- 可查看引擎状态（来源、版本、路径或缺失原因）、手动选择 / 自动检测引擎、查看缓存文件数与占用并一键清理。
- 应用窗口默认 1360 × 880，最小尺寸为 1120 × 700，以保证阅读区可用。

## 数据与隐私

- **不联网**：应用运行期间不会为文档预览或导出发起任何网络请求，也不包含遥测或自动更新。
- **本地路径**：
  - 用户数据目录：Electron 的 `userData` 目录（Windows 通常为 `%APPDATA%\EasyDoc`）；设置弹窗底部会显示实际路径。可用环境变量 `EASYDOC_USER_DATA_DIR` 覆盖（便于便携使用或测试）。
  - 设置与最近记录：`store.json`（引擎手动路径、最近 12 条记录）。
  - 应用缓存：`<userData>/easydoc-data/cache/pdf/`（版式 PDF 与元数据），临时任务目录：`<userData>/easydoc-data/temp/jobs/`。
- **缓存策略**：每次导出 / 转换使用独立临时目录并在结束后清理；启动约 4 秒后自动清理超过 24 小时的临时任务，并在 PDF 缓存超过 2 GB 时按最近访问时间淘汰旧文件。设置中的“清理缓存”只清空版式 PDF 缓存，不会删除最近记录或引擎设置。
- **安全设置**：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`；没有向渲染进程暴露 Node.js API，仅通过 `contextBridge` 暴露白名单 IPC。打包后渲染资源由 `easydoc://bundle/` 提供并附带 CSP；图片使用随机令牌的 `easydoc://asset/<token>` 访问，单张上限 250 MB。
- **外部链接**：Markdown 渲染禁用原始 HTML；外部链接仅允许 `http` / `https` / `mailto`，由系统默认浏览器打开，并阻止应用内导航。
- **关于 LibreOffice**：EasyDoc 只调用本机已有或你通过脚本准备的 LibreOffice 可执行文件；`npm run fetch:libreoffice` 是唯一主动联网的步骤，仅在你手动运行时下载官方 MSI。

## 开发、测试与打包

### 常用脚本

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 启动 Vite 开发服务器（`http://localhost:5183`，固定端口）并监听主进程 / preload 的 esbuild 重建；两侧首次构建完成后才启动 Electron，之后任一主进程侧文件变化会先关闭旧进程、再重启 Electron；渲染进程变更走 Vite HMR。关闭 EasyDoc 窗口即结束本次开发会话。 |
| `npm run build` | 同步 PDF.js 的 `cmaps` / `standard_fonts` 到 `src/renderer/public/pdfjs/`，Vite 构建渲染进程，esbuild 构建并压缩主进程与 preload 到 `out/`。 |
| `npm start` | 用 `out/` 生产资源启动 Electron（需先执行 `npm run build`）。 |
| `npm run typecheck` | `tsc --noEmit` 全量类型检查。 |
| `npm test` | 先构建，再用 `playwright-core` 驱动真实 Electron 进程运行端到端冒烟测试（见下文）。 |
| `npm run fixtures` | 在 `fixtures/` 生成示例 TXT、Markdown、DOCX、RTF 与 PNG / SVG 测试文件（仅用于手动体验，目录已忽略不入库）。 |
| `npm run icon` | 重新生成 `build/icon.png`、`build/icon.ico`、`build/icon-256.png`。 |
| `npm run fetch:libreoffice` | 下载并解包内置 Windows x64 转换引擎到 `resources/engines/win32/libreoffice/`（目录已忽略不入库）。 |
| `npm run dist` | 构建并打包当前平台的安装包（Windows 下为 NSIS 安装程序，输出到 `release/`）。 |
| `npm run dist:dir` | 构建并生成未打包的目录版（Windows 下为 `release/win-unpacked/EasyDoc.exe`），便于免安装试用。 |
| `npm run setup:windows` | Windows x64：安装 npm 依赖、下载并解包 LibreOffice、构建应用；适合开发前首次准备。 |
| `npm run release:windows` | Windows x64：一条命令完成依赖安装、引擎下载和 NSIS 安装包构建。 |

### 冒烟测试覆盖范围

```powershell
npm run typecheck
npm test
```

`scripts/smoke-test.mjs` 使用独立的临时 `userData` 目录启动构建后的应用，不会读写你的真实设置与缓存；所有测试文件在 `test-output/smoke/` 下生成，包括 `fixtures/`、`exports/`、`shots/` 截图与 `report.json`。测试包含两条分支：

- **未配置引擎**：验证 DOCX 快速预览、版式按钮禁用与提示条、导出引导、RTF 的引擎缺失页与明确的 `ensurePdf` 错误。
- **已配置引擎**（检测到内置 / 系统 LibreOffice 时）：额外验证 DOCX 版式预览、DOCX → PDF、DOCX → JPG 图片 ZIP、RTF → PDF 真实转换与版式渲染。

两种情况下都会验证的流程：

1. 欢迎页、引擎探测卡片、preload API 注入与 `contextIsolation`。
2. TXT 纸张预览 → 导出 PDF（校验 `%PDF-` 头）→ 导出 1 页 PNG 到文件夹（校验 PNG 签名与文件名）。
3. Markdown 标题 / 表格 / 引用 / 代码块渲染 → 导出 PDF → 自定义范围校验（`9-2` 非法、`1-2` 合法）→ 导出 ZIP（自动追加 `.zip`，校验包内 PNG 内容）。
4. 生成测试 PDF → PDF.js 渲染（校验画布尺寸）、缩放、适应页宽、页码跳转与“另存 PDF”。
5. DOCX 快速预览的标题、正文、表格与分页 DOM。
6. 设置弹窗的引擎状态、安装引导、缓存统计与清理缓存（文件数 / 字节数归零）。
7. 图片查看器：自定义协议加载、尺寸校验、信息面板、缩略图条切换、方向键翻页、缩放、另存为（与原文件逐字节一致）、SVG 单图显示。
8. 打开不存在文件的错误提示、最近记录同步、清理缓存后的状态。
9. 全程无 `pageerror` 与 `console.error`。

### 打包（electron-builder）

配置位于 [`electron-builder.yml`](easydoc/electron-builder.yml)：

- `appId: com.easydoc.app`，`productName: EasyDoc`，版本取 `package.json`。
- 只把 `out/**/*` 与 `package.json` 放入 `app.asar`（主进程、preload 已由 esbuild 打包，渲染层由 Vite 打包，不携带 `node_modules`）。资源通过 `easydoc://bundle/` 从 asar 内读取。
- `resources/engines/` 中存在的转换引擎会作为 `extraResources` 复制到安装目录的 `resources/engines/`；想让安装包自带引擎，请先运行 `npm run fetch:libreoffice`。
- Windows：`nsis` 安装包（x64，可选安装目录、桌面与开始菜单快捷方式、文件关联），输出 `release/EasyDoc-Setup-<version>-x64.exe`；未配置代码签名证书，下载 / 首次运行可能出现 SmartScreen 提示。
- 已声明 `.docx`、`.doc`、`.rtf`、`.odt`、`.pdf`、`.txt`、`.md`、`.markdown` 与全部受支持图片扩展名的文件关联。
- macOS（dmg / zip，`public.app-category.productivity`）与 Linux（AppImage / deb，`Office` 分类）目标已写入配置，但需在对应系统上构建（macOS 还需要开发者证书 / 公证才能分发），本项目未验证。`resources/engines/darwin` 与 `resources/engines/linux` 的内置引擎需要按 [`resources/engines/README.md`](easydoc/resources/engines/README.md) 手动准备。

```powershell
npm run setup:windows       # 首次准备：npm ci + 下载 / 解包 LibreOffice + 构建
npm run dist:dir            # 免安装目录版：release\win-unpacked\EasyDoc.exe
npm run dist                # NSIS 安装包：release\EasyDoc-Setup-0.1.0-x64.exe
# 或从全新克隆开始，一条命令直接准备并打包：
npm run release:windows
```

Windows 安装包命名格式为 `EasyDoc-Setup-<package.json 中的 version>-<架构>.exe`，例如当前版本生成 `release/EasyDoc-Setup-0.1.0-x64.exe`。版本号由 `package.json` 控制，架构由 `electron-builder.yml` 的 `win.target.arch` 控制；目录版固定输出到 `release/win-unpacked/`。

## Git 仓库与体积管理

EasyDoc 的 Git 仓库**只跟踪源码、配置、`package-lock.json`、文档、项目介绍截图与打包所需的小图标**。依赖、构建产物、转换引擎、测试输出与安装包一律不入库，避免把可重新生成的大文件放进 Git 历史。

以下为当前开发目录的实测占用（约数，单位按 Windows 显示口径；`release/` 是否包含引擎取决于打包前是否运行过 `npm run fetch:libreoffice`）：

| 路径 | 文件数 | 占用 | 内容 | 重新获取 / 生成方式 |
| --- | ---: | ---: | --- | --- |
| `node_modules/` | 12,648 | 约 640 MB | npm 依赖，含 `electron.exe`、`pdfjs-dist`、esbuild 等 | `npm ci` |
| `resources/engines/`（仅 `README.md` 入库） | 19,465 | 约 1.85 GB | LibreOffice 26.8.4 解包引擎（约 1.50 GB）与 `.cache/` 中的官方 MSI（约 359 MB） | `npm run fetch:libreoffice`，或改用系统安装的 LibreOffice |
| `release/` | 19,536 | 约 1.83 GB | `electron-builder` 的 NSIS 安装包与 `win-unpacked/` 目录版（含复制进去的引擎） | `npm run dist` / `npm run dist:dir` |
| `test-output/`、`*.log` | 58+ | 约 12 MB | 冒烟测试生成的 fixtures、导出文件、截图与日志 | `npm test` 按需生成，可随时删除 |
| `src/renderer/public/pdfjs/` | 185 | 约 1.9 MB | 从 `node_modules/pdfjs-dist` 同步的 `cmaps/` 与 `standard_fonts/` | `npm run build` 或 `npm run dev` 自动同步 |
| `out/` | 193 | 约 5 MB | Vite 渲染层与 esbuild 主进程 / preload 构建输出 | `npm run build` |
| `fixtures/` | — | — | `npm run fixtures` 生成的演示文档，仅用于手动体验 | `npm run fixtures` |

整个目录当前约 52,000 个文件、4.33 GB；按当前文件清单计算，Git 仅跟踪 68 个文件、约 1.45 MB（含 4 张用于 GitHub 项目介绍的截图）。忽略规则见 [`easydoc/.gitignore`](easydoc/.gitignore)；由于 `resources/engines/README.md` 需要入库，`resources/engines/` 采用“忽略全部 + 单独放行 README”的写法。不建议把引擎或安装包放进 Git LFS，交由脚本按需下载更省空间。

在仓库根目录执行以下 PowerShell 可随时复核将进入版本库的文件数与体积：

```powershell
$files = git ls-files --cached --others --exclude-standard
"文件数: $($files.Count)"
"合计: {0:N2} MB" -f (($files | ForEach-Object { (Get-Item -LiteralPath $_).Length } | Measure-Object -Sum).Sum / 1MB)
```

### 其他人从零准备并打包

```powershell
git clone <仓库地址> EasyDocProject
cd EasyDocProject\easydoc

# 1. 按 package-lock.json 安装依赖（约 640 MB，其中 Electron 二进制在安装时下载）
npm ci

# 2. 可选：下载并解包内置 LibreOffice 引擎（下载约 359 MB，解包后约 1.5 GB）
#    不执行也能打包，只是安装包不带引擎，使用者需自备系统 LibreOffice
npm run fetch:libreoffice

# 3. 构建源码；同时自动把 PDF.js 的 cmaps / standard_fonts 同步到被忽略的 src/renderer/public/pdfjs/
npm run build

# 4.（可选）类型检查与端到端冒烟测试，测试产物写入被忽略的 test-output/
npm run typecheck
npm test

# 5. 打包：NSIS 安装包或免安装目录版，输出到被忽略的 release/
npm run dist        # release/EasyDoc-Setup-<version>-x64.exe
# npm run dist:dir  # release/win-unpacked/EasyDoc.exe
```

> 注意：
> - 请不要从别人的机器拷贝 `node_modules/`；用 `npm ci`（或 `npm install`）按锁文件还原，`pdfjs-dist` 版本已固定在 `package-lock.json`。
> - `node_modules/`、`resources/engines/`（除 README）、`out/`、`release/`、`test-output/`、`fixtures/`、`src/renderer/public/pdfjs/` 都可以删除后重新生成。
> - `.gitignore` 只对尚未被跟踪的文件生效。如果大文件已被提交进历史，先 `git rm -r --cached <路径>` 并提交，再用 `git filter-repo` 等工具重写历史，仓库体积才会真正下降。

## 项目结构

```text
easydoc/
├─ build/                     应用图标（icon.ico / icon.png / icon-256.png）
├─ docs/screenshots/          GitHub README 项目介绍截图（小型、刻意入库）
├─ resources/engines/         内置转换引擎目录（仅 README.md 入库，其余全部被忽略）
├─ scripts/
│  ├─ build.mjs               生产构建（syncPdfAssets + Vite + esbuild）
│  ├─ dev.mjs                 开发启动器（Vite 中间件 + esbuild watch + Electron 重启）
│  ├─ fetch-libreoffice.mjs   下载 / 校验 / 解包 LibreOffice（Windows x64）
│  ├─ make-fixtures.mjs       生成演示文件（TXT / MD / DOCX / RTF / PNG / SVG）
│  ├─ make-icon.mjs           生成应用图标（无外部依赖）
│  └─ smoke-test.mjs          Playwright Electron 端到端冒烟测试
├─ src/
│  ├─ shared/                 主进程 / preload / renderer 共享类型与纯函数
│  │  ├─ types.ts             EasyDocApi 与数据结构契约
│  │  ├─ format.ts            格式识别、字节 / 时间格式化、页码范围解析
│  │  └─ markdown.ts          HTML 安全的 Markdown 渲染
│  ├─ main/
│  │  ├─ index.ts             单实例、窗口、菜单、外部文件队列、启动流程
│  │  ├─ ipc.ts               全部 IPC handler
│  │  ├─ protocol.ts          easydoc://bundle 与 easydoc://asset、CSP、MIME
│  │  └─ core/
│  │     ├─ engine.ts         LibreOffice 探测、手动指定、优先级管理
│  │     ├─ lo.ts             串行转换队列、独立 profile、超时终止进程树
│  │     ├─ pdf.ts            生成 / 缓存版式 PDF、导出 PDF
│  │     ├─ text-pdf.ts       TXT / Markdown 的打印 HTML 模板
│  │     ├─ exports.ts        图片导出（ZIP / 文件夹）与另存
│  │     ├─ files.ts          文件校验、图片令牌、文本解码、同目录图片
│  │     ├─ cache.ts          PDF 缓存、临时任务、清理与容量淘汰
│  │     └─ store.ts          store.json（最近记录、手动引擎路径）
│  ├─ preload/index.ts        contextBridge 白名单 API
│  └─ renderer/
│     ├─ index.html
│     └─ src/
│        ├─ App.tsx           全局状态、拖拽、菜单、最近记录、引擎订阅
│        ├─ components/       TitleBar / Sidebar / Welcome / Workspace 及查看器与弹窗
│        ├─ lib/pdf.ts        PDF.js worker 与加载封装
│        └─ styles/           设计变量与各区域样式
├─ .gitignore                 忽略依赖、构建输出、引擎、测试产物
├─ electron-builder.yml       打包配置（Windows NSIS / macOS / Linux）
├─ vite.config.mts             渲染进程构建配置
└─ package.json
```

> 提示：新克隆的仓库中没有 `out/`、`release/`、`node_modules/`、`resources/engines/`（除 README）与 `src/renderer/public/pdfjs/`，按[其他人从零准备并打包](#其他人从零准备并打包)执行即可补齐。

## 已知限制与验证状态

### 功能边界

- **只读**：不提供文档编辑、批注、表单填写、文字搜索、打印预览或回写原文件。
- **单文档视图**：一次只阅读一个文件；切换文件会离开当前文档。
- **Word 版式**：版式预览依赖本机 LibreOffice 的渲染结果，不等同于 Microsoft Word 的像素级输出；复杂字体、嵌入对象、宏与域可能表现不同。快速预览（`docx-preview`）只还原常见结构，不保证与打印版式一致。
- **转换队列**：LibreOffice 转换在主进程内串行执行，单任务超时 3 分钟并终止进程树；超时或失败时会在界面给出错误，可重试。扫描版 PDF 与超大文档会占用更多内存与时间。
- **PDF**：不支持受密码保护的 PDF；页面在渲染进程按需生成画布，数百页的超大 PDF 首次滚动可能较慢。
- **文本**：预览最多读取 24 MB、显示前 400,000 个字符（超出会截断并提示）；转 PDF 时仍使用完整文本，但同样受 24 MB 限制。极端编码仅做 UTF-8 / UTF-16 BOM / GB18030 回退与 Latin-1 兜底。
- **导出图片**：逐页在渲染进程用 Canvas 渲染，300 DPI 的长文档会明显更慢且占用更多内存；导出上限与校验见上文。
- **Markdown**：不加载任何远程图片（替换为文字占位），不渲染内嵌 HTML，不支持脚注 / 数学公式等扩展语法；链接只在用户点击时交给系统浏览器。
- **安装包**：未配置代码签名与自动更新；Windows 安装包的文件关联会在安装时写入，卸载时由 electron-builder 的 NSIS 脚本处理。

### 验证状态（如实说明）

以下为本次交付在 **Windows 11 x64（Node v24.14.1）** 上实际执行过的验证：

- `npm run typecheck`、`npm run build` 通过。
- `npm test` 冒烟测试在“未配置引擎”分支通过，截图见 `test-output/smoke/shots/`。
- **LibreOffice 26.8.4 内置引擎**：`npm run fetch:libreoffice` 真实下载官方 MSI、校验 SHA-256 并解包成功；`npm test` 在“已配置引擎”分支验证了 DOCX 版式预览、DOCX 导出 PDF / JPG ZIP 与 RTF → PDF 真实转换。
- **开发模式**：`npm run dev` 启动 Vite 与 Electron 并加载 `http://localhost:5183`，渲染层核心流程可用；主进程重建会重启 Electron。
- **打包目录版**：`npm run dist:dir` 生成 `release/win-unpacked/EasyDoc.exe` 并可启动；打包后的 `easydoc://bundle`、PDF.js 渲染、内置引擎探测与导出经启动探针验证。
- **NSIS 安装包**：`npm run dist` 的产物与构建结果见交付说明（实际结果以本次交付记录为准）。

以下内容 **未在本机验证**，请按需自行确认：

- macOS（dmg / zip、签名、公证）与 Linux（AppImage / deb、桌面集成）的构建与运行；Linux 上还需系统提供 `soffice` 或手动放置 `resources/engines/linux`。
- NSIS 安装包安装 / 卸载 / 文件关联写入的完整交互流程（如仅验证了目录版，会在交付说明中注明）。
- Microsoft Word 各种复杂真实文档的版式保真度；本测试使用脚本生成的 DOCX 与 RTF 样例。
- Windows 以外的真实系统 LibreOffice 安装路径与版本差异（代码中已列出常见候选路径）。
- 受密码保护 / 损坏 PDF、超大 PDF、300 DPI 多页长文档的性能与内存表现；仅验证了脚本生成的样例与 96 DPI 导出。

## License

[MIT](easydoc/LICENSE) © 2026 EasyDoc

# 内置转换引擎目录

EasyDoc 的 Word 版式预览与 Word → PDF / 图片导出由本机 LibreOffice 完成。
应用启动时按以下顺序寻找引擎：

1. 设置中手动指定的 `soffice` 程序
2. 环境变量 `EASYDOC_SOFFICE_PATH`
3. 本目录下的内置引擎（开发时读取 `resources/engines/`，打包后读取安装目录的 `resources/engines/`）
4. 系统安装的 LibreOffice

## Windows（x64）

```powershell
npm run fetch:libreoffice
```

脚本会下载官方 MSI、校验 SHA-256，并用 `msiexec /a` 解包到：

```text
resources/engines/win32/libreoffice/program/soffice.exe
```

不写系统目录、不需要管理员权限。`resources/engines/` 下除本 `README.md` 外的所有内容（各平台引擎、`.cache/` 缓存与临时解包目录）均被根目录 `.gitignore` 忽略，不会进入 Git 仓库；克隆仓库后按需重新下载 / 解包即可。

## macOS / Linux

脚本不自动准备这两个平台；可直接安装系统 LibreOffice，或手动放入：

- macOS：`resources/engines/darwin/LibreOffice.app/Contents/MacOS/soffice`
- Linux：`resources/engines/linux/libreoffice/program/soffice`

内置目录同样被 `.gitignore` 忽略（仅本 README 入库）；`npm run dist` 会把本目录中实际存在的引擎一并打包（`extraResources`）。
没有引擎时，EasyDoc 仍可预览 DOCX（快速预览）、PDF、文本、Markdown 与图片。

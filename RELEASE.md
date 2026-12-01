## v0.9.9（2026-12-01）

### 新增

- 支持多项目素材库管理，每个项目拥有独立的任务列表、Agent 对话和收藏夹分类，可在顶栏快捷切换、新建、重命名和删除项目。
- 命令行工具 `gpt-image-playground` 新增 `project` 与 `collection` 子命令，并在 `generate` 和 `history` 中支持 `--project`、`--collection` 与 `--all-projects` 参数，同步更新随附 Skill。

### 变更

- 桌面客户端版本检查切换至 `jiawenjun450-tech/gpt_image_playground` 仓库，默认关闭启动自动检查更新；用户可在「设置 → 关于」或更新弹窗中手动检查更新并点击「下载新版本」直接下载 Windows 安装包。

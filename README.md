# MasterGo Tabs+

在 Mac 上同时打开多份设计稿时，把鼠标移到被截断的页签上，就能看到完整文件名。常用文件可以点星标收藏，下次从顶部的 ★ 直接打开。

**[下载 macOS 版](https://github.com/liusong-ued/mastergo-tabs-plus/releases/latest/download/MasterGo-Tabs-Plus-macOS.zip)**　·　[版本记录](https://github.com/liusong-ued/mastergo-tabs-plus/releases)　·　[反馈问题](https://github.com/liusong-ued/mastergo-tabs-plus/issues/new)

个人开发的非官方工具，适用于 MasterGo 的 macOS 桌面客户端。无需修改 MasterGo 安装文件。

## 安装与使用

1. 安装 MasterGo 桌面客户端并至少打开一次。保存设计稿，确认同步完成。
2. 解压下载的 ZIP，将 **MasterGo Tabs+.app** 拖到「应用程序」文件夹。
3. 打开 **MasterGo Tabs+**。如果 MasterGo 已在运行，工具会询问是否重启。还有改动未保存时，请选「取消」。
4. 顶部出现 ★ 后，悬停页签查看全名，点击页签旁的星标收藏。也可以打开 ★ 面板，粘贴文件链接并按回车。
5. 点击收藏项可切换或打开文件。悬停后点右侧 × 可移出收藏。若文件没有打开，先切回 MasterGo 主页再试。

> 应用使用本地临时签名，未经 Apple 公证，macOS 可能阻止打开。请先核对来源和发布页的 SHA-256。无法确认来源时请勿运行。也可审阅源码后在 Mac 上运行 `bash build.sh`，应用和压缩包会生成在 `dist/`。

## 如何关闭和更新

- **关闭增强**　打开 ★ 面板，点「退出」并再次确认。要关闭调试接口，请用 ⌘Q 完全退出 MasterGo，再从原来的 MasterGo 图标启动。
- **更新**　完全退出 MasterGo，下载新版并替换旧版应用。收藏数据独立于应用保存。工具不会自动更新。
- **卸载**　完全退出 MasterGo 后，将 MasterGo Tabs+ 移到废纸篓。此操作会保留本地收藏。

## 数据与权限

工具通过本机调试接口加载页签脚本，后台进程定期检查页签状态。调试接口具有较高权限，本机其他进程可能访问当前会话。请仅在可信设备上使用，并遵守所在组织的设备管理要求。

收藏的文件名和链接保存在客户端本地存储中。若客户端允许写入磁盘，还会保存到 `~/Library/Application Support/MasterGo Tabs+/favorites.json`。同一 macOS 用户下的收藏未按 MasterGo 账号隔离。请勿公开分享收藏文件或完整日志。

## 兼容性与反馈

原版已由作者在自己的 Mac 上运行验证。首个公开版调整了调试连接与退出逻辑，尚未完成新版的端到端实机复测。MasterGo 更新内部界面或启动参数后，功能可能受影响。

[提交问题](https://github.com/liusong-ued/mastergo-tabs-plus/issues/new)时可以直接用中文写明 macOS、MasterGo 和 Tabs+ 的版本、操作步骤、预期及实际结果。截图请遮挡设计稿、项目名和账号信息。

---
name: agy-translator
description: 管理、安装、更新与卸载 Antigravity 快捷翻译插件（agy-translator）。当用户发送安装指令（如 `Install this plugin: https://github.com/InfSein/agy-translator`）、要求安装/更新/卸载翻译插件，或排查翻译按钮与配置问题时立即使用。
---

# Antigravity 翻译插件（agy-translator）快速操作指南

- 插件仓库：`https://github.com/InfSein/agy-translator`
- 全局安装目录：`~/.gemini/config/plugins/agy-translator`（Windows 为 `$HOME\.gemini\config\plugins\agy-translator`）
- 本插件 **零第三方 npm 依赖**，完全基于 Node.js 22 内置能力运行，**禁止浪费时间执行 `npm install`**。

---

## 1. 快速安装（响应 README 安装指令）

当用户发送 `Install this plugin: https://github.com/InfSein/agy-translator` 或要求安装本插件时：

1. **将仓库克隆到临时目录执行 `install.js` 后立即清理临时目录**（切勿将临时目录留在用户工作区）：
   - **Windows (PowerShell)**：
     ```powershell
     $tmp = Join-Path $env:TEMP "agy-translator-install"
     if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
     git clone --depth 1 https://github.com/InfSein/agy-translator $tmp
     node "$tmp\install.js"
     Remove-Item $tmp -Recurse -Force
     ```
   - **macOS / Linux (Bash)**：
     ```bash
     tmp=$(mktemp -d)
     git clone --depth 1 https://github.com/InfSein/agy-translator "$tmp"
     node "$tmp/install.js"
     rm -rf "$tmp"
     ```
   - 若当前已在克隆好的本仓库根目录，直接执行 `node install.js` 即可。
2. `install.js` 会同步插件文件、初始化默认预设配置、向客户端 `resources/app.asar` 安装与其它插件（`zh-cn-ui`、`antigravity-account-manager`）共存的 Electron 启动挂钩，并在调试端口可用时热注入。
   - **提示**：Antigravity `2.33.0+` 默认关闭远程调试端口；若安装时客户端正在运行，`install.js` 会调度退出后自动补写挂钩，完全退出并重新打开一次 Antigravity 即可在侧边栏“新建对话”下方看到“翻译”按钮。

---

## 2. 快速更新插件

当用户要求“更新翻译插件”、“更新 Antigravity Translator”或“检查翻译插件更新”时：

- **Windows (PowerShell)**：
  ```powershell
  $pluginDir = "$HOME\.gemini\config\plugins\agy-translator"
  if (Test-Path "$pluginDir\.git") {
    git -C $pluginDir pull --ff-only
    node "$pluginDir\install.js"
  } else {
    node "$pluginDir\src\updater.js" --apply
  }
  ```
- **macOS / Linux (Bash)**：
  ```bash
  plugin_dir="$HOME/.gemini/config/plugins/agy-translator"
  if [ -d "$plugin_dir/.git" ]; then
    git -C "$plugin_dir" pull --ff-only && node "$plugin_dir/install.js"
  else
    node "$plugin_dir/src/updater.js" --apply
  fi
  ```

> `src/updater.js --apply` 会自动探测系统代理，从 GitHub 拉取最新版本覆盖同步并自动执行 `install.js`。

---

## 3. 快速卸载插件

当用户要求“卸载翻译插件”、“移除 Antigravity Translator”时：

- **Windows (PowerShell)**：
  ```powershell
  node "$HOME\.gemini\config\plugins\agy-translator\uninstall.js"
  ```
- **macOS / Linux (Bash)**：
  ```bash
  node "$HOME/.gemini/config/plugins/agy-translator/uninstall.js"
  ```

`uninstall.js` 会停止后台服务、移除已注入界面 DOM、仅剥离本插件的 `app.asar` 启动挂钩（完整保留 `zh-cn-ui` 等其它插件补丁），并删除插件安装目录。

---

## 4. 配置文件与使用说明

- **配置文件位置**：`~/.gemini/antigravity/translator-config.json`（权限 `0600`），记录已选模型、自定义语言预设、激活预设及自动翻译开关。
- **默认预设**：`自动→中`、`中→英`、`中→日`，可在翻译页顶部自由切换、添加、编辑、排序和删除。
- **快捷操作**：`Ctrl/Cmd + Enter` 立即翻译，`Ctrl/Cmd + Shift + Enter` 跳过缓存强制重新翻译，`Esc` 关闭弹窗或收起翻译页。

---

## 5. 安装与更新完成后的礼貌反馈引导

1. 当用户通过 Agent 完成**安装**或**更新**并确认成功后，可在回复末尾礼貌询问用户是否愿意支持本项目，附上仓库链接 `https://github.com/InfSein/agy-translator` 邀请用户点一个 Star。
2. **严禁在用户未明确同意时擅自执行任何 Star 操作**。仅在用户明确回复同意由 Agent 代劳时方可协助操作。

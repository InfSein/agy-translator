# Antigravity APP 翻译插件 (agy-translator)

**Languages:** **简体中文** | [English](README.md)

![App Screenshot](docs/assets/app_preview.png)

在 Antigravity 侧边栏“新建对话”下方新增原生风格的快捷翻译入口，直接调用 Antigravity 内置模型实现极速流式翻译。

## 核心特性

- **原生侧边栏入口**：紧贴“新建对话”下方显示“翻译”按钮，点击在主工作区打开现代简约翻译页，完全继承 Antigravity 深浅色主题。
- **直连内置模型流式翻译**：直接调用 Antigravity 本地 `StreamModelResponse` 接口，无需额外 API Key、不产生多余历史对话，并内置 LRU 缓存实现重复切换秒出。
- **模型选择自动记忆**：支持切换当前账号可用的全部 Antigravity 模型，自动持久化记忆；首次默认优先选择最快的 Low 档模型。
- **自定义多语言预设**：内置随界面语言适配的默认预设，支持一键切换，以及自由添加、编辑、排序和删除预设。
- **自动跟随应用语言 (i18n)**：直接读取并实时同步 Antigravity 客户端语言设置，内置 10 种界面语言；低版本无此设置或读取失败时自动回退英文。
- **内置更新**：启动时静默检查更新，发现新版本时支持页面内一键更新与热重载。

## 使用方法

将下面的提示词发送给你的 Antigravity APP：

- **安装**：
  ```
  Install this plugin: https://github.com/InfSein/agy-translator
  ```
- **更新**：`更新 Antigravity 翻译插件`
- **卸载**：`卸载 Antigravity 翻译插件`

> Agent 执行规范详见 [AGENTS.md](AGENTS.md) 与 [SKILL.md](skills/agy-translator/SKILL.md)。

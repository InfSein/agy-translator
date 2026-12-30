# 架构说明 (ARCHITECTURE.md)

## 模块与文件职责

- `plugin.json`：定义 Antigravity 插件元数据、图标与推荐指令。
- `package.json`：定义插件版本号与零依赖测试/安装脚本。
- `hooks.json`：注册 `SessionStart` 生命周期钩子，客户端更新后自动检测修复启动挂钩。
- `sidecars/manager/sidecar.json` / `sidecars/manager/main.mjs`：后台伴随进程，负责启动挂钩自检修复及 CDP 兼容通道。
- `scripts/session_hook.js`：会话启动时的挂钩自愈与 CDP 热注入触发脚本。
- `src/constants.js`：集中管理路径、仓库元数据、应用状态存储（`app_storage.json` / `agy.locale`）、ASAR 挂钩标记、Bridge 前缀与前端选择器常量。
- `src/i18n.js`：集中管理 10 种界面语言（英文、简繁中文、日、韩、西、法、德、葡、俄）的 UI 词条、语言展示名及简称映射，提供 BCP-47 规范化与英文回退。
- `src/languages.js`：维护支持语言列表、按界面语言生成的默认预设、预设校验规范化、极简翻译提示词构建与默认高速模型挑选策略。
- `src/config_store.js`：原子读写用户持久化配置（保存于 `~/.gemini/antigravity/translator-config.json`），并直接读取 Antigravity `app_storage.json` 中的 `agy.locale`（读取失败或低版本无此设置时默认回退英文）。
- `src/http_client.js`：零依赖代理自适应 HTTP/HTTPS 客户端（支持环境变量代理、Windows 注册表代理与 CONNECT 隧道）。
- `src/updater.js`：负责静默版本检查（语义化版本比对）以及基于 Git / GitHub Zip 的一键更新与 CLI `--apply` 更新。
- `src/boot_hook_installer.js`：无损向 Antigravity `resources/app.asar` 写入/剥离独立标记行，支持与 `zh-cn-ui`、`antigravity-account-manager` 共存及退出后自动补写。
- `src/bridge_handler.js`：统一封装前后端 Bridge 业务分发（状态读取、配置保存、检查/执行更新）与启动静默检查调度。
- `src/main_boot_hook.js`：运行于 Electron 主进程的启动挂钩，监听 `web-contents-created` 向主窗口注入翻译界面并响应更新热重载。
- `src/cdp_injector.js`：当存在 `DevToolsActivePort` 调试端口时提供 WebSocket CDP 热注入与双向桥接兼容。
- `src/ui_script.js`：构建前端注入脚本，在“新建对话”下方挂载原生风格“翻译”按钮，并在主工作区渲染流式翻译面板、模型选择器、语言预设管理弹窗与更新横幅。
- `install.js` / `uninstall.js`：一键安装与无痕卸载脚本。
- `skills/agy-translator/SKILL.md` / `AGENTS.md` / `README.md` / `README.zh.md`：项目说明与 Agent 快速安装/更新/卸载指南。
- `test_suite.js`：自动化测试套件，覆盖配置持久化、预设规范化、模型优选、多插件 ASAR 挂钩共存、更新比对及前端注入脚本语法验证。

## 模块调用关系

```mermaid
flowchart TD
    subgraph Antigravity Desktop App
        UI["渲染进程 DOM (新建对话下方按钮 + 主工作区翻译页)"]
        LS["本地语言服务 (LanguageServerService)"]
    end

    subgraph Plugin Core
        BOOT["主进程挂钩 (src/main_boot_hook.js)"]
        HOOK["ASAR 挂钩安装器 (src/boot_hook_installer.js)"]
        SIDE["伴随进程 (sidecars/manager/main.mjs)"]
        CDP["CDP 兼容注入 (src/cdp_injector.js)"]
        BRIDGE["公共通信桥接 (src/bridge_handler.js)"]
        UIS["前端注入脚本 (src/ui_script.js)"]
        LANG["语言与预设工具 (src/languages.js)"]
        I18N["多语言国际化 (src/i18n.js)"]
        CFG["配置与应用语言读取 (src/config_store.js)"]
        UPD["静默检查与更新 (src/updater.js)"]
        HTTP["代理 HTTP 客户端 (src/http_client.js)"]
    end

    BOOT -- "web-contents-created / executeJavaScript" --> UI
    BOOT --> BRIDGE
    BOOT --> HOOK
    SIDE --> CDP
    SIDE --> HOOK
    CDP --> BRIDGE
    BRIDGE --> UIS
    BRIDGE --> CFG
    BRIDGE --> UPD
    UIS --> LANG
    UIS --> I18N
    LANG --> I18N
    CFG --> I18N
    UI -- "GetCascadeModelConfigData / StreamModelResponse" --> LS
    UI -- "Bridge (保存配置 / 检查更新)" --> BRIDGE
    UPD --> HTTP
    UPD --> CFG
```

## 关键设计决定与原因

1. **前端直连 `LanguageServerService/StreamModelResponse` 流式翻译**：
   - 原因：Antigravity 本地语言服务直接暴露了 `GetCascadeModelConfigData`（获取当前账号全部可用模型）与 `StreamModelResponse`（Connect-RPC 服务端流式纯模型调用接口，无需创建对话、不加载 Agent 工具上下文）。由渲染进程同源直连本地回环接口，消除了跨进程中转开销，配合 `AbortController`、LRU 缓存和 `requestAnimationFrame` 批量渲染获得最快响应速度。
2. **默认自动优选最快的 Low 档模型并支持记忆**：
   - 原因：翻译任务对首字延迟（TTFT）极其敏感。用户首次打开时自动挑选最快可用 Low 档模型（优先 Hydrogen / Helium / Carbon Low），一旦用户手动切换模型即持久化至 `~/.gemini/antigravity/translator-config.json`，下次打开自动恢复。
3. **Electron 主进程挂钩多插件共存**：
   - 原因：Antigravity `2.33.0+` 默认关闭远程调试端口。本插件使用独立标记 `/*__AGY_TRANSLATOR_BOOT_HOOK__*/` 并追加在所有已有 `/*__AGY_*_BOOT_HOOK__*/` 行之后，卸载时仅剥离自身行，保证与 `zh-cn-ui`、`antigravity-account-manager` 互不覆盖。
4. **零外部 npm 依赖**：
   - 原因：完全使用 Node.js 22 内置能力与浏览器原生 Fetch Streams API，保证 Agent 克隆后一步 `node install.js` 即可完成部署。
5. **直接跟随 Antigravity 客户端显示语言（默认回退英文）**：
   - 原因：后端启动注入与 `get_state` 直接读取 Antigravity `app_storage.json` 中的 `agy.locale`，渲染进程同时通过 `window.nativeStorage.getItems()` 与 `onChanged` 实时同步语言切换，无需重启。当客户端版本过低没有该设置或读取异常时，统一回退英文界面。

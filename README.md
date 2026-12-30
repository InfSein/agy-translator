# Antigravity APP Translator

**Languages:** [简体中文](README.zh.md) | **English**

![App Screenshot](docs/assets/app_preview.png)

Fast, native-style translation right inside Antigravity APP — powered directly by your Antigravity models with real-time streaming, remembered model choice, and customizable language presets.

## Features

- **Native Sidebar Entry**: Adds a **Translate** (`翻译`) button directly below **New Conversation** in the left sidebar.
- **Direct Antigravity Model Streaming**: Streams translations directly through Antigravity's own `StreamModelResponse` API — no external API keys, no extra conversations cluttering your sidebar, and 0ms instant hits for cached translations.
- **Remembered Model Picker**: Choose any model available in your Antigravity account; your selection is saved automatically across restarts (defaults to the fastest Low-tier model).
- **Flexible Language Presets**: Ships with locale-aware default presets out of the box. Switch with one click, or add, edit, reorder, and delete presets freely.
- **Native Multi-Language UI (i18n)**: Automatically follows your Antigravity APP display language (`agy.locale`) in real time across 10 languages, falling back to English on older versions or if unreadable.
- **Built-in Updater**: Silently checks for updates on startup and supports one-click in-app updates.

## How To Use

Send one of the following messages to your Antigravity APP:

- **Install**:
  ```
  Install this plugin: https://github.com/InfSein/agy-translator
  ```
- **Update**: `Update Antigravity Translator plugin`
- **Uninstall**: `Uninstall Antigravity Translator plugin`

> For AI agents: see [AGENTS.md](AGENTS.md) and [SKILL.md](skills/agy-translator/SKILL.md) for fast zero-dependency install, update, and uninstall instructions.

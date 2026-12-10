# GameShelf

**A minimal, offline personal game journal — covers, scores, grades, and a few honest words.**
**极简的离线个人游戏记录本 —— 封面、评分、等级，和几句真心话。**

<p>
  <img alt="Electron" src="https://img.shields.io/badge/Electron-38-2b2e3a?logo=electron&logoColor=white">
  <img alt="React" src="https://img.shields.io/badge/React-18-20232a?logo=react&logoColor=61dafb">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white">
  <img alt="Vite" src="https://img.shields.io/badge/Vite-7-646cff?logo=vite&logoColor=white">
  <img alt="Tailwind" src="https://img.shields.io/badge/Tailwind-4-38bdf8?logo=tailwindcss&logoColor=white">
  <img alt="Platform" src="https://img.shields.io/badge/macOS%20%7C%20Windows-supported-success">
  <img alt="Storage" src="https://img.shields.io/badge/storage-IndexedDB%20%2B%20local%20files-informational">
</p>

![GameShelf library](docs/screenshots/library.jpg)

---

## English

### What this is

GameShelf is **not** a game database, **not** a launcher, **not** a social network. It is a private notebook for the games you actually played: what it was, where you played it, what you thought, and how much you liked it. Everything stays on your own disk — no account, no server, no telemetry.

### Only eight fields

| Field | Detail |
| --- | --- |
| Title | Free text, Chinese or English — whatever you type is what gets saved |
| Cover | Picked from **Baidu Image Search**, downloaded and stored locally |
| Platform | 39 platforms in 8 groups: PC / DOS / PC-98 / MSX / Amiga · FC / SFC / N64 / NGC / Wii / Wii U / Switch / Switch 2 · GB / GBC / GBA / NDS / 3DS · MD / SS / DC / GG · PS1–PS5 / PSP / PSV · Xbox / 360 / One / Series X/S · Arcade / NEOGEO · iOS / Android / Other |
| Genre | RPG, ARPG, JRPG, Action, Action-Adventure, Open World, FPS, TPS, Strategy, Simulation, Survival-Crafting, Roguelike, Racing, Sports, Fighting, Puzzle, Rhythm, Visual Novel, Adventure, Other |
| Score | 0–10 in 0.5 steps; unrated stays "unrated" (never silently 0) |
| Grade | S / A / B / C / D, chosen by hand, fully independent from the score |
| Completed | Completed / Not completed — nothing else |
| Notes | One free-form textarea, no character limit, no extra note fields |

Nothing about publishers, release dates, playtime, achievements, tags, wishlists, friends, or Steam sync — on purpose.

### Four screens

- **Library** — a 2:3 cover wall in three cover sizes (small / medium / large). Instant name search, combinable filters (platform, genre, score range, grade, completion), five sort modes including your own manual ranking. Click a card for the full record.
- **My Ranking** — two live modes: **by grade** (S/A/B/C/D groups) and **by score** (0.5-point tiers from 10.0 downwards). Drag a card onto another group to change its grade, or onto another score tier to rewrite its score; drag inside a group to reorder. Everything saves on drop. Same filters as the library, plus **Add game** without leaving the page.
- **Data board** — KPI cards, grade / platform / genre / score distribution, a 12-month acquisition rhythm, best score, latest additions, missing-cover worklist, and completeness.
- **Data** — JSON backup (covers embedded as Base64), JSON restore (merge or overwrite), CSV export for Excel, plus the real storage paths with one-click open.

### Covers come from Baidu, and only Baidu

The cover picker runs a real Baidu Image Search inside the app. The default keyword is **game name + platform + game cover**, and results are shown in a 2:3 grid. **Hover any image → a gold "Set as cover" button appears → clicking it opens the crop editor.** Drag the picture to reframe, scroll or use the slider to zoom: it defaults to filling the 2:3 frame, zooms in up to 4×, and now zooms **out** past the fill point all the way to "show the whole picture" (letterboxed in dark, nothing cropped) — plus one-click **Fill** / **Show all** and double-click reset. A live shelf preview sits beside it. Confirm and it is rendered at 600×900, saved as JPEG into `covers/`, so the original URL going dead changes nothing. Nothing is written until you confirm — cancelling leaves no orphan files.

There is also a **"Pick in webpage"** mode: a real Baidu Images browser window opens, and hovering an image there summons the same floating "Set as cover" button, which sends the pick back to the same crop editor. Local image upload goes through it too.

No SteamGridDB, IGDB, RAWG, or Steam API is involved anywhere in this project.

### Run it

**macOS**

```bash
npm install
npm start          # build the renderer, then launch Electron
```

**Windows**

```powershell
npm install
npm start
```

Or just double-click `start-windows.bat` — it installs dependencies on first run (with a China-friendly Electron mirror), then builds and launches every time. Node.js 18+ required.

**Windows installer (no build, no console window)**

Download `GameShelf-Setup-x.y.z.exe` from [Releases](https://github.com/stan-hypnos/gameshelf/releases), run it once, then launch from the desktop / Start-menu shortcut. User data lives in `%APPDATA%\GameShelf`, so reinstalling or upgrading never touches your library.

Optional packaging from source: `npm run dist` → `release/mac-arm64/GameShelf.app` (or `release/win-unpacked/` on Windows).

### Where your data lives

| | macOS | Windows |
| --- | --- | --- |
| Records (IndexedDB) | `~/Library/Application Support/GameShelf/IndexedDB/` | `%APPDATA%\GameShelf\IndexedDB\` |
| Cover files | `~/Library/Application Support/GameShelf/covers/` | `%APPDATA%\GameShelf\covers\` |

Export JSON regularly — it contains everything, covers included, and restores on another machine. The Data screen shows these paths and opens them for you.

### Stack

Electron 38 · React 18 · TypeScript · Vite 7 · Tailwind CSS 4 · native IndexedDB.

The renderer is served over a custom secure protocol (`app://gameshelf`) instead of `file://`, which is what keeps IndexedDB usable and stable. The main process handles Baidu search, image proxying/thumbnailing, cover download & re-encoding, and native file dialogs.

### Screens

| Detail | Add / edit | Baidu cover search |
| --- | --- | --- |
| ![Detail](docs/screenshots/detail.jpg) | ![Form](docs/screenshots/form.jpg) | ![Covers](docs/screenshots/cover-search.jpg) |

| Ranking | Data & backup |
| --- | --- |
| ![Ranking](docs/screenshots/ranking.jpg) | ![Data](docs/screenshots/data.jpg) |

### Tests

```bash
npm run build
node tools/e2e.cjs          # 19 end-to-end checks against a real Electron window
node tools/probe-fix172.cjs # targeted checks for the storage/timing fixes
```

Covers: required-title guard, create/edit/delete (with confirmation), score/grade independence, detail view, search, combined filters, sorting, drag-to-reorder with persistence, reload persistence, real Baidu results, hover-to-pick cover with cropping, JSON export / overwrite import / merge import, CSV export. Tests use a temporary profile and never touch your real library.

---

## 中文

### 这是什么

GameShelf **不是**游戏数据库，**不是**启动器，**不是**社区。它只是一本私人账本：记录你真正玩过的游戏——是什么、在哪玩的、怎么想的、有多喜欢。数据全部留在你自己的硬盘上，不要账号、不要服务器、不上传任何东西。

### 只有八个字段

| 字段 | 说明 |
| --- | --- |
| 游戏名称 | 自由文本，中英文随意，输入什么就存什么 |
| 游戏封面 | 来自**百度图片**，选中后下载并保存到本地 |
| 游戏平台 | 39 个平台分 8 组：PC / DOS / PC-98 / MSX / Amiga · FC / SFC / N64 / NGC / Wii / Wii U / Switch / Switch 2 · GB / GBC / GBA / NDS / 3DS · MD / SS / DC / GG · PS1–PS5 / PSP / PSV · Xbox / 360 / One / Series X/S · 街机 / NEOGEO · iOS / Android / 其他 |
| 游戏类型 | RPG、ARPG、JRPG、动作、动作冒险、开放世界、FPS、TPS、策略、模拟经营、生存建造、Roguelike、竞速、体育、格斗、解谜、音乐节奏、视觉小说、冒险、其他 |
| 个人评分 | 0～10 分，0.5 递增；没评分就显示「未评分」，绝不默认 0 分 |
| 个人等级 | S / A / B / C / D，必须手动选，和评分完全独立，不自动换算 |
| 是否通关 | 已通关 / 未通关，就这两个 |
| 个人感想 | 一个多行文本框，不限字数，也不拆成多个笔记字段 |

没有开发商、发行日期、时长、成就、标签、收藏夹、好友、Steam 同步——这是刻意的。

### 四个页面

- **游戏库**：2:3 封面墙，封面支持小/中/大三档。名称即时搜索，平台/类型/评分区间/等级/通关状态可自由组合筛选，五种排序（含自定义排名）。点卡片看完整记录。
- **我的排行**：两种实时模式——**按等级**（S/A/B/C/D 分组）和**按分数**（0.5 分一档，从 10.0 往下）。把卡片拖到别的分组就改等级，拖到别的分数档就改评分，组内拖动改先后，松手即写库。自带与游戏库相同的筛选，还能**直接在排行页添加游戏**。
- **数据看板**：KPI 概览、等级/平台/类型/评分区间分布、近 12 个月收录节奏、最高分 / 最近收录 / 待补封面、资料完整度。
- **数据管理**：JSON 备份（封面以 Base64 内嵌）、JSON 恢复（合并或覆盖）、CSV 导出，并显示真实存储路径、可一键打开。

### 封面只从百度来

选图面板在应用内执行真实的百度图片搜索，默认关键词是**游戏名 + 平台名 + 游戏封面**，2:3 网格展示真实结果。**鼠标悬停在任意图片上会浮出金色「设为封面」按钮，点一下进入裁剪编辑器。** 按住图片拖动改取景，滚轮或滑杆缩放：默认铺满 2:3 封面框，可放大到 4 倍，也能**继续往左缩到「整张图完整显示」**（两侧露出深色底、一点不裁），另有「铺满封面 / 完整显示」一键切换和双击复位，右侧实时「书架效果」预览。确认后按 600×900 渲染成 JPEG 写入本地 `covers/`，原链接失效也不影响显示。**不到确认那一步不落盘**，取消不会留下垃圾文件。

另有**「网页中挑选」**模式：打开真实的百度图片网页窗口，悬停图片同样浮出「设为封面」按钮，点一下把图发回同一个裁剪编辑器。本地图片上传也走这条流程。

项目里没有 SteamGridDB、IGDB、RAWG、Steam API 的任何代码。

### 运行

**macOS**

```bash
npm install
npm start
```

**Windows**

```powershell
npm install
npm start
```

或者直接双击 `start-windows.bat`：首次自动装依赖（已配置国内 Electron 镜像），之后每次双击都会构建并启动。需要 Node.js 18+。

**Windows 安装包（免构建、无黑窗）**

从 [Releases](https://github.com/stan-hypnos/gameshelf/releases) 下载 `GameShelf-Setup-x.y.z.exe`，装一次，之后直接用桌面/开始菜单快捷方式启动。数据在 `%APPDATA%\GameShelf`，覆盖安装、升级都不会动你的游戏库。

需要自己打包时：`npm run dist` → `release/mac-arm64/GameShelf.app`（Windows 上为 `release/win-unpacked/`）。

### 数据在哪

| | macOS | Windows |
| --- | --- | --- |
| 记录（IndexedDB） | `~/Library/Application Support/GameShelf/IndexedDB/` | `%APPDATA%\GameShelf\IndexedDB\` |
| 封面文件 | `~/Library/Application Support/GameShelf/covers/` | `%APPDATA%\GameShelf\covers\` |

记得定期导出 JSON——它包含全部数据（连封面一起），换电脑也能完整恢复。数据管理页会直接显示这两个路径。

### 技术栈

Electron 38 · React 18 · TypeScript · Vite 7 · Tailwind CSS 4 · 原生 IndexedDB。

渲染层通过自定义安全协议 `app://gameshelf` 加载而不是 `file://`，这是 IndexedDB 能稳定工作的关键。主进程负责百度搜索、图片代理与缩略图、封面下载与转码、原生文件对话框。

### 测试

```bash
npm run build
node tools/e2e.cjs     # 19 项端到端检查，真实驱动 Electron 窗口
node tools/probe-fix172.cjs   # 存储层与时序修复的专项验证
```

覆盖：名称必填拦截、新增/编辑/删除（二次确认）、评分与等级独立、详情、搜索、组合筛选、排序、等级内拖动并持久化、刷新后数据仍在、百度真实结果、悬停下载封面并裁剪、JSON 导出/覆盖导入/合并导入、CSV 导出。测试使用临时配置目录，不会碰你的真实数据。

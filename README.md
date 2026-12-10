# gdu — 磁盘占用分析（Dopame OS 迁移版）

## 安装（预构建 acdev 应用包）

本目录是预构建的 acdev 应用包：`package.json` + `web/`（前端）；无后端，纯前端 + `fs` capability。
评测机将其放入 Dopame OS 的 `~/.local/share/acde/packages/<id>/`，重启登录后在桌面/启动器即可看到应用图标，点击打开即用，无需手动建库、改配置或敲命令。前端与依赖已随包携带，不现场安装、不联网；无后端服务。

若要修改源码或自行构建，见下方「本地开发（git clone 后直接运行）」——那是源码仓库流程，与本包的安装方式不同。

## 原项目

- 名称：gdu（go DiskUsage）
- 地址：https://github.com/dundee/gdu
- 原作者：Daniel Milde <daniel@milde.cz>
- 许可证：MIT（见 [LICENSE](./LICENSE)，保留原署名与许可声明）
- 原形态：Go 编写的终端磁盘占用分析工具，快速扫描目录、按大小排序、可交互下钻与删除。
- 本迁移版本：C 档，官方核心功能 4 条（来自 `projects.json`）。

## 改了什么 / 迁移说明

## 本地开发（git clone 后直接运行）

适合把仓库 clone 到自己机器、改代码并用 `acdev dev` 本地预览。官方要求的版本口径是 **Bun 1.4+、acdev CLI 1.2.3**；acdev dev 会在本机启动 Dopame 运行时（不需要额外装数据库或其他服务）。

```bash
# 1) 环境：先装 Bun 1.4+（https://bun.sh），再装 acdev CLI 1.2.3
curl -fsSL https://dl.0x00.community/acdev/install.sh | sh -s -- --version 1.2.3

# 2) 拉仓库并安装依赖
git clone https://github.com/0x00-Migration/app-gdu-KAPIDAWANG.git
cd app-gdu-KAPIDAWANG
bun install

# 3) 自检并运行（改代码会自动刷新）
acdev doctor          # 检查 acdev/运行时/项目依赖是否就绪，有问题按提示修复
acdev check           # 校验清单：应输出 ok: gdu, app
acdev dev             # 启动本地 Dopame 会话；按终端提示打开应用窗口
```

`bun install` 安装 `package.json` 中的 `@acde/api`（指向仓库内 `.acde-sdk`）等依赖；所有依赖已随仓库提供，无需联网获取应用专用包。打开应用窗口后，按下面「核心功能怎么验」操作即可。若只想在 Dopame OS 里安装成正式应用，走「三、服务 / 评测机」的安装流程，不需要本地开发步骤。

## 改了什么 / 迁移说明

原项目是 Go 终端程序。Dopame OS 的应用是网页 + 可选的 JS 后端，页面通过系统模块访问能力。本版本做了如下适配：

- 使用平台自带的 `acde:fs` 文件系统模块实现目录扫描、逐层进入、删除与占用重新统计，**不需要打包任何原生二进制**（因此无架构/依赖问题，天然 Linux x86_64 可运行）。
- 用网页 UI 重画了原终端交互：可点击的目录/文件表格、面包屑导航、环形图 + 条形列表展示占用占比、用页面内对话框替代终端确认（Dopame OS 中 `confirm()` 恒为 false）。
- 完全离线运行，不联网、不上传任何文件。
- 目录选择使用平台提供的应用私有目录（首次启动会自动生成 `testdata` 示例数据）；宿主级 `fs.choose()` 文件夹选择器仅对带后端的应用开放，因此本应用不依赖它。
- 无后端：`acde.config.jsonc` 中未声明 `backend`，`fs` 能力由 `capabilities.fs` 授予。

## 文件结构

```
acde.config.jsonc  应用清单：id/label/入口/capabilities(fs)/actions 声明
index.html         页面骨架（工具栏、路径面包屑、文件表格、图表、确认对话框）
src/main.js        全部逻辑：扫描 / 下钻 / 图表 / 删除 / 总管 actions 处理函数
LICENSE            原项目 MIT 许可证与署名
```

## 核心功能怎么验（评测 Agent 照着做）

> 前置：在干净 Dopame OS 上只安装本应用，打开应用窗口。首次启动会自动在应用私有目录生成 `testdata` 示例数据（含子文件夹和大小不同的文件）。每一步都在页面上有文字状态提示。

### 1. 选一个目录扫描，按大小列出子目录和文件

1. 打开应用，点击工具栏的 **「选择要扫描的文件夹」** 按钮。
2. 应用会扫描自带的 `testdata` 示例目录（如宿主支持文件夹选择器则优先让用户选择）。
3. **预期结果**：状态栏显示“扫描完成：N 个条目，共 XX MB”；表格按大小从大到小列出该目录下的子文件夹（📁）和文件（📄），每行显示名称和大小（文件夹为其内容递归占用）；右侧图表显示占比。

### 2. 逐层点进子目录

1. 在表格中点击任意一行子文件夹（📁），或点该行的 **「进入」** 按钮。
2. **预期结果**：页面标题路径（面包屑）更新为该子目录名，表格刷新为该子目录的内容；点击面包屑上的上一级可返回。

### 3. 用图表显示占用比例

1. 扫描或进入任意包含多个条目的目录。
2. **预期结果**：右侧“占用占比”卡片显示一个环形图，同时下方按条目列出 `名称 + 大小 + 百分比`，每条有彩色长条。图表数据与表格中各条目的百分比一致；超过 9 个条目时合并为“其他”。

### 4. 删除一个文件后占用更新

1. 在表格中找到一个**文件**（📄，非文件夹）行，点该行 **「删除」** 按钮。
2. 页面弹出对话框：“确定要删除文件「X」吗？…”，点 **「确认删除」**（Dopame OS 不支持原生 confirm，故用页面对话框）。
3. **预期结果**：状态栏先显示“已删除 X，正在更新占用…”，随后自动重新扫描；文件从列表消失，状态栏和图表中的“合计占用”相应减少。

## 新功能（4 项）

以下 4 项是 Dopame OS 迁移版相对原终端 gdu 新增的实际可用功能，均可在本应用 UI 中直接操作。每项均给出用途与可在干净环境复现的验证步骤。

1. **按类型筛选**（工具栏「筛选：」下拉框，aria-label「按类型筛选」）
   - 用途：在一个目录中只看文件或只看文件夹，快速定位目标。
   - 验证（干净环境）：点「选择要扫描的文件夹」扫描示例 `testdata`（含 readme.txt、big.bin、sub/）→ 在「筛选：」下拉框选「仅文件」→ 表格只剩 readme.txt 与 big.bin；选「仅文件夹」→ 表格只剩 sub；选「全部」→ 恢复所有条目。状态栏同步显示当前筛选与条目数。

2. **名称搜索**（工具栏「搜索：」输入框，aria-label「按名称搜索」）
   - 用途：按名称片段即时过滤当前目录条目，大小写不敏感。
   - 验证（干净环境）：扫描 `testdata` → 在「搜索：」框输入 `big` → 表格只剩 big.bin，状态栏显示「找到 1 项」；清空输入框 → 表格恢复全部条目，状态栏显示「已清除搜索」。

3. **导出占用报告**（工具栏「导出报告」按钮，aria-label「导出占用报告」）
   - 用途：把当前目录的扫描结果导出为纯文本报告（含每项人类可读大小与百分比），写入应用私有目录，便于留存或分享。
   - 验证（干净环境）：扫描 `testdata` → 点「导出报告」→ 状态栏显示「报告已导出到 testdata/usage-report.txt（N 字节）」；点「重新扫描」→ 表格出现新文件 usage-report.txt；用文件预览打开它，可见标题、扫描路径、总占用以及 readme.txt / big.bin / sub 的大小与百分比。写入内容与 `export_report` 动作完全一致（共用同一段生成逻辑）。

4. **比较两个文件夹**（工具栏「比较目录：」输入框 aria-label「比较的第二个文件夹路径」+「比较」按钮 aria-label「比较两个文件夹」+ 结果卡片）
   - 用途：对比两个目录的递归总占用并给出差值，用于判断哪个目录更占空间。
   - 验证（干净环境）：先点「选择要扫描的文件夹」使当前目录为 `testdata` → 在「比较目录：」输入框保持默认值 `testdata/sub`（或手动输入）→ 点「比较」→ 页面出现「文件夹占用比较」卡片，显示「testdata：约 200 KB」「testdata/sub：4.0 KB」以及「差值（① − ②）：约 196 KB」，与 `compare_folders` 动作对相同参数的返回一致。

## 总管能操作（+10）

按 FAQ Q16–Q22 的口径，第三方应用运行在独立进程，总管的屏幕工具看不到应用内部控件，因此「总管能操作」同样通过 **Actions** 验证，与「总管能调用」分开计分。

- `acde.config.jsonc` 的 `actions` 声明的 9 个动作，就是总管对本应用的**操作入口**；每个动作都在 `src/main.js` 中通过 `acde:actions` 的 `handle()` 注册，总管调用后真正完成对应操作（扫描、下钻、统计、删除、筛选、搜索、导出、比较、列根目录），而非仅返回文字。
- 其中 4 个核心功能各有一个确定入口：`scan_folder`→功能1（扫描并按大小列表）、`list_children`→功能2（逐层进入子目录）、`usage_chart`→功能3（占用占比图表数据）、`delete_file`→功能4（删除并更新占用）。其余动作覆盖 4 项新功能与辅助定位。
- UI 中所有控件的可见中文文字与语义树中的名称逐字一致：按钮「选择要扫描的文件夹」「扫描应用自带文件夹」「重新扫描」「导出报告」「比较」「确认删除」「取消」「进入」「删除」；下拉框「排序：」「筛选：」；输入框「搜索：」「比较目录：」。每个控件均带同名或对应的 `aria-label`，加载/完成/错误/空目录/筛选/搜索/比较结果均有文字状态输出，总管可独立完成操作与核验。
- 自测命令见下一节；`acdev action` 调用的结果即总管实际操作的证据。

## 总管能调用（+15）

`acde.config.jsonc` 的 `actions` 声明了 **9 个动作**，`src/main.js` 用 `acde:actions` 的 `actions.handle()`（经 `safeHandle` 统一包裹、参数视为不可信输入并校验）注册了全部处理函数。成功返回 `{ok:true, output:{...}}`，参数错误返回 `{error:{code:'BAD_ARGS',message}}`，内部异常返回 `{error:{code:'INTERNAL',message}}`。测试数据基于首次启动自动生成的示例文件（testdata/readme.txt、testdata/big.bin≈200KB、testdata/sub/small.bin≈4KB）。

| 动作名 | 对应核心功能/新功能 | 测试数据（JSON） | 预期结果（调用 → 看到） | guest 自测命令 |
|---|---|---|---|---|
| `scan_folder` | 核心功能1 扫描并按大小列表 | `{"path":""}` | 返回 `items` 含 readme.txt / big.bin / sub，`total`≈200KB+ 其余文件；按大小排序 | `acdev action gdu scan_folder '{"path":""}' --session vm` |
| `list_children` | 核心功能2 逐层进入子目录 | `{"path":"testdata/sub"}` | 返回 `items` 含 small.bin，`path` 为 `sub/small.bin` | `acdev action gdu list_children '{"path":"testdata/sub"}' --session vm` |
| `usage_chart` | 核心功能3 占用占比图表 | `{"path":"testdata"}` | 返回 `shares` 三项（名称/大小/占比）与 `total`，占比合计≈100 | `acdev action gdu usage_chart '{"path":"testdata"}' --session vm` |
| `delete_file` | 核心功能4 删除后占用更新 | `{"path":"testdata/big.bin"}` | 返回 `status:"deleted"`、`path` 原样、`total` 为父目录 testdata 重新扫描后的占用，比删除前下降约 200KB | `acdev action gdu delete_file '{"path":"testdata/big.bin"}' --session vm` |
| `filter_files` | 新功能1 按类型筛选 | `{"path":"testdata","kind":"file"}` | 返回 `items` 恰 2 项（readme.txt、big.bin），`total` 为两者大小之和；`kind` 支持 `file`/`directory`/`all`（目录的实际 kind 值是 `directory`） | `acdev action gdu filter_files '{"path":"testdata","kind":"file"}' --session vm` |
| `search_files` | 新功能2 名称搜索 | `{"query":".bin"}` | 返回 `results` 含 big.bin 与 sub/small.bin，`count:2`；大小写不敏感，递归且有深度/访问上限 | `acdev action gdu search_files '{"query":".bin"}' --session vm` |
| `export_report` | 新功能3 导出占用报告 | `{"path":"testdata"}` | 返回 `path:"testdata/usage-report.txt"` 与 `bytes`；报告含人类可读大小与百分比，重复调用会覆盖同名文件 | `acdev action gdu export_report '{"path":"testdata"}' --session vm` |
| `compare_folders` | 新功能4 比较两个文件夹 | `{"paths":["testdata","testdata/sub"]}` | 返回 `folders` 两项的递归 `total` 与 `difference`（第一项减第二项，约 196KB）；每次调用重置访问计数 | `acdev action gdu compare_folders '{"paths":["testdata","testdata/sub"]}' --session vm` |
| `list_roots` | 辅助：定位应用可见根目录 | `{}` | 返回 `roots` 至少 1 项且 `exists:true`，含 `id`/`label`/`mode`/`exists` | `acdev action gdu list_roots '{}' --session vm` |

说明：`delete_file`、`export_report` 属写操作，会改变应用私有目录数据；其余动作为只读。`approved:false` 是 dev 态正常现象，不影响动作实际执行。整套能力当前可用，无需等待后续版本。

## AI 工具

开发过程使用 DeepSeek Harness（AI 编程助手）完成迁移代码与文档编写。

## 已知限制

- 目录列表受平台 `fs.list` 的 `truncated` 限制；超大目录可能只返回部分条目，界面会提示“列表已截断”。
- 删除操作不可撤销，请先确认文件不再需要。
- 没有使用原 gdu 的 Go 二进制；占用统计口径以 `acde:fs` 返回的 `size` 为准（与终端 gdu 的 apparent size 可能略有差异）。

## 验收记录（Dopame guest 实测，2026-12-10）

> 以下来自真实 Dopame OS guest 的逐条 UI 实操（每项目独立全新 overlay，只装本应用）；证据为 `acdev inspect` 语义树 / 截图 / `acdev action` 返回 JSON。本地自测不等同主办方按 main 截止版重新打包的最终验收。

### 核心功能 4/4 通过

| # | 核心功能 | 结果 | guest 语义树证据 |
|---|---|---|---|
| 1 | 选目录扫描，按大小列出子目录和文件 | 通过 | 状态「扫描完成：1 个条目，共 204 KB」；表格 `📁 testdata 204 KB 100.0%` |
| 2 | 逐层点进子目录 | 通过 | 进入 testdata 后列出 `big.bin 200 KB 98.0%`、`sub 4.0 KB 2.0%`、`readme.txt 17 B 0.0%` |
| 3 | 用图表显示占用比例 | 通过 | `img "占用占比环形图"` + 占比列表 98%/2%/0% |
| 4 | 删除一个文件后占用更新 | 通过 | 确认删除 big.bin 后状态「已删除 big.bin；当前文件夹占用 4.0 KB」，sub 变 99.6%、readme.txt 变 0.4% |

判定：完整打包（纯前端 + `fs` capability，无后端）、独立运行（新 overlay + 重启持久可见）、功能完整（4/4）。未验证/边界：`export_report`（destructive，会覆盖写文件）未实调用；Dopame 系统总管按清单调用路径未单独实测。

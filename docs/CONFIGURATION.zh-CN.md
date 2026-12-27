# 配置说明

[English](CONFIGURATION.md) | 简体中文

CLI 跟随当前 ZCode runtime 的 provider registry schema。Provider 和模型设置存放在
`provider_config.json`；MCP、hooks、插件、权限等通用运行设置存放在 CLI 的 `setting.json`。
模型配置中的“智能配置”对应英文界面的 **Smart configuration**。

## 配置文件

| 文件 | 用途 |
| --- | --- |
| `~/.zcode/cli/setting.json` | MCP、hooks、插件、权限、网络、存储和 CLI 显示设置 |
| `~/.zcode/v2/setting.json` | 桌面端已有的语言、记忆和思考文本显示偏好，CLI 只读不修改 |
| `~/.zcode/v2/provider_config.json` | Provider、模型元数据覆盖和默认模型 |
| `~/.zcode/v2/credentials.json` | 原生 runtime 持久化的凭证 |

Windows 使用 `%USERPROFILE%` 代替 `~`。Provider 文件默认与桌面端共用，修改 provider
或已保存的默认模型会影响两个客户端；`/model` 只切换当前 CLI 会话。

设置 `ZCODE_PERSONAL_PROVIDER_CONFIG_FILE` 可使用独立的 provider 文件。
`ZCODE_DATA_BASE_DIR` 改变原生 runtime 的基础目录，包括 provider 和凭证存储。
CLI 通用设置默认使用用户目录中的 `~/.zcode/cli/setting.json`。
设置 `ZCODE_CLI_SETTINGS_FILE` 为绝对文件路径，可为单个进程指定独立设置。
未设置或仅含空白时使用默认路径。所选文件替换用户级设置来源；显式 runtime 文件路径和
项目配置保留原有优先级。

旧 `config.json` 和 `migrations/` 标记使用所选文件所在目录，hook 信任命令也读取该文件的
`storage.dir`。Provider、凭证和会话数据库（含持久化项目权限）有各自的路径覆盖变量，
仅切换设置文件不会隔离这些存储，示例见[宿主集成](HOST_INTEGRATION.md#environment-and-configuration)。
`/resume` 和 `/sessions` 选择器读取当前 runtime 实际使用的会话数据库，遵循
`storage.sessionDbPath` 和 `ZCODE_SESSION_DB_PATH` 的路径覆盖。
跨目录恢复会话时，TUI 显示的工作区路径、Git 分支、文件补全和 `/diff` 也同步切换到该会话的工作目录。
Desktop 偏好仍位于 `~/.zcode/v2/setting.json`；桌面端保存在 `~/.zcode/cli/config.json`
中的用户 hooks 和 MCP 配置不会与 CLI 设置文件持续同步。

首次启动时，CLI 根据不含凭证的 [`setting.example.json`](../setting.example.json)
创建通用设置，不覆盖已有文件。Provider 配置由原生登录创建，或参考
[`provider.example.json`](../provider.example.json) 填写。
[Provider 配置字段参考](PROVIDER_CONFIG.zh-CN.md) 列出了全部个人配置字段、桌面端字段对应关系
及上游目录继承规则。

## App-server 登录与鉴权

`zcode app-server` 默认使用 `standalone` 模式，读取 CLI 登录保存的原生凭据，
并在请求模型时自行提供鉴权信息。使用账号模型前先运行 `zcode login`。

如果调用方自己管理账号，启动服务时显式选择 `host`：

```bash
ZCODE_APP_SERVER_AUTH_MODE=host zcode app-server
```

程序启动子进程时，在其环境变量中设置 `ZCODE_APP_SERVER_AUTH_MODE: "host"` 即可。
该模式保留 `provider/updateAccountConfig` 和 `interaction/requestProviderRuntimeHeaders`，
由客户端负责账号更新和请求凭据刷新，不读取本机的 standalone 凭据文件。

模式在服务启动时确定，切换需要重启。凭据缺失或鉴权失败不会自动改用另一方的账号；
模式名称无效时启动失败。Standalone 模式拒绝客户端覆盖账号配置。
两种模式都保留通过原生 provider 配置使用个人 API key 的能力。

设计参考 [Codex app-server 的鉴权模式](https://developers.openai.com/codex/app-server#authentication-modes)，
明确区分谁负责管理凭据。ZCode 使用启动配置选择模式并保留自己的协议，
没有实现 Codex 的 `account/login/start`、`account/read` 接口。

## 启动迁移

CLI 参考桌面端迁移规则，使用 runtime 的原生解析器和带文件锁的 provider 仓库。
桌面端在首次创建原生文件时导入旧 provider；由于共享文件可能已经存在，CLI 启动时会额外
执行一次从 `~/.zcode/cli/config.json` 到共享文件的合并。

只添加缺失的个人 provider ID，保留已有 provider 定义、模型覆盖、排序和共享默认选择。
账号 provider 和加密密钥不参与导入；已删除的模型也不导入。模型 ID 与 provider 别名
由上游解析器规范化，不支持的 provider 配置会记为跳过。

CLI 专属字段迁移到 `~/.zcode/cli/setting.json`，省略 provider、main/lite 和目录覆盖字段。
旧文件保留原样。`~/.zcode/cli/migrations/` 中按目标 provider 文件记录完成标记，防止后续
启动恢复用户已删除的 provider。独立的 `settings-v1.json` 标记防止重置新设置文件后
再次导入旧设置。

旧文件不作为运行时配置 fallback。新文件无效时会报告错误，不会用旧设置替换它。

## 设置归属与优先级

| 设置或操作 | 读写行为 |
| --- | --- |
| Provider 和模型元数据 | 共享的原生 `provider_config.json` |
| `/settings` 中的默认模型 | 写入共享默认选择，并应用到当前会话 |
| `/model`、模型循环切换、推理强度 | 修改并保存当前会话选择，不改共享默认值 |
| `--prompt` 上的 `--model`／`--effort` | 仅覆盖本次运行的模型和推理强度；不改共享默认值（会话会记录本次选择） |
| `/new` | 读取当前共享默认模型 |
| 恢复会话／重启 | 恢复该会话保存的模型和推理选项 |
| 语言与记忆 | 读取桌面端 `localePreference`／`memoryEnabled`，显式 CLI 设置优先 |
| TUI 思考文本 | 从 `/settings` 读取和更新桌面端 `messageStreamShowReasoning` |
| 主题、终端布局、选中复制、通知 | CLI `setting.json` |
| MCP 服务器 | CLI `setting.json` → `mcp.servers`；项目与插件服务器的合并规则见 [项目配置与插件](#项目配置与插件) |
| 工具权限、重试、流超时、hooks、插件等运行设置 | CLI `setting.json`，保留原生项目和环境配置优先级 |
| 更新缓存、诊断日志、迁移状态 | CLI 目录下的运行文件 |

CLI 不向桌面端的 `setting.json` 写入 CLI 专属字段。通知和 CLI 专属显示设置只写 CLI 文件；
`/settings` 中的思考文本选项会直接更新桌面端共享的 `messageStreamShowReasoning`，让 CLI 与
桌面端使用同一个保存值。开启时交互式 TUI 显示全部思考内容；关闭时每轮仍显示第一条思考，隐藏后续
思考内容。该偏好不改变模型推理强度，也不影响机器可读的无头输出。

## MCP 服务器

在 `~/.zcode/cli/setting.json` 的顶层 `mcp.servers` 对象中添加服务器，键名就是服务器名。
`mcp` 与 `features`、`permission`、`plugins`、`hooks` 同级；
`schemaVersion` / `config` 外层结构属于 `provider_config.json`。

将以下内容合并到已有设置中，并把地址和可执行文件路径替换为你实际运行的 HTTP 服务
及已安装的 stdio 服务：

```json
{
  "features": {
    "mcp": true
  },
  "mcp": {
    "servers": {
      "basic-memory": {
        "type": "http",
        "url": "http://127.0.0.1:18796/mcp"
      },
      "token-savior": {
        "type": "stdio",
        "command": "/absolute/path/to/token-savior-mcp",
        "args": [],
        "timeoutMs": 30000
      }
    }
  }
}
```

Runtime 每次启动都会读取此文件，修改 MCP 设置后重启 ZCode 即可。
`settings-v1.json` 标记只控制从旧 CLI `config.json` 的迁移，不会阻止后续修改
`setting.json` 生效。修改模型／provider 文件或完成 provider 登录，不会配置自定义 MCP。

### 服务器字段

| 字段 | 适用类型 | 含义 |
| --- | --- | --- |
| `type` | 全部 | `"stdio"`、`"http"` 或 `"sse"`，按服务器支持的传输方式选择 |
| `command` | stdio | 可执行文件名或绝对路径；命令参数单独放在 `args` 中 |
| `args` | stdio | 可选，字符串数组 |
| `env` | stdio | 可选，环境变量名到字符串值的对象 |
| `cwd` | stdio | 可选，服务器进程的工作目录 |
| `url` | HTTP / SSE | 服务器地址，包含实际的 MCP 或 SSE 路径 |
| `headers` | HTTP / SSE | 可选，请求头名称到字符串值的对象，例如 `Authorization` |
| `oauth` | HTTP / SSE | 可选，OAuth 配置，见下文 |
| `enabled` | 全部 | 设为 `false` 可禁用服务器并保留配置 |
| `timeoutMs` | 全部 | 可选，正数，单位为毫秒；超时应使用此字段，`timeout` 和 `startup_timeout_sec` 不生效 |
| `protocolVersion` | 全部 | Runtime 0.17.0 支持可选值 `"auto"`、`"legacy"`、`"2026-07-28"`；通常省略，使用自动协商 |

`oauth.type` 支持 `"authorization_code"` 和 `"client_credentials"`。
两者都支持 `clientId`、`clientSecret`、`clientName`、`scope`；client credentials 模式
必须填写 `clientId` 和 `clientSecret`，authorization code 模式还支持 `redirectPath`。
按 MCP 服务器的鉴权要求配置即可。

### 项目配置与插件

项目的 `zcode.json` 或 `.zcode/config.json` 使用相同的 `mcp.servers` 结构。
在 Git 工作树内，runtime 从工作树根目录到当前工作目录发现这些文件；工作树外只检查
当前工作目录。项目 stdio 服务器的相对 `cwd` 以配置的基础目录解析：
对 `.zcode/config.json`，基础目录是 `.zcode` 的父目录；省略 `cwd` 时也使用该基础目录。

MCP 服务器按名称合并。当前 runtime 中，**同名服务器的用户配置优先于项目配置**；
不同名称的服务器都会保留。这与其他设置通常由项目覆盖用户配置的规则不同。
用户配置中的空 `mcp.servers` 对象不会禁用项目或插件服务器。
可对指定服务器设置 `enabled: false`，或用 `features.mcp: false` 关闭整个 MCP 功能。

已启用的插件也会提供 MCP，定义来自插件的 `.mcp.json` 或 manifest，通常显示为
`plugin:<插件名>:<服务器名>`。独立的用户 MCP 定义放在 `setting.json`；
runtime 0.17.1 也会发现项目中的 `.agents/mcp.json`。
项目级 MCP 服务器需要工作区信任授权才会启动；`untrusted` 状态不是连接失败。
CLI 目前没有信任管理命令，可在 Desktop 中批准相应工作区声明，两者共用工作区信任存储。
插件控制仍在 `setting.json` 的 `plugins` 下，hook 声明在 `hooks.events.<Event>` 下，
工具权限在 `permission` 下。

### 上游源码与配置路径的区别

下面区分本发行包与上游应用。源码引用固定在上游
[`29628c9` / `v3.14.3`](https://github.com/zai-org/ZCode/tree/29628c9acdb81b703bbd4080c207a0e7ce5e276e)。
本项目 runtime lock 选择的是独立发布的 Desktop 3.18.0 / runtime 0.17.1 产物，不能据此认定该产物
由这个公开源码提交构建。
2026-10-20 已针对
[`0a1fc56` / `0.17.0`](https://github.com/zai-org/ZCode/tree/0a1fc56d279fd1001f78387bd81aec1c26767411)
复核配置边界；下方固定链接保留原始审计出处。

| 客户端／配置源 | 用户级 MCP 文件 | JSON 路径 |
| --- | --- | --- |
| 未打补丁的上游 CLI | `~/.zcode/cli/config.json` | `mcp.servers` |
| 本项目 `zcode-app-cli` | `~/.zcode/cli/setting.json` | `mcp.servers` |
| 上游 Desktop 的 ZCode 目录配置源 | `~/.zcode/cli/config.json` | `mcp.servers` |
| 上游 Desktop 的 `.agents` 回退配置源 | `~/.agents/mcp.json` | `mcpServers` |

上游 [文件加载器](https://github.com/zai-org/ZCode/blob/29628c9acdb81b703bbd4080c207a0e7ce5e276e/apps/zcode-cli/packages/adapters/src/config/file-config.adapter.ts#L61-L118)
默认使用 `config.json`。本项目的
[`patchRuntimeSharedConfig`](https://github.com/kingsword09/zcode-cli/blob/e93caf41292314bd751180cf9b08f6d18895a5b5/scripts/sync-runtime.ts#L1026-L1046)
将文件名改成 `setting.json`。
[通用设置 schema](https://github.com/zai-org/ZCode/blob/29628c9acdb81b703bbd4080c207a0e7ce5e276e/apps/zcode-cli/packages/adapters/src/config/schema.ts#L286-L306)
包含 `mcp`、`plugins`、`permission` 和 `hooks`；独立且严格的
[provider 文件 schema](https://github.com/zai-org/ZCode/blob/29628c9acdb81b703bbd4080c207a0e7ce5e276e/packages/provider-node/src/provider-config-file-codec.ts#L18-L30)
只接受 provider／模型规则、provider 排序和默认模型选择，向其中添加 MCP 会导致 schema
校验失败。[MCP 合并函数](https://github.com/zai-org/ZCode/blob/29628c9acdb81b703bbd4080c207a0e7ce5e276e/apps/zcode-cli/packages/adapters/src/config/config-factory.ts#L372-L397)
明确先应用项目配置，再应用用户配置。

Desktop 有独立的
[MCP 目录读写模块](https://github.com/zai-org/ZCode/blob/29628c9acdb81b703bbd4080c207a0e7ce5e276e/packages/desktop/src/main/mcpUserDirectory/index.ts#L37-L69)。
在每个用户／项目作用域内，ZCode 文件没有 MCP 条目时，它会
[回退到 `.agents/mcp.json`](https://github.com/zai-org/ZCode/blob/29628c9acdb81b703bbd4080c207a0e7ce5e276e/packages/desktop/src/main/mcpUserDirectory/index.ts#L334-L375)。
项目级文件分别是 `.zcode/config.json` 和 `.agents/mcp.json`。
与 Desktop 共用 `provider_config.json` 不代表这些用户 MCP 文件会与本项目的
`setting.json` 同步；旧 CLI 文件只在前述一次性迁移时导入。

### 确认配置是否加载

运行 `zcode doctor` 查看实际配置路径、加载状态、校验通过的 MCP 名称及用户／项目来源。
需要排查问题时可生成 JSON 报告：

```bash
zcode doctor --json
zcode --cwd /path/to/project doctor --json
```

JSON 保留原有 runtime 信息，新增 `configuration`：包含 `user.path` / `user.status`、
`project.paths` / `project.status`、`mcp.enabled`、`mcp.servers` 和 `diagnostics`。
状态为 `loaded`、`missing` 或 `invalid`；诊断指出对应文件与被拒绝的字段。
服务器记录只包含名称、传输方式、启用状态和来源，不输出命令参数、URL、环境变量、
请求头或凭据。`provider.path` 只标明 provider 文件位置，不验证 provider 凭据。

Doctor 无需登录，即使 `setting.json` 的 JSON 语法损坏也能运行。它跳过首次设置文件创建
和 provider 迁移，并将旧 `config.json` 标为仅供迁移使用。它不会启动 MCP 或请求模型。
设置文件缺失是允许的；配置无效或有 MCP 条目被跳过时退出码为 `1`，有效配置为 `0`。

服务器列表覆盖用户／项目配置。插件和内置 MCP 会在会话启动时另外加入，doctor 不测试
连接是否成功。在 TUI 中使用 `/status` 查看连接状态。结构化 runtime 日志默认位于
`~/.zcode/cli/log/`；服务器缺失时，以下事件可提供实际会话的加载和连接证据：

| 事件 | 检查内容 |
| --- | --- |
| `bootstrap.app.startup.config.completed` | `context.configSourceUser` 表示是否成功加载用户设置文件 |
| `config.file.invalid` | `context.configPath` 和 `context.diagnosticMessage` 指出文件解析或 schema 校验错误 |
| `config.mcp_server.skipped` | `context.diagnosticPath` 和 `context.diagnosticMessage` 指出无效的服务器配置项 |
| `mcp.configured_servers.connect.started` | `context.serverNames` 列出准备连接的服务器 |
| `mcp.configured_servers.connect.completed` | 连接状态和工具数量，可区分配置加载问题与连接失败 |

JSON 语法正确还不够，字段也必须符合 runtime 的 schema。单个 MCP 服务器条目以外的
schema 错误可能导致整份设置文件被忽略。例如 `ui.theme: "system"` 无效，正确值是
`"auto"`、`"dark"` 或 `"light"`。此时 runtime 仍可能使用默认设置及插件服务器启动。
`features.mcp` 默认就是 `true`，因此 MCP 开关已开启不能证明用户文件加载成功。
单个服务器条目无效时，会记录 `config.mcp_server.skipped` 并跳过该条目，其他有效条目仍可加载。

## 模型目录与默认选择

原生 registry 加载随包提供的目录，并管理上游目录刷新。`/model`、模型循环切换以及
**设置 > Model providers** 会从配置源刷新当前 registry，保留当前会话。
CLI 不再维护独立的旧版模型目录缓存。

Provider 文件中的 `config.defaultModelSelection` 决定新会话使用的模型。
`/settings` 通过原生仓库保存该选择并应用到当前会话；`/model provider/model` 只切换
当前会话。恢复的会话可以继续使用它自己保存的选择。

保存的选择未指定推理选项时，runtime 使用该模型的目录默认值补齐。
已经明确选择的推理强度会保留。

## 在 TUI 中管理提供商

打开 **/settings > Model providers** 管理提供商和模型。选择 **Add provider**，
从桌面端模板或自定义端点开始，在一张设置面板中填写名称、API 格式、地址和 Key。
已有提供商也使用同一面板。Key 输入始终脱敏；替换字段留空保留原 Key，移除通过
独立开关操作。账号类提供商仍通过 `/login` 管理。

**Models and capabilities > Add model** 会先打开模型编辑面板，填写模型 ID、上下文
窗口和输出上限后再保存。展开 **Advanced configuration** 可以配置图片、视频、PDF
输入、结构化输出、原生联网搜索、对话中系统消息，以及推理等级和参数映射。
联网开关声明该模型端点的原生搜索能力，应按端点实际支持情况选择。

已有模型使用同一编辑面板。智能配置中留空的字段继承桌面端目录，关闭智能配置则
固定可编辑字段。离开模型 ID 输入框时，会按上游规则加载该模型的默认配置。
**Restore upstream defaults** 清除可编辑字段的覆盖，同时保留其它配置。

Tab/Shift+Tab 或上下键切换字段，左右键修改选项；选择 **Save** 或按 Ctrl+S 一次保存。
Esc/Cancel 放弃整份草稿。内容较多时面板内部滚动，校验失败会显示错误并保留输入。
新增模型的 ID 与能力配置同时提交，不会留下半成品模型；桌面端并发修改配置后，
旧草稿会被拒绝，避免覆盖新配置。

修改通过原生配置服务写入与桌面端共享的 provider 文件。已禁用或尚未配置 Key 的
提供商和模型仍可管理。移除或禁用当前/默认模型前，会先要求选择替代模型。
**Default model** 应用到当前会话并保存为新会话默认值；`/model` 仍只切换当前会话。

## 首次设置

第一次交互启动会显示设置向导，可选择 **Sign in**、**Custom provider** 或 **Skip for now**。
使用 `/setup` 可以重新打开。通用配置旁的 `setup-pending` 标记在非交互命令后仍会保留，
成功配置或明确跳过后才会清除。已有原生 provider 配置会被直接识别，无需单独导入桌面端配置。

## 模型访问

- **macOS 上的 Z.AI OAuth：** 使用 `zcode login`；`zcode login --oauth` 强制重新授权。
  `--no-browser` 只输出授权链接。
- **Z.AI／BigModel Coding Plan API Key：** 打开 `/login`，选择掩码输入的 API Key 选项。
  凭证和 provider 的保存由官方 runtime 负责。
- **BigModel 浏览器 OAuth：** 在 `/login` 中选择 **BigModel Coding Plan**，或运行
  `/login bigmodel-coding-plan`。CLI 通过 Desktop 使用的官方 ZCode 令牌服务交换授权码，
  无需在 CLI 中配置 OAuth 应用密钥。
- **自定义 provider：** 直接配置原生 provider 文件，可使用自定义 ID，无需额外 OAuth 登录。

普通的 `zcode login` 会识别已经配置的原生默认模型并提示配置路径。
本地仅检查配置是否存在，凭证校验与解密由 runtime 负责。

桌面端与 CLI 使用相同的数据目录和凭证加密密钥时，共享 OAuth 登录状态。
任意一端登录后，另一端即可使用该账号；CLI 直接读取共享的当前账号资料，无需再次登录。
显式配置的手动 API Key 仍使用其独立的账号选择。Z.AI 凭证统一采用桌面端的业务令牌格式；
旧版 CLI 保存的 OAuth 令牌会在首次请求验证成功后转换，验证失败或并发登录不会覆盖更新的共享会话。

Runtime 使用操作系统凭据仓库保护凭据。无可用系统凭据仓库的无头环境必须配置
`ZCODE_CREDENTIAL_SECRET` 或可读取的 `ZCODE_CREDENTIAL_SECRET_FILE`（文件长度 32–4096 字节），
两者不可同时设置。登录及后续请求应使用相同的密钥来源，否则已有凭据无法解密。

macOS SSH 会话中，钥匙串锁定不要求重启 CLI。当凭据访问需要用户交互且存在控制终端时，
CLI 会调用系统的 `security unlock-keychain`，通过隐藏输入提示读取密码；解锁后在原进程中
只重试待完成的凭据操作，不更换加密密钥，也不重放已完成的任务。无人值守或无交互终端时的
限制见[无头模式指南](HEADLESS.md#macos-keychain-over-ssh)。配置新的托管密钥不会自动迁移
已有的系统钥匙串加密凭据。

Start Plan 与 Coding Plan 共用同一次 ZCode OAuth 登录，不需要第二次套餐授权；已有桌面端
会话也无需再次登录。在 `/model` 中选择 `account:zai-start-plan/<model>` 或
`account:bigmodel-start-plan/<model>`，也可以通过 `--model` 指定。Start Plan 请求直接使用
共享的 ZCode JWT，不兑换 Coding Plan 项目令牌；请求仍由官方 runtime 构建和签名。
切换模型不会改变已保存的登录状态。

本地仅在当前账号的 ZCode JWT 和资料有效时提供 Start Plan provider；具体活动授权、可用模型
和剩余额度由服务端判定。仅有手动 Coding Plan API Key 不等于已经登录 ZCode。会话缺失、
过期或被拒绝时，需要更新共享的 ZCode 登录，而不是新增套餐专属登录。Start Plan 请求不会
回退使用付费 Coding Plan 凭证。新请求跟随桌面端当前账号，同一请求重试时禁止切换账号或令牌。

Z.AI OAuth 使用 runtime 原生的授权轮询流程。Runtime 取得业务和项目访问令牌后，保存加密登录凭证与
原生默认模型；TUI 随后重新读取 provider 配置。BigModel 使用 runtime 的 localhost
回调，校验 `state` 后，将匹配的回调地址和 state 提交到
`https://zcode.z.ai/api/v1/oauth/token`。BigModel access token 和 ZCode JWT 均通过原生
凭证存储加密保存。回调须能访问运行 CLI 的机器；SSH 环境需要将回调 URL 中的端口转发到该机器。

Windows 上，CLI 通过 PowerShell 打开浏览器，保留授权链接中的全部查询参数。
手动打开时，请将包含 `redirect` 和 `state` 的完整 URL 粘贴到浏览器地址栏，
避免通过 `cmd.exe /c start` 传递链接。

若 BigModel 授权页的账号名称显示为 `--`，或提示缺少账号 ID，可先在同一浏览器中
登录 [BigModel 官网](https://bigmodel.cn/login)，再重新运行 `/login bigmodel-coding-plan`。
该错误发生在网页端，早于 CLI 收到授权码；账号 ID 来自网站登录会话，并非 OAuth 的 `appId`。
浏览器若询问是否允许访问此设备上的应用或服务，请为此次登录允许访问，以便完成 localhost 回调。

不使用浏览器或 SSH 回调端口转发时，可在
[Coding Plan 概览](https://bigmodel.cn/coding-plan/personal/overview) 获取密钥，
再在 `/login` 中选择 **BigModel Coding Plan API Key**。原生 runtime 会加密保存密钥并设置
账号 provider 的默认模型，无需手动在 `provider_config.json` 中填写明文密钥。
登录和后续请求须使用同一凭证文件及 `ZCODE_CREDENTIAL_SECRET`（若已设置）。
其他密钥加密的凭证需要通过 CLI 的密钥输入流程重新配置，不能将密文当作 API Key 使用。

## 自定义 Provider

`provider.example.json` 中启用的模型自动继承上游目录，禁用的参考模型分别展示智能覆盖和
手动配置的全部字段。填写空 API Key、替换占位 ID 和地址，并删除不需要的参考条目。
已有文件应合并修改，保留其他规则和选择。

最小配置结构如下：

```json
{
  "schemaVersion": 1,
  "config": {
    "providerConfigRules": {
      "providerRules": [
        {
          "providerId": "custom",
          "providerName": "Custom provider",
          "config": {
            "group": "standard-personal",
            "access": { "type": "api-key", "apiKey": "YOUR_API_KEY" },
            "api": {
              "type": "openai-chat-completions",
              "baseUrl": "https://api.example.com/v1"
            },
            "personalModelIds": ["your-model-id"]
          }
        }
      ]
    },
    "modelConfigRules": {
      "providerModelRules": [],
      "manualProviderModelRules": []
    },
    "defaultModelSelection": {
      "providerId": "custom",
      "modelId": "your-model-id"
    }
  }
}
```

Anthropic 兼容接口使用 `anthropic-messages`，Chat Completions 使用
`openai-chat-completions`，Responses API 使用 `openai-responses`。
`baseUrl` 是 API 根地址；模型 ID 区分大小写，引用格式为 `providerId/modelId`。

```text
/model custom/your-model-id
/settings
/new
```

原生目录提供已知模型的上下文、推理选项及输入输出能力。自定义覆盖写在
`modelConfigRules` 下，包括 `properties.contextWindow`、`properties.inputFormat`
和 `optionSpecs`。图片、视频及 PDF 支持以所选模型的 registry 元数据为准。

桌面端三个能力开关分别对应 `properties.supportsJsonSchemaOutput`、
`supportsNativeWebSearch`、`supportsMidConversationSystem`。最大输出 Token 是
`optionSpecs.maxOutputTokens.max`，与上下文容量不同；请求参数映射写在对应选项的
`map` 字符串中。完整说明见 [Provider 字段参考](PROVIDER_CONFIG.zh-CN.md)。

上游目录更新后，智能配置模型会自动继承新的能力与参数规格；只有显式个人覆盖保持固定。
同步 runtime 会复制完整目录，`/model` 会刷新实时 registry，不必把上游能力值逐个写进个人文件。

## 权限模式与计划状态

CLI 提供四种权限模式：`build`（变更前确认）、`edit`（自动编辑）、
`guarded`（自主模式，风险指令执行前确认）、`yolo`（完全访问）。
`/mode` 打开选择器，Shift+Tab 在四种模式间循环。
使用 `/mode guarded` 或启动参数 `--mode guarded` 开启自主模式。
风险判定和确认由原生 runtime 负责，子代理和工作流也保留该保护。
底层的 `auto` 值不作为菜单选项。

### 工作流模式

工作流能力由原生 runtime 的 `--workflow-mode` 控制。默认值是 `disabled`；使用
`--workflow-mode alwaysOn` 或 `--workflow-mode onDemand` 才能创建、调整和启动工作流。
`/workflows` 可查看运行中的工作流、原地调整并发或保存当前脚本；`/workflows saved`
列出项目级和全局已保存定义，并从定义启动一个新的 run，而不是回放旧进度。

风险确认只允许本次授权：选择器仅提供 **Allow once** 和 **Deny**，
不会提供项目或会话级永久放行。自主模式是基于规则的确认策略，不是沙箱，
也不保证识别所有潜在破坏性指令。Plan 开启时，计划模式的执行限制仍然优先。

`/plan` 独立切换计划开关，也可以用 `/plan on`、`/plan off` 明确指定状态。
切换权限不会改变 Plan 开关，切换 Plan 也不会改变权限。验证由原生 runtime 负责，
包括 Plan 与进行中的 Goal 不可同时开启的限制。

Plan 开启时，在输入框上边框右端显示 `Plan`，不增加行数；空编辑器会显示规划提示。
状态栏始终显示权限模式，`/status` 分别列出 Mode 和 Plan。
标签跟随原生状态变化，包括批准计划、新会话及恢复会话，不额外写入 CLI Plan 偏好。

## 发送前的访问检查

新的无界面提示和普通 TUI 输入会在开始模型请求前，检查明显缺少 provider 配置或
显式缺少 API Key 的情况。检查不会输出密钥、凭证，也不会通过网络验证它们。
账号鉴权、格式错误的配置、环境覆盖、项目配置以及恢复的无界面会话，仍由 runtime 处理。

TUI 会把被拒绝的输入放回空编辑器，或保留在后续输入队列中，不覆盖新草稿。
无界面命令会退出并输出配置说明。登录、设置和其他管理命令仍可使用。

### 后台 Agent

运行超过一秒的 Agent 调用默认转入后台，通过 `/tasks` 继续访问；短任务保留在当前轮次，
便于直接使用结果。阈值单位为毫秒：

```json
{
  "subagents": {
    "autoBackgroundMs": 1000
  }
}
```

设为 `0` 可禁用自动后台化。工具调用中显式设置 `run_in_background: true` 时会立即进入后台。

### 请求重试和流中断

重试分类和执行由官方 runtime 负责。CLI 提供默认五次重试预算，可使用原生环境变量覆盖：

```bash
ZCODE_MODEL_RETRY_MAX_RETRIES=3 zcode
```

新建配置使用 60 秒的模型流空闲超时：

```json
{
  "modelStream": {
    "idleTimeoutMs": 60000
  }
}
```

已有配置不会被覆盖；如果旧文件仍为 `600000`，需要手动修改。可重试的超时、断流、
限流、服务端和网络错误会重试并在 TUI 中显示。鉴权失败和无效请求不重试。

## Runtime 诊断日志

交互 TUI 会捕获 runtime 的 `stderr`，防止后台日志破坏终端显示。Runtime 非零退出时，
TUI 结束后会输出退出状态和日志路径。日志限制为 2 MB，下次启动时轮转为 `.1`，
两个文件均使用仅当前用户可读写的权限。

默认路径为 `~/.zcode/cli/tui-runtime.log`，也可指定独立路径：

```bash
ZCODE_TUI_RUNTIME_LOG=/tmp/zcode-tui-runtime.log zcode
```

TUI 意外退出后，运行 `zcode logs` 查看 stderr 与 runtime 事件日志路径，或运行
`zcode logs --tail` 输出每个文件最近最多 100 行；`zcode logs --tail 250` 可查看更多内容。
每个文件最多读取末尾 128 KiB；若字节上限导致输出行数不足，命令会明确标出。
Runtime 事件默认写入 `~/.zcode/cli/log/`，可用 `ZCODE_LOG_DIR` 指定其它目录。
stderr 日志每个文件最多 2 MiB；`zcode logs` 会提示日志已满、尾部内容可能缺失，
并列出上一份 `tui-runtime.log.1`。

使用 systemd scope 启动时，可把日志目录固定传给服务，避免会话结束后找不到日志：

```bash
systemd-run --scope \
  --setenv="ZCODE_LOG_DIR=$HOME/.zcode/diagnostics/runtime" \
  --setenv="ZCODE_TUI_RUNTIME_LOG=$HOME/.zcode/diagnostics/tui-runtime.log" \
  zcode
```

## TUI 显示模式

默认使用普通终端回滚模式。将 `ui.tuiMode` 设为 `"fullscreen"` 可使用替代屏幕、
独立滚动的会话记录、固定输入区和鼠标滚轮／滚动条导航。浏览旧消息时输入区仍然可用。
内容放得下时隐藏滚动条；滚动时短暂显示，并跟随明暗主题。

普通模式下，执行中的工具卡片会根据当前输入区和状态区剩余的空间，按文本折行后的实际行数
限制折叠预览。已完成的卡片保留默认折叠预览，可用 Ctrl+O 展开工具详情。全屏模式的预览不变。

```json
{
  "ui": {
    "tuiMode": "fullscreen"
  }
}
```

也可以在 `/settings` 或 `/config` 的 **Display mode** 中修改。
`ZCODE_TUI_MODE=fullscreen` 和 `ZCODE_TUI_MODE=regular` 临时覆盖保存值，设置页会提示该覆盖，
不会删除环境变量。

工具调用默认使用现有的多行卡片。可在 `/settings` 或 `/config` 的 **Tool call display** 中
选择 **Compact**，让每次工具调用以单行摘要显示；按 Ctrl+O 可展开查看完整输入和输出。
选择 **Ultra-compact** 可隐藏工具参数和结果，只显示工具名、状态以及运行时实际提供的 token 用量；
没有逐工具 token telemetry 时会显示不可用，不会根据字符数估算。按 Ctrl+O 可展开工具详情。
该设置保存在 `ui.toolCallStyle`，支持 `regular`（默认）、`compact` 和 `ultra`：

```json
{
  "ui": {
    "toolCallStyle": "ultra"
  }
}
```
```

## 计划额度状态栏

在用户配置中将 `ui.quotaStatusline` 设为 `true`，紧凑状态栏会追加
`quota <percent>%` 段：显示登录账号所有计划槽位中剩余最少的一项，
低于 20% 时以警告色显示，耗尽时以错误色显示，后台每五分钟刷新一次。
该功能仅适用于 OAuth 会话（Start Plan / Coding Plan）；手动 API-key
提供商没有可读取的 zcode-plan 余额。`/quota` 可随时打开完整余额卡片
并立即刷新。



正常退出或处理 `SIGINT`、`SIGTERM`、`SIGHUP` 时会恢复终端状态。
任何终端程序都无法拦截强制的 `SIGKILL`。

### 选中自动复制

全屏模式中，释放鼠标选择会把文本复制到系统剪贴板。将 `ui.copyOnSelect` 设为 `false`
可只高亮、不自动复制；终端原生选择仍可通过按住 Shift 或终端指定的修饰键使用。
此选项只影响全屏模式，普通回滚模式不启用鼠标选择。
设置页中的 **Fullscreen copy on select** 提供同一开关。

```json
{
  "ui": {
    "copyOnSelect": false
  }
}
```

## 主题

在 CLI `setting.json` 中将 `ui.theme` 设为 `"auto"`、`"dark"` 或 `"light"`。
macOS／Linux 路径为 `~/.zcode/cli/setting.json`，Windows 为
`%USERPROFILE%\.zcode\cli\setting.json`。明确指定的明暗主题优先于终端探测。
`auto` 在启动时查询终端背景和配色模式，并应用匹配的调色板。

## 轮次完成通知

默认在终端失去焦点时，为普通 Agent 轮次的完成或失败发送通知。
自动选择终端能力的策略与 Codex 一致：`auto` 在 Ghostty、iTerm2、Kitty、Warp 和 WezTerm
中使用 OSC 9，在 Apple Terminal 等终端中使用 BEL。显式选择 OSC 9 而终端不支持时也改用 BEL，
避免发送被忽略的序列。

`unfocused` 条件使用终端的 DEC 焦点报告。在尚未确认焦点支持时，会发送通知，
不会一直当作“已聚焦”而抑制通知。`native` 需要明确启用，并使用已有系统工具：
macOS 的 `terminal-notifier`、Linux 的 `notify-send` 或 Windows 的 `SnoreToast`。
项目不捆绑这些工具；命令不可用或发送失败时使用 BEL。

macOS 会将检测到的终端 App 用作发送者和点击目标。能否恢复精确的标签页或窗格取决于终端；
默认 `auto` 可以保留支持 OSC 的终端原生行为。

DEC 焦点报告在任何 TUI 模式和通知设置下都会启用，同时驱动光标可见性：
当其他窗格或终端窗口获得焦点时，ZCode 会隐藏硬件光标，使多路复用器分屏
（tmux 窗格、拆分终端窗口）只在获得焦点的会话中显示活动光标。
焦点状态为“最后已知”——若 TUI 在会话中重启（显示模式切换、挂起的登录）期间
其他窗格获得焦点，光标可能重新出现，直到下一次焦点变化。
不支持焦点报告的终端会保持光标可见。tmux 只有在启用 `focus-events` 时才会转发焦点事件：

```tmux
# ~/.tmux.conf
set -g focus-events on
```

在 TUI 中打开设置：

```text
/config
/settings
```

两个命令等效。保存一项后返回设置首页，便于连续修改；Esc 先返回首页，再关闭设置。
修改立即应用到当前会话，并持久化到 CLI `setting.json` 的 `ui.notifications`：

```json
{
  "ui": {
    "notifications": {
      "method": "auto",
      "condition": "unfocused"
    }
  }
}
```

环境变量在启动时覆盖文件值，适合当前 shell 的临时设置：

```bash
export ZCODE_TUI_NOTIFICATION_METHOD=auto       # auto|osc9|bel|native|off
export ZCODE_TUI_NOTIFICATION_CONDITION=always  # unfocused|always
zcode
```

## 插件请求超时

启动器的插件请求默认在 60 秒后超时。下载较慢时，可将
`ZCODE_PLUGIN_REQUEST_TIMEOUT_MS` 设置为更大的正整数毫秒值（最大 2147483647）。
添加或更新市场、安装插件时，超时或取消会先请求 runtime 清理操作，再终止无响应的 app-server。

## 官方 MCP 可用性

如果捆绑 runtime 没有官方 MCP 的可信来源 registry，官方 HTTP MCP 服务会显示为禁用，
诊断码为 `official_auth_unavailable`。插件的其他组件仍然可用。
这不会关闭证书、来源或权限校验；runtime 提供所需 registry 时也不会抑制服务。
该处理不会改写用户配置。

# tg-bridge v4 多后端：Claude、自定义 Claude 命令、Codex

v4 把「用什么命令起会话」从写死的 `claude` 改成可配置的后端。一个群里同时跑三种会话：

| 后端 | 起会话的方式 | 会话记录 | 怎么来的 |
|---|---|---|---|
| `claude` | `herdr agent start --kind claude` | `~/.claude/projects` | 内置 |
| `codex` | `herdr agent start --kind codex` | `~/.codex/sessions` | 内置 |
| `gw` 等自定义 | 在窗格里运行 `.env` 里配的命令 | 按后端类型选择 | `.env` 配置 |

每个话题记住自己的后端，重启、关闭再打开、窗格没了自动接回，一律用原后端。默认后端用 `/config` 随时切换。

## 命令

| 命令 | 行为 |
|---|---|
| `/new 名字` | 用默认后端新建话题和会话。客户端里手动建话题同样用默认后端 |
| `/new gw 名字`、`/new codex 名字`、`/new claude 名字` | 指定后端。第一个词是后端名才算指定，否则整句都是名字 |
| `/config` | 显示当前默认后端和全部可用后端，每个后端一个按钮，点一下设为默认，消息原地刷新 |
| `/config default codex` | 文字形式设默认后端 |
| `/switch gw` | 在本话题里换后端接着聊：结束当前会话，用新后端 `--resume` 同一个 session |
| `/switch` | 不带参数时列出本话题可以换的后端按钮 |

## 默认后端

- 存在 `state.json` 的 `defaultBackend`，`/config` 改完立即生效，重启不丢。
- `state.json` 里没有时，依次读 `.env` 的 `TG_DEFAULT_BACKEND`、`TG_AGENT_KIND`，都没有就用 `claude`。
- 记下的默认后端后来从 `.env` 里删掉了，退回环境配置指定的默认后端，`/config` 里能看到。

## 自定义后端

在 `.env` 里配置，仓库里只放机制和示例：

```
TG_BACKENDS=gw
TG_BACKEND_GW_CMD=claude-gw
TG_BACKEND_GW_BASE_URL=https://gw.example.com
```

| 键 | 含义 |
|---|---|
| `TG_BACKENDS` | 自定义后端名，逗号分隔，只收小写字母、数字、`-`、`_`，不能叫 `claude` 或 `codex` |
| `TG_BACKEND_<名>_CMD` | 起会话的命令，原样交给窗格里的 shell，可以带参数 |
| `TG_BACKEND_<名>_KIND` | 会话类型 `claude`（默认）或 `codex`，决定参数格式和会话记录在哪读 |
| `TG_BACKEND_<名>_BASE_URL` | 可选。电脑会话 `/tg-bind` 时，环境变量 `ANTHROPIC_BASE_URL` 等于这个值就认成该后端 |

启动方式：Herdr 的 `agent start` 只认官方可执行文件，所以自定义后端用 `herdr pane run` 在窗格里运行命令，bridge 自己对参数做 shell 转义（`pane run` 不转义），等 Herdr 认出会话并上报 session id 后，用 `agent rename` 改名为 `tg-<话题号>`。需要窗格里的 shell 是 bash、zsh 这类 POSIX shell。

## 区分后端

- `/new` 建的话题按后端定图标颜色：`claude` 黄、`gw` 等自定义依次紫、蓝、粉、红，`codex` 绿。颜色只能在建话题时指定，客户端里手动建的话题保持客户端选的颜色。
- 「新会话已就绪」「已接回原会话」「已从电脑接过来」三条提示都写后端名。
- `/sessions` 每行写后端名。

## `/tg-bind` 识别后端

- Codex 窗格按 Herdr 报的类型认成 `codex`。
- Claude 窗格：`bin/tg-bind` 把调用方环境里的 `ANTHROPIC_BASE_URL` 一起发给 bridge，命中某个自定义后端的 `BASE_URL` 就记成该后端，否则记成 `claude`。
- 旧绑定没有后端字段：Codex 类型记 `codex`，其余记 `claude`，行为与 v3 一致。

## `/switch`

| 情况 | 行为 |
|---|---|
| 目标后端与当前相同 | 提示已经是该后端 |
| 会话类型不同（Claude 系与 Codex 互切） | 拒绝。两边会话记录格式不同，提示用 `/new codex` 另开 |
| 会话正在回复或等你选择 | 拒绝，提示等这一轮结束或先 `/stop` |
| 会话空闲 | 解除跟踪，向会话发 `/exit`，最多等 20 秒窗格回到 shell，再在同一窗格用新后端 `--resume` 原 session，恢复跟踪 |
| 窗格已退出、标签页已关、话题已关闭 | 只改记下的后端，按 v2 的接回流程用新后端接回 |
| 还没有 session id 或会话记录 | 只改记下的后端，下一条消息用新后端开新会话 |

从电脑接过来的会话也能切，窗格和标签页不变，仍算电脑会话。

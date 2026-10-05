# tg-bridge v1 桥接架构

一个 Telegram 群话题对应一个 Herdr 窗格中的会话。bridge 负责转发消息和追踪会话状态。进程由 Herdr 管理，会话历史由对应的 CLI 保存。

## 消息流

1. `main.ts` 长轮询 Telegram。`router.ts` 检查群 ID 和用户白名单，再分发命令、话题事件和按钮回调。
2. `/new` 或创建话题的事件触发会话启动。`herdr.ts` 调用 Herdr CLI，`store.ts` 保存话题、窗格和会话 ID 的对应关系以及更新偏移量。
3. 文本通过 `herdr agent prompt` 送入窗格。图片和文件先下载到状态目录下的 `inbox/<话题>/`，再将本地路径附到消息中。
4. 每个话题有一个 Watcher。`session.ts` 轮询窗格状态，`transcript.ts` 增量解析会话记录，`render.ts` 更新可折叠的进度消息并分段发送最终回答。
5. 单选问题可通过按钮回答。其他等待输入的情况由话题显示终端内容，用户通过 `/keys` 回应。

## 文件传输与本机权限

- `tg-send` 显式发送文件或文字。自动回传默认关闭。开启 `TG_AUTO_SEND_FILES=true` 后，`outbox.ts` 按扩展名和真实路径筛选文件，排除状态目录、Claude 配置目录、`.git` 和 `node_modules`。
- `control.ts` 只监听 `127.0.0.1`。只读的 `GET /health` 供安装程序与状态命令使用。所有写操作都要求 Bearer 令牌和 JSON 请求体。
- 状态目录权限为 `0700`。`state.json` 和每次启动时生成的 `control-<端口>.token` 权限为 `0600`。同一系统账户下能读取令牌的进程仍可操作会话。
- 桥接会话沿用本机 CLI 的权限设置。Telegram 用户白名单与本机控制口分别校验。

## 存活与恢复

`status.ts` 根据最近一次成功轮询和 Herdr 连通性更新置顶消息、`/status` 和 Herdr 状态标签。轮询失败后退避重试。守护脚本在 bridge 异常退出后重启子进程，macOS 可通过 LaunchAgent 在登录时启动守护脚本。

[会话生命周期](PRD-v2.md)说明桌面会话绑定和恢复。[消息回执](PRD-v3.md)说明发送结果未知时的处理。[多后端](PRD-v4.md)和[控制面板](PRD-v4.1.md)说明后端选择与切换。

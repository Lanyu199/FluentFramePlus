# 数据与权限 · Data and permissions

适用范围为本仓库 Windows 测试版。安装位置由使用者指定。请把学习资料视为私人数据。

## 哪些内容会离开电脑

| 操作 | 处理位置和可能接收方 |
| --- | --- |
| 下载依赖 | 安装脚本请求 Node.js、Python、PyPI 文件服务、Argos，按选项访问 GitHub Releases。校验值见脚本。下载服务可看到通常的 HTTP 请求信息 |
| 浏览或读取字幕 | YouTube 正常处理视频和字幕请求。扩展读取当前播放页的视频标识、时间、英文字幕和转录稿。可能打开转录稿面板。可选 yt-dlp 在需要时向 YouTube 获取字幕或列表信息 |
| 本机翻译 | 字幕文字交给本机助手和本机模型。此路径不需要 Codex。可选 Chrome 翻译由浏览器管理，可能下载语言包 |
| 听译 | 须安装并开启。使用播放器音轨，在本机分块识别，代码不调用麦克风，不保存原始音频文件。若同时开启模型润色，识别后的英文文本可以发往模型 |
| 模型翻译或笔记 | 默认关闭。开启并选择模型翻译后，经本机 Codex CLI 向 OpenAI 发送字幕片段和少量上下文。整片笔记或队列可分批发送完整英文稿、时间信息和任务提示。CLI 还可能传输运行所需的账号和环境元数据。适用已登录账号的条款和设置 |
| 备份 | 选择 Chrome Sync 备份并确认后，视频收藏、进度和学习记录等会写入浏览器同步存储。实际是否同步到其他设备取决于浏览器设置。本地导出文件由使用者管理 |

Plus 不提供自己的云端账号、分析服务或远程字幕缓存。安装脚本不要求填写密钥，也不打包登录文件。**不要将保密字幕或无权分享的内容交给联网模型。** 关闭大模型可以停止新请求，无法撤回已经发送的内容。使用外部工具还应核对其隐私及保存设置。

## 本机保存位置

- 扩展的 `chrome.storage.local` 保存偏好、收藏、复习和学习记录。`chrome.storage.session` 保存用量事件统计，依赖服务实际回报，无法反推余额。YouTube 来源的 `localStorage` 中用 `fluentFramePlus.uiState.v1` 保存界面状态。不要在这里存放秘密。
- 安装目录下的 `data/` 包括 `library.sqlite`、`backups/`、`cache/`、`queue/`、`notes.json`、`logs/`、`tmp/` 和 `translate/` 等。字幕、笔记、视频标识、任务和结果可能保存在多个位置。逐日备份最多保留 7 份，手动备份另计。数据会随使用增长。
- 本机助手的事件日志只记录时间、级别、组件和事件类别。Codex CLI 可生成自己的诊断信息和账号状态。本项目无法控制浏览器、系统和第三方程序的全部存储。不要公开日志、测试配置文件或数据目录。
- 安装程序只注册当前用户的 `HKCU\Software\Google\Chrome\NativeMessagingHosts\org.fluentframeplus.helper`。同一 Windows 用户的多个 Chrome 配置文件使用同一份本机助手数据。扩展 ID 和原版不同。
- 这些文件依赖系统账户与文件权限保护。共享电脑应采用独立的系统账户和私有目录。

## 权限用途与移除

`storage` 存储偏好及学习数据，`contextMenus` 提供视频收藏等菜单，`activeTab` 和 `scripting` 用于识别活动页、核对播放器与字幕状态，`nativeMessaging` 连接本机助手。站点匹配范围为 `https://www.youtube.com/*`。本机助手仅允许本分支的扩展来源。

要完整移除个人数据，先按需导出，若使用过 Chrome Sync，先在扩展内清除该备份。移除 Plus 扩展，按 [README](README.md) 取消注册，退出相关页面和进程。确认无其他配置在用后，清除该安装目录内的 `data/`、专用下载缓存和自行导出的备份。YouTube 的界面状态可以单独移除上述键。仅清除文件缓存，SQLite 库与备份仍可保留记录。浏览器、YouTube 和 Codex 自身的记录需要分别管理。请勿在公开 issue 中提交任何私密资料。

## English summary

YouTube handles normal playback and transcript requests. Local translation runs on your CPU. Optional local recognition processes player audio in memory. It uses no microphone. AI and recognition are off by default. Enabling Codex can send subtitle text, timestamps, context and instructions through your CLI and account. A full notes job can process an entire transcript in batches. The CLI may send account or runtime metadata. Your account terms apply. Optional yt-dlp contacts YouTube. Language packs and install archives come from their respective suppliers.

Extension preferences, study records, bookmarks and session counters use browser storage. A UI state key lives in YouTube local storage. Local files can include captions, video IDs, notes, queue records, diagnostics, a SQLite library, seven daily snapshots and manual backups. Browser profiles of the same Windows user can share this helper's data. Confirmed Chrome Sync backups may leave the machine. Clear those backups before uninstalling. To erase local records, unregister the helper, close it, remove the dedicated data folder and any exports, and clear the extension and UI storage. Other services maintain their own records. Never attach secrets, history, saved captions or unsanitized logs to a public issue.

[Chrome Native Messaging reference](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging) · [Third-party notices](THIRD_PARTY_NOTICES.md)

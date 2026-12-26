# 测试记录与复现 · Verification

本轮在一台 Windows x64 电脑的多个空目录中运行。无真人试用数据。演示使用自制 12 秒无声视频、三行英文和本地生成的英语语音。计时是单机观测值，机器负载和预热状态会影响结果。

| 范围 | 观察到的结果 |
| --- | --- |
| 安装 | PowerShell 7 从空缓存下载基础版，SHA-256 校验、解压和本机翻译通过。Windows PowerShell 5.1 使用已核验缓存安装含听译及可选下载工具的完整版本，路径含中文和空格 |
| 占用 | 本次基础安装约 304.6 MiB，缓存约 151.4 MiB。含听译与可选工具的完整版本约 543.2 MiB，缓存约 321.9 MiB。以上为磁盘文件大小 |
| 字幕 | Chrome for Testing 161 无界面独立配置。三行英文转录稿，点击到首条双语在两次成功运行中分别约 1.06 秒和 3.07 秒，首句测试从暂停位置开始。第二次播放观察到换句在 4.045 秒和 8.077 秒，目标为 4 秒和 8 秒。只测两个时间点 |
| 界面 | 面板隐藏与恢复、透明底色、文字颜色和透明度、回拖进度、停止字幕及点击 CC 已在模拟播放页验证。模拟模型返回的笔记卡可定位到第 4 秒，重复打开未再发起生成，计量事件只记一次 |
| 听译 | 通过 Windows 启动器输入 9.41 秒合成英语，按 250 毫秒块以原速发送。一次模型启动约 5.15 秒，启动后约 1.48 秒首次双语，三次确认输出。分块处理累计约 3.68 秒。此测量不含浏览器取音 |
| 真实模型 | 单独使用 Sol 6.2 高，三句自写英文。一次翻译约 25.29 秒，另一次生成 3 条表达约 27.85 秒，重开命中缓存。只测短稿，未实测 Astra、长视频费用或全部账号配置 |

本机翻译曾把交通工具发生故障译成“解体”。已加入特定语境的词义处理，并在原样例和另一条公交车句子上复测。其他习语和嘈杂音频仍可能误译。模型耗时不能用作首句字幕耗时。

## 覆盖边界

测试浏览器加载实际扩展，用路由提供模拟 YouTube 页面，浏览器到助手的连接在测试进程内经回环转发给真实独立 Node 助手。该测试不访问个人浏览器或线上视频。浏览器中的笔记测试使用 `tests/mock-notes.mjs`，另行测试真实订阅请求。正式安装不包含测试桥或模拟模型。Windows 启动器及 Native Messaging 帧另行实测。注册脚本仅预演，未写入真实注册表。未验证全新物理电脑、Chrome 注册表发现助手、线上 YouTube 前端变化、Chrome Sync、长期运行与不同账号权限。GitHub 托管的工作流需推送后才会运行。

## 离线自动检查

在源码根目录使用 Node 24.24.0。以下步骤不需要模型、浏览器或账号。

```powershell
node scripts/manifest.mjs
node --test tests/extension.test.mjs tests/host.test.mjs tests/release.test.mjs
```

修改源码后先检查差异和新增文件，审核完毕再用 `node scripts/manifest.mjs --write` 更新安装清单。清单检测内容改变，不能替代可信发布来源或签名。源文件保持 LF，`host.cmd` 保持 CRLF。请在提交前检查 Git 暂存清单，排除账号、日志、媒体文件、字幕、用户数据、模型和可执行文件。

## 安装与运行检查

在一次性目录测试。`$test` 应当为空，`$cache` 为已备齐的独立缓存。只有需要首次联网下载时才去掉 `-Offline`。

```powershell
$test = 'D:\Plus Test'
$cache = 'D:\FFPlusPackages'
.\Install.ps1 -InstallDir $test -CacheDir $cache -Offline -NoRegister -Speech
& "$test\scripts\Register-Host.ps1" -InstallDir $test -WhatIf
& "$test\node.exe" tests/smoke.mjs $test
.\tests\install-guards.ps1 -InstallDir $test
```

可在 tests/smoke.mjs 命令末尾追加自己制作的英文 WAV 路径，格式为 16 kHz、16 位、单声道 PCM，最长 60 秒。脚本使用真实 `host.cmd`，屏蔽 Codex 和 yt-dlp。安装助手时用 `-NoRegister` 可复测文件部署，无须修改注册表。

## 可选浏览器验证

需要独立的 Playwright 与 ws 测试环境，另备支持 libvpx 的 FFmpeg。路径请自行替换，测试依赖和浏览器不放到仓库中。

```powershell
$lab = 'D:\PlusBrowserLab'
$env:PLAYWRIGHT_BROWSERS_PATH = "$lab\browser"
$env:npm_config_cache = "$lab\npm"
$env:TEMP = $env:TMP = "$lab\temp"
[void][IO.Directory]::CreateDirectory($env:TEMP)
npm.cmd install --prefix $lab --no-audit --no-fund --ignore-scripts playwright@1.66.1 ws@8.23.4
& "$lab\node_modules\.bin\playwright.cmd" install chromium --no-shell
$env:FF_HARNESS = "$lab\node_modules\playwright"
$env:FF_DEMO_VIDEO = "$lab\synthetic.webm"
$env:FF_DEMO_FRAMES = "$lab\frames"
ffmpeg -f lavfi -i 'color=c=black:s=320x180:r=10:d=12' -c:v libvpx -b:v 60k -an "$env:FF_DEMO_VIDEO"
& "$test\node.exe" tests/browser.cjs $test
```

该脚本将新建独立测试配置目录，退出后可移除对应临时文件。笔记模拟器固定输入和结果，仅用于断言界面。请勿把浏览器目录、缓存或生成视频提交到 Git。

## English notes

The automated suite runs without a login. The optional browser fixture tests the packaged extension, real local translator and a simulated native transport. The study-card UI uses a model stub. A separate, authorized short subscription test exercised Sol translation and notes. Windows registration was dry-run only. Real YouTube playback, Chrome registry discovery, a second machine, Astra and an external pilot remain unverified. These timing samples do not establish general performance.

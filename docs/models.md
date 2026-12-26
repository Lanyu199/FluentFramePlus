# Local models · 本机模型

## 中文

**有英文字幕时，只装英译中即可。** 经常看没有英文字幕的视频，再加 `-Speech` 安装流式听译。听译需要等语音出现，可能有延迟。两种路径都使用本机 CPU，翻译限定为英语到中文。模型安装不需要 Codex 登录。

适用系统为 Windows x64，使用 64 位 Windows PowerShell 5.1 或 PowerShell 7。以下命令在解压后的源码根目录执行。把示例路径改成自己的独立目录。主安装程序要求安装目录为空或尚未创建。下载缓存建议单独保存，方便复用。

```powershell
$target = 'D:\FluentFramePlus'
$cache = 'D:\FFPlusPackages'
.\Install.ps1 -InstallDir $target -CacheDir $cache -NoRegister
```

这条命令只准备文件。正常安装及浏览器注册见 [README](../README.md)。首次安装需要听译时，在上面的命令末尾加 `-Speech`。使用 `-Offline` 时，缓存里还要备好主程序要求的 Node.js 压缩包。如果选了 `-WithDownloader`，还需按 [Install.ps1](../Install.ps1) 指定的本地文件名准备可选程序。

**在已有 Plus 版本上增加听译或修复模型**。先关闭使用 Plus 的视频页，等待本机翻译进程退出。在同一版源码目录执行下列命令，沿用上面的变量。再次运行只会重写所选依赖和模型，保留工作脚本。省略 `-Speech` 不会移除已经安装的听译组件。不要把路径指向原版 FluentFrame 或其他 Python 环境。

```powershell
.\scripts\Install-Models.ps1 -LiveDir (Join-Path $target 'live') -CacheDir $cache -Speech
```

若缓存已有对应文件，在命令末尾加 `-Offline` 可完全禁止安装器联网。该开关只管安装阶段。观看 YouTube 需要网络，主动开启 Codex 功能也会经用户的服务账号处理文字。

| 本机组件 | 压缩缓存 | 解压文件 | 合计 |
| --- | ---: | ---: | ---: |
| 英译中 | 115.3 MiB | 216.3 MiB | 331.5 MiB |
| 英译中及听译 | 263.2 MiB | 432.3 MiB | 695.5 MiB |

以上为实测文件大小，按 1 MiB = 1,048,576 字节换算。仅含模型、嵌入式 Python 和 Python 依赖。Node.js、可选工具、扩展、播放数据及文件系统开销另计。表中数字不代表内存占用。

### 常见问题

- **离线缺包**。从 [模型安装脚本](../scripts/Install-Models.ps1) 的固定 HTTPS 地址获取对应文件，按网址最后一段原样命名，平铺到缓存目录。仅翻译需要 6 个文件，听译共 9 个。
- **SHA-256 不匹配**。先隔离提示中的异常文件，核对来源与版本，再用相同版本的安装脚本重新下载。请保留校验。安装中断后，主安装程序需要新的空目录，可复用已校验的独立缓存。
- **原生模块加载失败或写入失败**。检查 x64 系统、可用空间和目录权限，关闭正在使用这些文件的工作进程。若报路径过长，请缩短安装目录和缓存目录。
- **运行时更新**。本版固定使用与这些 Windows 依赖包匹配的 [CPython 3.12.10 嵌入包](https://www.python.org/downloads/release/python-31210/)。上游已有后续安全维护版本。固定哈希仅用于核对文件一致性。更新时一同检查嵌入包、原生库、模型、来源与哈希，并重新运行安装和推理测试。

## English

Install the default text model for English captions. Add `-Speech` to enable streaming recognition when English captions are unavailable. Speech output can lag the speaker. Both paths translate English into Chinese locally on the CPU.

Use 64-bit Windows PowerShell 5.1 or PowerShell 7 on Windows x64. Run the first example above from the source root with your own empty target and separate cache. `-NoRegister` stages files only. See the [README](../README.md) for browser registration. Add `-Speech` during setup, or close active Plus sessions and run the second command to add speech to a matching Plus installation. Repeating the model command preserves workers and does not remove existing speech files. Always use a dedicated Plus folder.

For an offline install, append `-Offline`. Preload the six base archives or all nine archives from the [model installer](../scripts/Install-Models.ps1) in one flat cache using the exact URL basenames. The full installer also requires Node.js and, with `-WithDownloader`, the optional executable under the cache names in [Install.ps1](../Install.ps1). Offline installation does not change network use by YouTube or optional Codex features.

Allow about **332 MiB** for translation or **696 MiB** including speech, counting both cached archives and extracted files. These figures exclude Node.js, the extension, optional tools and user data. They measure disk space.

On a checksum failure, quarantine the indicated file, verify its source and reacquire it. Keep checksum validation enabled. After an interrupted full installation, retry with an empty target and reuse the separate verified cache. If native modules fail to load, confirm x64 compatibility and folder permissions, stop active workers and try a shorter path. The pinned Python build predates later security releases. Review the interpreter and wheels together when updating pins.

## Sources and attribution · 来源与署名

- [Argos package index](https://github.com/argosopentech/argospm-index) · [English → Chinese 1.9](https://argos-net.com/v1/translate-en_zh-1_9.argosmodel). Jörg Tiedemann and Santhosh Thottingal, [OPUS-MT](https://aclanthology.org/2020.eamt-1.61/), EAMT 2020. The packaged README credits the original OPUS model under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). 原包声明覆盖原始 OPUS 模型。安装时保留署名和权重，省略未使用的 Stanza 文件。
- [X-ASR model card](https://huggingface.co/GilgameshWind/X-ASR-zh-en) · [sherpa-onnx streaming INT8 archive](https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-x-asr-160ms-streaming-zipformer-transducer-zh-en-punct-int8-2026-06-05.tar.bz2). The upstream card lists Apache-2.0. 安装时保留来源说明，跳过测试音频和示例程序。
- [Third-party notices · 全部第三方组件与许可说明](../THIRD_PARTY_NOTICES.md). Keep downloaded files and runtime directories out of source releases. 发布源码时请排除下载缓存和安装后的运行目录。

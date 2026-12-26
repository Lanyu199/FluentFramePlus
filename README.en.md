# FluentFrame Plus

[简体中文](README.md) · [Local models](docs/models.md) · [Privacy](PRIVACY.md) · [Testing](docs/testing.md)

An unofficial Windows x64 fork of [FluentFrame v0.2.1 by OctopusGarage](https://github.com/OctopusGarage/fluent-frame/releases/tag/v0.2.1). Watch English YouTube videos with English and Simplified Chinese captions. Hide the panel during playback and use timestamped notes to replay phrases.

![Offline browser demonstration](docs/demo.gif)

The demo uses original artwork, scripted English and a simulated player in an isolated browser. The local translator produced the subtitles. A test double supplies the study cards in the final frame. The GIF uses selected frames.

## Install 0.1.0-beta

Use desktop Chrome and 64-bit Windows PowerShell 5.1 or PowerShell 7 on x64 Windows. Verify the ZIP checksum and review the scripts. Extract the source and run the following commands from its root. Use a new installation directory and a separate download cache outside the source tree. Replace D with a writable drive.

```powershell
$target = 'D:\FluentFramePlus'
$cache = 'D:\FFPlusPackages'
.\Install.ps1 -InstallDir $target -CacheDir $cache
```

The installer checks SHA-256 digests and prepares a private Node runtime, embedded Python and the English-to-Chinese model. It registers only `org.fluentframeplus.helper` for the current Windows user. Local translation needs no Codex account.

- Add `-Speech` during setup for optional English recognition. Enable it in the player when required. See [model installation](docs/models.md) to add speech later.
- Add `-WithDownloader` for the optional yt-dlp caption and playlist helper. `-Offline` requires a populated cache. `-NoRegister` leaves the registry unchanged. In that case, run `& "$target\scripts\Register-Host.ps1" -InstallDir $target` before using the extension.
- Open `chrome://extensions`, enable Developer mode and **Load unpacked** from `D:\FluentFramePlus\extension`. Use a separate profile if you also use the original. The unpacked ID is `koolekhieikakeldlnlpmienbfeejhad`.
- Check the local helper on the welcome page. Refresh YouTube and choose an English video with a transcript. Use the green player icon and select Generate. Parts of the player interface currently use Simplified Chinese.

## Playback and study

English transcript lines are translated ahead of playback. If only live CC is available, the current text may arrive later. Speech recognition waits for actual audio. Accuracy and timing vary. Support for private, restricted, live and dynamically changing videos is limited.

Click × to hide the panel while keeping subtitles. Reopen with the green icon. Use display settings for colors, opacity and language. Choosing native CC releases the active overlay. AI and speech are off initially.

Optional Codex refinement and notes require your own ChatGPT sign-in, compatible Codex CLI and available subscription allowance. Chrome must be able to find `codex.exe` or inherit `FFPLUS_CODEX_PATH`. No API key is required. Enable 使用大模型 under 翻译与用量, and choose Sol 6.2 High or Astra 6.3 Low independently for subtitles and notes. Choose 本机翻译 for subtitles if you only want metered notes. Select 生成本片英语笔记 for the current English transcript. Click a timestamp to replay the phrase. Whole-video jobs can use multiple requests. The session counter depends on reported usage and cannot determine your bill.

## Remove or upgrade

If you use Chrome Sync, review [data deletion](PRIVACY.md) before removal. Export the data you need. Remove Plus from Chrome and run the following while its directory still exists.

```powershell
$target = 'D:\FluentFramePlus'
& "$target\scripts\Register-Host.ps1" -InstallDir $target -Unregister
```

Remove only your dedicated Plus directory and cache once you have backed up your work. Install a newer version into an empty location. There is no automatic updater or library migration.

See [tested scope and troubleshooting](docs/testing.md), [MIT license](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md). This independent adaptation uses the upstream release code and includes AI-assisted development and testing. Release the tracked source tree only.

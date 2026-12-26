# Third-party notices · 第三方声明

FluentFrame Plus is an independent Windows fork. The projects and services named here do not sponsor or endorse this release.

## Included in the source distribution · 随源码分发

- [FluentFrame v0.2.1 by OctopusGarage](https://github.com/OctopusGarage/fluent-frame/releases/tag/v0.2.1) — Copyright (c) 2026 OctopusGarage, MIT. The extension and native host are adapted from the [helper archive](https://github.com/OctopusGarage/fluent-frame/releases/download/v0.2.1/fluent-frame-helper.zip). Changes include a distinct identity and installer, local inference, new display controls and optional text processing. Retain [LICENSE](LICENSE) and [extension/LICENSE](extension/LICENSE).
- [CMU Pronouncing Dictionary](https://github.com/cmusphinx/cmudict) — Copyright (C) 1993–2015 Carnegie Mellon University. The compressed English pronunciation data in `extension/dictionary/us.gz` is unchanged from the helper archive. Keep the [full two-condition notice and disclaimer](extension/dictionary/LICENSE) with source and binary distributions.

## Fetched separately · 安装时另行获取

These files are absent from the source distribution. The installers pin file names, HTTPS sources and SHA-256 digests in [Install.ps1](Install.ps1) and [Install-Models.ps1](scripts/Install-Models.ps1). License labels below describe the indicated upstream components. Individual dependencies and included binaries may have additional notices.

| Component | Use and terms |
| --- | --- |
| [Node.js v24.24.0 for Windows x64](https://nodejs.org/dist/v24.24.0/) | Native messaging host. MIT for Node.js, plus [dependency notices](https://github.com/nodejs/node/blob/v24.24.0/LICENSE). The installer preserves the archive's license file as `NODE-LICENSE`. |
| [CPython 3.12.10 embedded x64](https://www.python.org/downloads/release/python-31210/) | Local workers. [PSF license and included notices](https://docs.python.org/3.12/license.html), retained in `live/python/LICENSE.txt`. |
| [CTranslate2 4.9.5](https://pypi.org/project/ctranslate2/4.9.5/), [NumPy 2.3.5](https://pypi.org/project/numpy/2.3.5/), [PyYAML 6.0.5](https://pypi.org/project/PyYAML/6.0.5/), [SentencePiece 0.2.3](https://pypi.org/project/sentencepiece/0.2.3/) | Translation and tokenization. Project licenses are MIT, BSD-3-Clause, MIT and Apache-2.0 respectively. Keep the wheel metadata and any included licenses. These labels do not cover every bundled DLL. |
| [Argos English → Chinese 1.9](https://argos-net.com/v1/translate-en_zh-1_9.argosmodel) | Translation. The included README identifies the **original OPUS model** as [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Credit Jörg Tiedemann and Santhosh Thottingal, [OPUS-MT — Building open translation services for the World](https://aclanthology.org/2020.eamt-1.61/), EAMT 2020. The installer extracts the packaged weights unchanged, keeps the attribution in `live/mt/en_zh/README.md` and omits unused Stanza assets. The README does not grant a blanket license for the entire archive. |
| [sherpa-onnx 2.0.4](https://pypi.org/project/sherpa-onnx/2.0.4/) and [sherpa-onnx-core 2.0.4](https://pypi.org/project/sherpa-onnx-core/2.0.4/) | Optional speech recognition. [Apache-2.0](https://github.com/k2-fsa/sherpa-onnx/blob/master/LICENSE) for the project. Included runtime libraries have their own notices. |
| [X-ASR zh–en](https://github.com/Gilgamesh-J/X-ASR), [sherpa-onnx streaming INT8 archive](https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-x-asr-160ms-streaming-zipformer-transducer-zh-en-punct-int8-2026-06-05.tar.bz2) | Optional recognition. The [upstream model card](https://huggingface.co/GilgameshWind/X-ASR-zh-en) identifies Apache-2.0. The installer keeps the archive README in `live/english-160` and excludes example code and test recordings. |
| [yt-dlp 2026.12.12](https://github.com/yt-dlp/yt-dlp/releases/tag/2026.12.12) | Optional standalone subtitle retrieval via `-WithDownloader`. [Upstream licensing](https://github.com/yt-dlp/yt-dlp/blob/2026.12.12/README.md#licensing) distinguishes the Unlicense source from PyInstaller executables covered by GPL-3.0-or-later. The Windows executable runs as a separate process. |

## User-supplied services · 用户自行配置

[OpenAI Codex CLI](https://github.com/openai/codex) is optional and installed by the user. Its [source license](https://github.com/openai/codex/blob/main/LICENSE) is Apache-2.0. Hosted model access, data handling and usage limits depend on the user's service and account. YouTube media and captions remain subject to their respective terms and rights.

分发源码时请保留上游 MIT 许可和词典声明。安装后的目录含第三方运行时、模型和可选程序。发布前请单独核对各文件的许可与再分发条件。不要把安装目录、下载缓存、账号配置或观看记录打入源码包。

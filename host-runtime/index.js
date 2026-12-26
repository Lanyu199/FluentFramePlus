#!/usr/bin/env node
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { captionEncoder } from "./shared/captionUpdates.js";
import { loadHostConfig, prepareTemp } from "./config.js";
import { handleRequest } from "./hostRouter.js";
import { browserCaptionChannel, NativeFrameReader, readFrame, writeNativeMessage } from "./nativeMessaging.js";
export { handleRequest };
async function main() {
    prepareTemp(loadHostConfig());
    const reader = new NativeFrameReader(process.stdin);
    const input = (await readFrame(reader));
    if (input?.type === "ffNotesQueue") {
        const { startNotesQueue } = await import("./ffNotesQueue.js");
        return startNotesQueue(input, reader, readFrame, writeNativeMessage, loadHostConfig());
    }
    if (input?.type === "ffLocalLive") {
        const {startLocal}=await import("../live/gateway.mjs");
        return startLocal(input,reader,readFrame,writeNativeMessage,loadHostConfig().codexPath);
    }
    if (input?.type === "libraryV1") {
        const { libraryRequest } = await import("./localLibrary.js");
        writeNativeMessage(await libraryRequest(loadHostConfig(), input));
        return;
    }
    if (input?.type === "updateRelease") {
        writeNativeMessage({ id: input.id, type: "error", ok: false, code: "DISABLED", message: "请手动更新 FluentFrame Plus。" });
        return;
    }
    const controller = new AbortController();
    const channel = input?.playerCaptions === true
        ? browserCaptionChannel(controller.signal, (videoId) => writeNativeMessage({ type: "requestPlayerCaptions", videoId }))
        : undefined;
    const playback = {
        positionMs: 0, cancelled: false, signal: controller.signal,
        ...(channel ? { requestCaptions: channel.request } : {}),
    };
    const stream = input?.request?.stream || input?.stream;
    if (stream) {
        const update = (ms) => {
            if (typeof ms === "number" && Number.isSafeInteger(ms) && ms >= 0)
                playback.positionMs = ms;
        };
        update(input?.positionMs);
        // Caption replies and seeks belong only to this playback connection.
        void (async () => {
            while (!playback.cancelled) {
                const message = (await readFrame(reader));
                if (message?.type === "playerCaptions")
                    channel?.receive(message.track);
                if (message?.type === "seek")
                    update(message.positionMs);
                if (message?.type === "cancel") {
                    playback.cancelled = true;
                    controller.abort();
                }
            }
        })().catch(() => {
            // A metered stream belongs to this tab, even without a caption channel.
            if (channel || input?.ffModel) {
                playback.cancelled = true;
                controller.abort();
            }
        });
    }
    const encode = input?.captionUpdates === true && stream ? captionEncoder() : undefined;
    function publish(response) {
        if (encode && response.type === "partialResult") {
            const update = encode(response);
            if (!update)
                return;
            response = update;
        }
        if (stream && (response.type === "partialResult" || response.type === "result")) {
            const body = JSON.stringify(response);
            if (Buffer.byteLength(body) > 950000) {
                // Keep every frame below Chrome's one MiB native-to-browser limit even after escaping.
                for (let i = 0; i < body.length; i += 120000) {
                    writeNativeMessage({
                        type: "captionChunk",
                        data: body.slice(i, i + 120000),
                        last: i + 120000 >= body.length,
                    });
                }
                return;
            }
        }
        writeNativeMessage(response);
    }
    publish(await handleRequest(input, publish, stream ? playback : undefined));
    if (stream)
        process.stdin.destroy();
}
function isEntrypoint() {
    const invokedPath = process.argv[1];
    return invokedPath ? realpathSync(fileURLToPath(import.meta.url)) === realpathSync(resolve(invokedPath)) : false;
}
if (isEntrypoint()) {
    main().catch((error) => {
        const response = {
            id: "unknown",
            ok: false,
            type: "error",
            code: "HOST_CRASH",
            message: "本机助手无法完成操作，请检查安装及数据目录的读写权限。",
        };
        writeNativeMessage(response);
    });
}

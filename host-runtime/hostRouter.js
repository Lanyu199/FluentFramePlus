import { loadReviewedText } from "./reviewedText.js";
import { parseHostRequest } from "./shared/index.js";
import { scopeTranslation } from "./translationConfig.js";
import { loadHostConfig } from "./config.js";
import { handleParsedRequest } from "./hostRequestHandlers.js";
import { createLogger } from "./logger.js";
export async function handleRequest(input, emit, playback) {
    let request;
    let config = loadHostConfig();
    const logger = createLogger(config.logFile);
    try {
        const wire = input;
        if (wire?.type === "translateV1" || wire?.type === "translateV2") {
            request = parseHostRequest(wire.request);
            if (request.id !== wire.id || wire.translation === undefined)
                throw Error("Invalid translation request");
            config = scopeTranslation(config, wire.translation);
        }
        else {
            request = parseHostRequest(input);
        }
        // Metered Codex jobs must stay attached to the foreground connection.
        // The shared parser discards extra properties. Only a model on the
        // OUTER message counts as an opt-in, never a saved provider default.
        const model = wire.ffModel;
        const settings = config.translation?.settings;
        const codex = config.agent === "codex" && (!settings || settings.engine === "codex"
            || settings.enhance && !config.translation.learningModel);
        const generating = ["processVideo", "enqueueVideo", "retryQueueJob"].includes(request.type);
        config.ffInteractiveQueue = codex;
        if (generating && (codex || model !== undefined)) {
            if (!["gpt-6.2-sol", "gpt-6.3-astra"].includes(model))
                throw Error("请先开启大模型并选择模型，再生成学习字幕。");
            if (settings && settings.engine !== "codex")
                throw Error("请使用播放器中的 Codex 选项生成学习字幕。");
            config.agent = "codex";
            config.ffInteractiveQueue = true;
            if (request.type === "processVideo") {
                if (!request.stream || !playback?.signal || typeof emit !== "function")
                    throw Error("请在视频页面生成学习字幕。");
                config.ffCodex = {
                    model,
                    onUsage({ input, output, cached, total, eventId }) {
                        emit({
                            type: "ffTokenUsage", id: request.id, ok: true, videoId: request.videoId,
                            eventId, model, input, output, cached, total,
                        });
                    },
                };
            }
        }
    }
    catch (error) {
        await logger.log({
            level: "warn",
            component: "hostRouter",
            event: "request.rejected",
            message: "Rejected invalid native host request",
            details: { error },
        });
        return {
            id: request?.id ?? "unknown",
            ok: false,
            type: "error",
            code: "BAD_REQUEST",
            message: error instanceof Error ? error.message : "Invalid request",
        };
    }
    await logger.log({
        level: "info",
        component: "hostRouter",
        event: "request.started",
        message: `Handling ${request.type}`,
        requestId: request.id,
        ...("videoId" in request ? { videoId: request.videoId } : {}),
        details: { type: request.type },
    });
    if (playback && request.type === "processVideo" && request.stream)
        config.playback = playback;
    const startedAt = Date.now();
    const review = request.type === "getCachedVideo" || request.type === "processVideo"
        ? await loadReviewedText(config, request.videoId)
        : (message) => message;
    const response = review(await handleParsedRequest(request, {
        config, logger, ...(emit ? { emit: (message) => emit(review(message)) } : {}),
    }));
    await logger.log({
        level: response.ok ? "info" : "error",
        component: "hostRouter",
        event: response.ok ? "request.completed" : "request.failed",
        message: response.ok ? `Handled ${request.type}` : `Failed ${request.type}`,
        requestId: request.id,
        ...("videoId" in request ? { videoId: request.videoId } : {}),
        details: {
            type: request.type,
            responseType: response.type,
            elapsedMs: Date.now() - startedAt,
            ...(!response.ok ? { code: response.code, errorMessage: response.message } : {}),
        },
    });
    return response;
}

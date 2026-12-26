import { createQueueCoordinator } from "./queueCoordinator.js";
import { createQueueEventLogger } from "./queueEventLogger.js";
import { createQueueSupport } from "./queueSupport.js";
import { createQueueRuntime } from "./queueRuntime.js";
function queueErrorResponse(id, error) {
    return {
        id,
        ok: false,
        type: "error",
        code: "QUEUE_ERROR",
        message: error instanceof Error ? error.message : "Queue operation failed",
    };
}
export function createQueueRequestHandler(config) {
    const runtime = createQueueRuntime(config);
    const queueSupport = createQueueSupport(config);
    function requestCoordinator(requestId) {
        return createQueueCoordinator({
            store: runtime.store,
            ...queueSupport,
            // Foreground Codex jobs are started explicitly via ffNotesQueue.
            startQueue: config.ffInteractiveQueue ? () => {} : runtime.startQueue,
            log: createQueueEventLogger(runtime.logger, requestId),
        });
    }
    return {
        async enqueueVideo(request) {
            try {
                const { job, message } = await requestCoordinator(request.id).enqueueVideo({
                    videoId: request.videoId,
                    captionLanguage: request.captionLanguage,
                    ...(request.url ? { url: request.url } : {}),
                    ...(request.title ? { title: request.title } : {}),
                });
                return { id: request.id, ok: true, type: "queueJob", job, message };
            }
            catch (error) {
                return queueErrorResponse(request.id, error);
            }
        },
        async getQueue(request) {
            try {
                const queue = config.ffInteractiveQueue ? await runtime.store.getQueue()
                    : await requestCoordinator(request.id).getQueue();
                return { id: request.id, ok: true, type: "queue", queue };
            }
            catch (error) {
                return queueErrorResponse(request.id, error);
            }
        },
        async cancelQueueJob(request) {
            try {
                const queue = await runtime.store.requestCancellation(request.jobId, request.claimId);
                return { id: request.id, ok: true, type: "queue", queue };
            }
            catch (error) {
                return queueErrorResponse(request.id, error);
            }
        },
        async removeQueueJob(request) {
            try {
                const queue = await requestCoordinator(request.id).removeJob(request.jobId);
                return { id: request.id, ok: true, type: "queue", queue };
            }
            catch (error) {
                return queueErrorResponse(request.id, error);
            }
        },
        async retryQueueJob(request) {
            try {
                const { job, message } = await requestCoordinator(request.id).retryJob(request.jobId);
                return { id: request.id, ok: true, type: "queueJob", job, message };
            }
            catch (error) {
                return queueErrorResponse(request.id, error);
            }
        },
    };
}

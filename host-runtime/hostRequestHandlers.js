import { WORKFLOW_VERSION } from "./shared/index.js";
import { createCacheRequestHandler } from "./cacheRequestHandler.js";
import { listPlaylist } from "./playlist.js";
import { buildHealth } from "./hostHealth.js";
import { createNotesRequestHandler } from "./notesRequestHandler.js";
import { handleProcessVideoRequest } from "./processVideoRequestHandler.js";
import { createQueueRequestHandler } from "./queueRequestHandler.js";
function handleCacheRequest(request, { config }) {
    const handler = createCacheRequestHandler(config);
    switch (request.type) {
        case "getCachedVideo":
            return handler.getCachedVideo(request);
        case "listCachedVideos":
            return handler.listCachedVideos(request);
        case "markCachedVideoWatched":
            return handler.markCachedVideoWatched(request);
        case "clearVideoCache":
            return handler.clearVideoCache(request);
    }
}
function handleNotesRequest(request, { config }) {
    const handler = createNotesRequestHandler(config);
    switch (request.type) {
        case "getPersonalNotes":
            return handler.getPersonalNotes(request);
        case "savePersonalNotes":
            return handler.savePersonalNotes(request);
    }
}
function handleQueueRequest(request, { config }) {
    const handler = createQueueRequestHandler(config);
    switch (request.type) {
        case "enqueueVideo":
            return handler.enqueueVideo(request);
        case "getQueue":
            return handler.getQueue(request);
        case "cancelQueueJob":
            return handler.cancelQueueJob(request);
        case "removeQueueJob":
            return handler.removeQueueJob(request);
        case "retryQueueJob":
            return handler.retryQueueJob(request);
    }
}
const requestHandlers = {
    async getStatus(request) {
        return { id: request.id, ok: true, type: "status", installed: true, workflowVersion: WORKFLOW_VERSION };
    },
    async healthCheck(request, { config }) {
        return { id: request.id, ok: true, type: "health", health: await buildHealth(config) };
    },
    getCachedVideo: handleCacheRequest,
    listPlaylist: (request, { config }) => listPlaylist(request, config.ytDlpPath),
    listCachedVideos: handleCacheRequest,
    markCachedVideoWatched: handleCacheRequest,
    getPersonalNotes: handleNotesRequest,
    savePersonalNotes: handleNotesRequest,
    clearVideoCache: handleCacheRequest,
    async processVideo(request, { config, logger, emit }) {
        return handleProcessVideoRequest(request, {
            config,
            logger,
            ...(emit ? { emit } : {}),
        });
    },
    enqueueVideo: handleQueueRequest,
    getQueue: handleQueueRequest,
    cancelQueueJob: handleQueueRequest,
    removeQueueJob: handleQueueRequest,
    retryQueueJob: handleQueueRequest,
};
export function handleParsedRequest(request, context) {
    return requestHandlers[request.type](request, context);
}

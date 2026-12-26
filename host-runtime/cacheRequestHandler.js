import { matchesSource } from "./sourceDigest.js";
import { clearCachedResult, listCachedVideoSummaries, markCachedVideoWatched, readCachedResult } from "./cache.js";
function cacheErrorResponse(id, error) {
    return {
        id,
        ok: false,
        type: "error",
        code: "CACHE_ERROR",
        message: error instanceof Error ? error.message : "Cache operation failed",
    };
}
export function createCacheRequestHandler(config) {
    return {
        async getCachedVideo(request) {
            try {
                const cached = await readCachedResult(config.cacheDir, request.videoId, request.captionLanguage);
                return cached && await matchesSource(config, cached)
                    ? { id: request.id, ok: true, type: "result", result: cached }
                    : { id: request.id, ok: true, type: "cacheMiss" };
            }
            catch (error) {
                return cacheErrorResponse(request.id, error);
            }
        },
        async listCachedVideos(request) {
            try {
                return { id: request.id, ok: true, type: "cachedVideos", videos: await listCachedVideoSummaries(config.cacheDir) };
            }
            catch (error) {
                return cacheErrorResponse(request.id, error);
            }
        },
        async markCachedVideoWatched(request) {
            try {
                await markCachedVideoWatched(config.cacheDir, request.videoId, request.captionLanguage, undefined, request.title);
                return { id: request.id, ok: true, type: "cachedVideoWatched" };
            }
            catch (error) {
                return cacheErrorResponse(request.id, error);
            }
        },
        async clearVideoCache(request) {
            try {
                await clearCachedResult(config.cacheDir, request.videoId, request.captionLanguage);
                return { id: request.id, ok: true, type: "cacheCleared" };
            }
            catch (error) {
                return cacheErrorResponse(request.id, error);
            }
        },
    };
}

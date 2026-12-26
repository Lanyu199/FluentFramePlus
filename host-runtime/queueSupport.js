import { matchesSource } from "./sourceDigest.js";
import { readCachedResult } from "./cache.js";
import { createLogger } from "./logger.js";
import { fetchVideoTitle } from "./videoMetadata.js";
async function cacheReady(config, input) {
    try {
        const cached = await readCachedResult(config.cacheDir, input.videoId, input.captionLanguage);
        if (cached && await matchesSource(config, cached)) {
            return true;
        }
        return false;
    }
    catch {
        return false;
    }
}
async function resolveVideoTitle(config, videoId, title) {
    if (title?.trim()) {
        return title.trim();
    }
    const logger = createLogger(config.logFile);
    try {
        const resolved = await fetchVideoTitle(videoId, config.ytDlpPath);
        await logger.log({
            level: resolved ? "info" : "warn",
            component: "videoMetadata",
            event: resolved ? "title.resolved" : "title.empty",
            message: resolved ? "Resolved YouTube video title" : "YouTube title metadata was empty",
            videoId,
            details: { title: resolved },
        });
        return resolved;
    }
    catch (error) {
        await logger.log({
            level: "warn",
            component: "videoMetadata",
            event: "title.failed",
            message: "Failed to resolve YouTube video title",
            videoId,
            details: { error },
        });
        return undefined;
    }
}
export function createQueueSupport(config) {
    return {
        cacheReady: (input) => cacheReady(config, input),
        resolveTitle: (videoId, title) => resolveVideoTitle(config, videoId, title),
    };
}

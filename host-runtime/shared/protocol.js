import { parsePersonalNotes } from "./personalNotes.js";
import { isProtocolObject, parseCaptionLanguage, parseYoutubeVideoId } from "./protocolScalars.js";
import { parseQueueJobId } from "./queue.js";
export { parseHostResponse } from "./hostResponse.js";
export { parsePersonalNotes, parseUsageNotes } from "./personalNotes.js";
export { parseCaptionLanguage, parseYoutubeVideoId } from "./protocolScalars.js";
export { parseQueueJob, parseQueueJobId, parseQueueState } from "./queue.js";
export const NATIVE_HOST_NAME = "org.fluentframeplus.helper";
export const WORKFLOW_VERSION = "2026-07-20-learning-cues-1";
function parseOptionalText(value, fieldName) {
    if (value === undefined) {
        return undefined;
    }
    if (typeof value !== "string") {
        throw new Error(`Invalid ${fieldName}`);
    }
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > 500) {
        throw new Error(`Invalid ${fieldName}`);
    }
    return trimmed;
}
export function parseRequestId(value) {
    if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(value)) {
        throw new Error("Invalid request ID");
    }
    return value;
}
export function parseHostRequest(value) {
    if (!isProtocolObject(value)) {
        throw new Error("Host request must be an object");
    }
    const raw = value;
    const id = parseRequestId(raw.id);
    if (raw.type === "getStatus") {
        return { id, type: "getStatus" };
    }
    if (raw.type === "healthCheck") {
        return { id, type: "healthCheck" };
    }
    if (raw.type === "getPersonalNotes") {
        return { id, type: "getPersonalNotes" };
    }
    if (raw.type === "getQueue") {
        return { id, type: "getQueue" };
    }
    if (raw.type === "listPlaylist") {
        if (typeof raw.playlistId !== "string" || !/^[a-zA-Z0-9_-]{10,100}$/.test(raw.playlistId))
            throw Error("Invalid YouTube playlist");
        return { id, type: "listPlaylist", playlistId: raw.playlistId };
    }
    if (raw.type === "listCachedVideos") {
        return { id, type: "listCachedVideos" };
    }
    if (raw.type === "savePersonalNotes") {
        return { id, type: "savePersonalNotes", notes: parsePersonalNotes(raw.notes) };
    }
    if (raw.type === "enqueueVideo") {
        const url = parseOptionalText(raw.url, "queue URL");
        const title = parseOptionalText(raw.title, "queue title");
        return {
            id,
            type: "enqueueVideo",
            videoId: parseYoutubeVideoId(raw.videoId),
            captionLanguage: parseCaptionLanguage(raw.captionLanguage),
            ...(url ? { url } : {}),
            ...(title ? { title } : {}),
        };
    }
    if (raw.type === "cancelQueueJob") {
        if (typeof raw.claimId !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(raw.claimId))
            throw Error("Invalid queue claim");
        return { id, type: "cancelQueueJob", jobId: parseQueueJobId(raw.jobId), claimId: raw.claimId };
    }
    if (raw.type === "removeQueueJob") {
        return { id, type: "removeQueueJob", jobId: parseQueueJobId(raw.jobId) };
    }
    if (raw.type === "retryQueueJob") {
        return { id, type: "retryQueueJob", jobId: parseQueueJobId(raw.jobId) };
    }
    if (raw.type === "getCachedVideo") {
        return {
            id,
            type: "getCachedVideo",
            videoId: parseYoutubeVideoId(raw.videoId),
            captionLanguage: parseCaptionLanguage(raw.captionLanguage),
        };
    }
    if (raw.type === "markCachedVideoWatched") {
        const title = parseOptionalText(raw.title, "video title");
        return {
            id,
            type: "markCachedVideoWatched",
            videoId: parseYoutubeVideoId(raw.videoId),
            captionLanguage: parseCaptionLanguage(raw.captionLanguage),
            ...(title ? { title } : {}),
        };
    }
    if (raw.type === "processVideo") {
        return {
            id,
            type: "processVideo",
            videoId: parseYoutubeVideoId(raw.videoId),
            captionLanguage: parseCaptionLanguage(raw.captionLanguage),
            ...(raw.stream === true ? { stream: true } : {}),
        };
    }
    if (raw.type === "clearVideoCache") {
        return {
            id,
            type: "clearVideoCache",
            videoId: parseYoutubeVideoId(raw.videoId),
            captionLanguage: parseCaptionLanguage(raw.captionLanguage),
        };
    }
    throw new Error("Unsupported host request type");
}

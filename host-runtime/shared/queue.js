import { isProtocolObject, parseCaptionLanguage, parseNonEmptyString, parseYoutubeVideoId } from "./protocolScalars.js";
function parseTimestamp(value, message) {
    const timestamp = parseNonEmptyString(value, message);
    if (!Number.isFinite(Date.parse(timestamp))) {
        throw new Error(message);
    }
    return timestamp;
}
function parseOptionalString(value, message) {
    if (value === undefined) {
        return undefined;
    }
    return parseNonEmptyString(value, message);
}
function parseOptionalTimestamp(value, message) {
    if (value === undefined) {
        return undefined;
    }
    return parseTimestamp(value, message);
}
function parseOptionalNonNegativeNumber(value, message) {
    if (value === undefined) {
        return undefined;
    }
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
        throw new Error(message);
    }
    return value;
}
export function parseQueueJobId(value) {
    if (typeof value !== "string" || value.includes("..") || !/^[A-Za-z0-9_-]{11}:[a-z]{2,3}(-[A-Za-z0-9]+)?:[A-Za-z0-9_.:-]{1,120}$/.test(value)) {
        throw new Error("Invalid queue job ID");
    }
    return value;
}
export function parseQueueJob(value, message = "Invalid queue job") {
    if (!isProtocolObject(value)) {
        throw new Error(message);
    }
    const status = value.status;
    if (status !== "queued" && status !== "running" && status !== "done" && status !== "failed" && status !== "skipped") {
        throw new Error(message);
    }
    try {
        const url = parseOptionalString(value.url, message);
        const title = parseOptionalString(value.title, message);
        const startedAt = parseOptionalTimestamp(value.startedAt, message);
        const finishedAt = parseOptionalTimestamp(value.finishedAt, message);
        const error = parseOptionalString(value.error, message);
        const claimId = parseOptionalString(value.claimId, message);
        const completedBatches = parseOptionalNonNegativeNumber(value.completedBatches, message);
        const totalBatches = parseOptionalNonNegativeNumber(value.totalBatches, message);
        return {
            id: parseQueueJobId(value.id),
            videoId: parseYoutubeVideoId(value.videoId),
            ...(url ? { url } : {}),
            ...(title ? { title } : {}),
            captionLanguage: parseCaptionLanguage(value.captionLanguage),
            workflowVersion: parseNonEmptyString(value.workflowVersion, message),
            status,
            ...(claimId ? { claimId } : {}),
            ...(status === "running" && value.cancelRequested === true ? { cancelRequested: true } : {}),
            createdAt: parseTimestamp(value.createdAt, message),
            updatedAt: parseTimestamp(value.updatedAt, message),
            ...(startedAt ? { startedAt } : {}),
            ...(finishedAt ? { finishedAt } : {}),
            ...(completedBatches !== undefined ? { completedBatches } : {}),
            ...(totalBatches !== undefined ? { totalBatches } : {}),
            ...(error ? { error } : {}),
        };
    }
    catch {
        throw new Error(message);
    }
}
export function parseQueueState(value, message = "Invalid queue state") {
    if (!isProtocolObject(value) || value.paused !== false || !Array.isArray(value.jobs)) {
        throw new Error(message);
    }
    try {
        const runningJobId = value.runningJobId === undefined ? undefined : parseQueueJobId(value.runningJobId);
        return {
            paused: false,
            ...(runningJobId ? { runningJobId } : {}),
            jobs: value.jobs.map((job) => parseQueueJob(job, message)),
        };
    }
    catch {
        throw new Error(message);
    }
}

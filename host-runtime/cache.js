import { archive, archived, archivedSummaries } from "./localLibrary.js";
import { readdir, readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { assertBatchOutput, assertLearningSubtitleResult, WORKFLOW_VERSION, } from "./shared/index.js";
import { hasCacheIdentity, matchesCacheIdentity } from "./cacheResult.js";
import { writeJsonFileAtomically } from "./jsonFile.js";
export const INVALID_CACHE_MESSAGE = "Invalid cached subtitle result";
function resultPath(cacheDir, videoId, captionLanguage) {
    return join(cacheDir, videoId, captionLanguage, WORKFLOW_VERSION, "result.json");
}
function partialResultPath(cacheDir, videoId, captionLanguage) {
    return join(cacheDir, videoId, captionLanguage, WORKFLOW_VERSION, "partial-result.json");
}
function metadataPath(cacheDir, videoId, captionLanguage) {
    return join(cacheDir, videoId, captionLanguage, WORKFLOW_VERSION, "metadata.json");
}
function isSafePathSegment(value) {
    return /^[A-Za-z0-9_-]+$/.test(value);
}
function isSafeCaptionLanguage(value) {
    return /^[a-z]{2,3}(-[A-Za-z0-9]+)?$/.test(value);
}
function assertCachedResult(value) {
    assertLearningSubtitleResult(value, INVALID_CACHE_MESSAGE);
}
function validIsoTimestamp(value) {
    return typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : undefined;
}
function validTitle(value) {
    return typeof value === "string" && value.trim() && value.trim().length <= 500 ? value.trim() : undefined;
}
async function readCacheMetadata(cacheDir, videoId, captionLanguage) {
    try {
        const content = await readFile(metadataPath(cacheDir, videoId, captionLanguage), "utf8");
        const parsed = JSON.parse(content);
        const lastWatchedAt = validIsoTimestamp(parsed.lastWatchedAt);
        const title = validTitle(parsed.title);
        return {
            ...(lastWatchedAt ? { lastWatchedAt } : {}),
            ...(title ? { title } : {}),
        };
    }
    catch (error) {
        if (error.code === "ENOENT" || error instanceof SyntaxError) {
            return {};
        }
        throw error;
    }
}
async function writeCacheMetadata(cacheDir, videoId, captionLanguage, metadata) {
    const current = await readCacheMetadata(cacheDir, videoId, captionLanguage);
    await writeJsonFileAtomically(metadataPath(cacheDir, videoId, captionLanguage), { ...current, ...metadata });
}
function newestTimestamp(...values) {
    const timestamps = values
        .filter((value) => Boolean(value))
        .filter((value) => Number.isFinite(Date.parse(value)))
        .sort((left, right) => Date.parse(right) - Date.parse(left));
    return timestamps[0] ?? new Date(0).toISOString();
}
function assertCachedPartialResult(value, videoId, captionLanguage) {
    if (!value || typeof value !== "object") {
        throw new Error(INVALID_CACHE_MESSAGE);
    }
    const candidate = value;
    if (typeof candidate.completedBatches !== "number"
        || typeof candidate.totalBatches !== "number"
        || !Number.isInteger(candidate.completedBatches)
        || !Number.isInteger(candidate.totalBatches)
        || candidate.completedBatches < 1
        || candidate.completedBatches > candidate.totalBatches
        || typeof candidate.updatedAt !== "string") {
        throw new Error(INVALID_CACHE_MESSAGE);
    }
    assertBatchOutput(candidate.output, INVALID_CACHE_MESSAGE);
    assertLearningSubtitleResult(candidate.result, INVALID_CACHE_MESSAGE);
    if (!matchesCacheIdentity(candidate.result, videoId, captionLanguage, WORKFLOW_VERSION)) {
        throw new Error(INVALID_CACHE_MESSAGE);
    }
}
export async function readCachedResult(cacheDir, videoId, captionLanguage) {
    const entry = await readCacheEntry(cacheDir, videoId, captionLanguage);
    if (entry.status === "hit") {
        return entry.result;
    }
    if (entry.status === "miss" || entry.status === "stale") {
        return undefined;
    }
    if (entry.status === "corrupt") {
        throw new Error(entry.message);
    }
    throw entry.error;
}
export async function readCacheEntry(cacheDir, videoId, captionLanguage) {
    try {
        const path = resultPath(cacheDir, videoId, captionLanguage);
        const content = await readFile(path, "utf8").catch(error => {
            if (error.code === "ENOENT") {
                const copy = archived(path);
                if (copy)
                    return copy;
            }
            throw error;
        });
        const parsed = JSON.parse(content);
        if (!hasCacheIdentity(parsed)) {
            throw new Error(INVALID_CACHE_MESSAGE);
        }
        if (!matchesCacheIdentity(parsed, videoId, captionLanguage, WORKFLOW_VERSION)) {
            return { status: "stale" };
        }
        assertCachedResult(parsed);
        return { status: "hit", result: parsed };
    }
    catch (error) {
        if (error.code === "ENOENT") {
            return { status: "miss" };
        }
        if (error instanceof SyntaxError) {
            return { status: "corrupt", message: INVALID_CACHE_MESSAGE };
        }
        if (error instanceof Error && error.message === INVALID_CACHE_MESSAGE) {
            return { status: "corrupt", message: INVALID_CACHE_MESSAGE };
        }
        return { status: "fatal", error };
    }
}
export async function writeCachedResult(cacheDir, result) {
    const path = resultPath(cacheDir, result.videoId, result.sourceLanguage);
    archive(path, result);
    await writeJsonFileAtomically(path, result);
}
export async function markCachedVideoWatched(cacheDir, videoId, captionLanguage, watchedAt = new Date().toISOString(), title) {
    const normalizedTitle = validTitle(title);
    await writeCacheMetadata(cacheDir, videoId, captionLanguage, {
        lastWatchedAt: watchedAt,
        ...(normalizedTitle ? { title: normalizedTitle } : {}),
    });
}
export async function writeCachedVideoTitle(cacheDir, videoId, captionLanguage, title) {
    const normalizedTitle = validTitle(title);
    if (!normalizedTitle) {
        return;
    }
    await writeCacheMetadata(cacheDir, videoId, captionLanguage, { title: normalizedTitle });
}
export async function listCachedVideoSummaries(cacheDir) {
    const stored = archivedSummaries(cacheDir, WORKFLOW_VERSION);
    let videoDirs;
    try {
        videoDirs = await readdir(cacheDir, { withFileTypes: true });
    }
    catch (error) {
        if (error.code === "ENOENT") {
            return stored;
        }
        throw error;
    }
    const summaries = [];
    for (const videoDir of videoDirs) {
        if (!videoDir.isDirectory() || !isSafePathSegment(videoDir.name)) {
            continue;
        }
        const videoId = videoDir.name;
        let languageDirs;
        try {
            languageDirs = await readdir(join(cacheDir, videoId), { withFileTypes: true });
        }
        catch {
            continue;
        }
        for (const languageDir of languageDirs) {
            if (!languageDir.isDirectory() || !isSafeCaptionLanguage(languageDir.name)) {
                continue;
            }
            const captionLanguage = languageDir.name;
            const path = resultPath(cacheDir, videoId, captionLanguage);
            try {
                const [content, resultStats, metadata] = await Promise.all([
                    readFile(path, "utf8"),
                    stat(path),
                    readCacheMetadata(cacheDir, videoId, captionLanguage),
                ]);
                const parsed = JSON.parse(content);
                if (!matchesCacheIdentity(parsed, videoId, captionLanguage, WORKFLOW_VERSION)) {
                    continue;
                }
                assertCachedResult(parsed);
                const sortAt = metadata.lastWatchedAt ?? newestTimestamp(parsed.generatedAt, resultStats.mtime.toISOString());
                summaries.push({
                    videoId,
                    ...(metadata.title ? { title: metadata.title } : {}),
                    captionLanguage,
                    workflowVersion: parsed.workflowVersion,
                    generatedAt: parsed.generatedAt,
                    ...(metadata.lastWatchedAt ? { lastWatchedAt: metadata.lastWatchedAt } : {}),
                    sortAt,
                    subtitleCount: parsed.subtitles.length,
                    phraseCount: parsed.phrases.length,
                });
            }
            catch {
                continue;
            }
        }
    }
    const known = new Set(summaries.map(s => s.videoId + ":" + s.captionLanguage));
    summaries.push(...stored.filter(s => !known.has(s.videoId + ":" + s.captionLanguage)));
    return summaries.sort((left, right) => Date.parse(right.sortAt) - Date.parse(left.sortAt));
}
export async function readCachedPartialResult(cacheDir, videoId, captionLanguage) {
    try {
        const content = await readFile(partialResultPath(cacheDir, videoId, captionLanguage), "utf8");
        const parsed = JSON.parse(content);
        assertCachedPartialResult(parsed, videoId, captionLanguage);
        return parsed;
    }
    catch (error) {
        if (error.code === "ENOENT"
            || error instanceof SyntaxError
            || (error instanceof Error && error.message === INVALID_CACHE_MESSAGE)) {
            return undefined;
        }
        throw error;
    }
}
export async function writeCachedPartialResult(cacheDir, result, progress) {
    const path = partialResultPath(cacheDir, result.videoId, result.sourceLanguage);
    await writeJsonFileAtomically(path, {
        result,
        output: progress.output,
        completedBatches: progress.completedBatches,
        totalBatches: progress.totalBatches,
        updatedAt: new Date().toISOString(),
    });
}
export async function clearCachedPartialResult(cacheDir, videoId, captionLanguage) {
    await rm(partialResultPath(cacheDir, videoId, captionLanguage), { force: true });
}
export async function clearCachedResult(cacheDir, videoId, captionLanguage) {
    await rm(join(cacheDir, videoId, captionLanguage, WORKFLOW_VERSION), { recursive: true, force: true });
}

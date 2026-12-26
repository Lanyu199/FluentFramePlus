import { archive, archived } from "./localLibrary.js";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { writeJsonFileAtomically } from "./jsonFile.js";
function captionPath(cacheDir, videoId, captionLanguage) {
    return join(cacheDir, videoId, captionLanguage, "captions.json");
}
export async function readCachedCaptions(cacheDir, videoId, captionLanguage) {
    try {
        const path = captionPath(cacheDir, videoId, captionLanguage);
        const parsed = JSON.parse(await readFile(path, "utf8").catch(error => {
            if (error.code === "ENOENT")
                return archived(path) ?? "null";
            throw error;
        }));
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
            return undefined;
        }
        const value = parsed;
        return typeof value.captionText === "string" && value.captionText.trim() ? value.captionText : undefined;
    }
    catch {
        return undefined;
    }
}
export async function writeCachedCaptions(cacheDir, videoId, captionLanguage, captionText) {
    const data = {
        videoId,
        captionLanguage,
        cachedAt: new Date().toISOString(),
        captionText,
    };
    const path = captionPath(cacheDir, videoId, captionLanguage);
    archive(path, data);
    await writeJsonFileAtomically(path, data);
}

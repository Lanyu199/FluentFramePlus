import { createHash } from "node:crypto";
import { readCachedCaptions } from "./captionCache.js";
export function sourceDigest(source) {
    return createHash("sha256").update(source).digest("hex");
}
export async function matchesSource(config, result) {
    if (!config.translation)
        return true;
    const source = await readCachedCaptions(config.translation.captions, result.videoId, result.sourceLanguage);
    return !source || result.sourceDigest === sourceDigest(source);
}

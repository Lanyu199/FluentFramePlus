export function validateBrowserTrack(value, videoId) {
    const track = value;
    if (!track || track.videoId !== videoId || !/^[\w-]{11}$/.test(videoId))
        return;
    const { durationMs, cues } = track;
    if (!Number.isSafeInteger(durationMs) || durationMs <= 0 || durationMs > 86400000 ||
        !Array.isArray(cues) || !cues.length || cues.length > 50000)
        return;
    const clean = [];
    let size = 0;
    for (const row of cues) {
        if (!row || typeof row.text !== "string" || row.text.length > 4096)
            return;
        const { startMs, endMs } = row;
        const text = row.text.replace(/\s+/g, " ").trim();
        if (!Number.isSafeInteger(startMs) || !Number.isSafeInteger(endMs) || startMs < 0 ||
            endMs <= startMs || endMs > durationMs + 5000 || !text || (size += text.length) > 4000000)
            return;
        const last = clean.at(-1);
        if (last && startMs < last.startMs)
            return;
        if (last && last.text === text && last.startMs === startMs) {
            last.endMs = Math.max(last.endMs, endMs);
        }
        else
            clean.push({ startMs, endMs, text });
    }
    // Never cache an active-cue window as a full movie. Prefer a native retry
    // when a long intro/outro makes coverage ambiguous.
    const margin = Math.min(90000, durationMs * 0.2);
    // Rendered English transcript rows do not have end stamps. Permit
    // a short outro only for a checked, ordered, near-complete short video.
    const rendered = track.source === "ff-rendered-v1" && durationMs < 110000 &&
        clean.length >= 3 && clean.at(-1).startMs >= durationMs - Math.min(22000, durationMs * 0.4);
    if (clean[0].startMs > margin || (!rendered && clean.at(-1).endMs < durationMs - margin) ||
        (durationMs > 30000 && clean.length < 3))
        return;
    return { videoId, durationMs, cues: clean };
}

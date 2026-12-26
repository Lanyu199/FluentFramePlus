import { parsePronunciation } from "./pronunciation.js";
import { parseYoutubeVideoId } from "./protocolScalars.js";
function isSafeNoteId(value) {
    return /^[A-Za-z0-9_.:-]{1,240}$/.test(value) && !value.includes("..");
}
function parseNonEmptyString(value) {
    if (typeof value !== "string" || value.trim().length === 0) {
        throw new Error("Invalid personal notes");
    }
    return value;
}
function parseNonNegativeNumber(value) {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
        throw new Error("Invalid personal notes");
    }
    return value;
}
function parseUsageNote(value) {
    if (!value || typeof value !== "object") {
        throw new Error("Invalid personal notes");
    }
    const raw = value;
    return {
        term: parseNonEmptyString(raw.term),
        question: parseNonEmptyString(raw.question),
        explanation: parseNonEmptyString(raw.explanation),
    };
}
export function parseUsageNotes(value) {
    if (value === undefined) {
        return undefined;
    }
    if (!Array.isArray(value)) {
        throw new Error("Invalid personal notes");
    }
    return value.map(parseUsageNote);
}
function parsePersonalNote(value, parseYoutubeVideoId) {
    if (!value || typeof value !== "object") {
        throw new Error("Invalid personal notes");
    }
    const raw = value;
    const id = parseNonEmptyString(raw.id);
    if (!isSafeNoteId(id)) {
        throw new Error("Invalid personal notes");
    }
    const usageNotes = parseUsageNotes(raw.usageNotes);
    const phrase = parseNonEmptyString(raw.phrase);
    const pronunciation = parsePronunciation(phrase, raw.pronunciation);
    return {
        id,
        videoId: parseYoutubeVideoId(raw.videoId),
        cueId: parseNonNegativeNumber(raw.cueId),
        startMs: parseNonNegativeNumber(raw.startMs),
        sentenceEnglish: parseNonEmptyString(raw.sentenceEnglish),
        sentenceChinese: parseNonEmptyString(raw.sentenceChinese),
        phrase,
        ...(pronunciation ? { pronunciation } : {}),
        meaningZh: parseNonEmptyString(raw.meaningZh),
        explanationEn: parseNonEmptyString(raw.explanationEn),
        ...(usageNotes ? { usageNotes } : {}),
        savedAt: parseNonEmptyString(raw.savedAt),
    };
}
export function parsePersonalNotes(value) {
    if (!Array.isArray(value)) {
        throw new Error("Invalid personal notes");
    }
    return value.map((note) => parsePersonalNote(note, parseYoutubeVideoId));
}

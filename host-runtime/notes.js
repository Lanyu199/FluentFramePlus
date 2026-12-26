import { readFile } from "node:fs/promises";
import { parsePersonalNotes } from "./shared/index.js";
import { writeJsonFileAtomically } from "./jsonFile.js";
function parseNotesFile(value) {
    if (!value || typeof value !== "object") {
        throw new Error("Invalid personal notes file");
    }
    const raw = value;
    if (raw.version !== 1) {
        throw new Error("Invalid personal notes file");
    }
    try {
        return parsePersonalNotes(raw.notes);
    }
    catch {
        throw new Error("Invalid personal notes file");
    }
}
export async function readPersonalNotes(notesFile) {
    try {
        const content = await readFile(notesFile, "utf8");
        return parseNotesFile(JSON.parse(content));
    }
    catch (error) {
        if (error && typeof error === "object" && error.code === "ENOENT") {
            return [];
        }
        if (error instanceof SyntaxError) {
            throw new Error("Invalid personal notes file");
        }
        throw error;
    }
}
export async function writePersonalNotes(notesFile, notes) {
    const checkedNotes = parsePersonalNotes(notes);
    const payload = { version: 1, notes: checkedNotes };
    await writeJsonFileAtomically(notesFile, payload);
}

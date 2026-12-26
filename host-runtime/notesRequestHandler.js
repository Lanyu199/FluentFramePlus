import { readPersonalNotes, writePersonalNotes } from "./notes.js";
function notesErrorResponse(id, error) {
    return {
        id,
        ok: false,
        type: "error",
        code: "NOTES_ERROR",
        message: error instanceof Error ? error.message : "Notes operation failed",
    };
}
export function createNotesRequestHandler(config) {
    return {
        async getPersonalNotes(request) {
            try {
                return { id: request.id, ok: true, type: "personalNotes", notes: await readPersonalNotes(config.notesFile) };
            }
            catch (error) {
                return notesErrorResponse(request.id, error);
            }
        },
        async savePersonalNotes(request) {
            try {
                await writePersonalNotes(config.notesFile, request.notes);
                return { id: request.id, ok: true, type: "personalNotesSaved" };
            }
            catch (error) {
                return notesErrorResponse(request.id, error);
            }
        },
    };
}

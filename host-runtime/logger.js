import { appendFile, mkdir, rename, stat } from "node:fs/promises";
import { dirname } from "node:path";
const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
async function rotateIfNeeded(logFile, maxBytes) {
    try {
        const file = await stat(logFile);
        if (file.size < maxBytes) {
            return;
        }
        await rename(logFile, `${logFile}.1`);
    }
    catch (error) {
        if (error.code !== "ENOENT") {
            throw error;
        }
    }
}
export function createLogger(logFile, options = {}) {
    const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
    const now = options.now ?? (() => new Date().toISOString());
    return {
        async log(event) {
            try {
                await mkdir(dirname(logFile), { recursive: true });
                await rotateIfNeeded(logFile, maxBytes);
                const line = {
                    timestamp: now(),
                    level: event.level,
                    component: event.component,
                    event: event.event,
                };
                await appendFile(logFile, `${JSON.stringify(line)}\n`, "utf8");
            }
            catch {
                // Logging must never break native messaging or queue processing.
            }
        },
    };
}

import { dirname, join, resolve } from "node:path";
import { existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const installRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// Paths belong to this installation only. Do not import data from other helpers.
export function loadHostConfig(env = process.env) {
    const dataDir = resolve(installRoot, env.FFPLUS_DATA_DIR || "data");
    const bundled = join(installRoot, "yt-dlp.exe");
    return {
        dataDir,
        agent: "codex",
        cacheDir: join(dataDir, "cache"),
        notesFile: join(dataDir, "notes.json"),
        queueFile: join(dataDir, "queue", "jobs.json"),
        logFile: join(dataDir, "logs", "native-host.log"),
        ytDlpPath: env.FFPLUS_YTDLP_PATH || (existsSync(bundled) ? bundled : "yt-dlp"),
        codexPath: env.FFPLUS_CODEX_PATH || "codex",
        remoteCache: { enabled: false },
        ffInteractiveQueue: true,
    };
}

export function prepareTemp(config) {
    const folder = join(config.dataDir, "tmp");
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    process.env.TEMP = process.env.TMP = process.env.TMPDIR = folder;
}

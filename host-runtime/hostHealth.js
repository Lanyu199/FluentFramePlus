import { execFile } from "node:child_process";
import { join } from "node:path";
import { installRoot } from "./config.js";
import { constants, existsSync } from "node:fs";
import { access } from "node:fs/promises";
import { promisify } from "node:util";
import { WORKFLOW_VERSION } from "./shared/index.js";
const execFileAsync = promisify(execFile);
async function executableExists(path) {
    if (process.platform === "win32" && !/[\\/]/.test(path)) {
        try {
            await execFileAsync("where.exe", [path.endsWith(".exe") ? path : path + ".exe"], { windowsHide: true });
            return true;
        }
        catch {
            return false;
        }
    }
    if (!/[\\/]/.test(path)) {
        try {
            await execFileAsync("/usr/bin/env", ["sh", "-c", "command -v -- \"$1\"", "sh", path]);
            return true;
        }
        catch {
            return false;
        }
    }
    try {
        await access(path, constants.X_OK);
        return true;
    }
    catch {
        return false;
    }
}
export async function buildHealth(config) {
    const [ytDlp, codex] = await Promise.all([
        executableExists(config.ytDlpPath), executableExists(config.codexPath),
    ]);
    const present = file => existsSync(join(installRoot, "live", file));
    const localText = ["python/python.exe", "mt/en_zh/model/model.bin", "mt/en_zh/sentencepiece.model"].every(present);
    const localSpeech = localText && ["tokens.txt", "encoder.int8.onnx", "decoder.onnx", "joiner.int8.onnx"]
        .every(name => present("english-160/" + name));
    return {
        version: "0.1.0",
        workflowVersion: WORKFLOW_VERSION,
        agent: "codex",
        cacheDir: config.cacheDir,
        notesFile: config.notesFile,
        remoteCache: { enabled: false },
        ytDlpPath: config.ytDlpPath,
        codexPath: config.codexPath,
        checks: { ytDlp, codex, claude: false, localText, localSpeech },
    };
}

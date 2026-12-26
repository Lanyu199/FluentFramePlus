import { expandLearning } from "./compactLearning.js";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createBatchedAgentRunner } from "./agentBatcher.js";
import { runCodex } from "./localAgentProcess.js";
export async function existingPromptPath(moduleDir = dirname(fileURLToPath(import.meta.url))) {
    const path = join(moduleDir, "prompts", "youtube-learning-subtitles.md");
    await access(path);
    return path;
}
function parseAgentError(error) {
    if (error instanceof SyntaxError) {
        throw new Error("Invalid agent output");
    }
    throw error;
}
export async function createCodexRunner(codexPath, signal, ffCodex) {
    const promptPath = await existingPromptPath();
    const promptTemplate = await readFile(promptPath, "utf8");
    const adapter = {
        name: "codex",
        async runPreparedBatch(batch) {
            const dir = await mkdtemp(join(tmpdir(), "ff-codex-"));
            const outputPath = join(dir, "last-message.json");
            try {
                await runCodex(codexPath, batch.prompt, dir, outputPath, signal, ffCodex);
                return expandLearning(JSON.parse(await readFile(outputPath, "utf8")), batch.captionText);
            }
            catch (error) {
                parseAgentError(error);
            }
            finally {
                await rm(dir, { recursive: true, force: true });
            }
        },
    };
    return createBatchedAgentRunner(adapter, promptTemplate);
}
export async function createConfiguredRunner(agent, paths) {
    if (agent !== "codex") throw Error("Unsupported notes provider");
    return createCodexRunner(paths.codexPath, paths.playback?.signal, paths.ffCodex);
}

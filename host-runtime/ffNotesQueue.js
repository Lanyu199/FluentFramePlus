import { createLogger } from "./logger.js";
import { createQueueStore } from "./queueStore.js";
import { createQueueRunner } from "./queueRunner.js";
import { createQueuedJobProcessor } from "./queueProcessor.js";
import { scopeTranslation } from "./translationConfig.js";

// The extension owns this connection. There is no detached worker, credential
// file, or persisted "AI on" flag that can start a model after the port closes.
export async function startNotesQueue(input, reader, readFrame, send, config) {
    const owner = new AbortController();
    const stop = () => owner.abort();
    let connected = true;
    function lost() { connected = false; stop(); }
    function publish(event) {
        if (connected) {
            try { send(event); } catch { lost(); }
        }
    }
    // A broken Chrome pipe may report an asynchronous EPIPE instead of EOF.
    process.stdout.once("error", lost);
    try {
        const model = input?.ffModel;
        if (input?.type !== "ffNotesQueue" || !["gpt-6.2-sol", "gpt-6.3-astra"].includes(model))
            throw Error("No queue model selected");
        if (input.translation !== undefined) {
            const profile = input.translation;
            if (profile?.engine !== "codex" || profile.learningProfile || profile.refinementProfile)
                throw Error("Only Codex notes are supported");
            config = scopeTranslation(config, profile);
        }
        void (async () => {
            while (!owner.signal.aborted) {
                const message = await readFrame(reader);
                if (!message) return lost();
                if (message.type === "cancel") return stop();
            }
        })().catch(lost);

        const store = createQueueStore(config.queueFile);
        const logger = createLogger(config.logFile);
        const runner = createQueueRunner({
            logger,
            store: {
                ...store,
                // A job claimed during shutdown still goes through the runner's
                // markFailed path so no "running" claim is left behind.
                claimNext: () => owner.signal.aborted ? undefined : store.claimNext(),
                staleRecoveryDelayMs: () => owner.signal.aborted ? undefined : store.staleRecoveryDelayMs(),
            },
            // A second extension connection can arrive while a stopping process
            // is releasing its claim. Wait for it without an uncancellable timer.
            waitForBlockedJob: true,
            wait: ms => new Promise(resolve => {
                if (owner.signal.aborted) return resolve();
                const finish = () => {
                    clearTimeout(timer);
                    owner.signal.removeEventListener("abort", finish);
                    resolve();
                };
                const timer = setTimeout(finish, Math.min(ms, 1200));
                owner.signal.addEventListener("abort", finish, { once: true });
            }),
            async processJob(job) {
                if (owner.signal.aborted) throw Error("Stopped by you");
                const jobController = new AbortController();
                const signal = AbortSignal.any([owner.signal, jobController.signal]);
                let checking = false;
                // Honor cancellation from the existing popup even during a long
                // request. The queue processor also verifies ownership on commits.
                const check = setInterval(async () => {
                    if (checking || signal.aborted) return;
                    checking = true;
                    try {
                        const { jobs } = await store.getQueue();
                        const current = jobs.find(item => item.id === job.id);
                        if (!current || current.claimId !== job.claimId || current.cancelRequested)
                            jobController.abort();
                    } catch { jobController.abort(); }
                    finally { checking = false; }
                }, 1000);
                const ffCodex = {
                    model, signal,
                    onUsage({ eventId, input, output, cached, total }) {
                        publish({ type: "ffTokenUsage", videoId: job.videoId, model,
                            eventId, input, output, cached, total });
                    },
                };
                try {
                    await createQueuedJobProcessor({ ...config, agent: "codex", ffCodex }, logger, store)(job);
                    if (signal.aborted) throw Error("Stopped by you");
                } catch (error) {
                    if (signal.aborted) throw Error("Stopped by you");
                    throw error;
                } finally {
                    clearInterval(check);
                }
            },
        });
        await runner.start();
        publish(owner.signal.aborted ? { type: "ffQueueDone", cancelled: true } : { type: "ffQueueDone" });
    } catch {
        publish({ type: "ffQueueDone", error: "学习队列未能启动或继续，请检查模型设置和本机助手。" });
    } finally {
        stop();
        process.stdin.destroy();
    }
}

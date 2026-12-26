import { runVideoProcessingPipeline } from "./videoProcessingPipeline.js";
export function isQueueReadyOutput(mode) {
    return mode === "generated" || mode === "cache" || mode === "remoteCache";
}
export function createQueuedJobProcessor(config, logger, store) {
    return async function processQueuedJob(job) {
        if (!job.claimId)
            throw new Error("Queue claim missing ownership ID");
        config.ffCodex?.signal?.throwIfAborted();
        const claimId = job.claimId;
        await logger.log({
            level: "info",
            component: "queueProcessor",
            event: "generation.started",
            message: "Starting queued learning subtitle generation",
            jobId: job.id,
            videoId: job.videoId,
            details: { captionLanguage: job.captionLanguage, title: job.title },
        });
        const controller = new AbortController();
        const external = config.ffCodex?.signal;
        const signal = external ? AbortSignal.any([controller.signal, external]) : controller.signal;
        signal.throwIfAborted();
        const playback = { positionMs: 0, cancelled: false, signal };
        const markCancelled = () => { playback.cancelled = true; };
        signal.addEventListener("abort", markCancelled, { once: true });
        const ffCodex = config.ffCodex && {
            ...config.ffCodex,
            onUsage: event => config.ffCodex.onUsage({ ...event, videoId: job.videoId }),
        };
        const output = await runVideoProcessingPipeline({ ...config, playback, ffCodex }, {
            videoId: job.videoId,
            captionLanguage: job.captionLanguage,
            ...(job.title ? { title: job.title } : {}),
            async onPartialResult(_result, progress) {
                const updated = await store.markProgress(job.id, {
                    completedBatches: progress.completedBatches,
                    totalBatches: progress.totalBatches,
                }, claimId);
                if (!updated || updated.cancelRequested) {
                    playback.cancelled = true;
                    controller.abort();
                    throw Error(updated ? "Stopped by you" : "Queue claim lost");
                }
                await logger.log({
                    level: "info",
                    component: "queueProcessor",
                    event: "generation.batchCompleted",
                    message: `Completed queued learning subtitle batch ${progress.completedBatches} of ${progress.totalBatches}`,
                    jobId: job.id,
                    videoId: job.videoId,
                    details: {
                        completedBatches: progress.completedBatches,
                        totalBatches: progress.totalBatches,
                    },
                });
            },
        }).finally(() => signal.removeEventListener("abort", markCancelled));
        signal.throwIfAborted();
        if (!isQueueReadyOutput(output.mode)) {
            await logger.log({
                level: "warn",
                component: "queueProcessor",
                event: "generation.fallback",
                message: "Queued learning subtitle generation produced a non-cacheable fallback",
                jobId: job.id,
                videoId: job.videoId,
                details: { mode: output.mode, fallbackReason: output.fallbackReason },
            });
            throw new Error(output.fallbackReason ?? "Learning subtitle generation failed");
        }
        await logger.log({
            level: "info",
            component: "queueProcessor",
            event: "generation.completed",
            message: "Queued learning subtitle generation completed",
            jobId: job.id,
            videoId: job.videoId,
            details: { mode: output.mode },
        });
    };
}

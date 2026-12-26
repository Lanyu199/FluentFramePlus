function errorMessage(error) {
    return error instanceof Error ? error.message : "Queue job failed";
}
function isMissingJobError(error) {
    return error instanceof Error && error.message === "Queue job not found";
}
const DEFAULT_HEARTBEAT_INTERVAL_MS = 30_000;
export function createQueueRunner({ store, logger, processJob, heartbeatIntervalMs = DEFAULT_HEARTBEAT_INTERVAL_MS, waitForBlockedJob = false, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), }) {
    let running = false;
    let recovered = false;
    function startHeartbeat(job, claimId) {
        if (heartbeatIntervalMs <= 0) {
            return undefined;
        }
        return setInterval(() => {
            void store.touchRunning(job.id, claimId).then((touched) => logger?.log({
                level: touched ? "debug" : "warn",
                component: "queueRunner",
                event: touched ? "job.heartbeat" : "job.heartbeatSkipped",
                message: touched ? "Refreshed queued learning subtitle job heartbeat" : "Skipped heartbeat because queue claim is no longer owned",
                jobId: job.id,
                videoId: job.videoId,
            })).catch((error) => logger?.log({
                level: "warn",
                component: "queueRunner",
                event: "job.heartbeatFailed",
                message: "Failed to refresh queued learning subtitle job heartbeat",
                jobId: job.id,
                videoId: job.videoId,
                details: { error },
            }));
        }, heartbeatIntervalMs);
    }
    async function start() {
        if (running) {
            await logger?.log({
                level: "debug",
                component: "queueRunner",
                event: "runner.alreadyRunning",
                message: "Queue runner is already running",
            });
            return;
        }
        running = true;
        await logger?.log({
            level: "info",
            component: "queueRunner",
            event: "runner.started",
            message: "Queue runner started",
        });
        try {
            if (!recovered) {
                recovered = true;
                await store.recoverStaleRunningJobs();
                await logger?.log({
                    level: "info",
                    component: "queueRunner",
                    event: "runner.recoveredStaleJobs",
                    message: "Recovered stale running jobs before processing queue",
                });
            }
            while (true) {
                const job = await store.claimNext();
                if (!job) {
                    if (waitForBlockedJob) {
                        const delay = await store.staleRecoveryDelayMs();
                        if (delay !== undefined) {
                            await wait(delay);
                            await store.recoverStaleRunningJobs();
                            continue;
                        }
                    }
                    await logger?.log({
                        level: "info",
                        component: "queueRunner",
                        event: "runner.idle",
                        message: "Queue runner found no queued jobs",
                    });
                    return;
                }
                if (!job.claimId)
                    throw new Error("Queue claim missing ownership ID");
                const claimId = job.claimId;
                await logger?.log({
                    level: "info",
                    component: "queueRunner",
                    event: "job.claimed",
                    message: "Claimed queued learning subtitle job",
                    jobId: job.id,
                    videoId: job.videoId,
                    details: { title: job.title, status: job.status },
                });
                const heartbeat = startHeartbeat(job, claimId);
                try {
                    let processingFailed = false;
                    let processingError;
                    try {
                        await processJob(job);
                    }
                    catch (error) {
                        processingFailed = true;
                        processingError = error;
                    }
                    if (processingFailed) {
                        try {
                            const failed = await store.markFailed(job.id, errorMessage(processingError), claimId);
                            if (!failed) {
                                await logger?.log({
                                    level: "warn",
                                    component: "queueRunner",
                                    event: "job.claimLost",
                                    message: "Skipped failure update because queue claim is no longer owned",
                                    jobId: job.id,
                                    videoId: job.videoId,
                                });
                                continue;
                            }
                        }
                        catch (error) {
                            if (!isMissingJobError(error)) {
                                throw error;
                            }
                            await logger?.log({
                                level: "warn",
                                component: "queueRunner",
                                event: "job.removedDuringProcessing",
                                message: "Queued learning subtitle job was removed before failure could be persisted",
                                jobId: job.id,
                                videoId: job.videoId,
                            });
                            continue;
                        }
                        await logger?.log({
                            level: "error",
                            component: "queueRunner",
                            event: "job.failed",
                            message: "Queued learning subtitle job failed",
                            jobId: job.id,
                            videoId: job.videoId,
                            details: { error: processingError },
                        });
                        continue;
                    }
                    try {
                        const done = await store.markDone(job.id, claimId);
                        if (!done) {
                            await logger?.log({
                                level: "warn",
                                component: "queueRunner",
                                event: "job.claimLost",
                                message: "Skipped completion update because queue claim is no longer owned",
                                jobId: job.id,
                                videoId: job.videoId,
                            });
                            continue;
                        }
                    }
                    catch (error) {
                        if (!isMissingJobError(error)) {
                            throw error;
                        }
                        await logger?.log({
                            level: "warn",
                            component: "queueRunner",
                            event: "job.removedDuringProcessing",
                            message: "Queued learning subtitle job was removed before completion could be persisted",
                            jobId: job.id,
                            videoId: job.videoId,
                        });
                        continue;
                    }
                    await logger?.log({
                        level: "info",
                        component: "queueRunner",
                        event: "job.completed",
                        message: "Completed queued learning subtitle job",
                        jobId: job.id,
                        videoId: job.videoId,
                    });
                }
                finally {
                    if (heartbeat) {
                        clearInterval(heartbeat);
                    }
                }
            }
        }
        finally {
            running = false;
            await logger?.log({
                level: "info",
                component: "queueRunner",
                event: "runner.stopped",
                message: "Queue runner stopped",
            });
        }
    }
    return {
        start,
        isRunning() {
            return running;
        },
    };
}

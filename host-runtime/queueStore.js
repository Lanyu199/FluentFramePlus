import { randomUUID } from "node:crypto";
import { WORKFLOW_VERSION } from "./shared/index.js";
import { createQueueRepository } from "./queueRepository.js";
function jobId(videoId, captionLanguage) {
    return `${videoId}:${captionLanguage}:${WORKFLOW_VERSION}`;
}
function messageForStatus(status) {
    if (status === "queued") {
        return "Already queued";
    }
    if (status === "running") {
        return "Already generating";
    }
    if (status === "done" || status === "skipped") {
        return "Already ready";
    }
    return "Retry required";
}
function mergeQueueMetadata(job, input, updatedAt) {
    const title = input.title?.trim();
    const url = input.url?.trim();
    const nextJob = {
        ...job,
        ...(url && job.url !== url ? { url } : {}),
        ...(title && job.title !== title ? { title } : {}),
    };
    return nextJob.url === job.url && nextJob.title === job.title ? job : { ...nextJob, updatedAt };
}
function replaceJob(jobs, nextJob) {
    return jobs.map((candidate) => candidate.id === nextJob.id ? nextJob : candidate);
}
function queuedWithoutRunState(job, updatedAt) {
    const { startedAt: _startedAt, finishedAt: _finishedAt, completedBatches: _completedBatches, totalBatches: _totalBatches, error: _error, cancelRequested: _cancelRequested, claimId: _claimId, ...rest } = job;
    return { ...rest, status: "queued", updatedAt };
}
function cancelled(job, now) {
    const { claimId: _claim, cancelRequested: _requested, ...rest } = job;
    return { ...rest, status: "failed", error: "Stopped by you", updatedAt: now, finishedAt: now };
}
function doneWithoutError(job, updatedAt) {
    const { error: _error, claimId: _claimId, cancelRequested: _cancel, ...rest } = job;
    return { ...rest, status: "done", updatedAt, finishedAt: updatedAt };
}
export function createQueueStore(queueFile, options = {}) {
    const now = options.now ?? (() => new Date().toISOString());
    const staleRunningMs = options.staleRunningMs ?? 2 * 60 * 1000;
    const repository = createQueueRepository(queueFile);
    return {
        async enqueue(input) {
            return repository.transact((state) => {
                const id = jobId(input.videoId, input.captionLanguage);
                const existing = state.jobs.find((job) => job.id === id);
                if (existing) {
                    const timestamp = now();
                    const enriched = mergeQueueMetadata(existing, input, timestamp);
                    if (input.cacheReady === true && enriched.status === "failed") {
                        const ready = doneWithoutError(enriched, timestamp);
                        return { value: { job: ready, message: "Already ready" }, jobs: replaceJob(state.jobs, ready) };
                    }
                    if (input.cacheReady === false && (enriched.status === "done" || enriched.status === "skipped")) {
                        const requeued = queuedWithoutRunState(enriched, timestamp);
                        return { value: { job: requeued, message: "Queued" }, jobs: replaceJob(state.jobs, requeued) };
                    }
                    return {
                        value: { job: enriched, message: messageForStatus(enriched.status) },
                        ...(enriched !== existing ? { jobs: replaceJob(state.jobs, enriched) } : {}),
                    };
                }
                const timestamp = now();
                const nextJob = {
                    id,
                    videoId: input.videoId,
                    ...(input.url ? { url: input.url } : {}),
                    ...(input.title ? { title: input.title } : {}),
                    captionLanguage: input.captionLanguage,
                    workflowVersion: WORKFLOW_VERSION,
                    status: input.cacheReady ? "done" : "queued",
                    createdAt: timestamp,
                    updatedAt: timestamp,
                    ...(input.cacheReady ? { finishedAt: timestamp } : {}),
                };
                return {
                    value: { job: nextJob, message: input.cacheReady ? "Already ready" : "Queued" },
                    jobs: [...state.jobs, nextJob],
                };
            });
        },
        getQueue: repository.read,
        async requestCancellation(id, claimId) {
            const current = await repository.updateRunning(id, claimId, "throw", job => ({ ...job, cancelRequested: true }));
            if (!current)
                throw Error("Queue task has changed. Refresh and try again.");
            return repository.read();
        },
        async remove(jobIdToRemove) {
            return repository.transact((state) => {
                if (state.jobs.some((job) => job.id === jobIdToRemove && job.status === "running")) {
                    throw new Error("Cannot remove a running queue job");
                }
                const jobs = state.jobs.filter((job) => job.id !== jobIdToRemove);
                return { value: { ...state, jobs }, jobs };
            });
        },
        async retry(jobIdToRetry) {
            return repository.transact((state) => {
                const current = state.jobs.find((candidate) => candidate.id === jobIdToRetry);
                if (!current)
                    throw new Error("Queue job not found");
                const job = current.status === "failed" ? queuedWithoutRunState(current, now()) : current;
                return {
                    value: { job, message: job.status === "queued" ? "Queued" : messageForStatus(job.status) },
                    jobs: replaceJob(state.jobs, job),
                };
            });
        },
        async claimNext() {
            return repository.transact((state) => {
                if (state.jobs.some((job) => job.status === "running")) {
                    return { value: undefined };
                }
                const nextJob = state.jobs.find((job) => job.status === "queued");
                if (!nextJob) {
                    return { value: undefined };
                }
                const timestamp = now();
                const runningJob = {
                    ...nextJob,
                    status: "running",
                    claimId: randomUUID(),
                    startedAt: timestamp,
                    updatedAt: timestamp,
                    completedBatches: 0,
                    totalBatches: nextJob.totalBatches ?? 0,
                };
                return { value: runningJob, jobs: replaceJob(state.jobs, runningJob) };
            });
        },
        async touchRunning(jobIdToTouch, claimId) {
            return repository.updateRunning(jobIdToTouch, claimId, "ignore", (job) => ({ ...job, updatedAt: now() }));
        },
        async markProgress(jobIdToMark, progress, claimId) {
            return repository.updateRunning(jobIdToMark, claimId, "ignore", (job) => ({
                ...job,
                updatedAt: now(),
                completedBatches: progress.completedBatches,
                totalBatches: progress.totalBatches,
            }));
        },
        async markDone(jobIdToMark, claimId) {
            return repository.updateRunning(jobIdToMark, claimId, "throw", (job) => doneWithoutError(job, now()));
        },
        async markFailed(jobIdToMark, error, claimId) {
            return repository.updateRunning(jobIdToMark, claimId, "throw", (job) => {
                const timestamp = now();
                if (job.cancelRequested)
                    return cancelled(job, timestamp);
                const { claimId: _claimId, ...rest } = job;
                return { ...rest, status: "failed", updatedAt: timestamp, finishedAt: timestamp, error };
            });
        },
        async recoverStaleRunningJobs() {
            await repository.transact((state) => {
                const timestamp = now();
                return {
                    value: undefined,
                    jobs: state.jobs.map((job) => (job.status === "running" && Date.parse(timestamp) - Date.parse(job.updatedAt) >= staleRunningMs
                        ? job.cancelRequested ? cancelled(job, timestamp) : queuedWithoutRunState(job, timestamp)
                        : job)),
                };
            });
        },
        async staleRecoveryDelayMs() {
            const state = await repository.read();
            const running = state.jobs.find((job) => job.status === "running");
            if (!running || !state.jobs.some((job) => job.status === "queued")) {
                return undefined;
            }
            return Math.max(1, staleRunningMs - (Date.parse(now()) - Date.parse(running.updatedAt)));
        },
    };
}

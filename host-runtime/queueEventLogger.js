function queueDetails(queue) {
    return {
        jobs: queue.jobs.length,
        runningJobId: queue.runningJobId,
        queued: queue.jobs.filter((candidate) => candidate.status === "queued").length,
    };
}
function jobDetails(job) {
    return {
        status: job.status,
        title: job.title,
        url: job.url,
    };
}
export function createQueueEventLogger(logger, requestId) {
    return async ({ event, message, job, queue, jobId }) => {
        await logger.log({
            level: "info",
            component: "queue",
            event,
            message,
            requestId,
            ...(job ? { jobId: job.id, videoId: job.videoId } : {}),
            ...(jobId ? { jobId } : {}),
            details: {
                ...(job ? jobDetails(job) : {}),
                ...(queue ? queueDetails(queue) : {}),
            },
        });
    };
}

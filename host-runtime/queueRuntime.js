import { createLogger } from "./logger.js";
import { createQueueStore } from "./queueStore.js";
export function createQueueRuntime(config) {
    const logger = createLogger(config.logFile);
    const store = createQueueStore(config.queueFile);
    return {
        logger,
        store,
        // Only the explicitly opened ffNotesQueue connection may start a runner.
        startQueue() {},
    };
}

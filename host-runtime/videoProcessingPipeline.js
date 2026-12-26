import { formatCue } from "./agentBatcher.js";
import { scheduleCaptions } from "./playbackRunner.js";
import { createConfiguredRunner } from "./agentRunner.js";
import { readCachedCaptions, writeCachedCaptions } from "./captionCache.js";
import { downloadCaptions } from "./captionDownloader.js";
import { processVideo } from "./processor.js";
export async function runVideoProcessingPipeline(config, input) {
    const raw = await createConfiguredRunner(config.agent, config);
    const runAgent = scheduleCaptions(raw, config.playback, 1, false);
    return processVideo(input.videoId, input.captionLanguage, {
        cacheDir: config.cacheDir,
        cueProgress: true,
        verifySource: Boolean(config.translation),
        ...(input.title ? { title: input.title } : {}),
        readCachedCaptions: (videoId, captionLanguage) => readCachedCaptions(config.translation?.captions ?? config.cacheDir, videoId, captionLanguage),
        writeCachedCaptions: (videoId, captionLanguage, captionText) => writeCachedCaptions(config.translation?.captions ?? config.cacheDir, videoId, captionLanguage, captionText),
        async downloadCaptions(videoId, captionLanguage) {
            const playback = config.playback;
            const track = captionLanguage === "en" ? await playback?.requestCaptions?.(videoId) : undefined;
            playback?.signal?.throwIfAborted();
            if (track)
                return track.cues.map((cue, i) => formatCue({ ...cue, id: i + 1 })).join("\n\n");
            return downloadCaptions(videoId, captionLanguage, config.ytDlpPath);
        },
        runAgent,
        ...(input.onEvent ? { onEvent: input.onEvent } : {}),
        ...(input.onPartialResult ? { onPartialResult: input.onPartialResult } : {}),
    });
}

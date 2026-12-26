import { createHash } from "node:crypto";
import { join } from "node:path";
import { parseTranslation } from "./shared/index.js";
export function scopeTranslation(config, selection) {
    if (selection === undefined)
        return config;
    const settings = parseTranslation(selection);
    if (settings.engine !== "codex" || settings.mode !== "learn" || settings.enhance)
        throw Error("请选择 Codex 学习笔记，或在播放器使用本机翻译。");
    const key = createHash("sha256").update(JSON.stringify(settings)).digest("hex").slice(0, 32);
    return {
        ...config,
        translation: { settings, key, captions: config.cacheDir },
        cacheDir: join(config.cacheDir, "variants", key),
        queueFile: config.queueFile + "." + key,
    };
}

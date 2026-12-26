export const engines = ["apple", "google", "cloud", "api", "codex", "claude", "chrome"];
export function parseTranslation(value) {
    if (!value || typeof value !== "object")
        throw Error("Invalid translation settings");
    const { engine, target, mode, profile, enhance } = value;
    if (!engines.includes(engine) ||
        typeof target !== "string" ||
        !/^[a-z]{2,3}(-[a-zA-Z]{2,8})?$/.test(target) ||
        typeof profile !== "string" ||
        !/^[a-zA-Z0-9_-]{1,48}$/.test(profile) ||
        typeof enhance !== "boolean" ||
        !["quick", "refine", "learn"].includes(mode))
        throw Error("Invalid translation settings");
    const cli = engine === "claude" || engine === "codex";
    if ((cli && mode !== "learn") ||
        (!cli && engine !== "api" && mode !== "quick") ||
        (enhance && mode === "learn") ||
        ((mode === "learn" || enhance) && target !== "zh-Hans"))
        throw Error("Unsupported translation mode or target");
    const learningProfile = value.learningProfile;
    if (learningProfile !== undefined &&
        (!enhance || typeof learningProfile !== "string" || !/^[a-zA-Z0-9_-]{1,48}$/.test(learningProfile)))
        throw Error("Invalid learning profile");
    const refinementProfile = value.refinementProfile;
    if (refinementProfile !== undefined &&
        (engine !== "chrome" ||
            !enhance ||
            typeof refinementProfile !== "string" ||
            !/^[a-zA-Z0-9_-]{1,48}$/.test(refinementProfile)))
        throw Error("Invalid correction profile");
    return {
        engine,
        target,
        mode,
        profile,
        enhance,
        ...(refinementProfile ? { refinementProfile } : {}),
        ...(learningProfile ? { learningProfile } : {}),
    };
}

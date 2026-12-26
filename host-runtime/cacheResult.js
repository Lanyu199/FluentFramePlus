export function hasCacheIdentity(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        return false;
    }
    const result = value;
    return typeof result.videoId === "string"
        && typeof result.sourceLanguage === "string"
        && typeof result.workflowVersion === "string";
}
export function matchesCacheIdentity(value, videoId, captionLanguage, workflowVersion) {
    if (!hasCacheIdentity(value)) {
        return false;
    }
    return value.videoId === videoId
        && value.sourceLanguage === captionLanguage
        && value.workflowVersion === workflowVersion;
}

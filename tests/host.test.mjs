// Offline contract tests. No browser, model, login, remote service, or media files required.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { loadHostConfig, prepareTemp } from "../host-runtime/config.js";
import { handleRequest } from "../host-runtime/hostRouter.js";
import { libraryRequest } from "../host-runtime/localLibrary.js";
import {
    browserCaptionChannel, decodeNativeMessage, encodeNativeMessage, NativeFrameReader, readFrame,
} from "../host-runtime/nativeMessaging.js";
import { NATIVE_HOST_NAME } from "../host-runtime/shared/protocol.js";
import { scopeTranslation } from "../host-runtime/translationConfig.js";
import { makeRefiner, Translator } from "../live/refine.mjs";

const entry = fileURLToPath(new URL("../host-runtime/index.js", import.meta.url));
const model = "gpt-6.2-sol";
const profile = { engine: "codex", mode: "learn", enhance: false, target: "zh-Hans", profile: "default" };
const videoId = "X".repeat(11);
const video = { videoId, captionLanguage: "en" };
const cue = { startMs: 0, endMs: 2000, text: "Can you slow down?" };
const track = { videoId, durationMs: 2000, cues: [cue] };
const message = (type, rest = {}) => ({ id: "test", type, ...rest });
const scoped = request => message("translateV2", { translation: profile, request });

function sandbox(t) {
    const dir = mkdtempSync(join(tmpdir(), "ffplus 测试-"));
    const names = ["FFPLUS_DATA_DIR", "FFPLUS_YTDLP_PATH", "FFPLUS_CODEX_PATH", "TEMP", "TMP", "TMPDIR"];
    const saved = new Map(names.map(key => [key, process.env[key]]));
    t.after(() => {
        for (const [key, value] of saved) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
        // Only remove this test's unique, newly created directory.
        rmSync(dir, { recursive: true, force: true });
    });
    process.env.FFPLUS_DATA_DIR = dir;
    process.env.FFPLUS_CODEX_PATH = join(dir, "unused-codex.exe");
    process.env.FFPLUS_YTDLP_PATH = join(dir, "unused-yt-dlp.exe");
    const config = loadHostConfig();
    prepareTemp(config);
    return config;
}

function nativeCall(input) {
    const child = spawnSync(process.execPath, [entry], {
        input: encodeNativeMessage(input), timeout: 15000, windowsHide: true,
    });
    assert.equal(child.status, 0, child.error?.message || child.stderr?.toString());
    return decodeNativeMessage(child.stdout);
}

test("native framing handles split UTF-8 messages and rejects truncation", async () => {
    const row = message("sample", { title: "学习笔记" });
    const packet = encodeNativeMessage(row);
    const reader = new NativeFrameReader(Readable.from([
        packet.subarray(0, 2), packet.subarray(2, -4), Buffer.concat([packet.subarray(-4), packet]),
    ]));
    assert.deepEqual(await readFrame(reader), row);
    assert.deepEqual(await readFrame(reader), row);
    assert.throws(() => decodeNativeMessage(packet.subarray(0, -1)));
    assert.throws(() => decodeNativeMessage(Buffer.concat([packet, packet])));
});

test("helper uses only its own storage, disables automatic updates, and tolerates missing tools", t => {
    const config = sandbox(t);
    const other = join(config.dataDir, "other");
    const isolated = loadHostConfig({ FFPLUS_DATA_DIR: config.dataDir, HOME: other, FF_CACHE_DIR: other });
    assert.equal(isolated.cacheDir, join(config.dataDir, "cache"));
    assert.equal(NATIVE_HOST_NAME, "org.fluentframeplus.helper");
    const { health } = nativeCall(message("healthCheck"));
    assert.equal(health.cacheDir, isolated.cacheDir);
    assert.equal(health.checks.codex, false);
    assert.equal(health.checks.ytDlp, false);
    assert.equal(health.remoteCache.enabled, false);
    assert.equal(nativeCall(message("updateRelease")).code, "DISABLED");
    assert.equal(existsSync(other), false);
});

test("caption channel rejects a mismatched video, partial transcripts and late replies after abort", async () => {
    const owner = new AbortController();
    const channel = browserCaptionChannel(owner.signal, () => {});
    const wrong = channel.request(videoId);
    channel.receive({ ...track, videoId: "Z".repeat(11) });
    assert.equal(await wrong, undefined);
    const partial = channel.request(videoId);
    channel.receive({ ...track, durationMs: 60000 });
    assert.equal(await partial, undefined);
    const full = channel.request(videoId);
    channel.receive(track);
    assert.deepEqual(await full, track);
    const stopped = channel.request(videoId);
    owner.abort();
    channel.receive(track);
    assert.equal(await stopped, undefined);
});

test("model usage requires an explicit allowed model, an attached stream and a supported profile", async t => {
    const config = sandbox(t);
    for (const engine of ["api", "cloud", "claude", "google"]) {
        assert.throws(() => scopeTranslation(config, { ...profile, engine }));
    }
    assert.throws(() => new Translator(config.codexPath, "unlisted-model"));
    assert.equal(makeRefiner({ exe: config.codexPath, preset: "local" }), undefined);
    for (const request of [
        message("enqueueVideo", video),
        message("processVideo", { ...video, ffModel: model }),
        scoped(message("processVideo", { ...video, stream: true, ffModel: model })),
        { ...scoped(message("processVideo", video)), ffModel: "unlisted-model" },
    ]) {
        assert.equal((await handleRequest(request)).code, "BAD_REQUEST");
    }
    assert.ok(nativeCall(message("ffNotesQueue")).error);
    assert.equal(existsSync(join(config.dataDir, "translate")), false);
});

test("adding and reading a queue entry never starts the model", async t => {
    const config = sandbox(t);
    const accepted = await handleRequest({
        ...scoped(message("enqueueVideo", { ...video, title: "Offline example" })), ffModel: model,
    });
    assert.equal(accepted.job.status, "queued");
    for (let i = 0; i < 2; i++) {
        const { queue } = await handleRequest(scoped(message("getQueue")));
        assert.equal(queue.jobs.length, 1);
        assert.equal(queue.jobs[0].status, "queued");
        assert.equal(queue.jobs[0].claimId, undefined);
    }
    assert.equal(existsSync(join(config.dataDir, "translate")), false);
});

test("mocked notes preserve timing, report usage once and serve a repeat from cache", async t => {
    const config = sandbox(t);
    // Replace both app-server entry points. No login, account probe, or external model call.
    const init = t.mock.method(Translator.prototype, "init", async () => {});
    const query = t.mock.method(Translator.prototype, "query", async function (prompt) {
        assert.equal(this.model, model);
        assert.ok(prompt.includes(cue.text));
        this.onUsage({ input: 8, output: 4, cached: 2, total: 12, eventId: "mock" });
        return JSON.stringify({ items: [{
            id: 1, zh: "可以说慢一点吗？",
            phrases: [["slow down", "放慢速度", "To reduce your speed.", "useful"]],
        }] });
    });
    const events = [];
    const playback = {
        signal: new AbortController().signal, positionMs: 0, cancelled: false,
        requestCaptions: t.mock.fn(async () => track),
    };
    const run = () => handleRequest({
        ...scoped(message("processVideo", { ...video, stream: true })), ffModel: model,
    }, event => events.push(event), playback);
    const first = await run();
    assert.equal(first.mode, "generated", first.fallbackReason ?? first.message);
    assert.equal(first.result.subtitles[0].startMs, cue.startMs);
    assert.equal(first.result.subtitles[0].endMs, cue.endMs);
    assert.equal(first.result.subtitles[0].english, cue.text);
    assert.equal(first.result.subtitles[0].chinese, "可以说慢一点吗？");
    assert.equal(first.result.phrases[0].phrase, "slow down");
    const second = await run();
    assert.equal(second.cacheHit, true);
    assert.deepEqual(second.result, first.result);
    assert.equal(playback.requestCaptions.mock.callCount(), 1);
    assert.equal(init.mock.callCount(), 1);
    assert.equal(query.mock.callCount(), 1);
    assert.deepEqual(events.filter(e => e.type === "ffTokenUsage").map(e => e.total), [12]);
    const log = readFileSync(config.logFile, "utf8");
    assert.ok(!log.includes(cue.text) && !log.includes(videoId));
});

test("library backups reject another identity and keep the saved record", async t => {
    const config = sandbox(t);
    const cursor = 0;
    const saved = await libraryRequest(config, {
        cursor, backup: true, changes: [{ key: "reflection:" + videoId, value: "practice", base: 0 }],
    });
    assert.equal(saved.records, 1);
    assert.ok(existsSync(join(config.dataDir, "backups", saved.backup)));
    await assert.rejects(libraryRequest(config, { cursor, changes: [], identity: "other" }));
    const again = await libraryRequest(config, { cursor, changes: [], identity: saved.identity });
    assert.equal(again.records, 1);
});

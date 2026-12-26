// Exercise the shipped MV3 worker. All browser, player and native I/O is simulated.
// No real video, model, browser profile or registered Native Messaging host is used.
import { test, beforeEach, afterEach, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { setImmediate as flush } from "node:timers/promises";
import {
  readTranslation,
  validateTranslation,
  parseYoutubeUrl,
  NATIVE_HOST,
} from "../extension/assets/shared.js";

const extensionFile = (name) => new URL("../extension/" + name, import.meta.url);
const manifest = JSON.parse(await readFile(extensionFile("manifest.json"), "utf8"));
const extensionId = createHash("sha256")
  .update(Buffer.from(manifest.key, "base64"))
  .digest("hex")
  .slice(0, 32)
  .replace(/[0-9a-f]/g, (digit) => String.fromCharCode(97 + parseInt(digit, 16)));
const videoId = "TESTVIDEO01";
const sender = {
  id: extensionId,
  frameId: 0,
  documentId: "fixture",
  tab: { id: 7 },
  url: "https://www.youtube.com/watch?v=" + videoId,
};
const prefKey = "ffModelOptionsV1";
const saved = {};
const session = {};
const natives = [];
const singles = [];
const contentPorts = [];
const tabs = [];
let currentVideo;
function event() {
  const listeners = [];
  return {
    addListener(fn) {
      listeners.push(fn);
    },
    emit(...args) {
      return listeners.map((fn) => fn(...args));
    },
  };
}
function port(name, source) {
  return {
    name,
    sender: source,
    onMessage: event(),
    onDisconnect: event(),
    sent: [],
    closed: false,
    postMessage(message) {
      this.sent.push(structuredClone(message));
    },
    disconnect() {
      if (!this.closed) {
        this.closed = true;
        this.onDisconnect.emit();
      }
    },
    async receive(message) {
      await Promise.all(this.onMessage.emit(message));
      await flush();
    },
  };
}
function storage(data) {
  return {
    async get(key) {
      return { [key]: structuredClone(data[key]) };
    },
    async set(values) {
      Object.assign(data, structuredClone(values));
    },
  };
}
const runtime = {
  id: extensionId,
  onMessage: event(),
  onConnect: event(),
  onInstalled: event(),
  getURL: (name) => "chrome-extension://" + extensionId + "/" + name,
  connectNative(name) {
    const helper = port(name);
    natives.push(helper);
    return helper;
  },
  sendNativeMessage(name, message, reply) {
    singles.push({ name, message });
    if (message.type === "healthCheck") {
      reply({
        id: message.id,
        ok: true,
        type: "health",
        health: {
          version: manifest.version,
          workflowVersion: "fixture",
          agent: "codex",
          cacheDir: "",
          notesFile: "",
          ytDlpPath: "",
          codexPath: "",
          checks: { localText: true, localSpeech: false, ytDlp: false, codex: false },
        },
      });
      return;
    }
    reply({
      id: message.id,
      ok: false,
      type: "error",
      code: "BAD_REQUEST",
      message: "Unexpected fixture request.",
    });
  },
};
globalThis.chrome = {
  runtime,
  storage: { local: storage(saved), session: storage(session), onChanged: event() },
  tabs: {
    async query() {
      return [];
    },
    async create(tab) {
      tabs.push(tab);
    },
  },
  scripting: {
    async executeScript({ world }) {
      return [
        {
          documentId: sender.documentId,
          frameId: 0,
          result: world === "ISOLATED" ? { id: currentVideo, ms: 3000 } : null,
        },
      ];
    },
  },
};
await import("../extension/background.js");
after(() => {
  delete globalThis.chrome;
});
beforeEach(() => {
  currentVideo = videoId;
  for (const data of [saved, session]) for (const field of Object.keys(data)) delete data[field];
  for (const list of [natives, singles, tabs, contentPorts]) list.length = 0;
});
afterEach(() => {
  for (const channel of [...contentPorts, ...natives]) channel.disconnect();
});
function setPrefs(prefs) {
  saved[prefKey] = prefs;
  chrome.storage.onChanged.emit({ [prefKey]: { newValue: prefs } }, "local");
}
function message(value) {
  return new Promise((resolve, reject) => {
    const handlers = runtime.onMessage.emit(value, sender, resolve);
    if (!handlers.includes(true)) reject(new Error("No async handler for " + value.type));
  });
}
async function connect(name, initial, source = sender) {
  const channel = port(name, source);
  contentPorts.push(channel);
  runtime.onConnect.emit(channel);
  await channel.receive(initial);
  return channel;
}
const live = (mode = "text", preset = "quick", source = sender) =>
  connect("ff-quick-local-v1", { type: "init", mode, id: videoId, preset }, source);
const track = {
  videoId,
  durationMs: 3000,
  cues: [
    { startMs: 0, endMs: 1000, text: "First." },
    { startMs: 1000, endMs: 2000, text: "Second." },
    { startMs: 2000, endMs: 3000, text: "Third." },
  ],
};
const startNotes = () =>
  connect("fluent-frame-process-video", {
    type: "processCurrentVideoStream",
    videoId,
    ffExplicit: true,
    ffNotesTrack: track,
  });

test("release identity, permissions, local assets and first-run tab", async () => {
  assert.equal(manifest.name, "FluentFrame Plus");
  assert.equal(extensionId, "koolekhieikakeldlnlpmienbfeejhad");
  assert.equal(NATIVE_HOST, "org.fluentframeplus.helper");
  assert.deepEqual(manifest.host_permissions, ["https://www.youtube.com/*"]);
  assert.deepEqual([...manifest.permissions].sort(), [
    "activeTab",
    "contextMenus",
    "nativeMessaging",
    "scripting",
    "storage",
  ]);
  assert.equal(manifest.update_url, undefined);
  const content = manifest.content_scripts[0];
  assert.deepEqual(content.matches, manifest.host_permissions);
  for (const file of [
    manifest.background.service_worker,
    manifest.action.default_popup,
    ...content.js,
    ...content.css,
    ...Object.values(manifest.icons),
    "LICENSE",
    "dictionary/LICENSE",
    "welcome.html",
    "welcome.js",
  ]) {
    assert.ok((await readFile(extensionFile(file))).length > 0, file);
  }
  const dictionary = gunzipSync(await readFile(extensionFile("dictionary/us.gz"))).toString("utf8");
  assert.ok(/^accompany \S+$/m.test(dictionary), "dictionary should contain a valid IPA entry");
  runtime.onInstalled.emit({ reason: "update" });
  assert.equal(tabs.length, 0);
  runtime.onInstalled.emit({ reason: "install" });
  assert.deepEqual(tabs, [{ url: runtime.getURL("welcome.html") }]);
});
test("Plus is the default; Chrome live remains optional; retired providers cannot be selected", async () => {
  const defaults = await readTranslation();
  assert.deepEqual(defaults, {
    engine: "codex",
    mode: "learn",
    target: "zh-Hans",
    enhance: false,
    profile: "default",
  });
  assert.throws(() => validateTranslation({ ...defaults, engine: "api" }));
  const local = { ...defaults, engine: "chrome", mode: "quick" };
  assert.deepEqual(validateTranslation(local), local);
  assert.equal(parseYoutubeUrl("https://youtu.be/" + videoId + "?t=1m2s").position, 62);
  assert.equal(parseYoutubeUrl("https://example.org/watch?v=" + videoId), undefined);
});
test("diagnostics do not require optional files or select a model", async () => {
  const result = await message({ type: "healthCheck" });
  assert.equal(result.ok, true);
  assert.equal(result.health.checks.localText, true);
  assert.equal(result.health.checks.codex, false);
  assert.equal(singles.length, 1);
  assert.equal(singles[0].name, NATIVE_HOST);
  assert.equal(singles[0].message.ffModel, undefined);
  assert.equal(natives.length, 0);
});
test("fresh install routes text to local translation, even with a stale model selection", async () => {
  const client = await live("text", "astra");
  assert.equal(natives.length, 1);
  assert.equal(natives[0].name, NATIVE_HOST);
  const [init] = natives[0].sent;
  assert.equal(init.type, "ffLocalLive");
  assert.equal(init.mode, "text");
  assert.equal(init.preset, "local");
  await client.receive({ op: "text", text: "Go ahead." });
  assert.equal(natives[0].sent[1].op, "text");
  await natives[0].receive({ type: "fixture", zh: "请继续。" });
  assert.equal(client.sent[0].zh, "请继续。");
});
test("AI off prevents notes, enqueue and retry from reaching the native helper", async () => {
  const notes = await startNotes();
  assert.equal(notes.sent[0].ok, false);
  assert.match(notes.sent[0].message, /大模型已关闭/);
  for (const request of [
    { type: "enqueueVideo", videoId },
    { type: "retryQueueJob", jobId: videoId + ":en:demo-job-01" },
  ]) {
    const result = await message(request);
    assert.equal(result.ok, false);
    assert.match(result.message, /大模型已关闭/);
  }
  assert.equal(natives.length + singles.length, 0);
});
test("disabling speech stops its stream and prevents new streams", async () => {
  assert.ok((await live("speech")).closed);
  setPrefs({listen:true});
  const client = await live("speech");
  assert.equal(natives[0].sent[0].preset, "local");
  assert.equal(natives[0].sent[0].engine, "en160");
  setPrefs({ listen: false });
  assert.ok(client.closed && natives[0].closed);
  assert.equal(natives[0].sent.at(-1).type, "stop");
  const blocked = await live("speech");
  assert.ok(blocked.closed);
  assert.equal(natives.length, 1);
});
test("outside origins, nested frames and other extension IDs cannot open live streams", async () => {
  for (const field of [{ url: "https://example.org/" }, { frameId: 3 }, { id: "other" }]) {
    const denied = await live("text", "quick", { ...sender, ...field });
    assert.equal(denied.closed, true);
  }
  assert.equal(natives.length, 0);
});
test("AI selection is scoped to user preferences and can be revoked mid-stream", async () => {
  setPrefs({ ai: true, tr: "quick" });
  await live("text", "astra");
  assert.equal(natives[0].sent[0].preset, "local");
  const active = await live();
  assert.equal(natives[1].sent[0].preset, "quick");
  setPrefs({ ai: false });
  assert.equal(natives[1].sent[1].op, "ffDisableAI");
  assert.ok(active.closed && natives[1].closed);
});
test("English notes bind the active video and transcript, select their own model, and cancel on opt-out", async () => {
  setPrefs({ ai: true, tr: "local", notes: "astra" });
  const client = await startNotes();
  assert.equal(natives.length, 1);
  const helper = natives[0];
  const [wire] = helper.sent;
  assert.equal(wire.type, "translateV1");
  assert.equal(wire.request.type, "processVideo");
  assert.equal(wire.ffModel, "gpt-6.3-astra");
  assert.equal(wire.request.videoId, videoId);
  assert.equal(wire.playerCaptions, true);
  await helper.receive({ type: "requestPlayerCaptions", videoId });
  assert.deepEqual(helper.sent.at(-1).track.cues, track.cues);
  setPrefs({ ai: false });
  assert.equal(helper.sent.at(-1).type, "cancel");
  assert.ok(helper.closed);
  assert.equal(client.sent.at(-1).code, "CANCELLED");
});
test("switching to a new video invalidates an earlier notes request", async () => {
  setPrefs({ ai: true });
  currentVideo = "TESTVIDEO02";
  const client = await startNotes();
  assert.equal(client.sent[0].ok, false);
  assert.equal(natives.length, 0);
});
test("session token usage counts a repeated event only once", async () => {
  setPrefs({ ai: true, tr: "quick" });
  await live();
  const sample = {
    type: "ffTokenUsage",
    eventId: "fixture-1",
    input: 8,
    output: 2,
    cached: 3,
    total: 10,
    model: "gpt-6.2-sol",
  };
  await natives[0].receive(sample);
  await natives[0].receive(sample);
  const result = await message({ type: "ffReadUsage", videoId });
  assert.equal(result.video.total, 10);
  assert.equal(result.video.translate, 10);
  assert.equal(result.all.calls, 1);
  assert.equal(result.all.cached, 3);
  assert.equal(saved.ffSessionTokenV1, undefined);
});

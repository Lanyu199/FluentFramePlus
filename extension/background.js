// FluentFrame Plus for Windows · derived from FluentFrame (MIT, OctopusGarage).
import {
  requireVideoId,
  isObject,
  requireNonemptyString,
  requireLanguage,
  NATIVE_HOST,
  sanitizeLibrary,
  readTranslation,
  youtubeVideoId,
} from "./assets/shared.js";
function validatePronunciation(e, t) {
  if (!t || typeof t != "object") return;
  const { word: r, ipa: n } = t;
  if (typeof r != "string" || typeof n != "string" || r.length > 48 || n.length > 80) return;
  const i = e
    .match(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}]+)*/gu)
    ?.find((u) => u.toLowerCase() === r.trim().toLowerCase());
  if (!i || !/^[a-z]{2,}$/i.test(i)) return;
  const o = n.trim().replace(/^\/(.+)\/$/, "$1");
  if (
    !(
      !/^[ɑæɒɔəɚɛɜɝɪʊʌaeiouɐɡgpbtdkfθvðszʃʒhmnŋlɹrwjɾʔˈˌː.͡]+$/u.test(o) ||
      !/[ɑæɒɔəɚɛɜɝɪʊʌaeiouɐ]/u.test(o) ||
      /[ˈˌ.]$|[ˈˌ.]{2}/u.test(o) ||
      o === i.toLowerCase()
    )
  )
    return {
      word: i,
      ipa: o,
    };
}
function Re(e) {
  return /^[A-Za-z0-9_.:-]{1,240}$/.test(e) && !e.includes("..");
}
function V(e) {
  if (typeof e != "string" || e.trim().length === 0) throw new Error("Invalid personal notes");
  return e;
}
function ie(e) {
  if (typeof e != "number" || !Number.isFinite(e) || e < 0) throw new Error("Invalid personal notes");
  return e;
}
function Te(e) {
  if (!e || typeof e != "object") throw new Error("Invalid personal notes");
  const t = e;
  return {
    term: V(t.term),
    question: V(t.question),
    explanation: V(t.explanation),
  };
}
function Pe(e) {
  if (e !== void 0) {
    if (!Array.isArray(e)) throw new Error("Invalid personal notes");
    return e.map(Te);
  }
}
function Oe(e, t) {
  if (!e || typeof e != "object") throw new Error("Invalid personal notes");
  const r = e,
    n = V(r.id);
  if (!Re(n)) throw new Error("Invalid personal notes");
  const i = Pe(r.usageNotes),
    o = V(r.phrase),
    u = validatePronunciation(o, r.pronunciation);
  return {
    id: n,
    videoId: t(r.videoId),
    cueId: ie(r.cueId),
    startMs: ie(r.startMs),
    sentenceEnglish: V(r.sentenceEnglish),
    sentenceChinese: V(r.sentenceChinese),
    phrase: o,
    ...(u
      ? {
          pronunciation: u,
        }
      : {}),
    meaningZh: V(r.meaningZh),
    explanationEn: V(r.explanationEn),
    ...(i
      ? {
          usageNotes: i,
        }
      : {}),
    savedAt: V(r.savedAt),
  };
}
function me(e) {
  if (!Array.isArray(e)) throw new Error("Invalid personal notes");
  return e.map((t) => Oe(t, requireVideoId));
}
function K(e, t) {
  const r = requireNonemptyString(e, t);
  if (!Number.isFinite(Date.parse(r))) throw new Error(t);
  return r;
}
function F(e, t) {
  if (e !== void 0) return requireNonemptyString(e, t);
}
function se(e, t) {
  if (e !== void 0) return K(e, t);
}
function ae(e, t) {
  if (e !== void 0) {
    if (typeof e != "number" || !Number.isInteger(e) || e < 0) throw new Error(t);
    return e;
  }
}
function z(e) {
  if (
    typeof e != "string" ||
    e.includes("..") ||
    !/^[A-Za-z0-9_-]{11}:[a-z]{2,3}(-[A-Za-z0-9]+)?:[A-Za-z0-9_.:-]{1,120}$/.test(e)
  )
    throw new Error("Invalid queue job ID");
  return e;
}
function parseQueueJob(e, t = "Invalid queue job") {
  if (!isObject(e)) throw new Error(t);
  const r = e.status;
  if (r !== "queued" && r !== "running" && r !== "done" && r !== "failed" && r !== "skipped")
    throw new Error(t);
  try {
    const n = F(e.url, t),
      i = F(e.title, t),
      o = se(e.startedAt, t),
      u = se(e.finishedAt, t),
      d = F(e.error, t),
      c = F(e.claimId, t),
      s = ae(e.completedBatches, t),
      a = ae(e.totalBatches, t);
    return {
      id: z(e.id),
      videoId: requireVideoId(e.videoId),
      ...(n
        ? {
            url: n,
          }
        : {}),
      ...(i
        ? {
            title: i,
          }
        : {}),
      captionLanguage: requireLanguage(e.captionLanguage),
      workflowVersion: requireNonemptyString(e.workflowVersion, t),
      status: r,
      ...(c
        ? {
            claimId: c,
          }
        : {}),
      ...(r === "running" && e.cancelRequested === true
        ? {
            cancelRequested: true,
          }
        : {}),
      createdAt: K(e.createdAt, t),
      updatedAt: K(e.updatedAt, t),
      ...(o
        ? {
            startedAt: o,
          }
        : {}),
      ...(u
        ? {
            finishedAt: u,
          }
        : {}),
      ...(s !== void 0
        ? {
            completedBatches: s,
          }
        : {}),
      ...(a !== void 0
        ? {
            totalBatches: a,
          }
        : {}),
      ...(d
        ? {
            error: d,
          }
        : {}),
    };
  } catch {
    throw new Error(t);
  }
}
function parseQueueState(e, t = "Invalid queue state") {
  if (!isObject(e) || e.paused !== false || !Array.isArray(e.jobs)) throw new Error(t);
  try {
    const r = e.runningJobId === void 0 ? void 0 : z(e.runningJobId);
    return {
      paused: false,
      ...(r
        ? {
            runningJobId: r,
          }
        : {}),
      jobs: e.jobs.map((n) => parseQueueJob(n, t)),
    };
  } catch {
    throw new Error(t);
  }
}
const _e = new Set(["basic", "useful", "advanced"]);
function Ue(e) {
  return Array.isArray(e) && e.every((t) => typeof t == "string");
}
function je(e) {
  return (
    isObject(e) &&
    typeof e.term == "string" &&
    typeof e.question == "string" &&
    typeof e.explanation == "string"
  );
}
function Be(e) {
  return (
    isObject(e) &&
    typeof e.id == "number" &&
    Number.isInteger(e.id) &&
    typeof e.startMs == "number" &&
    Number.isFinite(e.startMs) &&
    typeof e.endMs == "number" &&
    Number.isFinite(e.endMs) &&
    e.endMs > e.startMs &&
    typeof e.english == "string" &&
    typeof e.chinese == "string" &&
    Ue(e.phraseIds)
  );
}
function De(e) {
  return (
    isObject(e) &&
    typeof e.id == "string" &&
    typeof e.cueId == "number" &&
    Number.isInteger(e.cueId) &&
    typeof e.phrase == "string" &&
    typeof e.meaningZh == "string" &&
    typeof e.explanationEn == "string" &&
    (e.noteZh === void 0 || typeof e.noteZh == "string") &&
    (e.usageNotes === void 0 || (Array.isArray(e.usageNotes) && e.usageNotes.every(je))) &&
    typeof e.difficulty == "string" &&
    _e.has(e.difficulty)
  );
}
function ce(e) {
  return !isObject(e) ||
    typeof e.videoId != "string" ||
    typeof e.sourceLanguage != "string" ||
    typeof e.workflowVersion != "string" ||
    typeof e.generatedAt != "string" ||
    !Array.isArray(e.subtitles) ||
    e.subtitles.length === 0 ||
    !e.subtitles.every(Be) ||
    !Array.isArray(e.phrases) ||
    !e.phrases.every(De)
    ? false
    : qe(e.subtitles, e.phrases);
}
function qe(e, t) {
  const r = new Set(e.map((i) => i.id)),
    n = new Set(t.map((i) => i.id));
  return t.every((i) => r.has(i.cueId)) && e.every((i) => i.phraseIds.every((o) => n.has(o)));
}
function j(e, t) {
  if (e !== void 0) {
    if (typeof e != "number" || !Number.isInteger(e) || e < 0) throw new Error(t);
    return e;
  }
}
function q(e, t) {
  const r = j(e, t);
  if (r === void 0) throw new Error(t);
  return r;
}
function H(e, t) {
  if (typeof e != "string" || !Number.isFinite(Date.parse(e))) throw new Error(t);
  return e;
}
function parseCachedVideos(e) {
  if (!Array.isArray(e)) throw new Error("Invalid native host response");
  return e.map((t) => {
    if (!isObject(t)) throw new Error("Invalid native host response");
    const r = t.lastWatchedAt === void 0 ? void 0 : H(t.lastWatchedAt, "Invalid native host response"),
      n = t.title === void 0 ? void 0 : requireNonemptyString(t.title, "Invalid native host response"),
      i = q(t.subtitleCount, "Invalid native host response"),
      o = q(t.phraseCount, "Invalid native host response");
    return {
      videoId: requireVideoId(t.videoId),
      ...(n
        ? {
            title: n,
          }
        : {}),
      captionLanguage: requireLanguage(t.captionLanguage),
      workflowVersion: requireNonemptyString(t.workflowVersion, "Invalid native host response"),
      generatedAt: H(t.generatedAt, "Invalid native host response"),
      ...(r
        ? {
            lastWatchedAt: r,
          }
        : {}),
      sortAt: H(t.sortAt, "Invalid native host response"),
      subtitleCount: i,
      phraseCount: o,
    };
  });
}
function parseCacheSummary(e) {
  if (e === void 0) return;
  if (
    !isObject(e) ||
    typeof e.localResult != "boolean" ||
    typeof e.remoteResult != "boolean" ||
    typeof e.partialResult != "boolean"
  )
    throw new Error("Invalid native host response");
  const t = q(e.cachedBatches, "Invalid native host response"),
    r = j(e.totalBatches, "Invalid native host response");
  return {
    localResult: e.localResult,
    remoteResult: e.remoteResult,
    partialResult: e.partialResult,
    cachedBatches: t,
    ...(r !== void 0
      ? {
          totalBatches: r,
        }
      : {}),
  };
}
function checkLocalCache(settings) {
  if (settings?.enabled) throw Error("Remote cache unavailable");
  return {
    enabled: false,
  };
}
function parseProgress(e) {
  if (
    !isObject(e) ||
    (e.stage !== "cache" &&
      e.stage !== "download" &&
      e.stage !== "agent" &&
      e.stage !== "codex" &&
      e.stage !== "done") ||
    typeof e.message != "string"
  )
    throw new Error("Invalid native host response");
  const t = j(e.completedBatches, "Invalid native host response"),
    r = j(e.totalBatches, "Invalid native host response"),
    n = j(e.activeBatch, "Invalid native host response"),
    i = parseCacheSummary(e.cache);
  return {
    stage: e.stage,
    message: e.message,
    ...(t !== void 0
      ? {
          completedBatches: t,
        }
      : {}),
    ...(r !== void 0
      ? {
          totalBatches: r,
        }
      : {}),
    ...(n !== void 0
      ? {
          activeBatch: n,
        }
      : {}),
    ...(i
      ? {
          cache: i,
        }
      : {}),
  };
}
function $e(e) {
  if (e !== void 0) {
    if (
      e === "cache" ||
      e === "remoteCache" ||
      e === "generated" ||
      e === "partialFallback" ||
      e === "sourceFallback"
    )
      return e;
    throw new Error("Invalid native host response");
  }
}
function parseHostResponse(e, t) {
  if (!isObject(t) || t.id !== e || typeof t.ok != "boolean")
    throw new Error("Invalid native host response");
  if (t.ok === false) {
    if (t.type === "error" && typeof t.code == "string" && typeof t.message == "string") return t;
    throw new Error("Invalid native host response");
  }
  if (t.type === "status" && t.installed === true && typeof t.workflowVersion == "string") return t;
  if (
    t.type === "health" &&
    isObject(t.health) &&
    typeof t.health.version == "string" &&
    typeof t.health.workflowVersion == "string" &&
    t.health.agent === "codex" &&
    typeof t.health.cacheDir == "string" &&
    typeof t.health.notesFile == "string" &&
    typeof t.health.ytDlpPath == "string" &&
    isObject(t.health.checks)
  )
    return {
      ...t,
      health: {
        ...t.health,
        remoteCache: checkLocalCache(t.health.remoteCache),
      },
    };
  if (t.type === "progress" && isObject(t.progress))
    return {
      id: e,
      ok: true,
      type: "progress",
      progress: parseProgress(t.progress),
    };
  if (t.type === "partialResult" && ce(t.result))
    return {
      id: e,
      ok: true,
      type: "partialResult",
      ...(t.delta === true
        ? {
            delta: true,
          }
        : {}),
      result: t.result,
      completedBatches: q(t.completedBatches, "Invalid native host response"),
      totalBatches: q(t.totalBatches, "Invalid native host response"),
    };
  if (t.type === "result" && ce(t.result)) {
    const r = $e(t.mode);
    if (t.cacheHit !== void 0 && typeof t.cacheHit != "boolean")
      throw new Error("Invalid native host response");
    if (t.fallbackReason !== void 0 && typeof t.fallbackReason != "string")
      throw new Error("Invalid native host response");
    return {
      id: e,
      ok: true,
      type: "result",
      result: t.result,
      ...(r
        ? {
            mode: r,
          }
        : {}),
      ...(t.cacheHit === void 0
        ? {}
        : {
            cacheHit: t.cacheHit,
          }),
      ...(typeof t.fallbackReason == "string"
        ? {
            fallbackReason: t.fallbackReason,
          }
        : {}),
    };
  }
  if (t.type === "personalNotes")
    return {
      id: e,
      ok: true,
      type: "personalNotes",
      notes: me(t.notes),
    };
  if (t.type === "playlist") {
    if (!Array.isArray(t.videos) || t.videos.length > 500 || typeof t.truncated != "boolean")
      throw Error("Invalid playlist response");
    const r = t.videos.map((n) => {
      if (!isObject(n) || typeof n.title != "string" || !n.title.trim() || n.title.length > 300)
        throw Error("Invalid playlist item");
      return {
        videoId: requireVideoId(n.videoId),
        title: n.title,
      };
    });
    return {
      id: e,
      ok: true,
      type: "playlist",
      videos: r,
      truncated: t.truncated,
    };
  }
  if (t.type === "cachedVideos")
    return {
      id: e,
      ok: true,
      type: "cachedVideos",
      videos: parseCachedVideos(t.videos),
    };
  if (t.type === "queue")
    return {
      id: e,
      ok: true,
      type: "queue",
      queue: parseQueueState(t.queue, "Invalid native host response"),
    };
  if (t.type === "queueJob" && typeof t.message == "string")
    return {
      id: e,
      ok: true,
      type: "queueJob",
      message: t.message,
      job: parseQueueJob(t.job, "Invalid native host response"),
    };
  if (
    t.type === "personalNotesSaved" ||
    t.type === "cacheMiss" ||
    t.type === "cacheCleared" ||
    t.type === "cachedVideoWatched"
  )
    return t;
  throw new Error("Invalid native host response");
}
function We(e) {
  const t = e.trim().replace(",", "."),
    r = /^(\d+):([0-5]\d):([0-5]\d)(?:\.(\d{1,3}))?$/.exec(t);
  if (!r) return;
  const [, n, i, o, u = "0"] = r,
    d = Number(n),
    c = Number(i),
    s = Number(o),
    a = Number(u.padEnd(3, "0"));
  if (
    !(!Number.isSafeInteger(d) || !Number.isInteger(c) || !Number.isInteger(s) || !Number.isInteger(a))
  )
    return d * 36e5 + c * 6e4 + s * 1e3 + a;
}
function de(e) {
  return We(/^\d{2}:\d{2}\./.test(e) ? "00:" + e : e);
}
function Ze(e) {
  return e
    .replace(/<(?:\/?(?:c|i|b|u|v|lang|ruby|rt)(?:[.\s][^>]*)?|(?:\d+:)?\d{2}:\d{2}\.\d{3})>/gi, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}
function parseWebVtt(e) {
  const t = e
      .replace(
        /\r\n/g,
        `
`,
      )
      .replace(
        /\r/g,
        `
`,
      )
      .replace(/^WEBVTT.*\n/, "")
      .trim()
      .split(/\n\n+/),
    r = [];
  for (const n of t) {
    const i = n
      .split(
        `
`,
      )
      .map((m) => m.trim())
      .filter(Boolean);
    if (/^NOTE(?:\s|$)/.test(i[0] ?? "")) continue;
    const o = i.findIndex((m) => m.includes("-->"));
    if (o < 0) continue;
    const [u, d] = i[o]?.split(/\s+-->\s+/) ?? [],
      c = i.slice(o + 1);
    if (!u || !d || c.length === 0) continue;
    const s = de(u),
      a = de(d.split(/\s+/)[0] ?? d);
    if (s === void 0 || a === void 0 || a <= s) continue;
    const h = c.map(Ze).filter(Boolean),
      p = r.at(-1);
    if (p && s >= p.startMs && s <= p.endMs && h[0] === p.text && /align:start/.test(d)) {
      if (h.length === 1 && a - s <= 20) {
        p.endMs = Math.max(p.endMs, a);
        continue;
      }
      h.length > 1 && h.shift();
    }
    h.length &&
      r.push({
        id: r.length + 1,
        startMs: s,
        endMs: a,
        text: h.join(" "),
      });
  }
  return r;
}
const R = "ffLocalLibraryV1",
  Q = /^(savedVideo|mastered|study|reflection|reviewed|due|note):/,
  _ = (e, t) => {
    if (!e.startsWith("savedVideo:") || !t) return t;
    const { position: r, ...n } = t;
    return n;
  };
async function W(e) {
  if (e == null) return "";
  const t = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(e)));
  return btoa(String.fromCharCode(...new Uint8Array(t)));
}
async function syncLibrary(e, t, r = false, n, i) {
  const o = await e.get([R, "ffLibraryStatus"]),
    u = o.ffLibraryStatus,
    d = i && o[R] && u && !u.offline && !u.conflicts,
    c = new Set();
  if (d)
    for (const g of i) {
      c.add(g);
      const l = g.slice(g.indexOf(":") + 1);
      if (!g.startsWith("savedVideo:") && !g.startsWith("note:"))
        for (const f of ["study", "mastered", "reflection", "due", "reviewed"]) c.add(f + ":" + l);
    }
  const s = await e.get(d ? [R, ...c, ...Array.from(c, (g) => "ffRemoved:" + g)] : null),
    a = s[R] ?? {
      cursor: 0,
      stamps: {},
    },
    h = sanitizeLibrary(s);
  for (const [g, l] of Object.entries(s)) g.startsWith("note:") && (h[g] = l);
  const p = Object.keys(s).filter((g) => g.startsWith("ffRemoved:"));
  for (const [g, l] of Object.entries(a.stamps))
    (d && !c.has(g)) ||
      (l.hash && !Object.hasOwn(s, g) && !s["ffRemoved:" + g] && (delete a.stamps[g], (a.cursor = 0)));
  const m = [],
    M = new Map();
  for (const g of new Set([...Object.keys(h), ...(d ? c : Object.keys(a.stamps))])) {
    if (!Object.hasOwn(h, g) && Object.hasOwn(s, g)) continue;
    const l = _(g, h[g] ?? null),
      f = await W(l);
    M.set(g, f);
    const I = a.stamps[g];
    f !== (I?.hash ?? "") &&
      m.push({
        key: g,
        value: l,
        base: I?.rev ?? 0,
      });
  }
  const C = new Set(m.map((g) => g.key));
  let w,
    A = 0;
  const P = [];
  do {
    const g = m.splice(0, 100);
    if (
      ((w = await t({
        type: "libraryV1",
        cursor: a.cursor,
        identity: a.identity,
        changes: g,
        restore: n,
        backup: r && !m.length,
      })),
      (n = void 0),
      (r = r && m.length > 0),
      !w?.ok || typeof w.library != "string" || !Array.isArray(w.rows) || w.ack?.length !== g.length)
    )
      throw Error("Local library unavailable");
    ((a.identity = w.library),
      g.forEach(({ key: y }, v) => {
        const N = w.ack[v];
        if (N < 0) {
          (A++, P.push(y));
          return;
        }
        ((a.stamps[y] = {
          rev: N,
          hash: M.get(y),
        }),
          C.delete(y));
      }));
    const l = {},
      f = [],
      I = await e.get(w.rows.map((y) => y.key));
    for (const { key: y, rev: v, body: N } of w.rows) {
      if (!Q.test(y) || v <= a.cursor) throw Error("Invalid page");
      if (((a.cursor = v), C.has(y) || v <= (a.stamps[y]?.rev ?? 0))) continue;
      const b = I[y];
      if (
        d && !c.has(y)
          ? (await W(_(y, b))) !== (a.stamps[y]?.hash ?? "")
          : JSON.stringify(_(y, b)) !== JSON.stringify(_(y, s[y]))
      ) {
        (A++, P.push(y));
        continue;
      }
      const L = N === null ? null : JSON.parse(N);
      ((a.stamps[y] = {
        rev: v,
        hash: await W(L),
      }),
        L === null
          ? f.push(y)
          : (l[y] =
              y.startsWith("savedVideo:") && b?.position !== void 0
                ? {
                    ...L,
                    position: b.position,
                  }
                : L));
    }
    (f.length && (await e.remove(f)),
      await e.set({
        ...l,
        [R]: a,
      }));
  } while (w.more || m.length);
  return (
    p.length && !A && (await e.remove(p)),
    {
      records: w.records,
      assets: w.assets,
      backup: w.backup,
      backups: w.backups,
      conflicts: A,
      conflictKeys: P,
    }
  );
}
function bindLibrarySync() {
  let e = Promise.resolve();
  function t(o = false, u, d, c = false) {
    const s = e.then(async () => {
      try {
        if (c) {
          const h = chrome.storage.local,
            p = await h.get(["ffLibraryStatus", R]),
            m = p.ffLibraryStatus?.conflictKeys,
            M = p[R];
          if (!M || !m?.length || !m.every((A) => Q.test(A))) throw Error();
          const C = await h.get(m),
            w = "ffConflictCopy:" + Date.now();
          for (const A of m) delete M.stamps[A];
          ((M.cursor = 0),
            await h.set({
              [w]: {
                conflictKeys: m,
                current: C,
              },
              [R]: M,
            }),
            await h.remove(m));
        }
        const a = await syncLibrary(
          chrome.storage.local,
          (h) => chrome.runtime.sendNativeMessage(NATIVE_HOST, h),
          o,
          u,
          d,
        );
        return (
          await chrome.storage.local.set({
            ffLibraryStatus: a,
          }),
          a
        );
      } catch {
        return (
          await chrome.storage.local.set({
            ffLibraryStatus: {
              offline: true,
            },
          }),
          {
            offline: true,
          }
        );
      }
    });
    return (
      (e = s.then(
        () => {},
        () => {},
      )),
      s
    );
  }
  let r;
  const n = new Set(),
    i = () => {
      (clearTimeout(r),
        (r = setTimeout(() => {
          const o = [...n];
          (n.clear(), t(false, void 0, o.length ? o : void 0));
        }, 250)));
    };
  (chrome.runtime.onStartup.addListener(i),
    chrome.runtime.onInstalled.addListener(i),
    chrome.storage.onChanged.addListener((o, u) => {
      if (u !== "local") return;
      if (o[R] && !o[R].newValue) {
        i();
        return;
      }
      const d = Object.fromEntries(
        Object.entries(o)
          .filter(([c, s]) => Q.test(c) && s.oldValue !== void 0 && s.newValue === void 0)
          .map(([c]) => ["ffRemoved:" + c, true]),
      );
      Object.keys(d).length && (e = e.then(() => chrome.storage.local.set(d)).catch(() => {}));
      for (const [c, s] of Object.entries(o))
        Q.test(c) && JSON.stringify(_(c, s.oldValue)) !== JSON.stringify(_(c, s.newValue)) && n.add(c);
      n.size && i();
    }),
    chrome.runtime.onMessage.addListener((o, u, d) => {
      if (u.id !== chrome.runtime.id || o?.type !== "syncLibrary") return false;
      const c = u.url?.split("#")[0] === chrome.runtime.getURL("popup.html");
      return (
        t(c && o.backup === true, c ? o.restore : void 0, void 0, c && o.resolveConflicts === true).then(
          d,
        ),
        true
      );
    }));
}
let ue;
async function loadDictionary() {
  const e = await fetch(chrome.runtime.getURL("dictionary/us.gz"));
  if (!e.ok || !e.body) throw Error("Dictionary unavailable");
  return (await new Response(e.body.pipeThrough(new DecompressionStream("gzip"))).text()).trimEnd()
    .split(`
`);
}
function findPronunciation(e, t) {
  let r = 0,
    n = e.length;
  const i = t + " ";
  for (; r < n; ) {
    const o = (r + n) >>> 1;
    e[o] < i ? (r = o + 1) : (n = o);
  }
  return e[r]?.startsWith(i) ? e[r].slice(i.length) : "";
}
async function lookupPronunciations(e) {
  if (
    !Array.isArray(e) ||
    e.length > 1024 ||
    !e.every((r) => typeof r == "string" && /^[a-z]{3,32}$/.test(r))
  )
    return null;
  const t = await (ue ??= loadDictionary().catch((r) => {
    throw ((ue = void 0), r);
  }));
  return e.map((r) => findPronunciation(t, r));
}
function isMessage(e) {
  return !!e && typeof e == "object";
}
function bindLibraryMessages() {
  (chrome.runtime?.onStartup && chrome.storage?.onChanged && bindLibrarySync(),
    chrome.runtime.onMessage.addListener((e, t, r) =>
      t.id !== chrome.runtime.id || !isMessage(e)
        ? false
        : e.type === "lookupPronunciations"
          ? (lookupPronunciations(e.words).then(r, () => r(null)), true)
          : e.type !== "openVideoLibrary"
            ? false
            : (chrome.tabs
                .create({
                  url: chrome.runtime.getURL("popup.html#library"),
                })
                .then(
                  () => r(true),
                  () => r(false),
                ),
              true),
    ));
}
function requestId() {
  return `${Date.now()}-${crypto.randomUUID()}`;
}
const le = 500;
function sanitizeRequestText(e, t) {
  if (typeof e != "string") return;
  const r = e.trim();
  if (r) return r.length <= le ? r : t === "truncate" ? r.slice(0, le) : void 0;
}
function processVideoRequest(e, t = false) {
  return {
    id: requestId(),
    type: "processVideo",
    videoId: requireVideoId(e),
    captionLanguage: "en",
    ...(t
      ? {
          stream: true,
        }
      : {}),
  };
}
function getPersonalNotesRequest() {
  return {
    id: requestId(),
    type: "getPersonalNotes",
  };
}
function healthRequest() {
  return {
    id: requestId(),
    type: "healthCheck",
  };
}
function queueRequest() {
  return {
    id: requestId(),
    type: "getQueue",
  };
}
function playlistRequest(e) {
  if (typeof e != "string" || !/^[a-zA-Z0-9_-]{10,100}$/.test(e))
    throw Error("Invalid YouTube playlist");
  return {
    id: requestId(),
    type: "listPlaylist",
    playlistId: e,
  };
}
function cachedVideosRequest() {
  return {
    id: requestId(),
    type: "listCachedVideos",
  };
}
function markWatchedRequest(e) {
  const t = sanitizeRequestText(e.title, "truncate");
  return {
    id: requestId(),
    type: "markCachedVideoWatched",
    videoId: requireVideoId(e.videoId),
    captionLanguage: requireLanguage(e.captionLanguage ?? "en"),
    ...(t
      ? {
          title: t,
        }
      : {}),
  };
}
function enqueueVideoRequest(e) {
  const t = sanitizeRequestText(e.url, "drop"),
    r = sanitizeRequestText(e.title, "truncate");
  return {
    id: requestId(),
    type: "enqueueVideo",
    videoId: requireVideoId(e.videoId),
    captionLanguage: "en",
    ...(t
      ? {
          url: t,
        }
      : {}),
    ...(r
      ? {
          title: r,
        }
      : {}),
  };
}
function cancelJobRequest(e, t) {
  if (typeof t != "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(t)) throw Error("Invalid queue claim");
  return {
    id: requestId(),
    type: "cancelQueueJob",
    jobId: z(e),
    claimId: t,
  };
}
function removeJobRequest(e) {
  return {
    id: requestId(),
    type: "removeQueueJob",
    jobId: z(e),
  };
}
function retryJobRequest(e) {
  return {
    id: requestId(),
    type: "retryQueueJob",
    jobId: z(e),
  };
}
function saveNotesRequest(e) {
  return {
    id: requestId(),
    type: "savePersonalNotes",
    notes: me(e),
  };
}
function errorInfo(e) {
  return {
    code: "EXTENSION_ERROR",
    message: e instanceof Error ? e.message : "Unknown extension error",
  };
}
function errorReply(e, t, r) {
  return {
    id: e,
    ok: false,
    type: "error",
    code: t,
    message: r,
  };
}
function exceptionReply(e) {
  const t = errorInfo(e);
  return errorReply(requestId(), t.code, t.message);
}
function validateHostResponse(e, t) {
  try {
    return parseHostResponse(e, t);
  } catch {
    return errorReply(e, "INVALID_NATIVE_RESPONSE", "Invalid native host response");
  }
}
async function wrapTranslation(request) {
  if (["listPlaylist", "getPersonalNotes", "savePersonalNotes", "healthCheck"].includes(request.type))
    return request;
  const translation = await readTranslation();
  if (translation.engine === "chrome")
    throw Error("Chrome live translation is available only in a YouTube tab.");
  return {
    id: request.id,
    type: "translateV1",
    request,
    translation,
  };
}
async function sendHostRequest(e, t) {
  const r = await ffGateWire(t);
  return new Promise((n) => {
    e.sendNativeMessage(NATIVE_HOST, r, (i) => {
      const o = e.lastError;
      if (o) {
        n(errorReply(t.id, "NATIVE_HOST_UNAVAILABLE", o.message ?? "Native host unavailable"));
        return;
      }
      const result = validateHostResponse(t.id, i);
      if (result.ok && r.ffModel && ["enqueueVideo", "retryQueueJob"].includes(t.type))
        ffWakeQueue(r).catch(() => {});
      n(result);
    });
  });
}
function openGuardedStream(e, t, r, n, i = false) {
  let o = false,
    u;
  return (
    ffGateWire(t).then(
      (d) => {
        o || (u = openNativeStream(e, d, r, n, i));
      },
      (d) => {
        o || r.onMessage(errorReply(t.id, "TRANSLATION_SETTINGS", errorInfo(d).message));
      },
    ),
    {
      seek(d) {
        ((n = d), u?.seek?.(d));
      },
      disconnect() {
        ((o = true), u?.disconnect());
      },
    }
  );
}
function openNativeStream(e, t, r, n, i = false) {
  if (!e.connectNative)
    return (
      r.onMessage(errorReply(t.id, "NATIVE_HOST_UNAVAILABLE", "Native host streaming is unavailable")),
      {
        disconnect() {},
      }
    );
  let o;
  try {
    o = e.connectNative(NATIVE_HOST);
  } catch (a) {
    return (
      r.onMessage(
        errorReply(
          t.id,
          "NATIVE_HOST_UNAVAILABLE",
          a instanceof Error ? a.message : "Native host unavailable",
        ),
      ),
      {
        disconnect() {},
      }
    );
  }
  let u = false,
    d = false,
    c = "",
    s = false;
  const guard = (p) => {
    if (u || d || (p.ai && (!t.ffModel || t.ffModel === ffLongName(p.notes)))) return;
    d = true;
    ffGateListeners.delete(guard);
    try {
      o.postMessage({
        type: "cancel",
      });
    } catch {}
    try {
      o.disconnect();
    } catch {}
    r.onMessage(errorReply(t.id, "CANCELLED", "已停止大模型笔记任务"));
  };
  ffGateListeners.add(guard);
  (o.onMessage.addListener((a) => {
    const h = a;
    if (h?.type === "ffTokenUsage") {
      if (h.id === t.id && h.videoId === (t.request || t).videoId) ffRecord(h, h.videoId, "notes");
      return;
    }
    if (d || u) return;
    if (h?.type === "requestPlayerCaptions" && r.playerCaptions) {
      if (s || d || u || !h.videoId) return;
      ((s = true),
        r.onMessage({
          id: t.id,
          ok: true,
          type: "progress",
          progress: {
            stage: "download",
            message: "Reading English captions from the player",
          },
        }),
        r
          .playerCaptions(h.videoId)
          .catch(() => {})
          .then((m) => {
            if (!(d || u)) {
              r.onMessage({
                id: t.id,
                ok: true,
                type: "progress",
                progress: {
                  stage: "download",
                  message: m ? "Player captions ready" : "Trying the local subtitle downloader",
                },
              });
              try {
                o.postMessage({
                  type: "playerCaptions",
                  track: m ?? null,
                });
              } catch {}
            }
          }));
      return;
    }
    if (h?.type === "captionChunk" && typeof h.data == "string") {
      if (((c += h.data), c.length > 32 * 1024 * 1024)) {
        ((u = true),
          r.onMessage(errorReply(t.id, "INVALID_NATIVE_RESPONSE", "Subtitle result too large")),
          o.disconnect());
        return;
      }
      if (!h.last) return;
      try {
        a = JSON.parse(c);
      } catch {
        a = null;
      }
      c = "";
    }
    const p = validateHostResponse(t.id, a);
    ((p.type === "result" || p.type === "error") && (u = true), r.onMessage(p));
  }),
    o.onDisconnect.addListener(() => {
      ffGateListeners.delete(guard);
      const a = e.lastError?.message;
      !d && !u && r.onDisconnectBeforeTerminal(t.id, a);
    }));
  try {
    o.postMessage(
      n === void 0
        ? t
        : {
            ...t,
            positionMs: n,
            ...(i
              ? {
                  captionUpdates: true,
                }
              : {}),
            ...(r.playerCaptions
              ? {
                  playerCaptions: true,
                }
              : {}),
          },
    );
  } catch (a) {
    ((u = true),
      r.onMessage(
        errorReply(
          t.id,
          "NATIVE_HOST_UNAVAILABLE",
          a instanceof Error ? a.message : "Native host unavailable",
        ),
      ),
      o.disconnect());
  }
  return {
    seek(a) {
      if (!u && !d)
        try {
          o.postMessage({
            type: "seek",
            positionMs: a,
          });
        } catch {}
    },
    disconnect() {
      ffGateListeners.delete(guard);
      if (!u)
        try {
          o.postMessage({
            type: "cancel",
          });
        } catch {}
      ((d = true), o.disconnect());
    },
  };
}
const he = "fluent-frame-save-link",
  $ = "fluent-frame-enqueue-link-video",
  Le = "fluent-frame-enqueue-page-video",
  pt = new Set([$, Le]),
  gt = 3e4,
  G = new Map();
function yt(e, t) {
  const r = youtubeVideoId(t.url);
  if (!r) return;
  const n = enqueueVideoRequest({
    videoId: r,
    url: t.url,
    title: t.title,
  });
  sendHostRequest(e, n).catch(() => {});
}
function mt(e, t) {
  const r = e.tab?.id;
  if (typeof r != "number")
    return {
      id: requestId(),
      ok: true,
      type: "cacheMiss",
    };
  const n = typeof t.url == "string" && t.url.trim() ? t.url.trim() : void 0;
  if (!n)
    return {
      id: requestId(),
      ok: true,
      type: "cacheMiss",
    };
  if (!youtubeVideoId(n))
    return {
      id: requestId(),
      ok: true,
      type: "cacheMiss",
    };
  const i = typeof t.title == "string" && t.title.trim() ? t.title.trim() : void 0;
  return (
    G.set(r, {
      url: n,
      ...(i
        ? {
            title: i,
          }
        : {}),
      rememberedAt: Date.now(),
    }),
    {
      id: requestId(),
      ok: true,
      type: "cacheMiss",
    }
  );
}
function bt(e) {
  e.onMessage?.addListener(
    (t, r, n) => (!isMessage(t) || t.type !== "rememberContextMenuLink" || n(mt(r, t)), false),
  );
}
function pe(e) {
  if (typeof e != "number") return;
  const t = G.get(e);
  if (t) {
    if (Date.now() - t.rememberedAt > gt) {
      G.delete(e);
      return;
    }
    return t;
  }
}
function ge(e, t) {
  const r = youtubeVideoId(e),
    n = youtubeVideoId(t);
  return !!r && r === n;
}
function bindContextMenus(e) {
  const t = e.contextMenus;
  if (!t) return;
  const r = t,
    n = typeof chrome < "u" ? chrome.storage : void 0;
  let i = 0;
  function o() {
    const d = ++i;
    if (!n?.local) {
      u(false);
      return;
    }
    Promise.all([
      readTranslation().catch(() => ({
        engine: "chrome",
      })),
      n.local.get("uiLanguage"),
    ]).then(
      ([c, s]) => {
        d === i && u(c?.engine === "chrome", s.uiLanguage === "zh-CN");
      },
      () => {
        d === i && u(true);
      },
    );
  }
  function u(d, c = false) {
    r.removeAll(() => {
      (r.create({
        id: he,
        title: c ? "保存到 FluentFrame Plus 视频库" : "Save to FluentFrame Plus Library",
        contexts: ["link"],
        documentUrlPatterns: ["https://www.youtube.com/*"],
        targetUrlPatterns: [
          "https://www.youtube.com/watch*",
          "https://www.youtube.com/shorts/*",
          "https://youtu.be/*",
        ],
      }),
        !d &&
          (r.create({
            id: $,
            title: c ? "将视频加入 FluentFrame Plus 生成队列" : "Add video to FluentFrame Plus queue",
            contexts: ["link"],
            documentUrlPatterns: ["https://www.youtube.com/*"],
            targetUrlPatterns: [
              "https://www.youtube.com/watch*",
              "https://www.youtube.com/shorts/*",
              "https://youtu.be/*",
            ],
          }),
          r.create({
            id: Le,
            title: c
              ? "将当前视频加入 FluentFrame Plus 生成队列"
              : "Add current video to FluentFrame Plus queue",
            contexts: ["page", "video"],
            documentUrlPatterns: ["https://www.youtube.com/watch*", "https://www.youtube.com/shorts/*"],
          })));
    });
  }
  (n?.onChanged?.addListener((d, c) => {
    c === "local" && (d.translation || d.uiLanguage) && o();
  }),
    o(),
    e.runtime.onInstalled?.addListener(o),
    e.runtime.onStartup?.addListener(o),
    bt(e.runtime),
    r.onClicked.addListener((d, c) => {
      const s = String(d.menuItemId);
      if (s === he && n?.local) {
        const m = pe(c?.id),
          M = d.linkUrl ?? m?.url,
          C = youtubeVideoId(M);
        if (!C) return;
        const w = "savedVideo:" + C,
          A = (ge(m?.url, M) && m?.title) || C;
        n.local
          .get(w)
          .then(async (P) => {
            P[w] ||
              (await n.local.set({
                [w]: {
                  videoId: C,
                  title: A.slice(0, 300),
                  savedAt: Date.now(),
                },
              }));
          })
          .catch(() =>
            chrome.tabs.create({
              url: chrome.runtime.getURL("popup.html#library"),
            }),
          );
        return;
      }
      if (!pt.has(s)) return;
      const a = pe(c?.id),
        h = s === $ ? (d.linkUrl ?? a?.url) : (d.pageUrl ?? c?.url),
        p = s === $ && a && ge(a.url, h) ? a.title : c?.title;
      yt(e.runtime, {
        ...(h
          ? {
              url: h,
            }
          : {}),
        ...(p
          ? {
              title: p,
            }
          : {}),
      });
    }));
}
function U(e, t, r) {
  return (
    sendHostRequest(e, t).then(r, (n) => {
      const i = errorInfo(n);
      r(errorReply(t.id, i.code, i.message));
    }),
    true
  );
}
function O(e, t, r) {
  try {
    return U(e, t(), r);
  } catch (n) {
    return (r(exceptionReply(n)), false);
  }
}
const messageHandlers = {
  getQueue: (e, t, r) => U(e, queueRequest(), r),
  listPlaylist: (e, t, r) => O(e, () => playlistRequest(t.playlistId), r),
  listCachedVideos: (e, t, r) => U(e, cachedVideosRequest(), r),
  markCachedVideoWatched: (e, t, r) =>
    O(
      e,
      () =>
        markWatchedRequest({
          videoId: t.videoId,
          captionLanguage: t.captionLanguage,
          title: t.title,
        }),
      r,
    ),
  enqueueVideo: (e, t, r) =>
    O(
      e,
      () =>
        enqueueVideoRequest({
          videoId: t.videoId,
          url: t.url,
          title: t.title,
        }),
      r,
    ),
  cancelQueueJob: (e, t, r) => O(e, () => cancelJobRequest(t.jobId, t.claimId), r),
  removeQueueJob: (e, t, r) => O(e, () => removeJobRequest(t.jobId), r),
  retryQueueJob: (e, t, r) => O(e, () => retryJobRequest(t.jobId), r),
  healthCheck: (e, t, r) => U(e, healthRequest(), r),
  getPersonalNotes: (e, t, r) => U(e, getPersonalNotesRequest(), r),
  savePersonalNotes: (e, t, r) => O(e, () => saveNotesRequest(t.notes), r),
  processCurrentVideo: (e, t, r) => O(e, () => processVideoRequest(t.videoId), r),
};
function isKnownMessage(e) {
  return typeof e.type === "string" && Object.hasOwn(messageHandlers, e.type);
}
function bindRequestHandlers(e) {
  e.onMessage.addListener((t, r, n) => {
    if (r?.id !== chrome.runtime.id || !isMessage(t) || !isKnownMessage(t)) return false;
    const i = messageHandlers[t.type];
    return i(e, t, n);
  });
}
function validateCaptionTrack(e, t) {
  const r = e;
  if (!r || r.videoId !== t || !/^[\w-]{11}$/.test(t)) return;
  const { durationMs: n, cues: i } = r;
  if (
    !Number.isSafeInteger(n) ||
    n <= 0 ||
    n > 864e5 ||
    !Array.isArray(i) ||
    !i.length ||
    i.length > 5e4
  )
    return;
  const o = [];
  let u = 0;
  for (const c of i) {
    if (!c || typeof c.text != "string" || c.text.length > 4096) return;
    const { startMs: s, endMs: a } = c,
      h = c.text.replace(/\s+/g, " ").trim();
    if (
      !Number.isSafeInteger(s) ||
      !Number.isSafeInteger(a) ||
      s < 0 ||
      a <= s ||
      a > n + 5e3 ||
      !h ||
      (u += h.length) > 4e6
    )
      return;
    const p = o.at(-1);
    if (p && s < p.startMs) return;
    p && p.text === h && p.startMs === s
      ? (p.endMs = Math.max(p.endMs, a))
      : o.push({
          startMs: s,
          endMs: a,
          text: h,
        });
  }
  const d = Math.min(9e4, n * 0.2);
  // A rendered transcript has only start times. A short final line can end
  // before an outro. Never extend the actual cue through the silent tail.
  const rendered =
    r.source === "ff-rendered-v1" &&
    n < 110000 &&
    o.length >= 3 &&
    o.at(-1).startMs >= n - Math.min(22000, n * 0.4);
  if (!(o[0].startMs > d || (!rendered && o.at(-1).endMs < n - d) || (n > 3e4 && o.length < 3)))
    return {
      videoId: t,
      durationMs: n,
      cues: o,
      ...(rendered
        ? {
            source: "ff-rendered-v1",
          }
        : {}),
    };
}
async function readPageCaptions(e) {
  const t = document.querySelector("#movie_player"),
    r = () => {
      const l = new URL(location.href),
        f = l.pathname === "/watch" ? l.searchParams.get("v") : l.pathname.split("/")[2];
      return (
        l.origin === "https://www.youtube.com" &&
        f === e &&
        t?.isConnected &&
        !t.classList.contains("ad-showing") &&
        (t.getVideoData?.()?.video_id ?? e) === e
      );
    };
  if (!t || !r()) return null;
  const n = t.getPlayerResponse?.() ?? window.ytInitialPlayerResponse;
  if (n?.videoDetails?.videoId !== e || n.videoDetails.isLive) return null;
  const i = t.querySelector("video"),
    o = Math.round((Number(n.videoDetails.lengthSeconds) || i?.duration || 0) * 1e3);
  if (!Number.isSafeInteger(o) || o < 1) return null;
  const u = (l) => /^en(?:-[a-z]{2,4})?$/i.test(l ?? ""),
    d = (n.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [])
      .filter((l) => u(l.languageCode) && l.baseUrl)
      .sort((l, f) => +(l.kind === "asr") - +(f.kind === "asr")),
    c = new Set(),
    s = (l = performance.getEntriesByType?.("resource")) =>
      l?.reverse().find(({ name: f }) => {
        if (c.has(f) || !f.startsWith(location.origin + "/api/timedtext?")) return false;
        const I = new URL(f).searchParams;
        return (
          I.get("v") === e &&
          u(I.get("lang") ?? "") &&
          !I.has("tlang") &&
          ["json3", "vtt"].includes(I.get("fmt") ?? "")
        );
      }),
    a = d.slice(0, 2).map((l) => ({
      baseUrl: l.baseUrl,
      player: false,
    })),
    h = s();
  h &&
    a.unshift({
      baseUrl: h.name,
      player: true,
    });
  const p = AbortSignal.timeout(8e3),
    m = () => t.querySelector(".ytp-subtitles-button")?.getAttribute("aria-pressed");
  async function* C() {
    yield* a;
    if (!d.length || p.aborted || !r()) return;
    let resource = s();
    if (!resource && m() === "true") {
      // The player may still be fetching the user's English track.
      for (let i = 0; i < 12 && !resource && !p.aborted && r() && m() === "true"; i++) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        resource = s();
      }
    }
    if (resource && !p.aborted && r())
      yield {
        baseUrl: resource.name,
        player: true,
      };
  }
  for await (const l of C()) {
    if (!r() || p.aborted) break;
    try {
      const f = new URL(l.baseUrl, location.origin);
      if (
        f.origin !== location.origin ||
        f.pathname !== "/api/timedtext" ||
        f.searchParams.get("v") !== e ||
        f.searchParams.has("tlang") ||
        !u(f.searchParams.get("lang") ?? "")
      )
        continue;
      (l.player || f.searchParams.set("fmt", "vtt"), c.add(f.href));
      const I = await fetch(f, {
        credentials: "same-origin",
        redirect: "error",
        signal: p,
      });
      if (!I.ok || !I.body) continue;
      const y = I.body.getReader(),
        v = new TextDecoder();
      let N = 0,
        b = "";
      for (;;) {
        const { done: S, value: L } = await y.read();
        if (S) break;
        if (((N += L.byteLength), N > 8e6 || !r())) return (await y.cancel(), null);
        b += v.decode(L, {
          stream: true,
        });
      }
      if (((b += v.decode()), !r())) return null;
      if (f.searchParams.get("fmt") === "json3") {
        const S = JSON.parse(b).events;
        if (!Array.isArray(S) || S.length > 1e5) continue;
        const L = [];
        for (const { tStartMs: re, dDurationMs: Ae, segs: ne } of S) {
          if (!Array.isArray(ne)) continue;
          const oe = ne
            .map((Ce) => Ce.utf8)
            .join("")
            .trim();
          oe &&
            L.push({
              startMs: re,
              endMs: re + Ae,
              text: oe,
            });
        }
        if (L.length && L.at(-1).endMs >= o * 0.8)
          return {
            durationMs: o,
            cues: L,
          };
      }
      if (/^WEBVTT\b/.test(b) && b.includes("-->"))
        return {
          durationMs: o,
          vtt: b,
        };
    } catch {}
  }
  if (!r()) return null;
  for (const l of Array.from(i?.textTracks ?? [])) {
    if (!u(l.language) || !l.cues?.length || l.cues.length > 5e4) continue;
    const f = Array.from(l.cues, (I) => ({
      startMs: Math.round(I.startTime * 1e3),
      endMs: Math.round(I.endTime * 1e3),
      text: I.text,
    }));
    if (f.at(-1).endMs >= o * 0.8)
      return {
        durationMs: o,
        cues: f,
      };
  }
  const w = document.querySelector(`ytd-watch-flexy[video-id="${e}"] ytd-transcript-renderer`),
    A = w?.querySelector("ytd-transcript-footer-renderer button")?.textContent?.trim();
  if (!w || !(u(w.getAttribute("lang") ?? "") || /^(English\b|英语|英文)/i.test(A ?? ""))) return null;
  const P = w.querySelectorAll("ytd-transcript-segment-renderer");
  if (!P.length || P.length > 5e4) return null;
  const g = Array.from(P, (l) => {
    const f = l.data,
      I = l.querySelector(".segment-timestamp")?.textContent?.trim() ?? "";
    return {
      startMs:
        f?.startMs !== void 0
          ? Number(f.startMs)
          : /^\d+(?::\d\d){1,2}$/.test(I)
            ? I.split(":").reduce((v, N) => v * 60 + Number(N), 0) * 1e3
            : NaN,
      endMs: Number(f?.endMs),
      text: l.querySelector(".segment-text")?.textContent?.trim() ?? "",
    };
  });
  return (
    g.forEach((l, f) => {
      Number.isFinite(l.endMs) || (l.endMs = Math.min(g[f + 1]?.startMs ?? o, l.startMs + 8e3));
    }),
    {
      durationMs: o,
      cues: g,
    }
  );
}
async function getPlayerCaptions(e, t) {
  const [r] = await chrome.scripting.executeScript({
      target: {
        tabId: e,
        frameIds: [0],
      },
      world: "MAIN",
      func: readPageCaptions,
      args: [t],
    }),
    n = r?.result;
  if (!n) return;
  const i = typeof n.vtt == "string" && n.vtt.length <= 8e6 ? parseWebVtt(n.vtt) : n.cues;
  return validateCaptionTrack(
    {
      videoId: t,
      durationMs: n.durationMs,
      cues: i,
    },
    t,
  );
}
function replyOnPort(e, t) {
  try {
    return (e.postMessage(t), true);
  } catch {
    return false;
  }
}
// Keep the transcript on its own request. No shared short-lived cache or second
// message round trip is required. A stale YouTube tab URL is never proof of identity.
async function ffNotesSource(sender, id, raw) {
  if (!ffSafeSender(sender, id) || sender.id !== chrome.runtime.id || raw?.videoId !== id)
    throw Error("视频已切换，请在当前视频重新生成笔记。");
  const tabId = sender.tab.id;
  const verify = () => {
    const url = new URL(location.href);
    const id =
      url.pathname === "/watch"
        ? url.searchParams.get("v")
        : url.pathname.startsWith("/shorts/")
          ? url.pathname.split("/")[2]
          : null;
    const watch = document.querySelector("ytd-watch-flexy:not([hidden])");
    if (
      url.origin !== "https://www.youtube.com" ||
      !id ||
      (url.pathname === "/watch" &&
        watch?.getAttribute("video-id") &&
        watch.getAttribute("video-id") !== id)
    )
      return null;
    const p = document.querySelector("#movie_player");
    if (p?.classList.contains("ad-showing") || p?.classList.contains("ad-interrupting")) return null;
    const ms = Math.round((p?.querySelector("video")?.duration || 0) * 1000);
    return {
      id,
      ms: Number.isSafeInteger(ms) ? ms : 0,
    };
  };
  let match;
  try {
    const [top] = await chrome.scripting.executeScript({
      target: {
        tabId,
        frameIds: [0],
      },
      world: "ISOLATED",
      func: verify,
    });
    if (
      !top ||
      top.frameId !== 0 ||
      (sender.documentId && top.documentId && top.documentId !== sender.documentId) ||
      top.result?.id !== id
    )
      throw Error("stale");
    match = top.result;
  } catch {
    throw Error("无法确认当前视频，请刷新视频页后再试。");
  }
  if (match.ms > 0 && Math.abs(match.ms - raw.durationMs) > 3000)
    throw Error("视频时长已变化，请重新读取英文字幕。");
  const track = validateCaptionTrack(
    {
      videoId: id,
      durationMs: raw.durationMs,
      cues: raw.cues,
      source: raw.source === "ff-rendered-v1" ? "ff-rendered-v1" : undefined,
    },
    id,
  );
  if (track?.cues?.length) return track;
  // Retry a real, full English CC track. Never treat a window of visible lines as the entire clip.
  const alt = await getPlayerCaptions(tabId, id).catch(() => null);
  if (alt?.cues?.length) return alt;
  throw Error("英文稿不完整。请清空 YouTube 转录稿的搜索条件后重试，当前字幕会继续。");
}
function bindGenerationStream(e) {
  e.onConnect?.addListener((t) => {
    if (t.name !== "fluent-frame-process-video" || t.sender?.id !== chrome.runtime.id) return;
    let r,
      opening = false,
      closed = false,
      seek;
    t.onMessage.addListener(async (n) => {
      if (isMessage(n) && n.type === "seek" && typeof n.positionMs === "number") {
        seek = n.positionMs;
        r?.seek?.(seek);
        return;
      }
      if (closed || opening || r || !isMessage(n) || n.type !== "processCurrentVideoStream") return;
      opening = true;
      try {
        const i = processVideoRequest(n.videoId, true),
          o = t.sender,
          u = o?.tab?.id,
          d = i.videoId;
        if (n.ffExplicit === true) i.ffExplicit = true;
        const bound = i.ffExplicit ? await ffNotesSource(o, d, n.ffNotesTrack) : null;
        if (closed) return;
        const playerCaptions =
          d &&
          u !== undefined &&
          o?.frameId === 0 &&
          o.url?.startsWith("https://www.youtube.com/") &&
          chrome.scripting
            ? async (id) => {
                if (closed || id !== d) return;
                const q = bound ?? (await ffFastTrack(u, id));
                if (!closed && q?.cues?.length)
                  replyOnPort(t, {
                    type: "ffQuickTrack",
                    videoId: id,
                    cues: q.cues,
                  });
                return q;
              }
            : undefined;
        r = openGuardedStream(
          e,
          i,
          {
            ...(playerCaptions
              ? {
                  playerCaptions,
                }
              : {}),
            onMessage(s) {
              if (!replyOnPort(t, s)) {
                r?.disconnect();
                r = undefined;
              }
            },
            onDisconnectBeforeTerminal(s, a) {
              replyOnPort(
                t,
                errorReply(
                  s,
                  "NATIVE_HOST_DISCONNECTED",
                  a && a !== "Native host has exited."
                    ? a
                    : "Local helper disconnected before generation finished.",
                ),
              );
            },
          },
          seek ?? (typeof n.positionMs === "number" ? n.positionMs : 0),
          n.captionUpdates === true,
        );
      } catch (err) {
        if (!closed) replyOnPort(t, exceptionReply(err));
      } finally {
        opening = false;
      }
    });
    t.onDisconnect.addListener(() => {
      closed = true;
      r?.disconnect();
      r = undefined;
    });
  });
}
function bindRuntime(e) {
  (bindGenerationStream(e), bindRequestHandlers(e));
}
typeof chrome < "u" &&
  chrome.runtime?.onMessage &&
  (bindRuntime(chrome.runtime), bindLibraryMessages(), bindContextMenus(chrome));
if (typeof chrome !== "undefined" && chrome.runtime?.onInstalled) {
  chrome.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === "install")
      chrome.tabs.create({
        url: chrome.runtime.getURL("welcome.html"),
      });
  });
}
/* Quick captions for local installation. Never requests a track if playback is blocked. */
function ffPublicCaptionInfo(id) {
  const p = document.querySelector("#movie_player");
  const url = new URL(location.href);
  const matched = url.pathname === "/watch" ? url.searchParams.get("v") : url.pathname.split("/")[2];
  if (
    !p ||
    id !== matched ||
    location.origin !== "https://www.youtube.com" ||
    (p.getVideoData?.()?.video_id || id) !== id
  )
    return {
      mode: "wait",
    };
  if (p.classList.contains("ad-showing") || p.classList.contains("ad-interrupting"))
    return {
      mode: "ad",
    };
  const r = p.getPlayerResponse?.() ?? window.ytInitialPlayerResponse;
  if (!r || r.videoDetails?.videoId !== id)
    return {
      mode: "wait",
    };
  if (r.playabilityStatus?.status && r.playabilityStatus.status !== "OK")
    return {
      mode: "blocked",
    };
  const cc = p.querySelector(".ytp-subtitles-button");
  const list = r.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
  const tracks = list.filter((s) => typeof s.languageCode === "string");
  const eng =
    tracks.find((s) => /^en($|-)/i.test(s.languageCode) && s.kind !== "asr") ||
    tracks.find((s) => /^en($|-)/i.test(s.languageCode));
  const zh = tracks.find((s) => /^zh($|-)|^cmn$|^yue$/i.test(s.languageCode));
  const use = eng || zh;
  const result = {
    mode: eng ? "en" : zh ? "zh" : tracks.length ? "other" : "none",
    lang: use?.languageCode ?? "",
    native: cc?.getAttribute("aria-pressed") === "true",
    live: !!r.videoDetails?.isLive,
  };
  return result;
}
function ffSafeSender(s, id) {
  if (
    s?.id !== chrome.runtime.id ||
    !Number.isInteger(s?.tab?.id) ||
    s.frameId !== 0 ||
    !s.url?.startsWith("https://www.youtube.com/") ||
    !/^[\w-]{11}$/.test(id)
  )
    return false;
  return true;
}
chrome.runtime.onMessage.addListener((msg, s, reply) => {
  if (msg?.type !== "ffQuickCC" || !ffSafeSender(s, msg.videoId) || msg.action !== "check") return false;
  chrome.scripting
    .executeScript({
      target: {
        tabId: s.tab.id,
        frameIds: [0],
      },
      world: "MAIN",
      func: ffPublicCaptionInfo,
      args: [msg.videoId],
    })
    .then(
      (res) =>
        reply(
          res?.[0]?.result || {
            mode: "wait",
          },
        ),
      () =>
        reply({
          mode: "wait",
        }),
    );
  return true;
});
const ffShortTracks = new Map();
// Let the existing caption/learning workflow reuse the validated transcript
// instead of requesting the same missing CC resource from YouTube again.
chrome.runtime.onMessage.addListener((msg, s, reply) => {
  if (msg?.type !== "ffTranscriptCues" || s.id !== chrome.runtime.id || !ffSafeSender(s, msg.videoId))
    return false;
  const url = new URL(s.url);
  if (url.pathname !== "/watch" || url.searchParams.get("v") !== msg.videoId) return false;
  let t;
  try {
    t = validateCaptionTrack(msg.track, msg.videoId);
  } catch {}
  if (!t?.cues?.length) {
    reply({
      ok: false,
    });
    return false;
  }
  const key = s.tab.id + ":" + msg.videoId;
  const entry = {
    time: Date.now(),
    promise: Promise.resolve(t),
  };
  ffShortTracks.set(key, entry);
  setTimeout(() => {
    if (ffShortTracks.get(key) === entry) ffShortTracks.delete(key);
  }, 13500);
  reply({
    ok: true,
  });
  return false;
});
function ffFastTrack(tab, id) {
  const key = tab + ":" + id;
  const same = ffShortTracks.get(key);
  if (same && Date.now() - same.time < 13000) return same.promise;
  const entry = {
    time: Date.now(),
    promise: getPlayerCaptions(tab, id).catch(() => null),
  };
  ffShortTracks.set(key, entry);
  setTimeout(() => {
    if (ffShortTracks.get(key) === entry) ffShortTracks.delete(key);
  }, 13500);
  return entry.promise;
}
chrome.runtime.onMessage.addListener((msg, s, reply) => {
  if (msg?.type !== "ffQuickTimeline" || !ffSafeSender(s, msg.videoId)) return false;
  ffFastTrack(s.tab.id, msg.videoId).then(
    (track) => reply(track?.cues || null),
    () => reply(null),
  );
  return true;
});
function ffCostPrefs(v) {
  return {
    ai: v?.ai === true,
    listen: v?.listen === true,
    tr: ["local", "quick", "astra"].includes(v?.tr) ? v.tr : "quick",
    notes: v?.notes === "astra" ? "astra" : "quick",
  };
}

// The service worker is the final model opt-in check. Never infer consent from
// a provider selection or a stale request from an older tab.
const ffGateKey = "ffModelOptionsV1";
const ffGateListeners = new Set();
let ffGateEpoch = 0;
const ffLongName = (k) => (k === "astra" ? "gpt-6.3-astra" : "gpt-6.2-sol");
async function ffReadGate() {
  for (let i = 0; i < 3; i++) {
    const epoch = ffGateEpoch;
    const stored = await chrome.storage.local.get(ffGateKey);
    if (epoch === ffGateEpoch) return ffCostPrefs(stored[ffGateKey]);
  }
  throw Error("设置已更改，请重试。");
}
chrome.storage?.onChanged?.addListener((changes, area) => {
  if (area !== "local" || !changes[ffGateKey]) return;
  ffGateEpoch++;
  const prefs = ffCostPrefs(changes[ffGateKey].newValue);
  for (const f of Array.from(ffGateListeners))
    try {
      f(prefs);
    } catch {}
});
async function ffGateWire(e) {
  if (!["processVideo", "enqueueVideo", "retryQueueJob"].includes(e.type)) return wrapTranslation(e);
  const notes = e.type === "processVideo";
  const selected = await readTranslation();
  const gate = await ffReadGate();
  if (!gate.ai) throw Error("大模型已关闭。请在播放器的「翻译与用量」中开启。");
  if (notes && !e.stream) throw Error("请在视频页点击「生成本片英语笔记」。");
  if (!selected || selected.engine !== "codex") throw Error("请先在扩展设置中选择 Plus 双语字幕。");
  const { ffExplicit, ...plain } = e;
  const wire = await wrapTranslation(plain);
  const base = wire.translation;
  if (!base || base.engine !== "codex") throw Error("Invalid translation settings");
  const latest = await ffReadGate();
  if (!latest.ai) throw Error("大模型已关闭");
  return {
    ...wire,
    ffModel: ffLongName(latest.notes),
  };
}
const ffMeterKey = "ffSessionTokenV1";
let ffUsageChain = Promise.resolve();
const ffNumbers = () => ({
  input: 0,
  output: 0,
  cached: 0,
  total: 0,
  translate: 0,
  notes: 0,
  quick: 0,
  astra: 0,
  calls: 0,
  missing: 0,
});
function ffAccumulate(row, event, kind) {
  row.calls++;
  for (const field of ["input", "output", "cached"])
    if (Number.isSafeInteger(event[field]) && event[field] >= 0) row[field] += event[field];
  const total = event.total;
  if (!Number.isSafeInteger(total) || total < 0) {
    row.missing++;
    return;
  }
  row.total += total;
  row[kind] += total;
  row[event.model === "gpt-6.3-astra" ? "astra" : "quick"] += total;
}
async function ffGetLedger() {
  return (
    (await chrome.storage.session.get(ffMeterKey))[ffMeterKey] || {
      all: ffNumbers(),
      videos: {},
      seen: [],
      rev: 0,
    }
  );
}
function ffRecord(event, id, kind) {
  if (
    !/^[\w-]{11}$/.test(id || "") ||
    !["gpt-6.2-sol", "gpt-6.3-astra"].includes(event.model) ||
    typeof event.eventId !== "string" ||
    !event.eventId
  )
    return;
  ffUsageChain = ffUsageChain
    .then(async () => {
      const book = await ffGetLedger();
      if (book.seen.includes(event.eventId)) return;
      book.seen.push(event.eventId);
      if (book.seen.length > 512) book.seen.shift();
      book.rev++;
      const k = "v" + id;
      const video = book.videos[k] ?? ffNumbers();
      delete book.videos[k];
      book.videos[k] = video;
      if (Object.keys(book.videos).length > 500) delete book.videos[Object.keys(book.videos)[0]];
      ffAccumulate(video, event, kind);
      ffAccumulate(book.all, event, kind);
      await chrome.storage.session.set({
        [ffMeterKey]: book,
      });
      const tabs = await chrome.tabs.query({
        url: "https://www.youtube.com/*",
      });
      for (const tab of tabs)
        if (tab.id != null)
          chrome.tabs
            .sendMessage(tab.id, {
              type: "ffMeterRefresh",
            })
            .catch(() => {});
    })
    .catch(() => {});
}
chrome.runtime.onMessage.addListener((m, s, reply) => {
  if (m?.type !== "ffReadUsage" || s.id !== chrome.runtime.id || !ffSafeSender(s, m.videoId))
    return false;
  ffUsageChain.then(ffGetLedger).then(
    (b) =>
      reply({
        video: b.videos["v" + m.videoId] || ffNumbers(),
        all: b.all,
        rev: b.rev,
      }),
    () => reply(null),
  );
  return true;
});
const ffQueuePorts = new Map();
async function ffWakeQueue(wire) {
  const gate = await ffReadGate();
  if (!gate.ai || wire.ffModel !== ffLongName(gate.notes)) return;
  const key = JSON.stringify(wire.translation || null);
  const old = ffQueuePorts.get(key);
  if (old) {
    old.repeat = true;
    return;
  }
  const port = chrome.runtime.connectNative(NATIVE_HOST);
  const job = {
    repeat: false,
  };
  ffQueuePorts.set(key, job);
  let finished = false;
  function finish(cancel = false, done = false) {
    if (finished) return;
    finished = true;
    ffQueuePorts.delete(key);
    ffGateListeners.delete(guard);
    if (cancel)
      try {
        port.postMessage({
          type: "cancel",
        });
        setTimeout(() => {
          try {
            port.disconnect();
          } catch {}
        }, 5000);
      } catch {
        try {
          port.disconnect();
        } catch {}
      }
    else
      try {
        port.disconnect();
      } catch {}
    if (done && job.repeat) ffWakeQueue(wire).catch(() => {});
  }
  function guard(p) {
    if (!p.ai || ffLongName(p.notes) !== wire.ffModel) finish(true);
  }
  ffGateListeners.add(guard);
  port.onDisconnect.addListener(() => {
    void chrome.runtime.lastError;
    finish();
  });
  port.onMessage.addListener((x) => {
    if (x?.type === "ffTokenUsage") ffRecord(x, x.videoId, "notes");
    if (x?.type === "ffQueueDone") {
      if (finished) {
        try {
          port.disconnect();
        } catch {}
      } else finish(false, !x.cancelled && !x.error);
    }
    if (x?.type === "error") finish(true);
  });
  try {
    port.postMessage({
      type: "ffNotesQueue",
      ffModel: wire.ffModel,
      translation: wire.translation,
    });
  } catch {
    finish(true);
  }
}
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "ff-quick-local-v1") return;
  const sender = port.sender;
  let helper,
    ended = false,
    opening = false,
    init,
    queued = [];
  function end() {
    if (ended) return;
    ended = true;
    queued = [];
    ffGateListeners.delete(guard);
    try {
      helper?.postMessage({
        type: "stop",
      });
    } catch {}
    try {
      helper?.disconnect();
    } catch {}
    try {
      port.disconnect();
    } catch {}
  }
  function guard(p) {
    if (!init) return;
    if (init.mode === "speech" && !p.listen) {
      end();
      return;
    }
    if (init.preset !== "local" && (!p.ai || p.tr !== init.preset)) {
      try {
        helper?.postMessage({
          op: "ffDisableAI",
        });
      } catch {}
      end();
    }
  }
  function forward(m) {
    if (
      ["drain", "polish", "reset", "pcm", "text"].includes(m?.op) ||
      ["stats", "note"].includes(m?.type)
    ) {
      if (!helper) {
        if (queued.length < 30) queued.push(m);
        return;
      }
      try {
        helper.postMessage(m);
      } catch {
        end();
      }
    }
  }
  port.onDisconnect.addListener(() => {
    void chrome.runtime.lastError;
    end();
  });
  port.onMessage.addListener(async (m) => {
    if (ended) return;
    if (m?.type === "stop") {
      end();
      return;
    }
    if (opening) {
      forward(m);
      return;
    }
    if (
      m?.type !== "init" ||
      !ffSafeSender(sender, m.id) ||
      sender.id !== chrome.runtime.id ||
      !["speech", "text"].includes(m.mode)
    ) {
      end();
      return;
    }
    opening = true;
    try {
      const gate = await ffReadGate();
      if (ended) return;
      if (m.mode === "speech" && !gate.listen) {
        end();
        return;
      }
      const preset = gate.ai && m.preset === gate.tr ? gate.tr : "local";
      init = {
        type: "ffLocalLive",
        id: m.id,
        mode: m.mode,
        engine: m.mode === "speech" ? "en160" : undefined,
        preset,
      };
      ffGateListeners.add(guard);
      helper = chrome.runtime.connectNative(NATIVE_HOST);
      helper.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        end();
      });
      helper.onMessage.addListener((x) => {
        if (x?.type === "ffTokenUsage") {
          ffRecord(x, init.id, "translate");
          return;
        }
        if (!ended)
          try {
            port.postMessage(x);
          } catch {
            end();
          }
      });
      helper.postMessage(init);
      for (const v of queued) forward(v);
      queued = [];
    } catch {
      end();
    }
  });
});

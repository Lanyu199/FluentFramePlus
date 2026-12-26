// FluentFrame Plus for Windows · derived from FluentFrame (MIT, OctopusGarage).
import {
  youtubeVideoId,
  parseYoutubeUrl,
  readTranslation,
  validateTranslation,
  bindLibraryTransfer,
} from "./assets/shared.js";
function parsePlaylistId(e) {
  try {
    const t = new URL(e.trim());
    if (
      t.protocol !== "https:" ||
      !["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"].includes(t.hostname)
    )
      return;
    const o = t.searchParams.get("list");
    return o && /^[\w-]{10,100}$/.test(o) ? o : void 0;
  } catch {
    return;
  }
}
function bindPlaylistImport() {
  const e = document.querySelector("#playlist-url"),
    t = document.querySelector("#preview-playlist"),
    o = document.querySelector("#save-playlist"),
    a = document.getElementById("playlist-state"),
    f = document.getElementById("playlist-items");
  document.getElementById("playlist").hidden = false;
  let m = 0,
    r = [];
  function l() {
    (m++, (r = []), f.replaceChildren(), (o.hidden = true), (t.disabled = false), (a.textContent = ""));
  }
  ((e.oninput = l),
    (t.onclick = async () => {
      l();
      const i = parsePlaylistId(e.value);
      if (!i) {
        a.textContent = "Paste a YouTube playlist link.";
        return;
      }
      const b = m;
      ((t.disabled = true), (a.textContent = "Reading playlist…"));
      try {
        const d = await chrome.runtime.sendMessage({
          type: "listPlaylist",
          playlistId: i,
        });
        if (b !== m) return;
        if (!d?.ok || d.type !== "playlist") {
          a.textContent =
            d && !d.ok && d.code === "PLAYLIST_UNAVAILABLE"
              ? d.message
              : "Playlist import needs the updated local helper.";
          return;
        }
        const s = await chrome.storage.local.get(d.videos.map((h) => "savedVideo:" + h.videoId));
        if (b !== m) return;
        ((r = d.videos.filter((h) => !s["savedVideo:" + h.videoId])),
          (a.textContent = (d.truncated ? "First 500 items only. " : "") + "New videos · " + r.length),
          f.replaceChildren(
            ...r.map((h) => {
              const S = document.createElement("li");
              return ((S.textContent = h.title), S);
            }),
          ),
          (o.hidden = !r.length));
      } catch {
        b === m && (a.textContent = "Playlist import needs the updated local helper.");
      } finally {
        b === m && (t.disabled = false);
      }
    }),
    (o.onclick = async () => {
      e.disabled = o.disabled = t.disabled = true;
      try {
        const i = await chrome.storage.local.get(r.map((s) => "savedVideo:" + s.videoId)),
          b = Date.now(),
          d = Object.fromEntries(
            r
              .filter((s) => !i["savedVideo:" + s.videoId])
              .map((s, h) => [
                "savedVideo:" + s.videoId,
                {
                  ...s,
                  savedAt: b - h,
                },
              ]),
          );
        (await chrome.storage.local.set(d),
          (e.value = ""),
          l(),
          (a.textContent = Object.keys(d).length ? "Saved to Library." : "Already in Library."));
      } catch {
        a.textContent = "Could not save changes.";
      } finally {
        e.disabled = o.disabled = t.disabled = false;
      }
    }));
}
const M = (e) => e.videoId + ":" + JSON.stringify([e.phrase.trim().toLowerCase(), e.meaningZh.trim()]),
  ae = (e) => "https://www.youtube.com/watch?v=" + e.videoId + "&t=" + Math.floor(e.startMs / 1e3) + "s";
function pe(e, t) {
  const o = (a) => a.replace(/[\t\n\r]+/g, " ").replace(/^\s*[=+@-]/, (f) => "'" + f);
  return t === "md"
    ? e.map((a) =>
        a.map(o).join("  \n"),
      ).join(`

---

`)
    : e.map((a) =>
        t === "tsv"
          ? [o(a[0]), a.slice(1).map(o).join(" · ")].join("	")
          : a.map((f) => '"' + o(f).replaceAll('"', '""') + '"').join(","),
      ).join(`\r
`);
}
function bindStudyRecords() {
  const e = document.querySelector("#study-search"),
    t = document.querySelector("#study-filter"),
    o = document.getElementById("study-message"),
    a = document.getElementById("study-list"),
    f = document.getElementById("study-more"),
    m = document.querySelector("#study-export"),
    r = new Map();
  let l = [],
    i = {},
    b = false,
    d = 30,
    s = 0;
  const h = document.getElementById("study-stats"),
    S = (I) => I.phrase.trim().toLowerCase();
  function E() {
    const I = Date.now(),
      k = new Date(I).setHours(0, 0, 0, 0),
      x = new Map();
    let L = 0,
      g = 0,
      w = 0;
    for (const u of l) {
      const p = M(u);
      (i["mastered:" + p] ? L++ : Number(i["due:" + p] ?? 0) <= I && g++,
        Number(i["reviewed:" + p]) >= k && w++);
      const C = x.get(S(u)) ?? new Set();
      (C.add(u.videoId), x.set(S(u), C));
    }
    const n = [x.size, L, g, w];
    h.querySelectorAll("strong").forEach((u, p) => (u.textContent = String(n[p])));
    const y = e.value.toLowerCase().trim(),
      c = l.filter((u) => {
        const p = M(u),
          C = !!i["mastered:" + p];
        return (t.value === "repeated" && (x.get(S(u))?.size ?? 0) < 2) ||
          (t.value === "today" && !(Number(i["reviewed:" + p]) >= k)) ||
          (t.value === "known" && !C) ||
          (t.value === "review" && (C || Number(i["due:" + p] ?? 0) > Date.now()))
          ? false
          : [u.phrase, u.meaningZh, u.sentenceEnglish, u.videoId, i["reflection:" + p]].some(
              (v) => typeof v == "string" && v.toLowerCase().includes(y),
            );
      });
    (t.value === "repeated" && c.sort((u, p) => S(u).localeCompare(S(p))),
      (o.textContent = b
        ? "Notes unavailable. Check the local helper."
        : l.length
          ? c.length
            ? ""
            : "No matching phrases."
          : "Mark phrases as known or save notes while watching."),
      (f.hidden = c.length <= d),
      (m.disabled = !c.length),
      (m.onclick = () => {
        const u = document.querySelector("#study-format").value,
          p = c.map((v) => [
            v.phrase,
            v.meaningZh,
            v.sentenceEnglish,
            String(i["reflection:" + M(v)] ?? ""),
            ae(v),
          ]),
          C = document.createElement("a");
        ((C.href = URL.createObjectURL(
          new Blob([pe(p, u)], {
            type: "text/plain;charset=utf-8",
          }),
        )),
          (C.download = "FluentFramePlus." + u),
          C.click(),
          setTimeout(() => URL.revokeObjectURL(C.href), 1e3));
      }),
      a.replaceChildren(
        ...c.slice(0, d).map((u) => {
          const p = M(u),
            C = document.createElement("article");
          C.className = "study-entry";
          const v = document.createElement("strong");
          v.textContent = u.phrase;
          const A = document.createElement("div");
          A.textContent = u.meaningZh;
          const U = document.createElement("p");
          U.textContent = u.sentenceEnglish;
          const B = document.createElement("a");
          ((B.href = ae(u)),
            (B.target = "_blank"),
            (B.rel = "noopener"),
            (B.textContent = "Back to sentence"));
          const $ = document.createElement("p"),
            Y = i["savedVideo:" + u.videoId],
            te = Math.floor(u.startMs / 1e3);
          $.textContent =
            (Y?.title || u.videoId) +
            " · " +
            Math.floor(te / 60) +
            ":" +
            String(te % 60).padStart(2, "0");
          const H = Number(i["reviewed:" + p]);
          if (Number.isFinite(H) && H > 0) {
            const q = document.createElement("small");
            ((q.textContent = "Last reviewed"),
              $.append(" · ", q, " " + new Date(H).toLocaleDateString()));
          }
          const T = document.createElement("textarea");
          ((T.maxLength = 4e3),
            (T.value = r.get(p) ?? String(i["reflection:" + p] ?? "")),
            (T.oninput = () => {
              r.set(p, T.value);
            }),
            (T.placeholder = "Personal reflection"),
            T.setAttribute("aria-label", T.placeholder));
          const _ = document.createElement("div");
          _.className = "row";
          const W = document.createElement("button");
          W.textContent = "Save reflection";
          const z = document.createElement("button"),
            K = !!i["mastered:" + p];
          z.textContent = K ? "Remove mastery" : "Mark known";
          const Q = document.createElement("button");
          ((Q.textContent = "Revisit tomorrow"), (Q.hidden = K));
          const Z = async (q, V, de) => {
            const X = q + ":" + p;
            try {
              const J = {
                ["study:" + p]: u,
              };
              (q !== "reflection" && (J["reviewed:" + p] = Date.now()),
                q === "mastered" && (J["due:" + p] = 0),
                await chrome.storage.local.set({
                  ...J,
                  ...(V
                    ? {
                        [X]: V,
                      }
                    : {}),
                }),
                V || (await chrome.storage.local.remove(X)),
                Object.assign(i, J, {
                  [X]: V,
                }),
                q !== "reflection" ? E() : r.get(p)?.trim() === V && r.delete(p),
                (o.textContent = de));
            } catch {
              o.textContent = "Could not save changes.";
            }
          };
          if (
            ((W.onclick = () => {
              Z("reflection", T.value.trim(), "Reflection saved.");
            }),
            (z.onclick = () => {
              Z("mastered", K ? null : u, "");
            }),
            (Q.onclick = () => {
              Z("due", Date.now() + 864e5, "Review scheduled.");
            }),
            _.append(W, z, Q),
            C.append(v, $, U),
            t.value === "review")
          ) {
            const q = document.createElement("button");
            ((q.textContent = "Show answer"),
              (A.hidden = true),
              (q.onclick = () => {
                ((A.hidden = false), (q.hidden = true));
              }),
              C.append(q));
          }
          return (C.append(A, B, T, _), C);
        }),
      ));
  }
  return (
    (t.onchange = e.oninput =
      () => {
        ((d = 30), E());
      }),
    (f.onclick = () => {
      ((d += 30), E());
    }),
    async () => {
      const I = ++s;
      try {
        const k = chrome.storage.local.getKeys
            ? (await chrome.storage.local.getKeys()).filter((n) =>
                /^(study:|note:|reflection:|due:|reviewed:|mastered:|ffLocalLibraryV1$)/.test(n),
              )
            : null,
          x = await chrome.storage.local.get(k),
          L = x.ffLocalLibraryV1
            ? void 0
            : await chrome.runtime
                .sendMessage({
                  type: "getPersonalNotes",
                })
                .catch(() => {});
        if (I !== s) return;
        i = x;
        const g = !!x.ffLocalLibraryV1;
        b = !g && L?.type !== "personalNotes";
        const w = new Map();
        for (const [n, y] of Object.entries(x)) {
          const c = y;
          !c ||
            typeof c.phrase != "string" ||
            typeof c.meaningZh != "string" ||
            typeof c.savedAt != "string" ||
            typeof c.sentenceEnglish != "string" ||
            !/^[\w-]{11}$/.test(c.videoId) ||
            !Number.isFinite(c.startMs) ||
            (c.phrase &&
              c.meaningZh &&
              (n.startsWith("note:") || n === "mastered:" + M(c) || n === "study:" + M(c)) &&
              w.set(M(c), c));
        }
        if (!b && !g) for (const n of L.notes) w.set(M(n), n);
        ((l = [...w.values()].sort((n, y) => y.savedAt.localeCompare(n.savedAt))), E());
      } catch {
        o.textContent = "Could not load study records.";
      }
    }
  );
}
function formatRelativeDate(e, t = {}) {
  const o = Date.now() - Date.parse(e);
  if (!Number.isFinite(o) || o < 0) return "just now";
  const a = Math.floor(o / 1e3);
  if (a < 5) return "just now";
  if (a < 60) return `${a}s ago`;
  if (t.maxUnit === "minutes" || a < 3600) return `${Math.floor(a / 60)}m ago`;
  if (a < 86400 || t.maxUnit === "hours") return `${Math.floor(a / 3600)}h ago`;
  if (a < 604800) return `${Math.floor(a / 86400)}d ago`;
  const f = new Date(e);
  return f.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(f.getFullYear() !== new Date().getFullYear()
      ? {
          year: "numeric",
        }
      : {}),
  });
}
const SAVED_VIDEO_PREFIX = "savedVideo:";
function bindSavedVideos(e, t) {
  const o = (g) => document.getElementById(g),
    a = (g) => o(g),
    f = o("saved-search"),
    m = o("save-url"),
    r = o("save-title");
  m.oninput = () => {
    (m.removeAttribute("aria-invalid"),
      (r.hidden = !youtubeVideoId(m.value.trim())),
      (r.value = ""),
      (i.textContent = ""));
  };
  const l = o("saved-list"),
    i = o("save-status"),
    b = a("save-current"),
    d = location.hash === "#library";
  if (d) {
    o("saved-hint").hidden = false;
    const g = o("import-links");
    g.hidden = false;
    const w = g.querySelector("textarea");
    g.querySelector("button").onclick = async () => {
      const n = w.value.trim().split(/\s+/).map(parseYoutubeUrl);
      if (!n.every((y) => y !== void 0)) {
        i.textContent = "Paste a YouTube video or Shorts link.";
        return;
      }
      try {
        const y = {},
          c = await chrome.storage.local.get(n.map(({ videoId: u }) => SAVED_VIDEO_PREFIX + u));
        for (const u of n) {
          const p = SAVED_VIDEO_PREFIX + u.videoId;
          c[p] ||
            (y[p] ??= {
              ...u,
              title: u.videoId,
              savedAt: Date.now(),
            });
        }
        (await chrome.storage.local.set(y),
          (w.value = ""),
          (i.textContent = Object.keys(y).length ? "Saved to Library." : "Already in Library."),
          await x());
      } catch {
        i.textContent = "Could not save changes.";
      }
    };
  }
  let s = [],
    h = 20,
    S = 0,
    E;
  function I(g) {
    ((o("saved-card").hidden = g),
      (o("subtitle-library-card").hidden = !g),
      a("saved-view").setAttribute("aria-pressed", String(!g)),
      a("history-view").setAttribute("aria-pressed", String(g)),
      g && t());
  }
  ((o("library-views").hidden = !e),
    (a("saved-view").onclick = () => I(false)),
    (a("history-view").onclick = () => I(true)));
  function k() {
    const g = f.value.trim().toLowerCase(),
      w = s.filter((n) => (n.title + " " + n.videoId).toLowerCase().includes(g));
    if (((a("saved-view").textContent = "Saved · " + s.length), E)) {
      const n = s.some((y) => y.videoId === E?.videoId);
      ((b.hidden = false),
        (b.disabled = n),
        (b.textContent = n ? "✓ Current video saved" : "Save current video"),
        (b.title = E.title));
    }
    ((f.hidden = !s.length && !g),
      (o("saved-more").hidden = w.length <= h),
      (o("saved-summary").textContent = w.length
        ? ""
        : g
          ? "No matching videos."
          : "Save a video from the YouTube panel or paste a link above. No subtitles required."),
      l.replaceChildren(
        ...w.slice(0, h).map((n) => {
          const y = document.createElement("article");
          y.className = "subtitle-library-item";
          const c = document.createElement("a");
          ((c.href = "https://www.youtube.com/watch?v=" + n.videoId),
            (c.target = "_blank"),
            (c.rel = "noopener"),
            (c.title = n.title));
          const u = document.createElement("strong");
          u.textContent = n.title;
          const p = document.createElement("small");
          ((p.textContent =
            "Saved " + formatRelativeDate(new Date(n.savedAt).toISOString()) + " · Open on YouTube ↗"),
            c.append(u, p));
          const C = document.createElement("button");
          if (
            ((C.textContent = "Remove"),
            C.setAttribute("aria-label", "Remove " + n.title + " from Library"),
            (C.onclick = async () => {
              try {
                (await chrome.storage.local.remove(SAVED_VIDEO_PREFIX + n.videoId),
                  (i.textContent = "Removed from saved videos. "));
                const v = document.createElement("button");
                ((v.textContent = "Undo"),
                  (v.onclick = () => {
                    L(n);
                  }),
                  i.append(v));
              } catch {
                i.textContent = "Could not remove video. Try again.";
              }
            }),
            y.append(c),
            n.position &&
              Number.isFinite(n.position) &&
              n.position > 0 &&
              ((c.href += "&t=" + Math.floor(n.position) + "s"),
              d &&
                (p.textContent +=
                  " · " +
                  Math.floor(n.position / 60) +
                  ":" +
                  String(Math.floor(n.position % 60)).padStart(2, "0"))),
            d)
          ) {
            const v = document.createElement("button");
            ((v.textContent = "Rename"),
              (v.onclick = () => {
                const A = document.createElement("input");
                ((A.value = n.title),
                  (A.maxLength = 300),
                  A.setAttribute("aria-label", "Enter a video title"),
                  c.replaceWith(A),
                  A.select(),
                  (v.textContent = "Save"));
                const U = async () => {
                  const B = A.value.trim();
                  if (!B) return A.focus();
                  const $ = SAVED_VIDEO_PREFIX + n.videoId;
                  try {
                    const Y = (await chrome.storage.local.get($))[$];
                    (Y &&
                      (await chrome.storage.local.set({
                        [$]: {
                          ...Y,
                          title: B,
                          custom: true,
                        },
                      })),
                      await x());
                  } catch {
                    i.textContent = "Could not save changes.";
                  }
                };
                ((v.onclick = U),
                  (A.onkeydown = (B) => {
                    (B.key === "Enter" && !B.isComposing && U(), B.key === "Escape" && k());
                  }));
              }),
              y.append(v));
          }
          return (y.append(C), y);
        }),
      ));
  }
  async function x() {
    const g = ++S;
    try {
      const w = await chrome.storage.local.get(
        chrome.storage.local.getKeys
          ? (await chrome.storage.local.getKeys()).filter((n) => n.startsWith(SAVED_VIDEO_PREFIX))
          : null,
      );
      if (g !== S) return;
      ((s = Object.entries(w)
        .filter(
          ([n, y]) =>
            n.startsWith(SAVED_VIDEO_PREFIX) &&
            n === SAVED_VIDEO_PREFIX + y?.videoId &&
            /^[\w-]{11}$/.test(y.videoId) &&
            typeof y.title == "string" &&
            Number.isFinite(y.savedAt) &&
            Math.abs(y.savedAt) < 864e13,
        )
        .map(([, n]) => n)
        .sort((n, y) => y.savedAt - n.savedAt)),
        k());
    } catch {
      i.textContent = "Could not read saved videos. Reopen Library.";
    }
  }
  async function L(g) {
    try {
      const w = SAVED_VIDEO_PREFIX + g.videoId,
        n = (await chrome.storage.local.get(w))[w];
      (n
        ? n.title === g.videoId &&
          g.title !== g.videoId &&
          !n.custom &&
          (await chrome.storage.local.set({
            [w]: {
              ...n,
              title: g.title,
            },
          }))
        : await chrome.storage.local.set({
            [w]: {
              ...g,
              savedAt: g.savedAt || Date.now(),
            },
          }),
        (i.textContent = n ? "Already in Library." : "Saved to Library."),
        m.removeAttribute("aria-invalid"),
        (m.value = f.value = r.value = ""),
        (r.hidden = true),
        (l.scrollTop = 0),
        await x());
    } catch {
      i.textContent = "Could not save video. Check extension storage.";
    }
  }
  return (
    (o("save-form").onsubmit = (g) => {
      g.preventDefault();
      const w = parseYoutubeUrl(m.value);
      if (!w) {
        ((i.textContent = "Paste a YouTube video or Shorts link."),
          m.setAttribute("aria-invalid", "true"),
          m.select());
        return;
      }
      const { videoId: n } = w;
      L({
        ...w,
        title: r.value.trim() || (E?.videoId === n ? E.title : n),
        savedAt: 0,
      });
    }),
    (b.onclick = () => {
      E && L(E);
    }),
    (f.oninput = () => {
      ((i.textContent = ""), (h = 20), (l.scrollTop = 0), k());
    }),
    (a("saved-more").onclick = () => {
      ((h += 20), k());
    }),
    chrome.storage.onChanged.addListener((g, w) => {
      !o("library").hidden &&
        w === "local" &&
        Object.keys(g).some((n) => n.startsWith(SAVED_VIDEO_PREFIX)) &&
        x();
    }),
    async () => {
      I(false);
      const [g] = await chrome.tabs.query({
          active: true,
          currentWindow: true,
        }),
        w = youtubeVideoId(g?.url);
      ((E = w
        ? {
            videoId: w,
            title: g?.title?.replace(/ - YouTube$/, "") || w,
            savedAt: 0,
          }
        : void 0),
        (b.hidden = !E),
        await x());
    }
  );
}
// Plus uses the local helper first. Selecting Plus never turns on the AI switch.
async function bindProviderSettings(showStatus) {
  const byId = (id) => document.getElementById(id);
  const engine = byId("engine"),
    target = byId("target"),
    providers = byId("providers");
  const apply = byId("apply-provider"),
    pack = byId("pack-status"),
    prepare = byId("prepare");
  const generate = byId("generate");
  let saved;
  try {
    saved = await readTranslation();
  } catch {
    showStatus("Invalid settings. Choose a provider and apply again.");
  }
  engine.value = saved?.engine ?? "codex";
  target.value = saved?.target ?? "zh-Hans";
  let chromeTarget = target.value;
  function refresh() {
    const chromeOnly = engine.value === "chrome";
    target.disabled = !chromeOnly;
    target.value = chromeOnly ? chromeTarget : "zh-Hans";
    prepare.hidden = !chromeOnly;
    const editing = engine.value !== saved?.engine || target.value !== saved?.target;
    apply.hidden = !editing;
    byId("discard").hidden = !editing || !saved;
    generate.hidden = editing;
    byId("setup").hidden = editing || chromeOnly;
    byId("status").hidden = editing && !!saved;
    document.body.toggleAttribute("data-editing", editing);
    byId("notice").textContent = chromeOnly
      ? "Turn on English CC in YouTube. Translation runs on this device."
      : "Local translation first. Manage Codex, speech recognition and usage in the YouTube player.";
    pack.textContent = "";
  }
  target.onchange = () => {
    chromeTarget = target.value;
    refresh();
  };
  engine.onchange = refresh;
  providers.disabled = generate.disabled = false;
  byId("views").hidden = false;
  refresh();
  prepare.onclick = async () => {
    prepare.disabled = true;
    const selected = target.value;
    try {
      const translator = window.Translator;
      if (!translator) throw Error("Chrome Translator API unavailable.");
      const pair = {
        sourceLanguage: "en",
        targetLanguage: selected,
      };
      if ((await translator.availability(pair)) === "unavailable")
        throw Error("Language pair unavailable.");
      pack.textContent = "Preparing language pack. Keep this popup open…";
      (await translator.create(pair)).destroy();
      if (engine.value === "chrome" && selected === target.value)
        pack.textContent = "Language pack ready.";
    } catch (error) {
      if (engine.value === "chrome" && selected === target.value) pack.textContent = error.message;
    } finally {
      prepare.disabled = false;
    }
  };
  byId("discard").onclick = () => location.reload();
  apply.onclick = async () => {
    apply.disabled = true;
    try {
      const translation = validateTranslation({
        engine: engine.value,
        target: target.value,
        mode: engine.value === "chrome" ? "quick" : "learn",
        profile: "default",
        enhance: false,
      });
      await chrome.storage.local.set({
        translation,
      });
      location.reload();
    } catch (error) {
      pack.textContent = error.message;
      apply.disabled = false;
    }
  };
  if (saved?.engine === "chrome") {
    for (const id of ["refresh-health", "enqueue-current", "enqueue-url-form", "queue-card"])
      byId(id).hidden = true;
    generate.textContent = "Start live translation";
    return false;
  }
  return true;
}
// Missing optional speech, download or Codex components never block local subtitle display.
function bindDiagnostics({ doc, runtime, setStatus }) {
  const row = (id, label, ready) => {
    const item = doc.getElementById(id);
    item.textContent = (ready ? "✓ " : "— ") + label;
    item.dataset.state = ready ? "ok" : "missing";
  };
  return {
    async refresh() {
      try {
        const result = await runtime.sendMessage({
          type: "healthCheck",
        });
        if (!result?.ok || result.type !== "health" || !result.health?.checks) throw Error();
        const checks = result.health.checks;
        row("native-host", "FluentFrame Plus", true);
        row("local-text", "Local translation / 本机翻译", checks.localText);
        row("local-speech", "Speech recognition / 听译", checks.localSpeech);
        row("yt-dlp", "yt-dlp", checks.ytDlp);
        row("agent", "Codex CLI", checks.codex);
        setStatus(
          checks.localText
            ? "Local translation files detected."
            : "Local translation files missing. Open Setup & diagnostics.",
        );
      } catch {
        row("native-host", "FluentFrame Plus", false);
        for (const id of ["local-text", "local-speech", "yt-dlp", "agent"])
          doc.getElementById(id).textContent = "";
        setStatus("Local helper unavailable. Open Setup & diagnostics.");
      }
    },
  };
}
function watchUrl(e) {
  return `https://www.youtube.com/watch?v=${e.videoId}`;
}
function oe(e) {
  const t = Date.parse(e.sortAt);
  return Number.isFinite(t) ? t : 0;
}
function Ie(e) {
  return [...e].sort((t, o) => oe(o) - oe(t));
}
function re(e, t) {
  return `${e} ${t}${e === 1 ? "" : "s"}`;
}
function Se(e) {
  return `${e.lastWatchedAt ? `watched ${formatRelativeDate(e.lastWatchedAt)}` : `generated ${formatRelativeDate(e.generatedAt)}`} · ${re(e.subtitleCount, "subtitle")} · ${re(e.phraseCount, "phrase")}`;
}
function ke(e) {
  return e.title?.trim() || e.videoId;
}
function createSubtitleLibrary(e) {
  let t = 0;
  async function o(d = {}) {
    const s = ++t;
    try {
      const h = await e.runtime.sendMessage({
        type: "listCachedVideos",
      });
      if (s !== t) return;
      if (h?.ok && h.type === "cachedVideos") {
        i(h.videos);
        return;
      }
      s === t &&
        !d.preserveStatusOnFailure &&
        e.setStatus(h && !h.ok ? h.message : "Subtitle library refresh failed.");
    } catch (h) {
      s === t &&
        !d.preserveStatusOnFailure &&
        e.setStatus(h instanceof Error ? h.message : "Subtitle library refresh failed.");
    }
  }
  const a = e.doc.querySelector("#library-search"),
    f = e.doc.getElementById("library-more"),
    m = 24;
  let r = m,
    l = [];
  (a?.addEventListener("input", () => {
    r = m;
    const d = e.doc.getElementById("subtitle-library-list");
    (d && (d.scrollTop = 0), b());
  }),
    f?.addEventListener("click", () => {
      ((r += m), b());
    }));
  function i(d) {
    ((l = Ie(d)), b());
  }
  function b() {
    const d = a?.value.trim().toLowerCase(),
      s = d ? l.filter((E) => [E.title, E.videoId].some((I) => I?.toLowerCase().includes(d))) : l;
    f && (f.hidden = s.length <= r);
    const h = e.doc.getElementById("subtitle-library-summary"),
      S = e.doc.getElementById("subtitle-library-list");
    !h ||
      !S ||
      ((h.textContent =
        s.length === 0
          ? d
            ? "No matching videos. Try a shorter search."
            : "No subtitle results yet"
          : `${s.length} ${s.length === 1 ? "video" : "videos"} with subtitles`),
      S.replaceChildren(
        ...s.slice(0, f ? r : s.length).map((E) => {
          const I = e.doc.createElement("article"),
            k = e.doc.createElement("div"),
            x = e.doc.createElement("div"),
            L = e.doc.createElement("div"),
            g = e.doc.createElement("button");
          return (
            (I.className = "subtitle-library-item"),
            (k.className = "subtitle-library-text"),
            (x.className = "subtitle-library-title"),
            (x.textContent = ke(E)),
            (x.title = x.textContent),
            (L.className = "subtitle-library-detail"),
            (L.textContent = Se(E)),
            (g.type = "button"),
            (g.textContent = "Open"),
            g.addEventListener("click", () => {
              e.openTab(watchUrl(E));
            }),
            k.append(x, L),
            I.append(k, g),
            I
          );
        }),
      ));
  }
  return {
    refresh: o,
    render: i,
  };
}
function Ae(e) {
  return {
    queued: e.jobs.filter((t) => t.status === "queued").length,
    running: e.jobs.filter((t) => t.status === "running").length,
    done: e.jobs.filter((t) => t.status === "done" || t.status === "skipped").length,
    failed: e.jobs.filter((t) => t.status === "failed").length,
  };
}
function le(e) {
  return e.title || e.videoId;
}
function G(e) {
  if (e.status === "failed" && e.error) return e.error;
  if (e.status === "running") {
    const t = e.completedBatches ?? 0;
    return e.totalBatches && e.totalBatches > 0
      ? `Generating ${t}/${e.totalBatches} - updated ${formatRelativeDate(e.updatedAt, {
          maxUnit: "minutes",
        })}`
      : `Preparing captions - updated ${formatRelativeDate(e.updatedAt, {
          maxUnit: "minutes",
        })}`;
  }
  return e.url || `https://www.youtube.com/watch?v=${e.videoId}`;
}
function j(e) {
  return e.status === "done" || e.status === "skipped";
}
function Be(e) {
  const t = le(e),
    o = e.completedBatches ?? 0;
  return e.totalBatches && e.totalBatches > 0
    ? `Generating: ${t} - ${o}/${e.totalBatches} - ${formatRelativeDate(e.updatedAt, {
        maxUnit: "minutes",
      })}`
    : `Generating: ${t} - preparing captions - ${formatRelativeDate(e.updatedAt, {
        maxUnit: "minutes",
      })}`;
}
function ie(e) {
  const t = Date.parse(e.createdAt);
  if (Number.isFinite(t)) return t;
  const o = Date.parse(e.updatedAt);
  return Number.isFinite(o) ? o : 0;
}
function qe(e) {
  return [...e].sort((t, o) => ie(o) - ie(t));
}
function createJobQueue(e) {
  let t = 0;
  async function o(d = {}) {
    const s = ++t;
    try {
      const h = await e.runtime.sendMessage({
        type: "getQueue",
      });
      if (s !== t) return;
      if (h?.ok && h.type === "queue") {
        if (r && JSON.stringify(r) === JSON.stringify(h.queue)) return;
        i(h.queue);
        return;
      }
      s === t &&
        !d.preserveStatusOnFailure &&
        e.setStatus(h && !h.ok ? h.message : "Queue refresh failed.");
    } catch (h) {
      s === t &&
        !d.preserveStatusOnFailure &&
        e.setStatus(h instanceof Error ? h.message : "Queue refresh failed.");
    }
  }
  async function a(d) {
    t++;
    let s;
    try {
      s = await e.runtime.sendMessage(d);
    } catch (S) {
      e.setStatus(S instanceof Error ? S.message : "Queue request failed.");
      return;
    }
    if (!s?.ok) {
      e.setStatus(s?.message ?? "Queue request failed.");
      return;
    }
    let h = false;
    (s.type === "queueJob" && (e.setStatus(s.message), (h = true)),
      await o({
        preserveStatusOnFailure: h,
      }));
  }
  const f = e.doc.querySelector("#queue-filter"),
    m = e.doc.getElementById("queue-more");
  let r,
    l = 8;
  (f?.addEventListener("change", () => {
    l = 8;
    const d = e.doc.getElementById("queue-list");
    (d && (d.scrollTop = 0), r && i(r));
  }),
    m?.addEventListener("click", () => {
      ((l += 8), r && i(r));
    }));
  function i(d) {
    r = d;
    const s = qe(d.jobs).filter((n) => {
      switch (f?.value) {
        case "active":
          return n.status === "running" || n.status === "queued";
        case "failed":
          return n.status === "failed";
        case "ready":
          return j(n);
        default:
          return true;
      }
    });
    m && (m.hidden = s.length <= l);
    const h = e.doc.getElementById("queue-summary"),
      S = e.doc.getElementById("queue-running"),
      E = e.doc.getElementById("queue-list");
    if (!h || !S || !E) return;
    const I = Ae(d);
    h.textContent = `Queued ${I.queued} · Running ${I.running} · Ready ${I.done} · Failed ${I.failed}`;
    const k = d.jobs.find((n) => n.status === "running");
    ((S.textContent = k ? Be(k) : "No active generation"),
      f &&
        (s.length
          ? (!k || !s.includes(k)) && (S.textContent = "")
          : (S.textContent = d.jobs.length
              ? "No jobs match this filter."
              : "Add a video to get started.")));
    const x = e.doc.activeElement,
      L = x?.closest("[data-job]"),
      g = L ? Array.from(L.querySelectorAll("button")).indexOf(x) : -1,
      w = E.scrollTop;
    if (
      (E.replaceChildren(
        ...s.slice(0, l).map((n) => {
          const y = e.doc.createElement("article"),
            c = e.doc.createElement("div"),
            u = e.doc.createElement("div"),
            p = e.doc.createElement("div"),
            C = e.doc.createElement("div");
          if (
            ((y.className = "queue-job"),
            (y.dataset.job = n.id),
            (y.dataset.status = n.status),
            (c.className = "queue-job-text"),
            (u.className = "queue-job-title"),
            (u.textContent = le(n)),
            (u.title = u.textContent),
            (p.className = "queue-job-detail"),
            j(n)
              ? ((p.textContent = `Ready · ${formatRelativeDate(n.updatedAt)}`), (p.title = G(n)))
              : n.status === "queued"
                ? (p.textContent = `Queued · ${formatRelativeDate(n.createdAt)}`)
                : (p.textContent =
                    n.error === "Stopped by you"
                      ? n.error
                      : n.status === "failed"
                        ? "Failed · " + (n.error || "Try again")
                        : G(n)),
            c.append(u, p),
            (C.className = "queue-job-actions"),
            n.status === "failed")
          ) {
            const v = e.doc.createElement("button");
            ((v.type = "button"),
              (v.textContent = "Retry"),
              v.addEventListener("click", () => {
                a({
                  type: "retryQueueJob",
                  jobId: n.id,
                });
              }),
              C.append(v));
          }
          if (j(n)) {
            const v = e.doc.createElement("button");
            ((v.type = "button"),
              (v.textContent = "Open"),
              (v.title = G(n)),
              v.addEventListener("click", () => {
                e.openTab(G(n));
              }),
              C.append(v));
          }
          if (n.status === "running" && n.claimId) {
            const v = e.doc.createElement("button");
            ((v.textContent = n.cancelRequested ? "Stopping…" : "Stop"),
              (v.disabled = !!n.cancelRequested),
              (v.title = "Stop after this batch"),
              (v.onclick = () => {
                a({
                  type: "cancelQueueJob",
                  jobId: n.id,
                  claimId: n.claimId,
                });
              }),
              C.append(v));
          }
          if (n.status !== "running") {
            const v = e.doc.createElement("button");
            ((v.type = "button"),
              (v.textContent = "Remove"),
              v.addEventListener("click", () => {
                a({
                  type: "removeQueueJob",
                  jobId: n.id,
                });
              }),
              C.append(v));
          }
          return (y.append(c, C), y);
        }),
      ),
      L && x)
    ) {
      const n = Array.from(E.children).find((u) => u.dataset.job === L.dataset.job),
        y = Array.from(n?.querySelectorAll("button") ?? []);
      ((y[g] ?? y[0] ?? f)?.focus({
        preventScroll: true,
      }),
        (E.scrollTop = w));
    }
  }
  function b() {
    const d = e.doc.getElementById("enqueue-url-form"),
      s = e.doc.getElementById("enqueue-url");
    !(d instanceof HTMLFormElement) ||
      !(s instanceof HTMLInputElement) ||
      d.addEventListener("submit", (h) => {
        h.preventDefault();
        const S = s.value,
          E = youtubeVideoId(S);
        if (!E) {
          e.setStatus("Paste a valid YouTube video URL.");
          return;
        }
        (a({
          type: "enqueueVideo",
          videoId: E,
          url: "https://www.youtube.com/watch?v=" + E,
        }),
          (s.value = ""));
      });
  }
  return {
    bindUrlForm: b,
    refresh: o,
    sendAction: a,
    render: i,
  };
}
function tabMessageError(e) {
  const t = e instanceof Error ? e.message : "";
  return /Receiving end does not exist|Could not establish connection|Extension context invalidated/i.test(
    t,
  )
    ? "Refresh the YouTube tab, then try again."
    : "Could not reach the YouTube page.";
}
function tabResponseError(e) {
  if (!e || typeof e != "object" || e.ok !== false) return;
  const t = e.message;
  return typeof t == "string" && t.trim() ? t : "Could not complete the page command.";
}
function createPageActions(e) {
  async function t() {
    const [a] = await e.tabs.query({
      active: true,
      currentWindow: true,
    });
    return a;
  }
  async function o(a, f, m) {
    try {
      const r = await t();
      if (!r?.id) {
        e.setStatus("No active tab.");
        return;
      }
      if (a && a.type === "popupGenerate" && r.url && !youtubeVideoId(r.url)) {
        e.setStatus("Open a YouTube video first.");
        return;
      }
      e.setStatus(f);
      const l = await e.tabs.sendMessage(r.id, a),
        i = tabResponseError(l);
      if (i) {
        e.setStatus(i);
        return;
      }
      typeof l?.active == "boolean"
        ? (e.onLiveState?.(l.active),
          e.setStatus(
            l.active ? "Check the YouTube panel for translation status." : "Live translation stopped.",
          ))
        : e.setStatus(m);
    } catch (r) {
      e.setStatus(tabMessageError(r));
    }
  }
  return {
    async videoTitle() {
      const a = await t();
      return youtubeVideoId(a?.url) ? a?.title?.replace(/ - YouTube$/, "") : void 0;
    },
    async readLiveState() {
      try {
        const a = await t();
        if (!a?.id || !youtubeVideoId(a.url)) return;
        const f = await e.tabs.sendMessage(a.id, {
          type: "popupLiveState",
        });
        typeof f?.active == "boolean" && e.onLiveState?.(f.active);
      } catch {}
    },
    generate() {
      return o(
        {
          type: "popupGenerate",
        },
        "Starting generation on this YouTube tab...",
        "Generation started on the YouTube page.",
      );
    },
    togglePane() {
      return o(
        {
          type: "popupTogglePanel",
        },
        "Toggling page pane...",
        "Page pane toggled.",
      );
    },
    resetPane() {
      return o(
        {
          type: "popupResetUi",
        },
        "Resetting page pane...",
        "Page pane layout reset.",
      );
    },
    async enqueueCurrent(a) {
      try {
        const f = await t(),
          m = f?.url,
          r = youtubeVideoId(m);
        if (!r || !m) {
          e.setStatus("Open a YouTube video first.");
          return;
        }
        await a({
          videoId: r,
          url: m,
          ...(f.title
            ? {
                title: f.title,
              }
            : {}),
        });
      } catch {
        e.setStatus("Could not add current video to queue.");
      }
    },
  };
}
const POLL_INTERVAL_MS = 5e3;
function setPopupStatus(e) {
  const t = document.getElementById("status");
  t && (t.textContent = e);
}
function statusForView(e) {
  return (t) => {
    document.getElementById(e)?.hidden || setPopupStatus(t);
  };
}
const queuePanel = createJobQueue({
    doc: document,
    runtime: chrome.runtime,
    openTab: async (e) => {
      await chrome.tabs.create({
        url: e,
      });
    },
    setStatus: statusForView("queue"),
  }),
  subtitleLibrary = createSubtitleLibrary({
    doc: document,
    runtime: chrome.runtime,
    openTab: async (e) => {
      await chrome.tabs.create({
        url: e,
      });
    },
    setStatus: statusForView("library"),
  }),
  pageActions = createPageActions({
    tabs: chrome.tabs,
    onLiveState(e) {
      document.getElementById("generate").textContent = e
        ? "Stop live translation"
        : "Start live translation";
    },
    setStatus: setPopupStatus,
  }),
  diagnostics = bindDiagnostics({
    doc: document,
    runtime: chrome.runtime,
    setStatus: statusForView("translate"),
  });
document.getElementById("generate")?.addEventListener("click", async () => {
  if (document.getElementById("generate").dataset.repair) {
    const e = document.querySelector("#setup");
    ((e.open = true), document.getElementById("refresh-health").focus());
    return;
  }
  await pageActions.generate();
});
document.getElementById("toggle-page-pane")?.addEventListener("click", async () => {
  await pageActions.togglePane();
});
document.getElementById("reset-page-pane")?.addEventListener("click", async () => {
  await pageActions.resetPane();
});
document.getElementById("enqueue-current")?.addEventListener("click", async () => {
  await pageActions.enqueueCurrent((e) =>
    queuePanel.sendAction({
      type: "enqueueVideo",
      ...e,
    }),
  );
});
queuePanel.bindUrlForm();
document.getElementById("refresh-health")?.addEventListener("click", () => {
  diagnostics.refresh();
});
bindProviderSettings(setPopupStatus)
  .then((e) => {
    const t = document.body.hasAttribute("data-layered"),
      o = e || t,
      a = bindSavedVideos(o, () => {
        subtitleLibrary.refresh();
      });
    (o && !location.hash && diagnostics.refresh(),
      pageActions
        .videoTitle()
        .then((r) => {
          if (!r) return;
          const l = document.getElementById("video-context");
          ((l.textContent = r), (l.title = l.textContent), (l.hidden = false));
        })
        .catch(() => {}),
      e ||
        (pageActions.readLiveState(),
        (document.querySelector('[aria-controls="queue"]').hidden = true)));
    const f = Array.from(document.querySelectorAll("#views button"));
    let m;
    for (const r of f)
      r.addEventListener("click", () => {
        const l = r.getAttribute("aria-controls");
        if (r.getAttribute("aria-pressed") !== "true") {
          (setPopupStatus(""),
            (document.getElementById("status").hidden =
              l === "translate" && document.body.hasAttribute("data-editing")),
            (document.getElementById("setup").open = false),
            (document.querySelector("footer").hidden = l !== "translate"),
            (document.getElementById("setup").hidden =
              !o || l !== "translate" || document.body.hasAttribute("data-editing")));
          for (const i of f)
            (i.setAttribute("aria-pressed", String(i === r)),
              (document.getElementById(i.getAttribute("aria-controls")).hidden = i !== r));
          (window.clearInterval(m),
            l === "queue" &&
              (queuePanel.refresh(),
              (m = window.setInterval(() => {
                document.hidden ||
                  queuePanel.refresh({
                    preserveStatusOnFailure: true,
                  });
              }, POLL_INTERVAL_MS))),
            l === "library" && a());
        }
      });
    if (location.hash === "#library") {
      (document.querySelector('[aria-controls="library"]').click(),
        document.body.classList.add("collection"),
        bindLibraryTransfer(),
        bindPlaylistImport());
      const r = bindStudyRecords(),
        l = (i) => document.getElementById(i);
      ((l("library-views").hidden = false),
        (l("study-view").hidden = false),
        (l("jobs-view").hidden = !e),
        (l("history-view").hidden = !o));
      for (const i of ["saved-view", "history-view", "study-view", "jobs-view"])
        l(i).addEventListener("click", () => {
          for (const b of Array.from(document.querySelectorAll("#library-views button")))
            b.setAttribute("aria-pressed", String(b.id === i));
          ((l("study-card").hidden = i !== "study-view"),
            (l("saved-card").hidden = i !== "saved-view"),
            (l("subtitle-library-card").hidden = i !== "history-view"),
            (l("queue").hidden = i !== "jobs-view"),
            window.clearInterval(m),
            i === "study-view" && r(),
            setPopupStatus(""),
            i === "jobs-view" &&
              (l("library").after(l("queue")),
              (l("enqueue-current").hidden = true),
              queuePanel.refresh(),
              (m = window.setInterval(() => {
                document.hidden ||
                  queuePanel.refresh({
                    preserveStatusOnFailure: true,
                  });
              }, POLL_INTERVAL_MS))));
        });
      ((document.getElementById("open-collection").hidden = true),
        (document.getElementById("views").hidden = true),
        (document.querySelector("header span").textContent = "Video library"),
        (document.title =
          document.documentElement.lang === "zh-CN"
            ? "视频库 · FluentFrame Plus"
            : "Library · FluentFrame Plus"));
    }
  })
  .catch(() => setPopupStatus("Cannot read translation settings."));
if (chrome.runtime.getManifest?.().key) {
  const e = document.createElement("a");
  ((e.href = chrome.runtime.getURL("welcome.html")),
    (e.target = "_blank"),
    (e.textContent =
      "FluentFrame Plus " + chrome.runtime.getManifest().version_name + " · Setup / 安装说明 ↗"),
    (e.style.cssText = "display:block;text-align:center;color:#86e6ca;font-size:12px;padding:6px"),
    document.body.append(e),
    document.getElementById("setup-guide")?.replaceChildren(e.cloneNode(true)));
}

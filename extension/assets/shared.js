// FluentFrame Plus for Windows · derived from FluentFrame (MIT, OctopusGarage).
function isObject(t) {
  return !!t && typeof t == "object";
}
function requireVideoId(t) {
  if (typeof t != "string" || !/^[A-Za-z0-9_-]{11}$/.test(t))
    throw new Error("Invalid YouTube video ID");
  return t;
}
function requireLanguage(t) {
  if (typeof t != "string" || !/^[a-z]{2,3}(-[A-Za-z0-9]+)?$/.test(t))
    throw new Error("Invalid caption language");
  return t;
}
function requireNonemptyString(t, n) {
  if (typeof t != "string" || t.trim().length === 0) throw new Error(n);
  return t;
}
const NATIVE_HOST = "org.fluentframeplus.helper";
// The Windows helper accepts one fixed profile. Chrome translation stays in the tab.
function validateTranslation(settings) {
  const { engine, target, mode, profile, enhance } = settings ?? {};
  const plus = engine === "codex" && mode === "learn" && target === "zh-Hans";
  const local =
    engine === "chrome" &&
    mode === "quick" &&
    ["zh-Hans", "zh-Hant", "ja", "ko", "fr", "es", "de", "pt"].includes(target);
  if ((!plus && !local) || enhance !== false || profile !== "default")
    throw Error("Invalid translation settings");
  return {
    engine,
    target,
    mode,
    profile,
    enhance: false,
  };
}
const SYNC_PREFIX = "ffLibraryV1.",
  VIDEO_ID = /^[\w-]{11}$/,
  isTimestamp = (t) => typeof t == "number" && Number.isFinite(t) && t >= 0 && t < 864e13;
function sanitizeLibrary(t) {
  const n = {};
  for (const [i, r] of Object.entries(t)) {
    const e = r;
    if (
      i.startsWith("savedVideo:") &&
      e &&
      typeof e.videoId == "string" &&
      VIDEO_ID.test(e.videoId) &&
      i === "savedVideo:" + e.videoId &&
      typeof e.title == "string" &&
      e.title.trim() &&
      isTimestamp(e.savedAt)
    ) {
      n[i] = {
        videoId: e.videoId,
        title: e.title.slice(0, 300),
        savedAt: e.savedAt,
        ...(e.custom === true
          ? {
              custom: true,
            }
          : {}),
        ...(isTimestamp(e.position)
          ? {
              position: e.position,
            }
          : {}),
      };
      continue;
    }
    if (
      (!i.startsWith("study:") && !i.startsWith("mastered:")) ||
      !e ||
      typeof e.videoId != "string" ||
      !VIDEO_ID.test(e.videoId) ||
      typeof e.phrase != "string" ||
      typeof e.meaningZh != "string" ||
      typeof e.sentenceEnglish != "string" ||
      !isTimestamp(e.startMs) ||
      typeof e.savedAt != "string" ||
      !Number.isFinite(Date.parse(e.savedAt))
    )
      continue;
    const c = e.videoId + ":" + JSON.stringify([e.phrase.trim().toLowerCase(), e.meaningZh.trim()]);
    if (!(!i.endsWith(":" + c) || i.split(":", 1)[0] + ":" + c !== i)) {
      n[i] = {
        videoId: e.videoId,
        phrase: e.phrase,
        meaningZh: e.meaningZh,
        sentenceEnglish: e.sentenceEnglish,
        savedAt: e.savedAt,
        startMs: e.startMs,
      };
      for (const f of ["reflection", "due", "reviewed"]) {
        const d = f + ":" + c,
          a = t[d];
        (f === "reflection" ? typeof a == "string" && a.length <= 4e3 : isTimestamp(a)) && (n[d] = a);
      }
    }
  }
  return n;
}
function missingLibraryEntries(t, n) {
  return Object.fromEntries(
    Object.entries(sanitizeLibrary(t)).filter(([i]) => {
      if (Object.hasOwn(n, i)) return false;
      if (i.startsWith("savedVideo:")) return true;
      const r = i.slice(i.indexOf(":") + 1);
      return !Object.hasOwn(n, "study:" + r) && !Object.hasOwn(n, "mastered:" + r);
    }),
  );
}
function encodeSyncData(t) {
  const n = new TextEncoder().encode(JSON.stringify(sanitizeLibrary(t)));
  if (n.length > 69e3) throw Error("capacity");
  const i = crypto.randomUUID(),
    r = {};
  for (let e = 0; e < n.length; e += 5400)
    r[SYNC_PREFIX + e / 5400] = {
      revision: i,
      body: btoa(String.fromCharCode(...n.slice(e, e + 5400))),
    };
  return (
    (r[SYNC_PREFIX + "index"] = {
      revision: i,
      count: Object.keys(r).length,
    }),
    r
  );
}
function decodeSyncData(t) {
  const n = t[SYNC_PREFIX + "index"];
  if (
    !n ||
    typeof n.revision != "string" ||
    typeof n.count != "number" ||
    !Number.isInteger(n.count) ||
    n.count < 1 ||
    n.count > 13
  )
    throw Error("incomplete");
  let i = "";
  for (let r = 0; r < n.count; r++) {
    const e = t[SYNC_PREFIX + r];
    if (!e || e.revision !== n.revision || typeof e.body != "string") throw Error("incomplete");
    i += atob(e.body);
  }
  return sanitizeLibrary(
    JSON.parse(new TextDecoder().decode(Uint8Array.from(i, (r) => r.charCodeAt(0)))),
  );
}
function bindLibraryTransfer() {
  const t = document.getElementById("library-transfer");
  t.hidden = false;
  const n = document.getElementById("transfer-state");
  let i;
  function r(o, s = false) {
    i = o;
    const u = document.getElementById("device-status");
    if (!u) return;
    const l = document.documentElement.lang.startsWith("zh"),
      y = document.querySelector("#device-snapshots"),
      S = document.querySelector("#device-conflict");
    ((S.hidden = !o?.conflicts),
      (S.onclick = async () => {
        window.confirm(
          l
            ? "将浏览器冲突记录存为本地副本，并采用本机版本？"
            : "Keep a separate browser copy of conflicting records and use the device versions?",
        ) &&
          r(
            await chrome.runtime.sendMessage({
              type: "syncLibrary",
              resolveConflicts: true,
            }),
          );
      }));
    const I = s ? o?.backup : y.value,
      L = (g) => {
        const k = /^manual-(\d+)-/.exec(g),
          j = k
            ? (l ? "手动备份" : "Manual") +
              " · " +
              new Date(Number(k[1])).toLocaleString(l ? "zh-CN" : "en-GB")
            : (l ? "每日备份" : "Daily") + " · " + g.slice(6, 16),
          C = new Option(j, g);
        return ((C.title = g), C);
      };
    (y.replaceChildren(...(o?.backups ?? []).map(L)),
      I && o?.backups?.includes(I) && (y.value = I),
      (y.disabled = !y.value),
      (u.title = o?.backup ? String(o.backup) : ""),
      (u.textContent =
        !o || o.offline
          ? l
            ? "浏览器本地保存中 · 本机助手未连接，稍后重试"
            : "Browser only · Local helper unavailable. Retry later."
          : o.conflicts
            ? l
              ? "存在未同步的修改，已保留两端数据"
              : "Conflicts pending · Both copies kept"
            : l
              ? `本机已同步 · ${o.records} 条记录，${o.assets} 份资料`
              : `Synced · ${o.records} records, ${o.assets} materials`));
  }
  document.getElementById("device-status") &&
    chrome.runtime?.id &&
    ((document.getElementById("device-library").hidden = false),
    U(),
    new MutationObserver(() => r(i)).observe(document.documentElement, {
      attributeFilter: ["lang"],
    }),
    chrome.runtime
      .sendMessage({
        type: "syncLibrary",
      })
      .then(r, () => r()),
    chrome.storage.onChanged.addListener((o, s) => {
      s === "local" && o.ffLibraryStatus && r(o.ffLibraryStatus.newValue);
    }));
  const e = t.querySelector("input"),
    c = Array.from(
      document.querySelectorAll("#library-transfer button,#device-sync,#device-backup,#device-restore"),
    ),
    f = t.querySelector("#confirm-transfer"),
    d = t.querySelector("#cancel-transfer");
  let a;
  function h() {
    ((d.hidden = f.hidden = true), (a = void 0), (n.textContent = ""));
  }
  async function m(o) {
    (h(), c.forEach((s) => (s.disabled = true)), (n.textContent = ""));
    try {
      await o();
    } catch (s) {
      n.textContent =
        s instanceof Error && s.message === "capacity"
          ? "Too large for Chrome Sync. Use a file."
          : "Transfer failed. Check the backup or Chrome Sync.";
    } finally {
      c.forEach((s) => (s.disabled = false));
    }
  }
  function p(o, s) {
    ((n.textContent = o), (a = s), (d.hidden = f.hidden = false));
  }
  async function b(o) {
    const s = missingLibraryEntries(o, await chrome.storage.local.get(null)),
      u = Object.keys(s).filter(
        (l) =>
          l.startsWith("savedVideo:") ||
          l.startsWith("study:") ||
          (l.startsWith("mastered:") && !s["study:" + l.slice(9)]),
      ).length;
    if (!u) {
      n.textContent = "Nothing new to import.";
      return;
    }
    p("New library items · " + u, async () => {
      (await chrome.storage.local.set(missingLibraryEntries(o, await chrome.storage.local.get(null))),
        (n.textContent = "Import complete."));
    });
  }
  e.onchange = () => {
    m(async () => {
      const o = e.files?.[0];
      if (!o) return;
      if (((e.value = ""), o.size > 12 * 1024 * 1024)) throw Error("size");
      const s = JSON.parse(await o.text());
      if (s.version !== 1 || typeof s.records != "object") throw Error("format");
      await b(s.records);
    });
  };
  for (const o of c)
    o.onclick = () => {
      switch (o.id) {
        case "device-restore": {
          const s = document.querySelector("#device-snapshots").value;
          s &&
            $() &&
            m(async () =>
              r(
                await chrome.runtime.sendMessage({
                  type: "syncLibrary",
                  restore: s,
                }),
              ),
            );
          break;
        }
        case "device-sync":
        case "device-backup":
          m(async () => {
            const s = await chrome.runtime.sendMessage({
              type: "syncLibrary",
              backup: o.id === "device-backup",
            });
            r(s, o.id === "device-backup");
          });
          break;
        case "confirm-transfer":
          a && m(a);
          break;
        case "cancel-transfer":
          h();
          break;
        case "file-read":
          (h(), e.click());
          break;
        case "file-write":
          m(async () => {
            const s = sanitizeLibrary(await chrome.storage.local.get(null)),
              u = document.createElement("a");
            ((u.download = "FluentFramePlus-library.json"),
              (u.href = URL.createObjectURL(
                new Blob(
                  [
                    JSON.stringify({
                      version: 1,
                      records: s,
                    }),
                  ],
                  {
                    type: "application/json",
                  },
                ),
              )),
              u.click(),
              setTimeout(() => URL.revokeObjectURL(u.href), 1e3));
          });
          break;
        case "sync-write":
          p("Replace the Chrome Sync backup with this device’s library?", async () => {
            const s = sanitizeLibrary(await chrome.storage.local.get(null));
            if (!Object.keys(s).length) {
              n.textContent = "Nothing to back up.";
              return;
            }
            const u = encodeSyncData(s),
              l = Object.keys(await chrome.storage.sync.get(null)).filter(
                (y) => y.startsWith(SYNC_PREFIX) && !Object.hasOwn(u, y),
              );
            (await chrome.storage.sync.set(u),
              l.length && (await chrome.storage.sync.remove(l)),
              (n.textContent = "Saved to Chrome Sync storage."));
          });
          break;
        case "sync-read":
          m(async () => b(decodeSyncData(await chrome.storage.sync.get(null))));
          break;
        case "sync-clear":
          p("Delete the Chrome Sync backup? Local data will stay.", async () => {
            const s = Object.keys(await chrome.storage.sync.get(null)).filter((u) =>
              u.startsWith(SYNC_PREFIX),
            );
            (s.length && (await chrome.storage.sync.remove(s)), (n.textContent = "Backup removed."));
          });
          break;
      }
    };
}
function $() {
  return window.confirm(
    document.documentElement.lang.startsWith("zh")
      ? "先备份本机资料，再补回缺失的记录和资料。现有内容不会被替换。继续吗？"
      : "Back up this computer, then restore missing records and materials? Current items will be kept.",
  );
}
function U() {
  const t = document.querySelector("#device-search"),
    n = t.querySelector("input"),
    i = document.getElementById("device-results"),
    r = document.querySelector("#device-more");
  let e = "",
    c = 0,
    f = 0;
  async function d() {
    const a = ++f;
    r.hidden = true;
    try {
      const h = await chrome.runtime.sendNativeMessage(NATIVE_HOST, {
        type: "libraryV1",
        query: e,
        after: c,
      });
      if (a !== f) return;
      if (!h?.ok || !Array.isArray(h.cards)) throw Error();
      for (const m of h.cards) {
        const p = document.createElement("li");
        p.textContent = m.phrase + " · " + m.meaning;
        const b = m.path.split("/").at(-4);
        if (/^[\w-]{11}$/.test(b)) {
          const o = document.createElement("a");
          ((o.textContent = " ↗ " + b),
            (o.href = "https://www.youtube.com/watch?v=" + b),
            (o.target = "_blank"),
            (o.rel = "noopener"),
            p.append(o));
        }
        (i.append(p), (c = m.id));
      }
      ((r.hidden = h.cards.length < 50),
        i.childElementCount ||
          (i.textContent = document.documentElement.lang.startsWith("zh")
            ? "没有匹配的短语"
            : "No matching phrases"));
    } catch {
      a === f &&
        (i.textContent = document.documentElement.lang.startsWith("zh")
          ? "本机搜索不可用"
          : "Device search unavailable");
    }
  }
  ((t.onsubmit = (a) => {
    (a.preventDefault(), (e = n.value.trim()), (c = 0), i.replaceChildren(), d());
  }),
    (r.onclick = () => {
      d();
    }));
}
var DEFAULT_TRANSLATION = {
  engine: "codex",
  mode: "learn",
  target: "zh-Hans",
  profile: "default",
  enhance: false,
};
async function readTranslation() {
  const { translation: t } = await chrome.storage.local.get("translation");
  return t == null ? DEFAULT_TRANSLATION : validateTranslation(t);
}
function tryVideoId(t) {
  if (t)
    try {
      return requireVideoId(t);
    } catch {
      return;
    }
}
function parsePosition(t) {
  const n = t?.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/i);
  if (!n) return;
  const i = Number(n[1] ?? 0) * 3600 + Number(n[2] ?? 0) * 60 + Number(n[3] ?? 0);
  return Number.isSafeInteger(i) && i > 0 ? i : void 0;
}
function parseYoutubeUrl(t) {
  const n = t?.trim();
  if (n)
    try {
      const i = /^(?:(?:www\.|m\.)?youtube\.com|(?:www\.)?youtu\.be)\//i.test(n),
        r = new URL(i ? "https://" + n : n);
      if (!["http:", "https:"].includes(r.protocol) || r.username || r.password) return;
      const e = r.hostname.replace(/^www\./, ""),
        [c, f] = r.pathname.split("/").filter(Boolean);
      let d;
      if (
        (e === "youtube.com" || e === "m.youtube.com"
          ? (d = tryVideoId(c === "shorts" ? f : r.searchParams.get("v")))
          : e === "youtu.be" && (d = tryVideoId(c)),
        !d)
      )
        return;
      const a = parsePosition(r.searchParams.get("t") ?? r.searchParams.get("start"));
      return a
        ? {
            videoId: d,
            position: a,
          }
        : {
            videoId: d,
          };
    } catch {
      return;
    }
}
function youtubeVideoId(t) {
  return parseYoutubeUrl(t)?.videoId;
}
export {
  NATIVE_HOST,
  requireNonemptyString,
  requireLanguage,
  sanitizeLibrary,
  parseYoutubeUrl,
  youtubeVideoId,
  validateTranslation,
  bindLibraryTransfer,
  isObject,
  requireVideoId,
  readTranslation,
};

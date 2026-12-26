// FluentFrame Plus for Windows · derived from FluentFrame (MIT, OctopusGarage).
// English transcript reader for the current watch page. Reads only the rendered
// row timestamps and text. Never change a CC track or seek the video.
function ffCueTime(input) {
  const v = String(input || "")
    .trim()
    .replace(/[\u200e\u200f]/g, "");
  if (!/^(?:\d{1,2}:)?\d{1,3}:[0-5]\d(?:[.,]\d{1,3})?$/.test(v)) return NaN;
  const a = v.replace(",", ".").split(":").map(Number);
  if (a.length === 3 && a[1] >= 60) return NaN;
  return Math.round(1000 * a.reduce((s, n) => s * 60 + n, 0));
}
function ffReadRows(watch, duration, mode) {
  const rows = watch.querySelectorAll("transcript-segment-view-model, ytd-transcript-segment-renderer");
  if (!rows.length || rows.length > 35000) return;
  const lines = [];
  let len = 0;
  for (const row of rows) {
    const stamp = row.querySelector(
      '.ytwTranscriptSegmentViewModelTimestamp, .segment-timestamp, [aria-hidden="true"]',
    )?.textContent;
    const startMs = ffCueTime(stamp);
    const text = (
      row.querySelector('span[role="text"], .segment-text, .ytAttributedStringHost')?.textContent || ""
    )
      .replace(/[\u200b\u200e\u200f]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!Number.isSafeInteger(startMs) || !text || startMs < 0 || startMs >= duration) continue;
    const prev = lines.at(-1);
    if (prev && prev.startMs > startMs) continue;
    if (text.length > 520 || (len += text.length) > 2000000) return;
    if (prev?.startMs === startMs) {
      if (prev.text !== text && prev.text.length + text.length < 520) prev.text += " " + text;
    } else
      lines.push({
        text,
        startMs,
      });
  }
  if (!lines.length || (duration > 30000 && lines.length < 3)) return;
  // Ignore stale pages, search-filtered or half-mounted lists. No inferred
  // time for individual words, only the start that the user sees in YouTube.
  const edge = Math.min(90000, duration * 0.2);
  if (lines[0].startMs > edge || lines.at(-1).startMs < duration - Math.max(22000, edge)) return;
  const probe = lines
    .slice(0, 24)
    .map((x) => x.text)
    .join(" ")
    .toLowerCase();
  const latin = probe.match(/[a-z]/g)?.length || 0,
    letters = probe.match(/\p{L}/gu)?.length || 0;
  const common =
    probe.match(
      /\b(the|and|i|we|from|there|it's|this|he|she|you|in|to|of|with|where|what|have|is|are|here|my|for|your|that|was|will|they|but|they're|so|not|our|on|can|at|today|going|about|it)\b/g,
    )?.length || 0;
  if (
    !latin ||
    latin < letters * 0.75 ||
    (common < Math.min(3, lines.length) && !(mode === "en" && lines.length <= 3))
  )
    return;
  for (let j = 0; j < lines.length; j++) {
    const c = lines[j],
      next = lines[j + 1]?.startMs ?? duration;
    // The modern transcript has no end stamps. Avoid leaving a short line
    // visible throughout a long silent shot; never extend beyond the next cue.
    const maxHold = Math.max(3200, Math.min(20000, 1400 + 500 * c.text.split(/\s+/).length));
    c.endMs = Math.min(next, c.startMs + maxHold);
  }
  return lines;
}
async function ffTranscript(doc, videoId, video, s) {
  if (!doc.querySelector || !doc.defaultView || s.info?.live || !/^[\w-]{11}$/.test(s.id)) return;
  const signal = s.abort.signal;
  const valid = () => !signal.aborted && videoId() === s.id;
  const getWatch = () => doc.querySelector('ytd-watch-flexy[video-id="' + s.id + '"]');
  const getPanel = (w) =>
    w?.querySelector(
      'ytd-engagement-panel-section-list-renderer[target-id="PAmodern_transcript_view"],ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-searchable-transcript"]',
    );
  const openPanel = (p) => p?.getAttribute("visibility") === "ENGAGEMENT_PANEL_VISIBILITY_EXPANDED";
  const pause = (ms) =>
    new Promise((resolve) => {
      const finish = () => {
        signal.removeEventListener("abort", finish);
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(finish, ms);
      signal.addEventListener("abort", finish, {
        once: true,
      });
    });
  let watch = getWatch();
  if (!watch && s.mode !== "en" && s.mode !== "wait") return;
  const win = doc.defaultView;
  const began = performance.now();
  const beforeY = win.scrollY,
    beforeX = win.scrollX,
    focus = doc.activeElement;
  let expanded,
    opened,
    interacted = false,
    clickedAt = 0,
    retried = false;
  const touched = (ev) => {
    if (ev.isTrusted) interacted = true;
  };
  const signals = ["pointerdown", "wheel", "touchstart", "keydown"];
  for (const k of signals) doc.addEventListener(k, touched, true);
  try {
    do {
      if (!valid()) return;
      watch = watch || getWatch();
      if (watch && watch !== getWatch()) return;
      const now = performance.now(),
        dt = now - began;
      const duration = Math.round(Number(video()?.duration) * 1000);
      if (watch && Number.isSafeInteger(duration) && duration > 0 && duration <= 86400000) {
        const cues = ffReadRows(watch, duration, s.mode);
        if (cues)
          return {
            videoId: s.id,
            durationMs: duration,
            cues,
          };
        const panel = getPanel(watch);
        const show = watch.querySelector(
          'ytd-video-description-transcript-section-renderer button, ytd-video-description-transcript-section-renderer [role="button"]',
        );
        if (
          opened &&
          !retried &&
          !interacted &&
          !openPanel(panel) &&
          now - clickedAt > 800 &&
          show &&
          !show.getClientRects().length
        ) {
          const desc = watch.querySelector(
            "ytd-text-inline-expander#description-inline-expander, #description ytd-text-inline-expander",
          );
          const more = desc?.querySelector("#expand");
          if (more && more.getClientRects().length && !desc.hasAttribute("is-expanded")) {
            retried = true;
            expanded = desc;
            more.click();
            await pause(75);
            if (!valid()) return;
            if (!interacted && !openPanel(getPanel(watch)) && !ffReadRows(watch, duration, s.mode))
              show.click();
            continue;
          }
        }
        if (!opened && !openPanel(panel) && !interacted) {
          if (show && !show.disabled && show.getAttribute("aria-disabled") !== "true") {
            opened = watch;
            clickedAt = now;
            show.click();
            continue;
          }
          if (s.mode === "none" || s.mode === "zh" || s.mode === "other") return;
          if (!expanded && dt >= 140) {
            const desc = watch.querySelector(
              "ytd-text-inline-expander#description-inline-expander, #description ytd-text-inline-expander",
            );
            const more = desc?.querySelector("#expand");
            if (more && more.getClientRects().length && !desc.hasAttribute("is-expanded")) {
              expanded = desc;
              more.click();
              continue;
            }
          }
        }
      }
      if (!opened && dt > 950 && !openPanel(getPanel(watch))) return;
      if (opened && now - clickedAt > 3600) return;
      await pause(dt < 300 ? 45 : 110);
    } while (performance.now() - began < 4400);
  } finally {
    for (const k of signals) doc.removeEventListener(k, touched, true);
    if (!interacted && watch && videoId() === s.id && watch === getWatch()) {
      const panel = getPanel(watch);
      if (opened && openPanel(panel)) {
        const close = panel.querySelector(
          'button[aria-label="Close"],button[aria-label="關閉"],button[aria-label="关闭"],#visibility-button button',
        );
        close?.click();
      }
      if (expanded) expanded.querySelector("#collapse")?.click();
      if (opened || expanded) {
        if (focus?.isConnected && focus !== doc.body)
          focus.focus?.({
            preventScroll: true,
          });
        if (Number.isFinite(beforeY) && Math.abs(win.scrollY - beforeY) > 2)
          win.scrollTo({
            top: beforeY,
            left: beforeX,
            behavior: "instant",
          });
      }
    }
  }
}

// Hints only for the offline MT decoder. Never change displayed English,
// original times or Codex input. Avoid parsing a negative temperature as a date.
function ffMtInput(line) {
  const weather =
    /\b(?:temperature|degrees?|celsius|fahrenheit|outside|weather|freez\w*|winter|cold\w*|snow\w*|arctic|frost\w*|icy)\b/i.test(
      line,
    );
  if (weather)
    line = line.replace(
      /\b(it['’]s|it (?:is|was)|temperature (?:is|was)|down to|dropped to|as low as|currently|today|at)\s+[−-]\s*(\d{1,3}(?:\.\d+)?)(?:\s+degrees?\b)?(?=\s+(?:and|in|out|here|right|today|now|this|at|with|but|so|outside|inside|in|last|celsius|fahrenheit)\b|[,;.!?]|$)/gi,
      "$1 minus $2 degrees",
    );
  return line.slice(0, 520);
}
function ffMtChinese(zh) {
  return zh
    .replace(/鼻(?:子|孔)?(?:里|内)?的头发/g, "鼻毛")
    .replace(/像地狱一样(痛|疼)/g, "$1得要命")
    .replace(/([\u3400-\u9fff]),\s*/g, "$1，")
    .replace(/([\u3400-\u9fff])\.(?=$|\s)/g, "$1。")
    .replace(/([\u3400-\u9fff])\?/g, "$1？");
}

// All native caption controls belong to the player. Never write the selected
// track, toggle the CC button, or change the visibility of its DOM nodes.
function ffBindNative(doc, win, video, release, isActive) {
  const byId = (id) => doc.getElementById(id);
  const player = () => video()?.closest?.(".html5-video-player") || byId("movie_player");
  const button = (p) => p?.querySelector?.(".ytp-subtitles-button");
  const enabled = (b) => b?.getAttribute?.("aria-pressed") === "true";
  // Observe the outcome of a real CC gesture, without cancelling or faking it.
  // Ignore input fields, hotkey modifiers, other players and ordinary C typing.
  let epoch = 0;
  function onNative(ev) {
    if (!ev.isTrusted || !isActive()) return;
    const p = player(),
      b = button(p);
    if (!b || b.disabled || b.getAttribute("aria-disabled") === "true") return;
    if (ev.type === "keydown") {
      if (
        ev.key?.toLowerCase() !== "c" ||
        ev.ctrlKey ||
        ev.metaKey ||
        ev.altKey ||
        ev.shiftKey ||
        ev.repeat ||
        ev.isComposing
      )
        return;
      if (
        ev.target?.isContentEditable ||
        ev.target?.closest?.('input, textarea, select, [contenteditable], [role="textbox"], #ff-root')
      )
        return;
      if (enabled(b)) return;
    } else if (ev.target?.closest?.(".ytp-subtitles-button") !== b) return;
    const n = ++epoch;
    const check = () => {
      if (n !== epoch || player() !== p || button(p) !== b || !isActive() || !enabled(b)) return;
      epoch++;
      release("已切换至 YouTube 原生字幕");
    };
    win.setTimeout(check, 0);
    win.setTimeout(check, 200);
  }
  doc.addEventListener("click", onNative, true);
  doc.addEventListener("keydown", onNative, true);
  return () => {
    epoch++;
  };
}

// When Generate is pressed with CC already on, leave its line in place,
// avoid printing identical English twice, and move only FluentFrame Plus's box.
function ffAvoidOverlap(p, box, en, zh) {
  if (!p || !box?.style || box.hidden) return;
  let offset = "",
    duplicate = false;
  const cc = p.querySelector?.(".ytp-subtitles-button");
  if (cc?.getAttribute("aria-pressed") !== "false") {
    const parts = Array.from(p.querySelectorAll?.(".ytp-caption-segment") || []);
    if (parts.length) {
      const rect = p.getBoundingClientRect(),
        text = [];
      let top = rect.bottom;
      for (const span of parts) {
        const r = span.getBoundingClientRect();
        if (r.width < 1 || r.height < 1 || r.bottom <= rect.top || r.top >= rect.bottom) continue;
        if (
          span.checkVisibility &&
          !span.checkVisibility({
            visibilityProperty: true,
            opacityProperty: true,
          })
        )
          continue;
        text.push(span.textContent);
        top = Math.min(top, r.top);
      }
      if (text.length) {
        const norm = (v) =>
          String(v || "")
            .toLowerCase()
            .replace(/[^\p{L}\p{N}]+/gu, "");
        const key = norm(en?.textContent);
        duplicate = !!(key && key === norm(text.join(" ")) && zh?.textContent && !zh.hidden);
        if (top > rect.top + rect.height * 0.37)
          offset = "max(clamp(52px,10%,92px)," + Math.ceil(rect.bottom - top + 10) + "px)";
      }
    }
  }
  if (box.dataset.nativeGap !== offset) {
    box.dataset.nativeGap = offset;
    if (offset) box.style.setProperty("--ff-safe-offset", offset);
    else box.style.removeProperty("--ff-safe-offset");
  }
  if (box.dataset.nativeMatch !== String(duplicate)) box.dataset.nativeMatch = String(duplicate);
}
function ffCostPrefs(v) {
  return {
    ai: v?.ai === true,
    listen: v?.listen === true,
    tr: ["local", "quick", "astra"].includes(v?.tr) ? v.tr : "quick",
    notes: v?.notes === "astra" ? "astra" : "quick",
  };
}
function makeFFQuick({ doc, app, videoId, video, run, cancel, active, notify, error, clear }) {
  const elem = (id) => doc.getElementById(id);
  function create(tag, id, parent) {
    const el = doc.createElement(tag);
    el.id = id;
    parent.append(el);
    return el;
  }
  const box = create("div", "ff-quick-lines", elem("ff-overlay"));
  box.hidden = true;
  box.className = "ff-quick-caption";
  const top = create("div", "ff-quick-en", box),
    bot = create("div", "ff-quick-zh", box);
  const label = doc.createElement("div");
  label.id = "ff-q-label";
  label.hidden = true;
  elem("ff-status").after(label);
  const buttons = doc.createElement("div");
  buttons.id = "ff-q-actions";
  buttons.hidden = true;
  label.after(buttons);
  const exit = create("button", "ff-q-stop", buttons);
  exit.textContent = "关闭即时字幕";
  let state,
    generation = 0;
  const optionRow = doc.createElement("details");
  optionRow.id = "ff-q-opt";
  buttons.after(optionRow);
  const head = create("summary", "ff-pref-toggle", optionRow);
  const heading = create("span", "ff-pref-heading", head);
  heading.textContent = "翻译与用量";
  const badge = create("span", "ff-pref-badge", head);
  const body = create("div", "ff-pref-body", optionRow);
  function row(key, text) {
    const el = create("label", "ff-row-" + key, body);
    const caption = create("span", "ff-cap-" + key, el);
    caption.textContent = text;
    return el;
  }
  function toggle(key, text) {
    const box = create("input", "ff-" + key, row(key, text));
    box.type = "checkbox";
    box.setAttribute("role", "switch");
    return box;
  }
  function dropdown(key, text, local) {
    const sel = create("select", "ff-" + key, row(key, text));
    const choices = [
      ["quick", "6.2 Sol · 高（推荐）"],
      ["astra", "6.3 Astra · 轻"],
    ];
    if (local) choices.unshift(["local", "本机翻译"]);
    for (const [value, label] of choices) {
      const o = create("option", "ff-" + key + "-" + value, sel);
      o.value = value;
      o.textContent = label;
    }
    return sel;
  }
  const ai = toggle("llm", "使用大模型");
  const speech = toggle("speech", "无英文字幕时听译");
  const choice = dropdown("q-input", "字幕翻译", true);
  const writer = dropdown("writer", "英语笔记", false);
  const makeNotes = create("button", "ff-start-notes", body);
  makeNotes.type = "button";
  makeNotes.textContent = "生成本片英语笔记";
  const noteStatus = create("div", "ff-note-progress", body);
  noteStatus.setAttribute("role", "status");
  const noteDeck = create("details", "ff-notebook", body);
  noteDeck.hidden = true;
  const noteTitle = create("summary", "ff-notebook-toggle", noteDeck);
  const noteCards = create("div", "ff-notebook-list", noteDeck);
  const moreCards = create("button", "ff-notebook-more", noteDeck);
  moreCards.type = "button";
  moreCards.textContent = "再看 10 条";
  let bookId = "",
    bookRows = [],
    bookLimit = 10,
    bookDone = false,
    bookShown = false;
  function resetBook(id) {
    if (bookId === id) return;
    bookId = id;
    bookRows = [];
    bookLimit = 10;
    bookDone = bookShown = false;
    noteCards.replaceChildren();
    noteDeck.hidden = true;
    noteDeck.open = false;
    noteStatus.textContent = "";
  }
  function drawBook() {
    const scroll = noteCards.scrollTop;
    noteCards.replaceChildren();
    for (const entry of bookRows.slice(0, bookLimit)) {
      const card = doc.createElement("div");
      card.className = "ff-note-item";
      const line = doc.createElement("div");
      line.className = "ff-note-heading";
      const title = doc.createElement("strong");
      title.textContent = entry.phrase || entry.en;
      line.append(title);
      if (Number.isFinite(entry.startMs)) {
        const jump = doc.createElement("button");
        jump.type = "button";
        jump.className = "ff-jump-note";
        const sec = Math.floor(entry.startMs / 1000);
        jump.textContent = Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
        jump.title = "跳至原句";
        jump.onclick = (ev) => {
          const v = video();
          if (ev.isTrusted && v && videoId() === bookId) v.currentTime = entry.startMs / 1000;
        };
        line.append(jump);
      }
      card.append(line);
      for (const [cls, txt] of [
        ["meaning", entry.meaning],
        ["example", entry.phrase ? entry.en : ""],
        ["gloss", entry.zh],
        ["reason", entry.reason],
      ]) {
        if (!txt) continue;
        const s = doc.createElement("div");
        s.className = "ff-note-" + cls;
        s.textContent = txt;
        card.append(s);
      }
      noteCards.append(card);
    }
    moreCards.hidden = bookLimit >= bookRows.length;
    noteCards.scrollTop = scroll;
  }
  moreCards.onclick = (ev) => {
    if (ev.isTrusted) {
      bookLimit += 10;
      drawBook();
    }
  };
  function notesInput(id) {
    const s = state,
      src = s?.input;
    if (!src || !notesBusy || !s.enhancing || !isCurrent(s) || id !== s.id) return;
    return {
      videoId: id,
      durationMs: src.durationMs,
      cues: src.cues,
      source: src.track ? "cc" : "ff-rendered-v1",
    };
  }
  function noteProgress(data) {
    if (!state?.enhancing || !notesBusy || bookId !== videoId()) return;
    const model = settings.notes === "astra" ? "6.3 Astra" : "6.2 Sol";
    if (data.cache?.localResult || data.cache?.remoteResult)
      noteStatus.textContent = "正在读取已保存的笔记…";
    else if (data.totalBatches && data.completedBatches)
      noteStatus.textContent =
        "正在生成笔记 · 已完成 " + data.completedBatches + " / " + data.totalBatches + " 批";
    else if (!bookRows.length) noteStatus.textContent = "英文稿已提交 · 正在用 " + model + " 准备笔记…";
  }
  function renderNotes(result, phase, why) {
    if (!result || result.videoId !== videoId() || result.videoId !== bookId || !state?.enhancing)
      return;
    const subs = result.subtitles || [],
      map = new Map(subs.map((s) => [s.id, s]));
    const rows = [],
      seen = new Set();
    for (const p of result.phrases || []) {
      const sub = map.get(p.cueId),
        key =
          String(p.phrase || "")
            .trim()
            .toLowerCase() +
          "|" +
          p.meaningZh;
      if (!p.phrase || !sub || seen.has(key)) continue;
      seen.add(key);
      rows.push({
        startMs: sub.startMs,
        phrase: p.phrase,
        meaning: p.meaningZh,
        en: sub.english,
        zh: sub.chinese,
        reason: p.noteZh || p.explanationEn,
      });
    }
    const done = phase === "complete";
    const bilingual = subs.filter((s) => s.english && s.chinese);
    if (rows.length) {
      bookRows = rows;
      noteTitle.textContent = "本片英语笔记 · " + rows.length + " 个表达";
    } else if ((done || phase === "partial") && !bookRows.length && bilingual.length) {
      bookRows = bilingual.map((s) => ({
        en: s.english,
        zh: s.chinese,
        startMs: s.startMs,
      }));
      noteTitle.textContent = "双语例句 · " + bookRows.length + " 句";
    }
    bookDone = done && bookRows.length > 0;
    if (bookRows.length) {
      if (!bookShown) {
        noteDeck.open = true;
        bookShown = true;
      }
      noteDeck.hidden = false;
      drawBook();
    }
    if (phase === "stream") {
      noteStatus.textContent =
        "正在生成笔记 · 已翻译 " +
        bilingual.length +
        " / " +
        subs.length +
        " 段" +
        (rows.length ? " · 已提取 " + rows.length + " 个表达" : "");
    } else if (done && rows.length) noteStatus.textContent = "英语笔记已生成。点击时间可回到原句。";
    else if (done && bookRows.length) noteStatus.textContent = "这次未提取到短语，已列出双语例句。";
    else if (phase === "partial")
      noteStatus.textContent =
        (bookRows.length ? "已保留部分内容，点击生成可继续。" : "笔记尚未生成，可以重试。") +
        noteReason(why);
    else noteStatus.textContent = "这次没有生成可用笔记，请检查模型状态后重试。";
    describe();
  }
  function noteReason(reason) {
    const msg = String(reason || "");
    if (/额度|allowance|usage limit|rate.limit|quota/i.test(msg)) return "订阅额度不足或无法确认。";
    if (/chatgpt.only|sign.in|unauthorized|authenticat/i.test(msg)) return "请检查 Codex 的登录状态。";
    if (/timeout|timed out/i.test(msg)) return "模型响应超时。";
    if (/英文稿不完整|无法确认当前视频|视频已切换|视频时长已变化|大模型已关闭|已停止大模型/.test(msg))
      return msg.slice(0, 105);
    if (/verification|no english|missing.*track|no matching subtitles/i.test(msg))
      return "没有取得完整英文稿。";
    if (/helper|native|disconnect/i.test(msg)) return "本机助手连接中断，请刷新视频页后重试。";
    return "请检查 Codex 连接和所选模型后再试。";
  }
  const hint = create("div", "ff-policy-tip", body);
  const message = create("div", "ff-q-msg", body);
  message.setAttribute("role", "status");
  const details = create("details", "ff-consumption", body);
  const toggleMeter = create("summary", "ff-meter-toggle", details);
  toggleMeter.textContent = "查看 Token 用量";
  const amount = create("div", "ff-token-value", details);
  const meterDetail = create("div", "ff-token-detail", details);
  const meterSplit = create("div", "ff-token-types", details);
  const meterModel = create("div", "ff-token-model", details);
  const overall = create("div", "ff-token-overall", details);
  const info = create("div", "ff-token-tip", details);
  info.textContent = "本次浏览器会话内 Codex 已回报的用量。缓存已计入输入。中断时可能少计。";
  const review = doc.createElement("details");
  review.id = "ff-q-review";
  review.hidden = true;
  optionRow.after(review);
  const reviewTitle = create("summary", "ff-q-title", review);
  const list = create("div", "ff-q-list", review);
  let settings = ffCostPrefs(),
    preference = "local",
    archiveId = "",
    archive = [],
    reportFor = "",
    statsRev = -1;
  let readDone = false,
    saving = false,
    editNo = 0,
    notesBusy = false,
    plan = 0,
    preparing = false;
  const tokenCount = (n) => (Number.isSafeInteger(n) ? n.toLocaleString("en-US") : "—");
  function paintMeter(snapshot, id) {
    if (!id || id !== videoId() || id !== reportFor) return;
    if (!snapshot) {
      amount.textContent = "用量暂不可用";
      for (const el of [meterDetail, meterSplit, meterModel, overall]) el.textContent = "";
      return;
    }
    if (snapshot.rev < statsRev) return;
    statsRev = snapshot.rev;
    const a = snapshot.video,
      o = snapshot.all;
    const known = (x) => (a.calls && a.calls === a.missing ? "—" : tokenCount(x));
    const value = (n) =>
      n.missing === n.calls && n.calls
        ? "未回报"
        : (n.missing ? "≥ " : "") + tokenCount(n.total) + " Token";
    amount.textContent = "本片 " + value(a) + " · " + a.calls + " 次";
    meterDetail.textContent =
      "输入 " + known(a.input) + "  /  输出 " + known(a.output) + "  /  缓存 " + known(a.cached);
    meterSplit.textContent = "翻译 " + known(a.translate) + "  /  笔记 " + known(a.notes);
    meterModel.textContent = "Sol " + known(a.quick) + "  /  Astra " + known(a.astra);
    overall.textContent = "全部视频 " + value(o) + (o.missing ? " · " + o.missing + " 次未回报" : "");
    info.textContent =
      (a.missing ? "本片有 " + a.missing + " 次用量未回报，明细仅含已知值。" : "") +
      "本次浏览器会话内 Codex 已回报的用量。缓存已计入输入。中断时可能少计。";
  }
  function refreshMeter() {
    const id = videoId();
    if (!id) return;
    if (reportFor !== id) {
      statsRev = -1;
      reportFor = id;
      amount.textContent = "读取用量中…";
      for (const el of [meterDetail, meterSplit, meterModel, overall]) el.textContent = "";
    }
    chrome.runtime
      .sendMessage({
        type: "ffReadUsage",
        videoId: id,
      })
      .then((x) => paintMeter(x, id))
      .catch(() => paintMeter(null, id));
  }
  details.ontoggle = () => {
    if (details.open) refreshMeter();
  };
  chrome.runtime.onMessage?.addListener((m) => {
    if (m?.type === "ffMeterRefresh" && details.open) refreshMeter();
  });
  function describe() {
    const locked = saving || !readDone;
    ai.checked = settings.ai;
    speech.checked = settings.listen;
    ai.disabled = speech.disabled = locked;
    choice.value = settings.tr;
    writer.value = settings.notes;
    choice.disabled = locked || !settings.ai;
    writer.disabled = locked || !settings.ai || notesBusy || preparing;
    badge.textContent = !settings.ai
      ? "大模型已关"
      : preference === "local"
        ? "本机翻译"
        : preference === "astra"
          ? "6.3 Astra · 轻"
          : "6.2 Sol · 高";
    makeNotes.textContent = notesBusy
      ? "停止生成笔记"
      : preparing
        ? "正在读取英文稿…"
        : bookDone && bookId === videoId()
          ? "查看已生成的笔记"
          : "生成本片英语笔记";
    makeNotes.disabled = locked || (!settings.ai && !bookDone) || preparing;
    makeNotes.dataset.active = String(notesBusy);
    hint.textContent = !settings.ai
      ? "字幕在本机翻译，不调用 Codex。关闭听译会停止识别并保留模型文件。"
      : "字幕先在本机翻译，模型分段润色。笔记按整片生成。两者仅发送文字，都会用订阅额度。";
  }
  function stopNotes() {
    plan++;
    preparing = false;
    if (notesBusy || active()) cancel();
    notesBusy = false;
    if (state) {
      state.enhancing = false;
      state.wantNotes = false;
    }
    noteStatus.textContent = bookRows.length ? "已停止，已生成的内容仍可查看。" : "已停止生成笔记。";
    clear("笔记生成已停止");
    if (state?.textLink) {
      if (settings.ai && state.preset === preference && preference !== "local")
        reconnectText(state, true);
      status(state, "笔记生成已停止 · 即时字幕继续");
    }
    describe();
  }
  function useSettings(raw) {
    const prev = settings,
      old = preference;
    settings = ffCostPrefs(raw);
    preference = settings.ai ? settings.tr : "local";
    if ((prev.ai && !settings.ai) || (prev.notes !== settings.notes && (notesBusy || preparing))) {
      if (notesBusy || preparing || active()) stopNotes();
    }
    const s = state;
    if (s && settings.listen) s.noSpeech = false;
    if (s?.audioMode && !settings.listen) {
      end();
      clear("听译已关闭，模型文件已保留");
    } else if (s && old !== preference) {
      s.preset = preference;
      if (s.audioMode) {
        const id = s.id;
        end();
        if (settings.listen && id === videoId()) void start(id, false, true);
      } else if (s.textMode && !s.enhancing) {
        reconnectText(s, preference === "local");
        status(
          s,
          preference === "local" ? "本机翻译 · 大模型未参与字幕翻译" : "已切换翻译模型 · 本机先显示字幕",
        );
      }
    }
    message.textContent = "";
    describe();
  }
  const storeKey = "ffModelOptionsV1";
  const loaded = (async () => {
    try {
      const saved = await chrome.storage.local.get(storeKey);
      if (!editNo) useSettings(saved[storeKey]);
    } catch {
      useSettings({
        ai: false,
        listen: false,
      });
      message.textContent = "设置读取失败，已关闭大模型与听译。";
    } finally {
      readDone = true;
      describe();
    }
  })();
  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area !== "local" || !changes[storeKey] || saving) return;
    ++editNo;
    useSettings(changes[storeKey].newValue);
  });
  async function change(ev) {
    if (!ev.isTrusted || !readDone || saving) {
      describe();
      return;
    }
    const next = ffCostPrefs({
      ai: ai.checked,
      listen: speech.checked,
      tr: choice.value,
      notes: writer.value,
    });
    editNo++;
    saving = true;
    describe();
    try {
      await chrome.storage.local.set({
        [storeKey]: next,
      });
      useSettings(next);
    } catch {
      useSettings({
        ai: false,
        listen: false,
      });
      message.textContent = "保存失败。当前页面已停用大模型和听译。";
    } finally {
      saving = false;
      describe();
    }
  }
  for (const el of [ai, speech, choice, writer]) el.onchange = change;
  function onNoteStatus(running) {
    notesBusy = !!running;
    if (!running) preparing = false;
    describe();
  }
  async function requestNotes(s) {
    if (!settings.ai || !isCurrent(s) || !s.input || s.audioMode || notesBusy) return;
    resetBook(s.id);
    preparing = false;
    noteStatus.textContent = "正在提交 " + s.input.cues.length + " 段英文稿…";
    s.enhancing = true;
    s.wantNotes = false;
    if (s.textLink && s.preset !== "local") reconnectText(s, true);
    onNoteStatus(true);
    try {
      run(s.id);
    } catch {
      onNoteStatus(false);
      s.enhancing = false;
      noteStatus.textContent = "笔记任务未启动。请刷新视频页后重试。";
      return;
    }
    if (s.enhancing) status(s, "正在生成本片笔记 · 即时字幕继续");
  }
  makeNotes.onclick = async (ev) => {
    if (!ev.isTrusted || saving || preparing) return;
    if (bookDone && bookId === videoId() && !notesBusy) {
      noteDeck.open = true;
      noteDeck.scrollIntoView?.({
        block: "nearest",
      });
      return;
    }
    if (!settings.ai) return;
    if (notesBusy) {
      stopNotes();
      return;
    }
    const id = videoId();
    if (!id) return;
    if (state?.reading && isCurrent(state)) {
      state.wantNotes = true;
      preparing = true;
      describe();
      return;
    }
    if (state?.input && !state.audioMode) {
      await requestNotes(state);
      return;
    }
    if (state) {
      message.textContent = state.reading
        ? "正在读稿，请稍后再试。"
        : "整片笔记需要带时间的英文转录稿或英文字幕轨。";
      return;
    }
    await start(id, true);
  };
  describe();
  function resetReview() {
    if (details.open && reportFor !== videoId()) refreshMeter();
    if (bookId !== videoId()) {
      resetBook(videoId());
      describe();
    }
    if (archiveId === videoId()) return;
    archiveId = videoId();
    archive = [];
    review.hidden = true;
    review.open = false;
    list.replaceChildren?.();
  }
  function showReview() {
    review.hidden = !archive.length;
    reviewTitle.textContent = "精译回看 · 最近 " + Math.min(80, archive.length) + " 段 · 点击重播";
    if (!review.open) return;
    const prev = list.scrollTop;
    list.replaceChildren();
    for (const rec of archive.slice(-80).sort((a, b) => b.start - a.start)) {
      const b = doc.createElement("button");
      b.type = "button";
      b.className = "ff-q-ref";
      const t = doc.createElement("time"),
        n = Math.floor(rec.start);
      t.textContent = Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
      const english = doc.createElement("b");
      english.textContent = rec.en;
      const chinese = doc.createElement("span");
      chinese.textContent = rec.zh;
      b.append(t, english, chinese);
      list.append(b);
      b.onclick = (ev) => {
        if (!ev.isTrusted || archiveId !== videoId()) return;
        const v = video();
        if (!v) return;
        v.currentTime = Math.max(0, rec.start);
        if (!state?.audioMode) {
          void start(archiveId);
          return;
        }
        v.play().catch(() => {});
      };
    }
    list.scrollTop = prev;
  }
  review.ontoggle = showReview;
  doc.addEventListener("yt-navigate-finish", () => {
    resetReview();
    if (details.open) refreshMeter();
  });
  const isCurrent = (s) => state === s && s?.id === videoId();
  const player = () => video()?.closest(".html5-video-player") || elem("movie_player");
  function status(s, text) {
    if (!isCurrent(s) || label.textContent === text) return;
    label.textContent = text;
    label.hidden = !text;
  }
  const cc = async (s) => {
    try {
      return (
        (await chrome.runtime.sendMessage({
          type: "ffQuickCC",
          videoId: s.id,
          action: "check",
        })) || {
          mode: "wait",
        }
      );
    } catch {
      return {
        mode: "wait",
      };
    }
  };
  function output(s, en = "", zh = "") {
    if (s !== state) return;
    const p = player(),
      anchor = elem("ff-overlay"),
      root = elem("ff-root");
    const hide = !s.audioMode && !!elem("ff-chinese")?.hidden;
    const muted =
      !p ||
      root?.dataset.overlayHidden === "true" ||
      p.classList.contains("ad-showing") ||
      p.classList.contains("ad-interrupting");
    const ok = !!(en || (!hide && zh)) && !muted;
    const key = Number(ok) + "_" + Number(hide) + "_" + en + "\n" + zh;
    if (s.key === key && s.player === p && box.parentNode === p) return;
    s.player = p;
    s.key = key;
    if (p && box.parentNode !== p) p.append(box);
    if (anchor) anchor.dataset.preview = String(ok);
    top.textContent = ok ? en : "";
    bot.textContent = ok && !hide ? zh : "";
    bot.hidden = hide || !zh;
    box.hidden = !ok;
    if (ok) ffAvoidOverlap(p, box, top, bot);
    if (ok && en && zh && !s.firstShown) {
      s.firstShown = true;
      s.firstMs = Math.round(performance.now() - s.t0);
      label.title = "从点击到首次双语显示用时 " + (s.firstMs / 1000).toFixed(2) + " 秒";
      label.dataset.firstMs = String(s.firstMs);
    }
  }
  function end() {
    const s = state;
    if (!s) return;
    if (preparing) noteStatus.textContent = "未取得本片完整英文稿。";
    output(s);
    state = undefined;
    plan++;
    preparing = false;
    message.textContent = "";
    describe();
    clearInterval(s.timer);
    clearTimeout(s.watchdog);
    clearTimeout(s.lateTrack);
    s.abort.abort();
    s.closeLocal?.();
    label.hidden = buttons.hidden = true;
    label.textContent = "";
    label.title = "";
    delete label.dataset.firstMs;
  }
  function terminate() {
    if (notesBusy) noteStatus.textContent = "已停止生成笔记。";
    end();
    cancel();
    clear("即时字幕已关闭");
  }
  exit.onclick = terminate;
  addEventListener("pagehide", end);
  doc.addEventListener("yt-navigate-start", () => {
    if (state && videoId() !== state.id) end();
  });
  function findCue(a, ms) {
    let l = 0,
      r = a.length;
    while (l < r) {
      const mid = (l + r) >>> 1;
      if (a[mid].startMs <= ms) l = mid + 1;
      else r = mid;
    }
    for (let j = l - 1; j >= Math.max(0, l - 4); j--) if (a[j].endMs > ms) return j;
    return -1;
  }
  function plain(x) {
    return String(x || "")
      .replace(/<[^>]{1,100}>/g, "")
      .replace(/&amp;/g, "&")
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, " ")
      .trim();
  }
  function currentNative() {
    return plain(
      Array.from(player()?.querySelectorAll(".ytp-caption-segment") || [], (x) => x.textContent).join(
        " ",
      ),
    ).slice(-400);
  }
  function nativeEnglish() {
    const line = currentNative();
    return /[a-z]/i.test(line) && !/[㐀-鿿]/u.test(line) ? line : "";
  }
  function update() {
    if (archiveId && archiveId !== videoId()) resetReview();
    const s = state;
    if (!s) return;
    if (!isCurrent(s)) {
      end();
      return;
    }
    const v = video(),
      p = player();
    if (
      !v ||
      !p ||
      v.seeking ||
      (v.ended && !s.audioMode) ||
      p.classList.contains("ad-showing") ||
      p.classList.contains("ad-interrupting")
    ) {
      output(s);
      return;
    }
    const sec = v.currentTime;
    if (s.audioMode) {
      s.renderSpeech?.(sec);
      return;
    }
    if (!s.mode || s.reading) return;
    if (
      !s.noSpeech &&
      !s.cues.length &&
      !s.firstShown &&
      !s.info?.live &&
      s.textLink &&
      !v.paused &&
      v.readyState >= 2 &&
      performance.now() - s.t0 > 6000 &&
      !nativeEnglish() &&
      !plain(elem("ff-english")?.textContent)
    ) {
      void listen(s);
      return;
    }
    const en = plain(elem("ff-english")?.textContent),
      zh = plain(elem("ff-chinese")?.textContent);
    if (zh) {
      if (s.transcript && s.textLink) windowTranslate(s, "", findCue(s.cues, sec * 1000), sec);
      output(s);
      return;
    }
    const at = findCue(s.cues, sec * 1000),
      cue = s.cues[at];
    const english = plain(cue?.text || cue?.english || en);
    renderPreview(s, english, at, sec);
  }
  function track(id, cues) {
    const s = state;
    if (!s || !isCurrent(s) || id !== s.id || !Array.isArray(cues) || !cues.length || s.audioMode)
      return;
    if (s.transcript && s.cues.length) return;
    s.cues = cues;
    clearTimeout(s.lateTrack);
    onTrack(s);
    update();
  }
  function partial(timeline) {
    if (state && !state.cues.length && timeline?.length) track(state.id, timeline);
  }
  function failed(reason) {
    const s = state;
    if (!s || !isCurrent(s)) return false;
    if (s.audioMode) return true;
    if (s.transcript || s.input) {
      if (s.enhancing) noteStatus.textContent = "笔记未完成。" + noteReason(reason);
      s.enhancing = false;
      s.failed = true;
      message.textContent = "继续使用本机字幕。";
      notify("保留" + (s.transcript || "英文稿") + " · 本机翻译");
      status(s, s.textLink ? "精译暂不可用，继续本机预译" : "精译暂不可用，已保留英文稿");
      return true;
    }
    s.failed = true;
    s.cause = String(reason || "");
    const access = /verification|verify|English caption|track|subtitles were|不提供/i.test(s.cause);
    if (!access) {
      error("Codex 未完成 · " + s.cause.slice(0, 180));
    } else notify("暂未取得完整英文轨，已停止整片请求");
    fallback(s, access);
    return true;
  }
  async function start(id, wantNotes = false, resumeAudio = false) {
    if (!readDone) await loaded;
    if (id !== videoId() || (saving && !resumeAudio) || (wantNotes && !settings.ai)) return;
    if (state?.id === id && (state.audioMode || state.reading || state.transcript || state.textLink)) {
      terminate();
      return;
    }
    if (state?.id === id && active()) return;
    end();
    resetReview();
    const s = (state = {
      id,
      wantNotes,
      resumeAudio,
      preset: preference,
      abort: new AbortController(),
      t0: performance.now(),
      cues: [],
      mode: "",
      firstShown: false,
    });
    preparing = wantNotes;
    if (wantNotes) noteStatus.textContent = "正在读取本片英文稿…";
    describe();
    clear("正在检查播放器字幕…");
    buttons.hidden = false;
    s.timer = setInterval(update, 65);
    const check = async () => {
      let info = await cc(s);
      if (!isCurrent(s)) return;
      if (info.mode === "ad") {
        status(s, "广告结束后自动继续");
        s.watchdog = setTimeout(check, 600);
        return;
      }
      if (info.mode === "blocked") {
        end();
        error("请先在 YouTube 完成播放验证。");
        return;
      }
      if (info.mode === "wait" && performance.now() - s.t0 < 800) {
        s.watchdog = setTimeout(check, 160);
        return;
      }
      if (
        info.mode === "wait" &&
        /(未提供字幕|字幕不可用|subtitles.*unavailable|no subtitles|captions.*unavailable)/i.test(
          player()?.querySelector(".ytp-subtitles-button")?.getAttribute("aria-label") || "",
        )
      )
        info = {
          mode: "none",
        };
      s.mode = info.mode;
      s.info = info;
      if (chrome.runtime.connect && doc.defaultView && doc.querySelector && !info.live) {
        s.reading = true;
        status(s, "正在读取英文转录稿…");
        let data;
        try {
          data = await ffTranscript(doc, videoId, video, s);
        } catch {}
        if (!isCurrent(s)) return;
        if (
          player()?.classList.contains("ad-showing") ||
          player()?.classList.contains("ad-interrupting")
        ) {
          s.reading = false;
          s.mode = "";
          s.watchdog = setTimeout(check, 450);
          return;
        }
        if (!data && ["en", "wait"].includes(s.mode)) {
          status(s, "正在检查可用的英文时间轴…");
          const timeline = await Promise.race([
            Promise.resolve()
              .then(() =>
                chrome.runtime.sendMessage({
                  type: "ffQuickTimeline",
                  videoId: id,
                }),
              )
              .catch(() => null),
            new Promise((done) => {
              s.lateTrack = setTimeout(() => done(null), 1700);
            }),
          ]);
          clearTimeout(s.lateTrack);
          if (!isCurrent(s)) return;
          if (Array.isArray(timeline) && timeline.length)
            data = {
              videoId: id,
              durationMs: Math.round(video().duration * 1000),
              cues: timeline,
              track: true,
            };
        }
        s.reading = false;
        if (data?.cues?.length) {
          s.transcript = data.track ? "英文字幕轨" : "英文转录稿";
          s.mode = "en";
          s.cues = data.cues;
          s.input = data;
          notify("已读取" + s.transcript + " · " + s.cues.length + " 段");
          status(s, s.transcript + " · 正在预译当前及后续段落");
          try {
            feed(s);
          } catch {
            status(s, "本机翻译暂不可用");
          }
          update();
          if (s.wantNotes) await requestNotes(s);
          if (!s.enhancing && !s.textLink) status(s, "已保留英文稿，本机翻译不可用");
          return;
        }
        if (s.wantNotes) {
          end();
          notify("整片笔记需要英文转录稿或英文字幕轨，当前未找到。");
          return;
        }
        if (!nativeEnglish() && !info.live) {
          void listen(s);
          return;
        }
      }
      if (s.wantNotes) {
        end();
        notify("整片笔记需要有时间轴的英文字幕。");
        return;
      }
      startMode(s);
    };
    await check();
  }
  function complete(ok) {
    if (!state || state.audioMode) return;
    if (state.transcript && !ok) {
      state.enhancing = false;
      status(state, "精译未完成，继续预译后续段落");
      return;
    }
    if (ok) end();
    else {
      state.failed = true;
      fallback(state, false);
    }
  }

  // No recognizer or cold model allocation until an explicit Generate needs it.
  function localPort(s, mode, receive) {
    const port = chrome.runtime.connect({
      name: "ff-quick-local-v1",
    });
    let done = false;
    const tell = (m) => {
      if (!done)
        try {
          port.postMessage(m);
        } catch {}
    };
    const close = () => {
      if (done) return;
      tell({
        type: "stop",
      });
      done = true;
      try {
        port.disconnect();
      } catch {}
    };
    const onLost = async (reason) => {
      if (done || !isCurrent(s)) return;
      // A storage event and a native disconnect can cross when switching models.
      if (s.preset !== "local" || mode === "speech") {
        try {
          const next = (await chrome.storage.local.get(storeKey))[storeKey];
          if (done || !isCurrent(s)) return;
          if (JSON.stringify(ffCostPrefs(next)) !== JSON.stringify(settings)) {
            useSettings(next);
            if (done || !isCurrent(s)) return;
          }
        } catch {}
      }
      if (done || !isCurrent(s)) return;
      close();
      if (mode === "speech") {
        end();
        error("本地听译未能启动 · " + String(reason).slice(0, 75));
      } else {
        s.textLink = null;
        s.sending?.clear();
        status(s, s.enhancing ? "本机预译不可用，等待 Codex" : "本机预译不可用，已保留英文字幕");
      }
    };
    port.onDisconnect.addListener(() => {
      const reason = chrome.runtime.lastError?.message;
      onLost(reason || "请确认 E 盘可用");
    });
    port.onMessage.addListener((m) => {
      if (!isCurrent(s) || done) return;
      if (m.type === "error") {
        onLost(m.reason);
        return;
      }
      receive(m);
    });
    tell({
      type: "init",
      mode,
      id: s.id,
      preset: s.enhancing || s.wantNotes ? "local" : s.preset,
      engine: mode === "speech" ? "en160" : undefined,
    });
    return {
      tell,
      close,
    };
  }
  async function listen(s) {
    if (!isCurrent(s) || s.audioMode) return;
    if (!settings.listen) {
      if (s.textLink) {
        s.noSpeech = true;
        status(s, "等候英文 CC · 听译已关闭");
        return;
      }
      end();
      notify("未找到英文字幕。安装听译组件后，可在「翻译与用量」中开启听译。");
      return;
    }
    s.audioMode = true;
    s.closeLocal?.();
    s.textLink = null;
    if (active()) cancel();
    clearTimeout(s.lateTrack);
    const v = video();
    if (!v?.captureStream) {
      end();
      error("浏览器不能读取此视频的音轨");
      return;
    }
    const sub = doc.querySelector("#ff-panel .ff-subtitle");
    const originalSubtitle = sub?.textContent;
    if (sub) sub.textContent = "英语听译 · 流式双语";
    const msg = s.preset === "local" ? "英语听译 · 仅本机" : "英语听译 · GPT 只校对完整英文段落";
    notify(msg);
    status(s, "正在启动流式识别，可直接播放…");
    let ctx,
      stream,
      source,
      process,
      keep,
      closed = false,
      seq = 0,
      gen = ++generation,
      drop = 0,
      shown = 0,
      heard = false,
      units = 0;
    let lastPlay = -1,
      lastOutput = -1,
      nowLine = null,
      audioLogged = false,
      silent = 0;
    const pending = new Map();
    const elapsed = () => Math.round(performance.now() - s.t0);
    let startPaused = !s.resumeAudio && !!v.paused;
    function startIfPaused() {
      if (startPaused && v.paused && !v.ended && isCurrent(s))
        v.play().catch(() => {
          if (isCurrent(s)) status(s, "点击播放即可开始听译");
        });
      startPaused = false;
    }
    const link = localPort(s, "speech", receive);
    const note = (kind) =>
      link.tell({
        type: "note",
        kind,
        at: Math.round(v.currentTime * 1000),
        elapsed: elapsed(),
      });
    const btn = elem("ff-generate"),
      title = btn?.querySelector(".ff-command-title");
    const swapTitle = () => {
      if (title) title.textContent = "停止听译";
      btn?.setAttribute("aria-label", "停止本地听译");
    };
    const actions = elem("ff-q-actions");
    actions.hidden = true;
    swapTitle();
    function free() {
      if (closed) return;
      closed = true;
      link.close();
      if (process) process.onaudioprocess = null;
      for (const n of [source, process, keep])
        try {
          n?.disconnect();
        } catch {}
      for (const t of stream?.getTracks() || []) t.stop();
      if (ctx?.state !== "closed") ctx?.close().catch(() => {});
      pending.clear();
      buffer = [];
      frames = [];
      nowLine = null;
      clearTimeout(s.ending);
      if (sub && originalSubtitle) sub.textContent = originalSubtitle;
      if (title) title.textContent = "生成字幕";
      btn?.setAttribute("aria-label", "生成学习字幕");
    }
    s.closeLocal = free;
    let disabled = s.preset === "local";
    const backlog = new Map();
    const modelName = s.preset === "astra" ? "6.3 Astra · 轻" : "6.2 Sol · 高";
    function refineState(m) {
      if (m.type === "polish") {
        const states = {
          starting: "正在准备 " + modelName + " · 先显示本机字幕",
          ready: modelName + " 已连接 · 仅发送文字，使用订阅额度",
          backlog: "精译稍慢 · 优先处理最近的字幕",
          offline: "GPT 暂不可用 · 已保留本机字幕",
          allowance: "订阅额度不足或无法确认 · 已切回本机",
        };
        message.textContent = states[m.state] || "正在本机听译";
        if (["offline", "allowance"].includes(m.state)) {
          disabled = true;
          backlog.clear();
        }
        return true;
      }
      if (m.type !== "precise") return false;
      if (!Array.isArray(m.items) || disabled) return true;
      for (const x of m.items) {
        const line = backlog.get(x.key);
        backlog.delete(x.key);
        if (
          !line ||
          line.gen !== gen ||
          x.lang !== line.lang ||
          typeof x.target !== "string" ||
          !x.target.trim() ||
          x.target.length > 360
        )
          continue;
        line[x.lang === "zh" ? "en" : "zh"] = x.target;
        line.precise = true;
        archive.push({
          start: line.start,
          end: line.end,
          en: line.en,
          zh: line.zh,
          lang: line.lang,
          gen,
          precise: true,
        });
        if (archive.length > 400) archive.shift();
      }
      if (archive.length) {
        showReview();
        {
          const recent = archive.slice(-6).sort((a, b) => b.start - a.start)[0];
          message.textContent = modelName + " · " + (recent.lang === "zh" ? recent.en : recent.zh);
        }
      }
      s.renderSpeech(v.currentTime);
      return true;
    }
    function past(sec) {
      for (let i = archive.length - 1; i >= 0; i--) {
        const r = archive[i];
        if (r.gen !== gen && r.start <= sec + 0.035 && r.end > sec) return r;
      }
    }
    function acceptLine(m, rec) {
      const line = {
        en: m.en,
        zh: m.zh,
        lang: m.lang,
        key: m.key,
        ...rec,
      };
      nowLine = line;
      if (!rec.preview && m.lang === "en" && !disabled && !past((rec.start + rec.end) / 2)) {
        backlog.set(m.key, line);
        if (backlog.size > 32) backlog.delete(backlog.keys().next().value);
        link.tell({
          op: "polish",
          key: m.key,
        });
      }
      s.renderSpeech(v.currentTime);
    }
    s.renderSpeech = (sec) => {
      if (video() !== v) {
        note("sourcechanged");
        end();
        notify("视频已切换，请重新点击生成");
        return;
      }
      if (v.seeking) {
        output(s);
        return;
      }
      let line = past(sec);
      if (!line && nowLine && sec - nowLine.end < 2.3 && sec > nowLine.start - 0.2) line = nowLine;
      box.dataset.precise = String(!!line?.precise);
      if (line) output(s, line.en, line.zh);
      else output(s);
    };
    function reset() {
      gen = ++generation;
      backlog.clear();
      link.tell({
        op: "reset",
      });
      frames = [];
      buffer = [];
      savedSamples = silent = 0;
      draining = heard = false;
      nowLine = null;
      clearTimeout(s.ending);
      pending.clear();
      lastPlay = -1;
      lastOutput = -1;
      if (isCurrent(s)) output(s);
    }
    const handle = (event) => {
      if (!isCurrent(s)) return;
      if (event.type === "seeking") {
        note("seek");
        reset();
        status(s, "已跳转 · 从当前位置重新听译");
      }
      if (event.type === "ended") {
        finishAudio();
        note("finish");
        s.ending = setTimeout(() => {
          if (isCurrent(s) && v.ended) {
            end();
            notify("英语听译已结束");
          }
        }, 1250);
        return;
      }
      if (event.type === "pause") {
        finishAudio();
        note("pause");
        status(s, "已暂停 · 继续播放后自动听译");
      }
      if (event.type === "playing") {
        startPaused = false;
        clearTimeout(s.ending);
        note("playing");
        if (ctx?.state === "suspended") ctx.resume().catch(() => {});
        status(s, "正在听取当前语音…");
      }
    };
    for (const evt of ["seeking", "ended", "pause", "playing"])
      v.addEventListener(evt, handle, {
        signal: s.abort.signal,
      });
    function receive(m) {
      if (refineState(m)) return;
      if (m.type === "ready") {
        ready = true;
        startIfPaused();
        sendFrames();
        if (!shown) status(s, v.paused ? "点击播放即可开始听译" : "流式识别就绪 · 正在听取英语");
        return;
      }
      const rec = pending.get(m.key);
      pending.delete(m.key);
      if (!rec || m.type !== "line" || !isCurrent(s) || rec.gen !== gen) return;
      sendFrames();
      const p = player(),
        at = v.currentTime;
      if (m.chinese) {
        nowLine = null;
        output(s);
        status(s, "检测到中文 · 等待英语语音");
        return;
      }
      if (
        m.skip ||
        m.lang !== "en" ||
        !m.en ||
        v.seeking ||
        !p ||
        p.classList.contains("ad-showing") ||
        p.classList.contains("ad-interrupting")
      )
        return;
      rec.unit = m.unit;
      rec.preview = !!m.preview;
      rec.start = Math.max(0, rec.end - (m.span || 128) * 0.001 * (rec.rate || 1));
      if (at - rec.end > 1.15 * (rec.rate || 1) || at < rec.start - 0.25 || rec.end < lastOutput) {
        drop++;
        note("dropped");
        return;
      }
      if (/github/i.test(doc.title)) {
        const names = (x) => x.replace(/(?<![a-z])g[ei]t{1,2}[\s.-]*h[ua]b(?![a-z])/gi, "GitHub");
        m.en = names(m.en);
        m.zh = names(m.zh);
      }
      if (!rec.preview) units++;
      lastOutput = rec.end;
      acceptLine(m, rec);
      const n = ++shown;
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (!isCurrent(s) || closed || rec.gen !== gen) return;
          const delta = elapsed(),
            t = Math.round(v.currentTime * 1000);
          const rect = box.getBoundingClientRect();
          const visible = Number(
            !doc.hidden &&
              rect.width > 1 &&
              rect.height > 1 &&
              !box.hidden &&
              top.textContent === m.en &&
              bot.textContent === m.zh &&
              !bot.hidden,
          );
          link.tell({
            type: "stats",
            n,
            part: Number(rec.preview),
            unit: rec.unit,
            elapsed: delta,
            start: Math.round(rec.start * 1000),
            end: Math.round(rec.end * 1000),
            at: t,
            lag: t - Math.round(rec.end * 1000),
            cost: m.cost,
            pending: pending.size,
            drop,
            rate: v.playbackRate,
            visible,
            len: m.zh.length,
            w: Math.round(rect.width),
            h: Math.round(rect.height),
            hidden: Number(box.hidden),
            langHidden: Number(bot.hidden),
            textMatch: Number(top.textContent === m.en),
            documentHidden: Number(doc.hidden),
          });
          if (visible && !s.firstPaint) s.firstPaint = delta;
          status(
            s,
            "英语流式听译 · " +
              (rec.preview ? "正在听译" : "已完成 " + units + " 段") +
              (s.firstPaint ? " · 首句 " + (s.firstPaint / 1e3).toFixed(1) + " 秒" : "") +
              (drop ? " · 已跳过 " + drop + " 段" : ""),
          );
        }),
      );
    }
    let ready = false,
      frames = [],
      savedSamples = 0,
      buffer = [],
      boundary = 0,
      draining = false;
    function sendFrames() {
      if (!ready || closed || !isCurrent(s)) return;
      while (buffer.length && pending.size < 3) {
        const available = buffer.length;
        const count = buffer[0].drain ? 1 : Math.min(available, available > 5 ? 6 : 1);
        let piece = buffer.splice(0, count);
        const divide = piece.findIndex((r) => r.drain);
        if (divide > 0) buffer.unshift(...piece.splice(divide));
        const last = piece[piece.length - 1];
        const key = ++seq;
        pending.set(key, {
          start: piece[0].start,
          end: last.end,
          gen,
          preview: true,
          unit: 0,
          rate: last.rate,
        });
        if (last.drain) {
          link.tell({
            op: "drain",
            key,
          });
          continue;
        }
        const len = piece.reduce((n, r) => n + r.pcm.length, 0),
          pcm = new Int16Array(len);
        let pos = 0;
        for (const f of piece) {
          pcm.set(f.pcm, pos);
          pos += f.pcm.length;
        }
        const bytes = new Uint8Array(pcm.buffer);
        let raw = "";
        for (let i = 0; i < bytes.length; i += 8192)
          raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
        link.tell({
          op: "pcm",
          key,
          pcm: btoa(raw),
          behind: buffer.length > 2,
        });
      }
    }
    function flush() {
      if (!savedSamples) return;
      const pcm = new Int16Array(savedSamples);
      let pos = 0;
      for (const f of frames) {
        pcm.set(f, pos);
        pos += f.length;
      }
      frames = [];
      savedSamples = 0;
      const rate = v.playbackRate || 1;
      buffer.push({
        start: Math.max(0, boundary - (pcm.length * rate) / 16000),
        end: boundary,
        pcm,
        rate,
      });
      if (buffer.length > 56) {
        // Never let an overrun turn into permanent lag.
        const fresh = buffer.slice(-9);
        reset();
        buffer = fresh;
        drop++;
        note("dropped");
      }
      sendFrames();
    }
    function finishAudio() {
      if (!heard || draining || closed || v.seeking) return;
      flush();
      draining = true;
      const end = v.currentTime;
      buffer.push({
        start: end,
        end,
        rate: v.playbackRate || 1,
        drain: true,
      });
      sendFrames();
    }
    function capture(ev) {
      if (
        !isCurrent(s) ||
        closed ||
        v.paused ||
        v.seeking ||
        v.ended ||
        v.readyState < 2 ||
        video() !== v
      )
        return;
      const p = player();
      if (!p || p.classList.contains("ad-showing") || p.classList.contains("ad-interrupting")) {
        if (lastPlay >= 0) reset();
        return;
      }
      const t = v.currentTime;
      if (lastPlay === t) return;
      if (lastPlay >= 0 && (t < lastPlay - 0.15 || t - lastPlay > 1.5)) reset();
      lastPlay = t;
      boundary = t;
      draining = false;
      if (!audioLogged) {
        note("audio");
        audioLogged = true;
      }
      const input = ev.inputBuffer.getChannelData(0),
        stride = ev.inputBuffer.sampleRate / 16000;
      const f = new Int16Array(Math.round(input.length / stride));
      let sum = 0;
      for (let j = 0; j < f.length; j++) {
        const a = Math.max(-1, Math.min(1, input[Math.floor(j * stride)] || 0));
        sum += a * a;
        f[j] = Math.round(a * 32767);
      }
      if (Math.sqrt(sum / f.length) > 0.0014) {
        heard = true;
        silent = 0;
      } else silent += f.length;
      if (!heard && silent > 16000 * 6 && silent < 16000 * 6 + f.length + 1)
        status(s, "当前没有可识别的讲话");
      // Keep short pauses in the audio stream so the recognizer can find word boundaries.
      frames.push(f);
      savedSamples += f.length;
      if (savedSamples >= 2048) flush();
    }
    try {
      ctx = new AudioContext({
        sampleRate: 16000,
        latencyHint: "interactive",
      });
      const resume = ctx.resume();
      if (startPaused && !ready) status(s, "正在加载英语模型，就绪后自动播放 · 也可直接播放");
      stream = v.captureStream();
      const deadline = performance.now() + 16000;
      while (isCurrent(s) && !stream.getAudioTracks().length && performance.now() < deadline)
        await new Promise((r) => setTimeout(r, 80));
      if (!isCurrent(s)) return;
      const tracks = stream.getAudioTracks();
      if (!tracks.length) throw Error("当前视频没有可读取的音轨");
      for (const tr of stream.getVideoTracks()) tr.stop();
      source = ctx.createMediaStreamSource(new MediaStream(tracks));
      process = ctx.createScriptProcessor(1024, 1, 1);
      keep = ctx.createGain();
      keep.gain.value = 0;
      process.onaudioprocess = capture;
      source.connect(process);
      process.connect(keep);
      keep.connect(ctx.destination);
      await resume;
      if (!isCurrent(s)) return;
      s.watchdog = setTimeout(() => {
        if (!audioLogged && isCurrent(s) && !v.paused)
          status(s, "暂未检测到视频声音 · 请播放有语音的片段");
      }, 5500);
    } catch (ex) {
      if (isCurrent(s)) {
        end();
        error("无法读取当前视频音轨 · " + (ex?.name || "请重试"));
      }
    }
  }
  function reconnectText(s, preserve = false) {
    const cached = preserve ? s.translated : null;
    s.closeLocal?.();
    s.textLink = null;
    try {
      feed(s);
      if (cached) s.translated = cached;
      update();
    } catch {
      status(s, "本机翻译暂不可用，已保留英文稿");
    }
  }
  function feed(s) {
    if (s.textLink || !chrome.runtime.connect) return;
    s.translated = new Map();
    s.sending = new Map();
    s.serial = 0;
    s.missed = new Map();
    s.textMode = true;
    s.sharpen = new Map();
    s.noMore = false;
    s.aheadUntil = 0;
    s.lastTime = video()?.currentTime;
    const link = localPort(s, "text", (m) => {
      if (m.type === "ready") s.ready = true;
      else if (m.type === "line") {
        const original = s.sending.get(m.key);
        s.sending.delete(m.key);
        if (original && (!m.zh || !m.en)) s.missed.set(original, performance.now() + 5000);
        if (original && m.zh && m.en) {
          s.translated.set(original, {
            en: original,
            zh: ffMtChinese(m.zh),
          });
          if (s.translated.size > 260) s.translated.delete(s.translated.keys().next().value);
          if (
            !s.noMore &&
            !s.enhancing &&
            !s.wantNotes &&
            s.preset !== "local" &&
            settings.ai &&
            m.lang === "en" &&
            original.length <= 500 &&
            !/^\s*[\[(][^\])]{1,60}[\])]\s*$/.test(original) &&
            /[a-z]{2}/i.test(original)
          ) {
            s.sharpen.set(m.key, original);
            if (s.sharpen.size > 32) s.sharpen.delete(s.sharpen.keys().next().value);
            link.tell({
              op: "polish",
              key: m.key,
            });
          }
        }
      } else if (m.type === "polish") {
        if (m.state === "offline" || m.state === "allowance") {
          s.noMore = true;
          s.sharpen.clear();
          message.textContent =
            m.state === "allowance"
              ? "额度不足或无法确认，已切回本机翻译。"
              : "大模型暂不可用，已保留本机翻译。";
        }
        if (m.state === "ready")
          message.textContent =
            (s.preset === "astra" ? "6.3 Astra" : "Sol") + " 已连接 · 按播放位置分段翻译";
      } else if (m.type === "precise" && Array.isArray(m.items) && settings.ai && s.preset !== "local") {
        for (const x of m.items) {
          const text = s.sharpen.get(x.key);
          s.sharpen.delete(x.key);
          if (
            text &&
            x.lang === "en" &&
            typeof x.target === "string" &&
            x.target.trim() &&
            x.target.length <= 800 &&
            s.translated.has(text)
          )
            s.translated.set(text, {
              en: text,
              zh: x.target,
            });
        }
      }
      if (isCurrent(s)) update();
    });
    s.textLink = link;
    s.closeLocal = link.close;
  }
  function windowTranslate(s, src, at, sec) {
    if (!s.textLink || s.audioMode) return;
    if (s.lastTime != null && Math.abs(sec - s.lastTime) > 7) {
      s.textLink.tell({
        op: "reset",
      });
      s.sending.clear();
      s.sharpen.clear();
      s.aheadUntil = 0;
    }
    s.lastTime = sec;
    const now = plain(src);
    const start = at >= 0 ? at : s.cues.findIndex((c) => c.endMs > sec * 1e3);
    // Refill a short contiguous block when the previous one has two cues left.
    // A rolling one-cue window would send a separate model turn for nearly every line.
    const batch = s.preset !== "local" && !s.enhancing && !s.noMore;
    if (!batch || !s.aheadUntil || start >= s.aheadUntil || start < s.aheadUntil - 9)
      s.aheadUntil = start + 6;
    else if (start + 2 >= s.aheadUntil) s.aheadUntil += 6;
    const next =
      start < 0 ? [] : s.cues.slice(start, s.aheadUntil).map((c) => plain(c.text || c.english));
    const inflight = new Set(s.sending.values());
    for (const line of [now, ...next]) {
      if (s.sending.size >= 2) break;
      if (
        !line ||
        s.translated.has(line) ||
        inflight.has(line) ||
        s.missed.get(line) > performance.now()
      )
        continue;
      const key = ++s.serial;
      s.sending.set(key, line);
      inflight.add(line);
      s.textLink.tell({
        op: "text",
        key,
        text: ffMtInput(line),
      });
    }
    return s.translated.get(now);
  }
  function startMode(s) {
    if (s.mode === "none" || s.mode === "other" || s.mode === "zh") {
      if (chrome.runtime.connect) {
        void listen(s);
        return;
      }
      end();
      error(
        s.mode === "none"
          ? "这条视频没有可选 CC，画面文字无法作为英文字幕读取。"
          : "这条视频没有英文字幕轨。",
      );
      return;
    }
    status(s, "正在读取英文字幕 · 可直接播放");
    feed(s);
    s.lateTrack = setTimeout(async () => {
      if (!isCurrent(s) || s.cues.length) return;
      const a = await chrome.runtime
        .sendMessage({
          type: "ffQuickTimeline",
          videoId: s.id,
        })
        .catch(() => null);
      if (isCurrent(s) && !s.cues.length) track(s.id, a);
    }, 450);
  }
  function onTrack(s) {
    if (!s.input && s.cues.length)
      s.input = {
        videoId: s.id,
        durationMs: Math.round(video()?.duration * 1000),
        track: true,
        cues: s.cues,
      };
    status(s, s.textLink ? "正在预译后续字幕" : "已取得英文字幕");
  }
  function renderPreview(s, english, at, sec) {
    if (s.textLink) {
      const source = english || (!s.cues.length ? nativeEnglish() : "");
      const text = windowTranslate(s, source, at, sec);
      if (text) {
        if (!s.firstShown)
          status(
            s,
            s.transcript
              ? s.transcript + " · 已开启提前翻译" + (s.enhancing ? " · Codex 精译中" : "")
              : s.preset === "local" || s.failed
                ? "本机双语字幕"
                : "双语字幕 · 分段精译",
          );
        output(s, text.en, text.zh);
      } else output(s, source);
      return;
    }
    const c = currentNative();
    const translated = c && /[一-鿿]/.test(c) ? c : "";
    if (translated && english) {
      if (!s.firstShown) status(s, "双语预览");
      output(s, english, translated);
    } else output(s, english);
  }
  function fallback(s, access) {
    if (s.textLink) {
      if (s.cues.length || s.firstShown) {
        status(s, "已切换到本机双语字幕");
        return;
      }
      if (access) {
        void listen(s);
        return;
      }
      status(s, "本机预览 · 继续读取播放器字幕");
      return;
    }
    if (s.cues.length)
      status(s, s.firstShown ? "保留 YouTube 双语预览" : "已保留英文字幕 · 尚未取得即时中文");
    else {
      end();
      if (access) error("这次未读到英文字幕。请确认播放器提供可用的英文 CC。");
    }
  }
  return {
    start,
    failed,
    track,
    partial,
    complete,
    end,
    update,
    onNoteStatus,
    notesInput,
    noteProgress,
    renderNotes,
    notesRunning: () => notesBusy,
    stopNotes,
    running: () => !!state,
  };
}
(() => {
  const downloadErrors = {
    verification:
      "YouTube requires verification for subtitle downloads. Check English CC in the player.",
    limited: "YouTube is rate-limiting subtitle downloads. Try again later.",
    rejected: "YouTube rejected the request. Check for a yt-dlp update and retry.",
    missing: "No English subtitles were downloaded. Check English CC in the player.",
    unreadable: "The downloaded subtitles are unreadable. Try updating yt-dlp.",
    timedOut: "Timed out while downloading captions",
    failed: "Subtitle download failed. Check your connection and retry.",
  };
  function isCaptionError(e) {
    return (
      Object.values(downloadErrors).includes(e) ||
      e === "No matching SRT or VTT captions found" ||
      e === "YouTube requires sign-in. Try the captions in the YouTube player."
    );
  }
  function errorMessage(e) {
    return e instanceof Error && e.message ? e.message : void 0;
  }
  function extensionInvalidated(e) {
    return errorMessage(e)?.includes("Extension context invalidated") ?? false;
  }
  function cleanTitle(e) {
    return e?.replace(/\s+/g, " ").trim() || void 0;
  }
  function describeHelperError(e) {
    const t = errorMessage(e);
    return extensionInvalidated(e)
      ? "Extension was reloaded. Refresh this YouTube tab."
      : t || "Local helper failed";
  }
  function createLibraryActions(e, t) {
    return {
      enqueueVideo(n, r = {}) {
        try {
          e.sendMessage(
            {
              type: "enqueueVideo",
              videoId: n.videoId,
              url: n.url,
              title: n.title,
            },
            (o) => {
              const i = e.lastError;
              if (i) {
                r.onError?.(i.message ?? "Local helper failed");
                return;
              }
              if (!o || !o.ok) {
                r.onError?.(o?.message ?? "Local helper failed");
                return;
              }
              r.onSuccess?.(o.type === "queueJob" ? o.message : "Queued");
            },
          );
        } catch (o) {
          r.onError?.(describeHelperError(o));
        }
      },
      markVideoWatched(n) {
        try {
          const r = cleanTitle(n.title ?? t.fallbackTitle());
          e.sendMessage(
            {
              type: "markCachedVideoWatched",
              videoId: n.videoId,
              captionLanguage: n.captionLanguage,
              ...(r
                ? {
                    title: r,
                  }
                : {}),
            },
            () => {},
          );
        } catch {}
      },
      rememberContextMenuLink(n) {
        try {
          e.sendMessage(
            {
              type: "rememberContextMenuLink",
              videoId: n.videoId,
              url: n.url,
              title: n.title,
            },
            () => {},
          );
        } catch {}
      },
    };
  }
  function bindVideoBookmark(e, t, n) {
    const r = e.querySelector("#ff-save-video");
    let o,
      i = 0;
    const l = e.createElement("button");
    ((l.type = "button"),
      (l.id = "ff-bookmark-inline"),
      (l.onclick = () => {
        t() === o ? r.click() : h();
      }));
    const u = e.getElementById("ff-panel");
    function a() {
      const f = u?.lang === "zh-CN";
      ((l.lang = f ? "zh-CN" : "en"), (l.disabled = r.disabled));
      const b = r.dataset.saved === "true";
      ((l.dataset.saved = String(b)),
        (l.textContent = b
          ? f
            ? "✓ 已收藏 · 视频库 ↗"
            : "✓ Saved · Library ↗"
          : f
            ? "＋ 收藏到 FluentFrame Plus"
            : "＋ Save to FluentFrame Plus"),
        (l.title = r.title));
    }
    const c = new MutationObserver(a);
    (c.observe(r, {
      attributes: true,
      attributeFilter: ["disabled", "title", "data-saved"],
    }),
      u &&
        c.observe(u, {
          attributes: true,
          attributeFilter: ["lang"],
        }));
    function s() {
      if (!o) {
        l.remove();
        return;
      }
      if (l.isConnected) return;
      const f = e.querySelector("ytd-watch-metadata #title h1");
      f && (a(), f.after(l));
    }
    function d(f) {
      ((r.dataset.saved = String(f)),
        (r.querySelector("span").textContent = f ? "Saved ↗" : "Save to Library"),
        (r.title = f ? "Open Library" : "Save to Library"),
        r.setAttribute("aria-label", r.title),
        (r.disabled = false));
    }
    function h() {
      const f = t();
      if (f === o) {
        o && !l.isConnected && !e.hidden && s();
        return;
      }
      ((o = f), (r.disabled = true), s());
      const b = ++i;
      if (((r.hidden = !o), !o)) return;
      const S = "savedVideo:" + o;
      (d(false),
        (r.disabled = true),
        n.local.get(S).then(
          (C) => {
            b === i && d(!!C[S]);
          },
          () => {
            b === i && d(false);
          },
        ));
    }
    async function p(f) {
      const b = f.target;
      if (
        !(b instanceof HTMLVideoElement) ||
        b !== e.querySelector("#movie_player video,.html5-video-player video") ||
        !o ||
        t() !== o ||
        r.dataset.saved !== "true" ||
        b.closest(".ad-showing") ||
        !Number.isFinite(b.currentTime)
      )
        return;
      const S = "savedVideo:" + o,
        C = b.ended ? 0 : Math.floor(b.currentTime);
      try {
        const k = (await n.local.get(S))[S];
        if (!k || o !== t() || S !== "savedVideo:" + o) return;
        const g = cleanTitle(e.querySelector("ytd-watch-metadata h1")?.textContent);
        (g && k.title === o && !k.custom && (k.title = g.slice(0, 300)),
          await n.local.set({
            [S]: {
              ...k,
              position: C,
            },
          }));
      } catch {}
    }
    return (
      e.addEventListener("pause", p, true),
      e.addEventListener("ended", p, true),
      n.onChanged.addListener((f, b) => {
        const S = f["savedVideo:" + o];
        b === "local" && S && o && (i++, d(!!S.newValue));
      }),
      r.addEventListener("click", async () => {
        if (!o || o !== t()) return h();
        const f = ++i;
        r.disabled = true;
        const b = r.dataset.saved === "true";
        try {
          if (b) {
            if (
              !(await chrome.runtime.sendMessage({
                type: "openVideoLibrary",
              }))
            )
              throw Error("Library unavailable");
          } else {
            const S =
                cleanTitle(e.querySelector("ytd-watch-metadata h1")?.textContent) ??
                cleanTitle(e.title) ??
                o,
              C = "savedVideo:" + o,
              k = await n.local.get(C);
            if (i !== f) return;
            if (k[C]) return d(true);
            await n.local.set({
              ["savedVideo:" + o]: {
                videoId: o,
                title: S.slice(0, 300),
                savedAt: Date.now(),
              },
            });
          }
          i === f && d(true);
        } catch {
          if (i !== f) return;
          (d(b),
            (r.querySelector("span").textContent = "Retry"),
            (r.title = "Could not access Library. Refresh the tab and retry."));
        }
      }),
      h(),
      h
    );
  }
  function createChromeTranslator(e, t, n, r, o) {
    let i = 0,
      l,
      u,
      a,
      c = false,
      s = "",
      d = "";
    const h = e.createElement("div");
    ((h.id = "ff-live"), h.setAttribute("aria-live", "polite"));
    function p() {
      (i++,
        a?.abort(),
        (a = void 0),
        u?.destroy(),
        (u = void 0),
        l && o?.(false),
        (l = void 0),
        (c = false),
        (s = d = ""),
        h.remove());
    }
    async function f(S, C) {
      p();
      const k = i;
      ((l = S), o?.(true), r("Preparing Chrome translation…"));
      try {
        if (!t.Translator)
          throw Error("Chrome Translator API unavailable. Check your desktop Chrome version.");
        const g = {
            sourceLanguage: "en",
            targetLanguage: C,
          },
          M = await t.Translator.availability(g);
        if (M === "unavailable") throw Error("This language pair is unavailable in Chrome.");
        if (k !== i) return;
        (M !== "available" && r("Preparing Chrome language pack. Press Stop to cancel."),
          (a = new AbortController()));
        const L = await t.Translator.create({
          ...g,
          signal: a.signal,
        });
        if (k !== i || n() !== S) {
          L.destroy();
          return;
        }
        ((a = void 0), (u = L), r("Live translation on · Use English CC"));
      } catch (g) {
        k === i &&
          (p(),
          r(
            g instanceof Error && g.name === "Error"
              ? g.message
              : "Start translation on the YouTube page to download the Chrome language pack.",
          ));
      }
    }
    function b(S) {
      if (!l) return;
      if (n() !== l || S?.ended) {
        p();
        return;
      }
      if (!S || !u) {
        (h.remove(), (s = d = ""));
        return;
      }
      const C = S.closest("#movie_player,.html5-video-player") ?? S.parentElement;
      if (!C) return;
      let k = Array.from(C.querySelectorAll(".ytp-caption-segment"), (M) => M.textContent)
        .join(" ")
        .trim();
      if (!k) {
        for (const M of Array.from(S.textTracks ?? []))
          if (
            !(M.mode === "disabled" || !/^en(-|$)/i.test(M.language)) &&
            ((k = Array.from(M.activeCues ?? [], (L) => L.text)
              .join(" ")
              .trim()),
            k)
          )
            break;
      }
      if (
        (C.classList.contains("ad-showing") && (k = ""), s !== k && ((s = k), (d = ""), h.remove()), !k)
      )
        return;
      if (d) {
        if (
          e.getElementById("ff-chinese")?.hidden ||
          e.getElementById("ff-chinese")?.textContent ||
          e.getElementById("ff-root")?.dataset.overlayHidden === "true"
        ) {
          h.remove();
          return;
        }
        h.parentElement !== C && ((h.textContent = d), C.appendChild(h));
        return;
      }
      if (c) return;
      c = true;
      const g = i;
      u.translate(k)
        .then(
          (M) => {
            g === i && s === k && n() === l && (d = M);
          },
          () => {
            g === i && (p(), r("Chrome translation failed. Start again to retry."));
          },
        )
        .finally(() => {
          g === i && (c = false);
        });
    }
    return {
      start: f,
      stop: p,
      update: b,
      active: () => !!l,
    };
  }
  // Use only anonymous timings from this page to estimate remaining work.
  const generationSamples = [];
  function recentTimings() {
    return generationSamples;
  }
  function recordTiming(_window, sample) {
    generationSamples.unshift(sample);
    if (generationSamples.length > 20) generationSamples.pop();
  }
  function formatSeconds(e) {
    const t = Math.max(1, Math.round(e / 1e3));
    return t < 60 ? `${t}s` : `${Math.round(t / 60)}m`;
  }
  function estimateDuration(e, t, n) {
    const r = recentTimings(e)
      .filter((l) => l.status === "success" && l.elapsedMs > 0 && !l.cached && l.engine === t)
      .filter((l) => !n || !l.duration || (l.duration < n * 2 && l.duration > n / 2))
      .slice(0, 10);
    if (r.length === 0) return;
    const o = r
        .map((l) => (n && l.duration ? (l.elapsedMs * n) / l.duration : l.elapsedMs))
        .sort((l, u) => l - u),
      i = Math.floor(o.length / 2);
    return formatSeconds((o[i] + o[Math.floor((o.length - 1) / 2)]) / 2);
  }
  function describePhase(e) {
    return e < 4e3
      ? "Checking cache and captions"
      : e < 12e3
        ? "Preparing caption batches"
        : e < 9e4
          ? "Generating local batches"
          : "Still generating long-video batches";
  }
  function formatProgress(e, t, n = Date.now()) {
    const r = Math.max(0, n - e),
      o = t ? `ETA about ${t}` : "ETA after first successful run";
    return `${describePhase(r)} · elapsed ${formatSeconds(r)} · ${o}`;
  }
  function createGenerationController(e) {
    let t = 0,
      n,
      r,
      o = e.currentVideoId();
    function i() {
      n !== void 0 &&
        ((e.win.clearInterval ?? e.doc.defaultView?.clearInterval ?? globalThis.clearInterval)(n),
        (n = void 0));
    }
    function l(g, M) {
      const L = formatProgress(g, M);
      return r?.statusPrefix ? `${r.statusPrefix} · ${L}` : L;
    }
    function u(g, M) {
      (i(),
        e.ui.setProgress(l(g, M)),
        (n = e.win.setInterval(() => {
          e.ui.setProgress(l(g, M));
        }, 1e3)));
    }
    function a() {
      const g = e.doc.querySelector("video")?.duration;
      return g && Number.isFinite(g) && g > 0 ? g : void 0;
    }
    function c(g, M, L, q = false) {
      const m = a(),
        y = e.engine?.(),
        A = Date.now(),
        F = Math.max(0, A - M);
      return (
        recordTiming(e.win, {
          elapsedMs: F,
          ...(y
            ? {
                engine: y,
              }
            : {}),
          ...(m
            ? {
                duration: m,
              }
            : {}),
          ...(q
            ? {
                cached: q,
              }
            : {}),
          status: L,
        }),
        F
      );
    }
    function s() {
      r &&
        (t++,
        (r.disconnecting = true),
        r.request?.disconnect(),
        (r = void 0),
        e.onRunning?.(false),
        i());
    }
    function d(g, M) {
      const L = e.currentVideoId();
      return g !== t || L !== M;
    }
    function h(g, M, L) {
      (s(), c(g, M, "failed"), e.ui.setError(L), e.onFailure?.(L));
    }
    function p(g, M, L, q = false) {
      s();
      const m = c(g, M, "success", q);
      (e.ui.setResult(
        L,
        `${L.sourceDigest && !L.phrases.length ? "Translated" : "Learning"} subtitles ready in ${formatSeconds(m)}`,
      ),
        e.onComplete?.("complete", L.phrases.length > 0),
        e.markVideoWatched?.(L.videoId, L.sourceLanguage),
        e.reconcilePlayerUi());
    }
    function f(g, M, L, q) {
      (s(), c(g, M, "failed"));
      const m = q.fallbackReason ? `: ${q.fallbackReason}` : "",
        y = /^Learning captions pending: (\d+)\/(\d+)$/.exec(q.fallbackReason ?? ""),
        A = y
          ? `Study notes · ${Number(y[2]) - Number(y[1])}/${y[2]} ready. Generate again to retry ${y[1]}.`
          : q.mode === "sourceFallback"
            ? `Source subtitles only${m}`
            : `Partial subtitles saved${m}`;
      (e.ui.setResult(L, A),
        e.onComplete?.("partial", L.phrases.length > 0),
        e.markVideoWatched?.(L.videoId, L.sourceLanguage),
        e.reconcilePlayerUi());
    }
    function b(g, M) {
      if (g.localResult || g.remoteResult) return "Opening saved captions";
      const L = M ?? g.totalBatches;
      return g.partialResult
        ? "Resuming · " + g.cachedBatches + (L ? "/" + L : "") + " saved"
        : "Preparing current captions";
    }
    function S(g, M, L, q) {
      const m = e.generationClient.start(g, {
        onProgress(y) {
          d(M, g) ||
            (ffQ?.noteProgress(y),
            y.cache
              ? ((r = r && {
                  ...r,
                  cache: y.cache,
                }),
                (r = r && {
                  ...r,
                  statusPrefix: b(y.cache, y.totalBatches),
                }))
              : r && !y.totalBatches && (r.statusPrefix = y.message),
            e.ui.setProgress(l(L, q)));
        },
        onPartialResult(y) {
          if (d(M, g)) return;
          ffQ?.partial(y.subtitles);
          ffQ?.renderNotes(y, "stream");
          e.ui.setResult(y, "Learning subtitles streaming...");
          const A = (e.doc.querySelector("video")?.currentTime ?? 0) * 1e3;
          let F = A,
            W = 0,
            j = false;
          for (const Y of y.subtitles)
            (Y.chinese && W++,
              !(Y.endMs <= A || j) && (Y.chinese ? (F = Math.max(F, Y.endMs)) : (j = true)));
          e.onProgress?.(W, y.subtitles.length);
          const H = F > A ? formatSeconds(F - A) + " ahead" : "Preparing current captions";
          (r && (r.statusPrefix = H + " · " + W + "/" + y.subtitles.length + " translated"),
            e.ui.setProgress(l(L, q)),
            e.reconcilePlayerUi());
        },
        onResult(y, A) {
          if (!d(M, g)) {
            ffQ?.renderNotes(
              y,
              ["partialFallback", "sourceFallback"].includes(A?.mode) ? "partial" : "complete",
              A?.fallbackReason,
            );
            if (A?.mode === "partialFallback" || A?.mode === "sourceFallback") {
              f(g, L, y, A);
              return;
            }
            p(g, L, y, A?.cacheHit);
          }
        },
        onError(y) {
          d(M, g) || h(g, L, y);
        },
        onDisconnect() {
          !r ||
            r.requestSequence !== M ||
            r.disconnecting ||
            (s(),
            e.ui.setError("Local helper disconnected before generation finished."),
            e.onFailure?.("Local helper disconnected"));
        },
      });
      r?.requestSequence === M ? (r.request = m) : m.disconnect();
    }
    function C(g) {
      if (r?.videoId === g) {
        e.ui.setProgress(
          `Already generating this video · ${l(r.startedMs, estimateDuration(e.win, e.engine?.(), a()))}`,
        );
        return;
      }
      (s(), (o = g));
      const M = t + 1;
      t = M;
      const L = Date.now(),
        q = estimateDuration(e.win, e.engine?.(), a());
      ((r = {
        videoId: g,
        requestSequence: M,
        startedMs: L,
        disconnecting: false,
      }),
        e.ui.clearResult(
          q
            ? `Generating learning subtitles... ETA about ${q}`
            : "Generating learning subtitles... ETA after first run",
        ),
        e.onRunning?.(true),
        u(L, q),
        S(g, M, L, q));
    }
    function k(g) {
      g !== o && ((o = g), (t += 1), s(), e.ui.clearResult("Ready"));
    }
    return {
      active: () => !!r,
      start: C,
      cancel: s,
      handleNavigation: k,
    };
  }
  function at(e, t) {
    const { result: n } = t;
    if (!t.delta) return n;
    if (
      !e ||
      e.videoId !== n.videoId ||
      e.workflowVersion !== n.workflowVersion ||
      e.sourceLanguage !== n.sourceLanguage
    )
      throw Error("Missing subtitle snapshot");
    const r = new Map(n.subtitles.map((u) => [u.id, u])),
      o = e.phrases
        .filter((u) => !r.has(u.cueId))
        .concat(n.phrases)
        .sort((u, a) => u.cueId - a.cueId);
    let i = 0;
    const l = e.subtitles.map((u) => {
      const a = r.get(u.id);
      if (!a) return u;
      if (u.startMs !== a.startMs || u.endMs !== a.endMs) throw Error("Subtitle timing changed");
      return (i++, a);
    });
    if (i !== n.subtitles.length) throw Error("Unknown subtitle update");
    return {
      ...n,
      subtitles: l,
      phrases: o,
    };
  }
  function Me(e) {
    return extensionInvalidated(e)
      ? "Extension was reloaded. Refresh this YouTube tab."
      : "Local helper failed";
  }
  function dispatchGenerationEvent(e, t, n) {
    if (!t || !t.ok) {
      n.onError(t?.message ?? "Local helper failed");
      return;
    }
    if (t.type === "progress") {
      n.onProgress({
        message: t.progress.message,
        ...(t.progress.completedBatches === void 0
          ? {}
          : {
              completedBatches: t.progress.completedBatches,
            }),
        ...(t.progress.totalBatches === void 0
          ? {}
          : {
              totalBatches: t.progress.totalBatches,
            }),
        ...(t.progress.activeBatch === void 0
          ? {}
          : {
              activeBatch: t.progress.activeBatch,
            }),
        ...(t.progress.cache === void 0
          ? {}
          : {
              cache: t.progress.cache,
            }),
      });
      return;
    }
    if (t.type === "partialResult" && t.result.videoId === e) {
      n.onPartialResult(t.result, {
        completedBatches: t.completedBatches,
        totalBatches: t.totalBatches,
      });
      return;
    }
    t.type === "result" &&
      t.result.videoId === e &&
      n.onResult(t.result, {
        ...(t.mode
          ? {
              mode: t.mode,
            }
          : {}),
        ...(t.cacheHit === void 0
          ? {}
          : {
              cacheHit: t.cacheHit,
            }),
        ...(t.fallbackReason
          ? {
              fallbackReason: t.fallbackReason,
            }
          : {}),
      });
  }
  function createGenerationStream(e, t) {
    return {
      start(n, r) {
        if (e.connect)
          try {
            const o = e.connect({
              name: "fluent-frame-process-video",
            });
            let i;
            o.onMessage.addListener((d) => {
              const h = d;
              if (h?.type === "ffQuickTrack" && h.videoId === n) {
                ffQ?.track(n, h.cues);
                return;
              }
              if (h?.type === "partialResult" && h.result.videoId === n) {
                try {
                  i = at(i, h);
                } catch {
                  r.onError("Subtitle stream out of sync. Start again.");
                  return;
                }
                r.onPartialResult(i, {
                  completedBatches: h.completedBatches,
                  totalBatches: h.totalBatches,
                });
                return;
              }
              dispatchGenerationEvent(n, h, r);
            });
            const l = () => Math.round((t?.querySelector("video")?.currentTime ?? 0) * 1e3);
            let u = l();
            const a = (d) => {
                d.target === t?.querySelector("video") && Math.abs(l() - u) >= 15e3 && c();
              },
              c = () => {
                u = l();
                try {
                  o.postMessage({
                    type: "seek",
                    positionMs: l(),
                  });
                } catch {
                  s();
                }
              },
              s = () => {
                (t?.removeEventListener("seeked", c, true),
                  t?.removeEventListener("timeupdate", a, true));
              };
            return (
              o.onDisconnect.addListener(() => {
                (e.lastError, s(), r.onDisconnect());
              }),
              o.postMessage({
                type: "processCurrentVideoStream",
                videoId: n,
                ...(ffQ?.notesInput(n)
                  ? {
                      ffExplicit: true,
                      ffNotesTrack: ffQ.notesInput(n),
                    }
                  : {}),
                ...(t
                  ? {
                      positionMs: l(),
                      captionUpdates: true,
                    }
                  : {}),
              }),
              t?.addEventListener("seeked", c, true),
              t?.addEventListener("timeupdate", a, true),
              {
                disconnect() {
                  (s(), o.disconnect());
                },
              }
            );
          } catch (o) {
            return (
              r.onError(Me(o)),
              {
                disconnect() {},
              }
            );
          }
        try {
          e.sendMessage(
            {
              type: "processCurrentVideo",
              videoId: n,
            },
            (o) => {
              const i = e.lastError;
              if (i) {
                r.onError(i.message ?? "Local helper failed");
                return;
              }
              dispatchGenerationEvent(n, o, r);
            },
          );
        } catch (o) {
          r.onError(Me(o));
        }
        return {
          disconnect() {},
        };
      },
    };
  }
  function de(e, t) {
    if (!t || typeof t != "object") return;
    const { word: n, ipa: r } = t;
    if (typeof n != "string" || typeof r != "string" || n.length > 48 || r.length > 80) return;
    const o = e
      .match(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}]+)*/gu)
      ?.find((l) => l.toLowerCase() === n.trim().toLowerCase());
    if (!o || !/^[a-z]{2,}$/i.test(o)) return;
    const i = r.trim().replace(/^\/(.+)\/$/, "$1");
    if (
      !(
        !/^[ɑæɒɔəɚɛɜɝɪʊʌaeiouɐɡgpbtdkfθvðszʃʒhmnŋlɹrwjɾʔˈˌː.͡]+$/u.test(i) ||
        !/[ɑæɒɔəɚɛɜɝɪʊʌaeiouɐ]/u.test(i) ||
        /[ˈˌ.]$|[ˈˌ.]{2}/u.test(i) ||
        i === o.toLowerCase()
      )
    )
      return {
        word: o,
        ipa: i,
      };
  }
  function st(e) {
    if (typeof e != "string" || !/^[A-Za-z0-9_-]{11}$/.test(e))
      throw new Error("Invalid YouTube video ID");
    return e;
  }
  function lt(e) {
    return /^[A-Za-z0-9_.:-]{1,240}$/.test(e) && !e.includes("..");
  }
  function requireNoteString(e) {
    if (typeof e != "string" || e.trim().length === 0) throw new Error("Invalid personal notes");
    return e;
  }
  function requireNoteNumber(e) {
    if (typeof e != "number" || !Number.isFinite(e) || e < 0) throw new Error("Invalid personal notes");
    return e;
  }
  function parseUsageNote(e) {
    if (!e || typeof e != "object") throw new Error("Invalid personal notes");
    const t = e;
    return {
      term: requireNoteString(t.term),
      question: requireNoteString(t.question),
      explanation: requireNoteString(t.explanation),
    };
  }
  function parseUsageNotes(e) {
    if (e !== void 0) {
      if (!Array.isArray(e)) throw new Error("Invalid personal notes");
      return e.map(parseUsageNote);
    }
  }
  function parsePersonalNote(e, t) {
    if (!e || typeof e != "object") throw new Error("Invalid personal notes");
    const n = e,
      r = requireNoteString(n.id);
    if (!lt(r)) throw new Error("Invalid personal notes");
    const o = parseUsageNotes(n.usageNotes),
      i = requireNoteString(n.phrase),
      l = de(i, n.pronunciation);
    return {
      id: r,
      videoId: t(n.videoId),
      cueId: requireNoteNumber(n.cueId),
      startMs: requireNoteNumber(n.startMs),
      sentenceEnglish: requireNoteString(n.sentenceEnglish),
      sentenceChinese: requireNoteString(n.sentenceChinese),
      phrase: i,
      ...(l
        ? {
            pronunciation: l,
          }
        : {}),
      meaningZh: requireNoteString(n.meaningZh),
      explanationEn: requireNoteString(n.explanationEn),
      ...(o
        ? {
            usageNotes: o,
          }
        : {}),
      savedAt: requireNoteString(n.savedAt),
    };
  }
  function ft(e) {
    if (!Array.isArray(e)) throw new Error("Invalid personal notes");
    return e.map((t) => parsePersonalNote(t, st));
  }
  function Ie(e) {
    const t = errorMessage(e);
    return extensionInvalidated(e)
      ? "Extension was reloaded. Refresh this YouTube tab."
      : t || "Local helper failed";
  }
  function xe(e, t) {
    return e ? (t(new Error(e.message ?? "Local helper failed")), true) : false;
  }
  function Pe(e, t) {
    return e?.ok ? false : (t(new Error(e?.message ?? "Local helper failed")), true);
  }
  function createNotesStore(e) {
    let t;
    const n = typeof chrome < "u" && chrome.runtime?.id ? chrome.storage?.local : void 0;
    async function r() {
      const o = await n.get(
        typeof n.getKeys == "function" ? (await n.getKeys()).filter((l) => l.startsWith("note:")) : null,
      );
      return (
        (t = ft(
          Object.entries(o)
            .filter(([l]) => l.startsWith("note:"))
            .map(([, l]) => l),
        ).sort((l, u) => u.savedAt.localeCompare(l.savedAt))),
        t
      );
    }
    return {
      async load() {
        return n
          ? ((await n.get(["ffLocalLibraryV1", "ffLibraryStatus"])).ffLocalLibraryV1 ||
              (await chrome.runtime
                .sendMessage({
                  type: "syncLibrary",
                })
                .catch(() => {})),
            r())
          : new Promise((o, i) => {
              try {
                e.sendMessage(
                  {
                    type: "getPersonalNotes",
                  },
                  (l) => {
                    if (xe(e.lastError, i) || Pe(l, i)) return;
                    const u = l?.ok && l.type === "personalNotes" ? l.notes : [];
                    o(u);
                  },
                );
              } catch (l) {
                i(new Error(Ie(l)));
              }
            });
      },
      async save(o) {
        if (n && t) {
          const i = new Map(t.map((u) => [u.id, u])),
            l = {};
          for (const u of o)
            (JSON.stringify(i.get(u.id)) !== JSON.stringify(u) && (l["note:" + u.id] = u),
              i.delete(u.id));
          (Object.keys(l).length && (await n.set(l)),
            i.size && (await n.remove([...i.keys()].map((u) => "note:" + u))),
            (t = o));
          return;
        }
        return new Promise((i, l) => {
          try {
            e.sendMessage(
              {
                type: "savePersonalNotes",
                notes: o,
              },
              (u) => {
                xe(e.lastError, l) || Pe(u, l) || i();
              },
            );
          } catch (u) {
            l(new Error(Ie(u)));
          }
        });
      },
    };
  }
  function clamp(e, t, n) {
    return Math.min(Math.max(e, t), Math.max(t, n));
  }
  function bindDragControls({ doc: e, root: t, byId: n, onChange: r }) {
    let o;
    function i() {
      const s = e.defaultView;
      return {
        width: s?.innerWidth ?? e.documentElement.clientWidth,
        height: s?.innerHeight ?? e.documentElement.clientHeight,
      };
    }
    function l(s) {
      return n(s === "panel" ? "ff-panel" : s === "videoNow" ? "ff-video-now" : "ff-overlay");
    }
    function u(s, d) {
      if (!o) return;
      const h = l(o.target),
        p = o.target === "videoNow" ? h.closest(".html5-video-player") : null,
        f =
          p?.clientWidth && p.clientHeight
            ? {
                width: p.clientWidth,
                height: p.clientHeight,
              }
            : i(),
        b = clamp(o.startLeft + s - o.startMouseX, 8, f.width - o.width - 8),
        S = clamp(o.startTop + d - o.startMouseY, 8, f.height - o.height - 8);
      ((h.style.left = `${Math.round(b)}px`),
        (h.style.top = `${Math.round(S)}px`),
        (h.style.right = "auto"),
        (h.style.bottom = "auto"),
        o.target === "subtitle"
          ? ((h.style.transform = "none"), (t.dataset.subtitleDragged = "true"))
          : o.target === "videoNow"
            ? (t.dataset.videoNowDragged = "true")
            : (t.dataset.dragged = "true"),
        r?.());
    }
    function a() {
      ((o = void 0), t.removeAttribute("data-dragging"));
    }
    function c(s, d) {
      if (!(s instanceof MouseEvent) || s.button !== 0) return;
      const h = l(d),
        p = h.getBoundingClientRect(),
        f = d === "videoNow" ? h.closest(".html5-video-player") : null,
        b = f?.getBoundingClientRect();
      ((o = {
        target: d,
        startMouseX: s.clientX,
        startMouseY: s.clientY,
        startLeft: p.left - (b?.left ?? 0) - (f?.clientLeft ?? 0),
        startTop: p.top - (b?.top ?? 0) - (f?.clientTop ?? 0),
        width: p.width,
        height: p.height,
      }),
        (t.dataset.dragging = "true"),
        s.preventDefault());
    }
    return {
      bind() {
        (n("ff-panel")
          .querySelector(".ff-header")
          ?.addEventListener("mousedown", (s) => {
            s instanceof MouseEvent &&
              !(s.target instanceof Element && s.target.closest("button")) &&
              c(s, "panel");
          }),
          t.querySelector(".ff-caption-card")?.addEventListener("mousedown", (s) => {
            s instanceof MouseEvent && c(s, "subtitle");
          }),
          n("ff-video-now").addEventListener("mousedown", (s) => {
            if (s.target instanceof Element && s.target.closest("button")) return;
            const d = n("ff-video-now").getBoundingClientRect();
            (d.width && s.clientX >= d.right - 16 && s.clientY >= d.bottom - 16) ||
              (s instanceof MouseEvent && c(s, "videoNow"));
          }),
          e.addEventListener("mousemove", (s) => {
            u(s.clientX, s.clientY);
          }),
          e.addEventListener("mouseup", a));
      },
    };
  }
  const Te = new Map(
    Object.entries({
      accidental: "ˌæksəˈdɛntəl",
      accidentally: "ˌæksəˈdɛntəli",
      affair: "əˈfɛr",
      adulation: "ˌædʒəˈleɪʃən",
      anticipation: "ænˌtɪsəˈpeɪʃən",
      apologize: "əˈpɑlədʒaɪz",
      apologise: "əˈpɑlədʒaɪz",
      apostrophe: "əˈpɑstrəfi",
      appreciate: "əˈpriʃieɪt",
      athletic: "æθˈlɛtɪk",
      audacious: "ɔˈdeɪʃəs",
      audience: "ˈɔdiəns",
      authentication: "ɔˌθɛntəˈkeɪʃən",
      awkward: "ˈɔkwɚd",
      boundaries: "ˈbaʊndəriz",
      business: "ˈbɪznəs",
      chaos: "ˈkeɪɑs",
      choir: "ˈkwaɪɚ",
      clinical: "ˈklɪnɪkəl",
      colleague: "ˈkɑliɡ",
      coincidence: "koʊˈɪnsədəns",
      composure: "kəmˈpoʊʒɚ",
      consecutive: "kənˈsɛkjətɪv",
      correspondence: "ˌkɔrəˈspɑndəns",
      courtesy: "ˈkɝtəsi",
      disbelief: "ˌdɪsbɪˈlif",
      desperate: "ˈdɛspərət",
      despicable: "dɪˈspɪkəbəl",
      embarrassed: "ɪmˈbɛrəst",
      embarrassing: "ɪmˈbɛrəsɪŋ",
      equation: "ɪˈkweɪʒən",
      essential: "ɪˈsɛnʃəl",
      exquisite: "ɪkˈskwɪzɪt",
      extraordinary: "ɪkˈstrɔrdəˌnɛri",
      eyebrow: "ˈaɪbraʊ",
      frenetic: "frəˈnɛtɪk",
      genre: "ˈʒɑnrə",
      hesitation: "ˌhɛzəˈteɪʃən",
      honorary: "ˈɑnəˌrɛri",
      horrendous: "hɔˈrɛndəs",
      integrity: "ɪnˈtɛɡrəti",
      intimidating: "ɪnˈtɪməˌdeɪtɪŋ",
      lingerie: "ˌlɑnʒəˈreɪ",
      magnificent: "mæɡˈnɪfəsənt",
      opportunity: "ˌɑpɚˈtunəti",
      oratorical: "ˌɔrəˈtɔrɪkəl",
      phenomenal: "fəˈnɑmənəl",
      physically: "ˈfɪzɪkəli",
      poise: "pɔɪz",
      possession: "pəˈzɛʃən",
      precision: "prɪˈsɪʒən",
      presidential: "ˌprɛzəˈdɛnʃəl",
      pronunciation: "prəˌnʌnsiˈeɪʃən",
      queue: "kju",
      refrigerator: "rɪˈfrɪdʒəˌreɪtɚ",
      responsibility: "rɪˌspɑnsəˈbɪləti",
      rhythm: "ˈrɪðəm",
      scenario: "səˈnɛrioʊ",
      sensational: "sɛnˈseɪʃənəl",
      spectacular: "spɛkˈtækjəlɚ",
      subtle: "ˈsʌtəl",
      symphony: "ˈsɪmfəni",
      thorough: "ˈθɝoʊ",
      though: "ðoʊ",
      throughout: "θruˈaʊt",
      tough: "tʌf",
      wholesome: "ˈhoʊlsəm",
    }),
  );
  function fe(e, t) {
    const n = e.match(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}]+)*/gu) ?? [],
      r = de(e, t);
    if (r) {
      const o = Te.get(r.word.toLowerCase()) ?? r.ipa;
      return (n.length > 1 ? r.word + " " : "") + "/" + o + "/";
    }
    for (const o of n) {
      const i = Te.get(o.toLowerCase());
      if (i) return (n.length > 1 ? o + " " : "") + "/" + i + "/";
    }
  }
  function Oe(e, t) {
    const n = fe(t.phrase, t.pronunciation);
    if (!n) return;
    const r = e.ownerDocument.createElement("div");
    ((r.className = "ff-pronunciation"), (r.lang = "en-US"), (r.textContent = "US · " + n), e.append(r));
  }
  function He(e, t) {
    if (!t || t.length === 0) return;
    const n = e.createElement("div");
    return (
      (n.className = "ff-usage-notes"),
      n.replaceChildren(
        ...t.map((r) => {
          const o = e.createElement("p"),
            i = e.createElement("strong");
          return ((i.textContent = `${r.question} `), o.append(i, e.createTextNode(r.explanation)), o);
        }),
      ),
      n
    );
  }
  function pt(e, t) {
    const n = e.createElement("article"),
      r = e.createElement("div"),
      o = e.createElement("div");
    return (
      (n.className = "ff-video-now-item"),
      (r.className = "ff-video-now-line ff-video-now-english"),
      (r.textContent = t.phrase),
      (o.className = "ff-video-now-line ff-video-now-chinese"),
      (o.textContent = t.meaningZh),
      n.append(r, o),
      n
    );
  }
  function mt(e, t) {
    const { phrase: n, variant: r, cue: o } = t,
      i = e.createElement("article"),
      l = e.createElement("div"),
      u = e.createElement("span"),
      a = e.createElement("p"),
      c = e.createElement("p"),
      s = e.createElement("div"),
      d = e.createElement("button"),
      h = e.createElement("button");
    if (
      ((i.className = r === "current" ? "ff-current-phrase-item" : "ff-phrase-item"),
      r === "history" &&
        ((i.dataset.phraseId = n.id),
        (i.dataset.cueId = String(n.cueId)),
        (i.dataset.known = String(!!t.known))),
      (l.className = r === "current" ? "ff-current-phrase-text" : "ff-phrase-text"),
      (l.textContent = n.phrase),
      (u.className = r === "current" ? "ff-current-phrase-meaning" : "ff-phrase-meaning"),
      (u.textContent = n.meaningZh),
      (a.className = r === "current" ? "ff-current-phrase-explanation" : "ff-phrase-explanation"),
      (a.textContent = n.explanationEn),
      (c.className = "ff-learning-context"),
      (c.textContent = o
        ? Math.floor(o.startMs / 6e4) +
          ":" +
          String(Math.floor(o.startMs / 1e3) % 60).padStart(2, "0") +
          "  " +
          o.english
        : ""),
      (s.className = r === "current" ? "ff-current-actions" : "ff-phrase-actions"),
      (d.type = "button"),
      (d.dataset.action = r === "current" ? "current-jump" : "jump"),
      (d.textContent = "Replay"),
      d.addEventListener("click", () => {
        o && t.onJump(o.startMs);
      }),
      (h.type = "button"),
      (h.className = "ff-note-button"),
      (h.dataset.action = "note"),
      (h.textContent = r === "current" ? "Add note" : "Note"),
      h.addEventListener("click", () => {
        o && t.onSave(o, n);
      }),
      r === "history")
    ) {
      const f = e.createElement("button"),
        b = e.createElement("button");
      ((f.type = "button"),
        (f.dataset.action = "copy"),
        (f.textContent = "Copy"),
        f.addEventListener("click", () => {
          t.onCopy(n.phrase);
        }),
        (b.type = "button"),
        (b.dataset.action = "known"),
        (b.textContent = t.known ? "Known" : "Mark known"),
        b.setAttribute("aria-pressed", String(!!t.known)),
        b.addEventListener("click", () => {
          const S = i.dataset.known !== "true";
          ((i.dataset.known = String(S)),
            (b.textContent = S ? "Known" : "Mark known"),
            b.setAttribute("aria-pressed", String(S)),
            t.onKnownChange(S ? "Known" : "Mark known"));
        }),
        s.append(d, f, h, b));
    } else s.append(d, h);
    const p = He(e, n.usageNotes);
    if (
      (i.append(l), Oe(i, n), i.append(u, a), n.noteZh?.trim() && n.noteZh.trim() !== n.meaningZh.trim())
    ) {
      const f = e.createElement("div");
      ((f.className = "ff-usage-notes"), (f.textContent = n.noteZh.trim()), i.append(f));
    }
    if ((p && i.append(p), o && "approximate" in o && o.approximate)) {
      const f = e.createElement("small");
      ((f.textContent = "Caption wording may differ"), i.append(f));
    }
    return (i.append(c, s), i);
  }
  function yt(e, t) {
    const { note: n } = t,
      r = e.createElement("article"),
      o = e.createElement("div"),
      i = e.createElement("span"),
      l = e.createElement("div"),
      u = e.createElement("p"),
      a = e.createElement("div"),
      c = e.createElement("button"),
      s = e.createElement("button");
    ((r.className = "ff-note-item"),
      (r.dataset.noteId = n.id),
      (o.className = "ff-note-sentence"),
      (o.textContent = n.sentenceEnglish),
      (i.className = "ff-note-chinese"),
      (i.textContent = n.sentenceChinese),
      (l.className = "ff-note-phrase"),
      (l.textContent = `${n.phrase} · ${n.meaningZh}`),
      (u.className = "ff-note-explanation"),
      (u.textContent = n.explanationEn),
      (a.className = "ff-note-actions"),
      (c.type = "button"),
      (c.dataset.action = "note-jump"),
      (c.textContent = "Replay"),
      c.addEventListener("click", () => {
        t.onJump(n.startMs);
      }),
      (s.type = "button"),
      (s.dataset.action = "note-remove"),
      (s.textContent = "Remove"),
      s.addEventListener("click", () => {
        t.onRemove(n.id);
      }),
      a.append(c, s));
    const d = He(e, n.usageNotes);
    return (r.append(o, i, l), Oe(r, n), r.append(u), d && r.append(d), r.append(a), r);
  }
  function ae(e) {
    return e.replace(/\s+/g, " ").trim();
  }
  function vt(e, t, n) {
    const o = (n?.id ?? "subtitle").replace(/[^A-Za-z0-9_.:-]/g, "_").slice(0, 120) || "phrase";
    return `${e}:${t.id}:${o}`;
  }
  function bt() {
    return {
      load: () => Promise.resolve([]),
      save: () => Promise.resolve(),
    };
  }
  function Ve(e, t) {
    const n = e.findIndex((r) => r.id === t.id);
    return n >= 0
      ? {
          existed: true,
          notes: e.map((r, o) =>
            o === n
              ? {
                  ...t,
                  savedAt: r.savedAt,
                }
              : r,
          ),
        }
      : {
          existed: false,
          notes: [t, ...e],
        };
  }
  function ge(e) {
    const t = typeof navigator > "u" ? void 0 : navigator.locks;
    return t?.request
      ? t.request(
          "fluent-frame-plus-personal-notes",
          {
            mode: "exclusive",
          },
          e,
        )
      : e();
  }
  function wt(e) {
    const t = e.store ?? bt();
    let n = [],
      r = Promise.resolve(),
      o = 0;
    function i(u) {
      const a = r.then(u);
      return ((r = a.catch(() => {})), a);
    }
    function l() {
      e.render(n);
    }
    return {
      notes() {
        return n;
      },
      load() {
        const u = o;
        t.load()
          .then(async (a) => {
            (await r, !(u !== o || n.length > 0) && ((n = Array.isArray(a) ? a : []), l()));
          })
          .catch(async () => {
            (await r, u === o && (n.length === 0 && (n = []), l()));
          });
      },
      add({ videoId: u, cue: a, phrase: c }) {
        return i(async () => {
          const s = {
            id: vt(u, a, c),
            videoId: u,
            cueId: a.id,
            startMs: a.startMs,
            sentenceEnglish: ae(a.english),
            sentenceChinese: ae(a.chinese || c?.meaningZh || "Translation pending"),
            phrase: c?.phrase ?? ae(a.english),
            meaningZh: c?.meaningZh ?? ae(a.chinese || "Translation pending"),
            explanationEn: c?.explanationEn ?? "Subtitle sentence",
            ...(c?.pronunciation
              ? {
                  pronunciation: c.pronunciation,
                }
              : {}),
            ...(c?.usageNotes
              ? {
                  usageNotes: c.usageNotes,
                }
              : {}),
            savedAt: new Date().toISOString(),
          };
          let d = n;
          const h = Ve(n, s);
          ((n = h.notes), l(), e.setStatus(h.existed ? "Note already saved" : "Adding note..."));
          try {
            await ge(async () => {
              const p = await t.load();
              ((o += 1), (d = p));
              const f = Ve(p, s);
              ((n = f.notes),
                l(),
                await t.save(n),
                e.setStatus(f.existed ? "Note already saved" : "Added to personal notes"));
            });
          } catch (p) {
            ((n = d), l());
            const f = p instanceof Error ? p.message : "Local helper failed";
            e.setError(`Note not saved: ${f}`);
          }
        });
      },
      restore(u) {
        return i(async () => {
          try {
            await ge(async () => {
              const a = await t.load(),
                c = a.some((s) => s.id === u.id) ? a : [u, ...a];
              (c !== a && (await t.save(c)), o++, (n = c), l(), e.setStatus("Added to personal notes"));
            });
          } catch {
            e.setError("Could not save changes.");
          }
        });
      },
      remove(u) {
        return i(async () => {
          let a = n;
          ((n = n.filter((c) => c.id !== u)), l());
          try {
            await ge(async () => {
              ((a = await t.load()),
                (o += 1),
                (n = a.filter((c) => c.id !== u)),
                l(),
                await t.save(n),
                e.setStatus("Removed from personal notes"));
            });
          } catch (c) {
            ((n = a), l());
            const s = c instanceof Error ? c.message : "Local helper failed";
            e.setError(`Note not removed: ${s}`);
          }
        });
      },
    };
  }
  function we(e) {
    return JSON.stringify([e.phrase.trim().toLowerCase(), e.meaningZh.trim()]);
  }
  function he(e) {
    const t = new Map();
    for (const n of e) {
      const r = we(n),
        o = t.get(r);
      o ? o.push(n) : t.set(r, [n]);
    }
    return [...t.values()];
  }
  function Et(e) {
    const t = new Map();
    for (const n of he(e)) {
      if (n.length < 2) continue;
      const r =
        ["advanced", "basic"].find((o) => n.filter((i) => i.difficulty === o).length > n.length / 2) ??
        "useful";
      for (const o of n) o.difficulty !== r && t.set(o.id, r);
    }
    return e.map((n) => {
      const r = t.get(n.id);
      return r
        ? {
            ...n,
            difficulty: r,
          }
        : n;
    });
  }
  function _(e) {
    return e
      .replace(/\s+/g, " ")
      .trim()
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/([\\`*_\[\]~|])/g, "\\$1")
      .replace(/^([>#+-])/, "\\$1");
  }
  function qe(e) {
    const t = Math.floor(e / 60);
    return (
      (t >= 60 ? Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0") : String(t)) +
      ":" +
      String(e % 60).padStart(2, "0")
    );
  }
  function exportNotes(e, t, n) {
    const r = "https://www.youtube.com/watch?v=" + encodeURIComponent(e.videoId),
      o = he(e.phrases),
      i = n.zh
        ? {
            basic: "基础",
            useful: "标准",
            advanced: "进阶",
          }
        : {
            basic: "Foundation",
            useful: "Standard",
            advanced: "Advanced",
          },
      l = {
        basic: 0,
        useful: 0,
        advanced: 0,
      },
      u = new Map();
    for (const [s, d] of o.entries()) {
      const h = d[0];
      l[h.difficulty]++;
      const p = t(h);
      if (!p) continue;
      const f = Math.floor(p.startMs / 3e5) * 300,
        b = u.get(f);
      b
        ? (b.last = s + 1)
        : u.set(f, {
            first: s + 1,
            last: s + 1,
            topic: _(h.phrase),
            seconds: Math.floor(p.startMs / 1e3),
          });
    }
    const a = [
        "# " + (_(n.title) || e.videoId),
        "",
        (n.zh ? "[原视频]" : "[Watch on YouTube]") +
          "(" +
          r +
          ") · " +
          (n.zh ? o.length + " 条学习笔记" : "Study notes: " + o.length),
      ],
      c = ["basic", "useful", "advanced"].filter((s) => l[s]).map((s) => i[s] + " " + l[s]);
    if ((o.length && a.push("", c.join(" · ")), u.size > 1)) {
      a.push(
        "",
        n.zh ? "**按时间复习 · 每段首个短语**" : "**Review by time · first phrase per section**",
        "",
      );
      for (const s of u.values()) {
        const d = s.seconds,
          h = s.first === s.last ? String(s.first) : s.first + "–" + s.last;
        a.push("- [" + qe(d) + "](" + r + "&t=" + d + "s) · " + h + " · " + s.topic);
      }
    }
    for (const [s, d] of o.entries()) {
      const h = d[0],
        p = t(h);
      a.push("", "## " + (s + 1) + ". " + _(h.phrase) + " · " + _(h.meaningZh));
      const f = n.ipa && fe(h.phrase, h.pronunciation);
      (a.push("", i[h.difficulty] + (f ? " · US · " + _(f) : "")),
        h.explanationEn && a.push("", _(h.explanationEn)));
      const b = new Set(d.map((k) => k.noteZh?.trim()));
      for (const k of b) k && k !== h.meaningZh.trim() && a.push("", _(k));
      p && (a.push("", "> " + _(p.english)), p.chinese && a.push(">", "> " + _(p.chinese)));
      for (const k of h.usageNotes ?? []) a.push("", "**" + _(k.question) + "** " + _(k.explanation));
      const S = new Set();
      for (const k of d) {
        const g = t(k)?.startMs;
        g !== void 0 && S.add(Math.floor(g / 1e3));
      }
      const C = [...S].sort((k, g) => k - g).map((k) => "[" + qe(k) + "](" + r + "&t=" + k + "s)");
      C.length && a.push("", (n.zh ? "回放 · " : "Replay · ") + C.join(" · "));
    }
    return (
      a.join(`
`) +
      `
`
    );
  }
  const Ee = new Set(
      "read lead live wound wind record use used bass bow close tear minute object permit present produce refuse desert content address contract".split(
        " ",
      ),
    ),
    Ct = new Set(
      "morning afternoon evening hello tomorrow today yesterday everyone everybody something anything everything beautiful really always together people basketball birthday know knows known knowing wrote write writing".split(
        " ",
      ),
    ),
    De =
      /^(kn|wr|ps|gn)|ough|eigh|mb$|mn$|^(yacht|island|colonel|salmon|castle|sword|plumber|league|campaign|debt|squirrel|science)$/;
  function We(e) {
    return (e.phrase.match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu) ?? [])
      .filter((t) => /^[a-z]{4,32}$/.test(t) && !Ct.has(t) && !Ee.has(t))
      .filter((t) => De.test(t) || (e.difficulty !== "basic" && t.length >= 8))
      .sort((t, n) => n.length - t.length);
  }
  function kt(e, t) {
    const n = new Set();
    for (const r of e) {
      const o = de(r.phrase, r.pronunciation);
      if (o) {
        const i = o.word.toLowerCase();
        !Ee.has(i) && /^[a-z]{3,32}$/.test(i) && n.add(i);
      } else if (t && !fe(r.phrase)) for (const i of We(r)) n.add(i);
    }
    return n;
  }
  function Mt(e, t, n) {
    const r = de(e.phrase, e.pronunciation);
    if (r) {
      const o = r.word.toLowerCase(),
        i = t.get(o),
        l = (u) => u.replace(/[ˈˌː.]/gu, "").length;
      if (i && !Ee.has(o) && Math.abs(l(i) - l(r.ipa)) >= 4)
        return {
          ...e,
          pronunciation: {
            word: r.word,
            ipa: i,
          },
        };
    } else if (n && !fe(e.phrase))
      for (const o of We(e)) {
        const i = t.get(o);
        if (!i) continue;
        const l = i.match(/aɪ|aʊ|eɪ|oʊ|ɔɪ|[ɑæɔəɚɛɝɪʊʌaeiou]/gu)?.length ?? 0;
        if (De.test(o) || l >= 4 || (l >= 3 && !i.startsWith("ˈ")))
          return {
            ...e,
            pronunciation: {
              word: o,
              ipa: i,
            },
          };
      }
    return e;
  }
  const Ue = new Map(
    Object.entries({
      music: "音乐",
      cheering: "欢呼声",
      screaming: "尖叫声",
      applause: "掌声",
      laughter: "笑声",
      clapping: "鼓掌声",
      silence: "静默",
      "crowd cheering": "人群欢呼声",
      "music playing": "音乐",
      "music plays": "音乐",
      "background music": "背景音乐",
      "♪": "音乐",
      "♫": "音乐",
    }),
  );
  function je(e) {
    const t = e.trim().toLowerCase(),
      n = /^(?:\[([^\]]+)\]|\(([^)]+)\)|([♪♫]+))$/.exec(t);
    if (n) return Ue.get((n[1] ?? n[2] ?? "♪").trim());
  }
  function Lt(e) {
    if (!e.phrases.length) return e;
    const t = new Set();
    for (const n of e.phrases) {
      const r = n.phrase
          .trim()
          .toLowerCase()
          .replace(/[.!。！]+$/u, "")
          .trim(),
        o = n.meaningZh.trim().replace(/[。！!]+$/u, ""),
        i = Ue.get(r);
      (je(r) ||
        (i && r !== "silence" && (o === i || o === i.replace(/声$/, "") || o === "[" + i + "]"))) &&
        t.add(n.id);
    }
    return t.size
      ? {
          ...e,
          phrases: e.phrases.filter((n) => !t.has(n.id)),
          subtitles: e.subtitles.map((n) =>
            n.phraseIds.some((r) => t.has(r))
              ? {
                  ...n,
                  phraseIds: n.phraseIds.filter((r) => !t.has(r)),
                }
              : n,
          ),
        }
      : e;
  }
  function ce(e) {
    if (((e = e.replace(/^\s*>>\s*/, "")), /^music$/i.test(e.trim()))) return "音乐";
    const t = je(e);
    return t && "[" + t + "]";
  }
  const Nt = 3,
    It = 4e3;
  function ne(e) {
    return (
      e
        .normalize("NFD")
        .replace(new RegExp("(\\p{Script=Latin})\\p{M}+", "gu"), "$1")
        .toLowerCase()
        .replace(/[’‘]/g, "'")
        .match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) ?? []
    );
  }
  function xt(e, t, n) {
    const r = ne(n);
    if (!r.length || !e[t] || ce(e[t].english)) return;
    for (let p = t; p >= Math.max(0, t - 6); p--) {
      const f = Pt(e, p, t, r);
      if (f) return f;
    }
    const o = e[t],
      i = e[t + 1];
    if (r.length >= 3 && /\bto [A-Z][a-z] (?=[a-z]{4})/.test(o.english)) {
      const p = ne(o.english.replace(/\bto [A-Z][a-z] (?=[a-z]{4})/, "to "));
      if (p.some((f, b) => r.every((S, C) => p[b + C] === S)))
        return {
          ...o,
          approximate: true,
        };
    }
    if (!i || i.startMs < o.startMs || /^\s*>>/.test(i.english) || ce(i.english)) return;
    const l = o.english.trim(),
      u = i.english.trim(),
      a = i.id === o.id + 1,
      c = i.id === o.id + 2 && Math.abs(i.startMs - o.endMs) <= 250;
    if ((a || c) && i.startMs - o.endMs <= 500 && /^['’](m|re|ve|d|ll|s)\b/i.test(u)) {
      const p = ne(l).length - 1,
        f = ne(l + u);
      if (p >= 0 && r.every((b, S) => f[p + S] === b))
        return {
          ...o,
          english: l + u,
          chinese: o.chinese.trim() + i.chinese.trim(),
        };
    }
    if (!a || r.length < 2 || i.startMs >= o.endMs) return;
    const s = /\b(?:a|an|the|we['’]re|they['’]re|you['’]re|it['’]s|is|are)$/i.test(l),
      d =
        r.length >= 3 &&
        /^[a-z]/.test(u) &&
        /\b(?:I|you|we|they|he|she|for|trying to|another [a-z]+)$/.test(l),
      h = ne(u);
    if ((s || d) && r.every((p, f) => h[f] === p))
      return {
        ...o,
        english: l + " " + u,
        chinese: o.chinese.trim() + i.chinese.trim(),
      };
  }
  function Pt(e, t, n, r) {
    const o = e[t];
    if (ce(o.english)) return;
    const i = (p) => ne(p).filter((f) => !/^(uh|um)$/.test(f) || r.includes(f)),
      l = i(o.english);
    function u(p, f) {
      return p === r[f] || (f === r.length - 1 && p === r[f] + "'s")
        ? true
        : f === 0 && r[1] === "how" && r[2] === "to" && p === r[0] + "s";
    }
    const a = l.flatMap((p, f) => (u(p, 0) ? [f] : []));
    if (!a.length) return;
    const c = [o],
      s = [...l],
      d = new Set();
    let h = o;
    for (let p = t; p < e.length && p <= t + 6; p++) {
      const f = e[p];
      if (p !== t) {
        if (
          f.startMs - h.endMs > It ||
          f.id !== e[p - 1].id + 1 ||
          f.startMs - c[c.length - 1].endMs > 8e3
        )
          return;
        if (ce(f.english)) {
          if (f.endMs - c[c.length - 1].endMs > 8e3) return;
          h = f;
          continue;
        }
        if (c.length > Nt) return;
        c.push(f);
        const b = i(f.english),
          S = s.at(-1) + (b[0] ?? "");
        (b.length &&
          S.length >= 6 &&
          r.includes(S) &&
          !r.includes(s.at(-1)) &&
          ((s[s.length - 1] = S), d.add(f), b.shift()),
          s.push(...b),
          (h = f));
      }
      if (a.some((b) => r.every((S, C) => u(s[b + C], C))))
        return p < n
          ? void 0
          : c.length === 1
            ? o
            : {
                ...e[n],
                startMs: o.startMs,
                english: c
                  .map((b, S) => (S && !d.has(b) ? " " : "") + b.english.trim().replace(/^>>\s*/, ""))
                  .join(""),
                chinese: c.map((b) => b.chinese.trim()).join(""),
              };
      if (a.every((b) => b + r.length < s.length)) return;
    }
  }
  const Z = 5;
  function At(e) {
    return [...new Set(e)];
  }
  function _e(e, t) {
    for (let n = e.length - 1; n >= 0; n -= 1) {
      const r = e[n];
      if (r && r.startMs <= t && t < r.endMs) return n;
    }
    return -1;
  }
  function Tt(e, t) {
    if (t < 0) return [];
    if (!e[t]) return [];
    const r = Math.max(0, Math.min(t, e.length - Z)),
      o = e.slice(r, r + Z);
    for (; o.length < Z && r - (Z - o.length) >= 0; ) {
      const i = e[r - (Z - o.length)];
      if (i) o.unshift(i);
      else break;
    }
    return o;
  }
  function Vt(e, t) {
    const n = _e(e, t);
    return {
      activeCue: n >= 0 ? e[n] : void 0,
      cues: Tt(e, n),
    };
  }
  function ye(e) {
    const t = new Map(e?.subtitles.map((n) => [n.id, n]));
    return (e?.phrases ?? [])
      .map((n) => ({
        phrase: n,
        cue: t.get(n.cueId),
      }))
      .filter((n) => !!n.cue)
      .sort((n, r) => n.cue.startMs - r.cue.startMs);
  }
  function qt(e, t, n = ye(e), r = false) {
    if (!e || !n.length) return [];
    const o = _e(e.subtitles, t),
      i = o >= 0 ? (e.subtitles[o]?.startMs ?? t) : t,
      l = [],
      u = new Set();
    for (const a of n) {
      if (r && a.cue.startMs > t + 3e4) break;
      if (a.cue.endMs <= i) continue;
      const c = we(a.phrase);
      if (!u.has(c) && (u.add(c), l.push(a.phrase), l.length === (r ? 3 : Z))) break;
    }
    return r || l.length ? l : he(n.slice(-Z).map((a) => a.phrase)).map((a) => a[0]);
  }
  function createCaptionController(e) {
    let t,
      n = [],
      r = "",
      o = ye(void 0);
    const i = new Map(),
      l = new Map();
    function u(w) {
      const N = l.get(w.id);
      if (N) return N;
      const I = i.get(w.cueId);
      if (I === void 0) return;
      let x = xt(n, I, w.phrase) ?? n[I];
      const T = n[I - 1];
      return (
        x &&
          T &&
          x.startMs === n[I]?.startMs &&
          T.id + 1 === x.id &&
          T.startMs < x.startMs &&
          x.startMs - T.endMs <= 1e3 &&
          /(?:\bnot|\bnever|n['’]t)\s*$/i.test(T.english) &&
          /^[a-z]/.test(x.english.trim()) &&
          (x = {
            ...x,
            startMs: T.startMs,
            english: T.english.trimEnd() + " " + x.english.trimStart(),
            chinese: T.chinese + x.chinese,
          }),
        x && l.set(w.id, x),
        x
      );
    }
    const a = 40;
    let c = a,
      s = "";
    const d = typeof chrome < "u" ? chrome.storage : void 0,
      h = new Set(),
      p = (w, N) => "mastered:" + w + ":" + we(N),
      f = e.byId("ff-level"),
      b = e.byId("ff-fill-ipa");
    let S = new Map(),
      C = false;
    async function k() {
      if (((b.disabled = !g.checked), !y || !g.checked || C || !globalThis.chrome?.runtime?.sendMessage))
        return;
      const w = S,
        N = [...kt(y.phrases, b.checked)].filter((I) => !w.has(I)).slice(0, 1024);
      if (N.length) {
        C = true;
        try {
          const I = await chrome.runtime.sendMessage({
            type: "lookupPronunciations",
            words: N,
          });
          if (S !== w) return;
          if (!Array.isArray(I) || I.length !== N.length) throw Error();
          if ((N.forEach((x, T) => w.set(x, I[T])), (C = false), g.checked && t)) {
            const x = t.phrases;
            (W(),
              t.phrases.some(
                (z, B) =>
                  z.pronunciation?.ipa !== x[B]?.pronunciation?.ipa ||
                  z.pronunciation?.word !== x[B]?.pronunciation?.word,
              ) && (D(t), U(m)));
          }
        } catch {
          if (S !== w) return;
          ((C = false), b.checked && e.setStatus("Offline dictionary unavailable."));
        }
      }
    }
    const g = e.byId("ff-ipa"),
      M = e.byId("ff-hide-known"),
      L = e.byId("ff-filters"),
      q = e.byId("ff-export-notes");
    q.onclick = () => {
      if (t?.phrases.length)
        try {
          const w = exportNotes(t, u, {
              title: e.doc.querySelector("ytd-watch-metadata h1")?.textContent ?? "",
              zh: e.byId("ff-panel").lang === "zh-CN",
              ipa: g.checked,
            }),
            N = e.doc.createElement("a");
          N.download = "FluentFramePlus-" + t.videoId + ".md";
          const I = URL.createObjectURL(
            new Blob([w], {
              type: "text/markdown;charset=utf-8",
            }),
          );
          try {
            ((N.href = I), N.click());
          } finally {
            setTimeout(() => URL.revokeObjectURL(I), 1e3);
          }
        } catch {
          e.setStatus("Could not export notes.");
        }
    };
    let m = 0,
      y,
      A = 0;
    function F(w) {
      const N = w;
      ((f.value = N?.level === "advanced" || N?.level === "basic" ? N.level : "useful"),
        (b.checked = N?.fillIpa === true),
        (g.checked = N?.showIpa !== false),
        (M.checked = N?.hideKnown === true),
        (c = a));
    }
    function W() {
      if (!y) return;
      const { videoId: w, phrases: N } = y,
        I = N.filter(
          (x) =>
            (f.value === "basic" ||
              x.difficulty === "advanced" ||
              (f.value === "useful" && x.difficulty !== "basic")) &&
            !(M.checked && h.has(p(w, x))),
        );
      ((t = {
        ...y,
        phrases: S.size && g.checked ? I.map((x) => Mt(x, S, b.checked)) : I,
      }),
        k(),
        (o = ye(t)),
        (L.hidden = !N.length),
        (q.disabled = !I.length),
        (e.byId("ff-study").dataset.filtered = String(N.length > 0 && !I.length)));
    }
    function j() {
      (A++,
        (c = a),
        J(),
        d?.local &&
          d.local
            .set({
              learningFilters: {
                level: f.value,
                hideKnown: M.checked,
                showIpa: g.checked,
                fillIpa: b.checked,
              },
            })
            .catch(() => e.setStatus("Could not save learning preferences.")));
    }
    f.onchange = M.onchange = g.onchange = b.onchange = j;
    let H = 0;
    function Y(w) {
      ((S = new Map()), (C = false));
      const N = ++H,
        I = A;
      if ((h.clear(), !d?.local)) return;
      (d.local.getKeys
        ? d.local
            .getKeys()
            .then((T) =>
              d.local.get(["learningFilters", ...T.filter((z) => z.startsWith("mastered:" + w + ":"))]),
            )
        : d.local.get(null)
      ).then(
        (T) => {
          if (!(N !== H || t?.videoId !== w)) {
            for (const z in T) z.startsWith("mastered:" + w + ":") && h.add(z);
            (I === A && T.learningFilters && F(T.learningFilters), (h.size || T.learningFilters) && J());
          }
        },
        () => {
          N === H && e.setStatus("Could not load study records.");
        },
      );
    }
    function J() {
      ((s = ""), W(), t && (D(t), U(m), (r = "")));
    }
    d?.onChanged?.addListener((w, N) => {
      if (N !== "local" || !t) return;
      let I = false;
      w.learningFilters && (A++, F(w.learningFilters.newValue), (I = true));
      for (const [x, T] of Object.entries(w))
        x.startsWith("mastered:" + t.videoId + ":") && (T.newValue ? h.add(x) : h.delete(x), (I = true));
      I && J();
    });
    const Q = new Map();
    function v(w) {
      const N = new Set(w.map((I) => Q.get(I) ?? I));
      e.root.querySelectorAll(".ff-phrase-item").forEach((I) => {
        const x = !!(I.dataset.phraseId && N.has(I.dataset.phraseId));
        I.dataset.active = String(x);
      });
    }
    function E(w, N = w[0]) {
      if (
        ((e.byId("ff-english").textContent = N?.english ?? ""),
        (e.byId("ff-chinese").textContent = N?.chinese ?? ""),
        (e.root.dataset.subtitleActive = String(!!(N?.english || N?.chinese))),
        !t)
      )
        return;
      const I = At(w.flatMap((x) => x.phraseIds));
      v(I);
    }
    function V(w) {
      return qt(t, w, o, f.value === "advanced");
    }
    function R(w, N, I = false) {
      const x = u(w),
        T = t.videoId,
        z = p(T, w);
      return mt(e.doc, {
        phrase: w,
        variant: N,
        known: I,
        cue: x,
        onJump: (B) => {
          e.onJumpToMs?.(B);
        },
        onSave: (B, O) => {
          t &&
            e.notesController.add({
              videoId: t.videoId,
              cue: B,
              phrase: O,
            });
        },
        onCopy: (B) => {
          e.writeClipboard(B).then(
            () => {
              e.setStatus("Phrase copied");
            },
            () => e.setStatus("Could not copy phrase."),
          );
        },
        onKnownChange: (B) => {
          const O = B === "Known";
          if ((O ? h.add(z) : h.delete(z), M.checked && J(), !d?.local)) return;
          const X = {
              videoId: T,
              phrase: w.phrase,
              meaningZh: w.meaningZh,
              startMs: x?.startMs ?? 0,
              sentenceEnglish: x?.english ?? "",
              savedAt: new Date().toISOString(),
            },
            ee = z.slice(9);
          (async () => {
            (await d.local.set({
              ["study:" + ee]: X,
              ["reviewed:" + ee]: Date.now(),
              ["due:" + ee]: 0,
              ...(O
                ? {
                    [z]: X,
                  }
                : {}),
            }),
              O || (await d.local.remove(z)));
          })().catch(() => {
            t?.videoId === T &&
              (O ? h.delete(z) : h.add(z), J(), e.setStatus("Could not save study record."));
          });
        },
      });
    }
    function $(w) {
      const N = e.byId("ff-video-now");
      if (w.length === 0) {
        (N.querySelector(".ff-now-cards").replaceChildren(), (N.hidden = true));
        return;
      }
      ((N.hidden = e.root.dataset.nowPaneHidden === "true"),
        N.querySelector(".ff-now-cards").replaceChildren(...w.map((I) => pt(e.doc, I))),
        e.applySubtitleLanguageMode());
    }
    function U(w) {
      const N = V(w);
      (e.byId("ff-current-phrase").replaceChildren(...N.map((I) => R(I, "current"))),
        $(N),
        v(N.map((I) => I.id)));
    }
    function D(w) {
      const N = he(w.phrases),
        I = N.slice(0, c);
      Q.clear();
      for (const B of I) for (const O of B) Q.set(O.id, B[0].id);
      const x = I.length < N.length,
        T = JSON.stringify([w.videoId, x, I.map((B) => B.map((O) => [O, u(O)]))]);
      if (T === s) return;
      s = T;
      const z = e.byId("ff-phrase-list");
      if (
        (z.replaceChildren(
          ...I.map((B) => {
            const O = B[0],
              X = R(O, "history", h.has(p(w.videoId, O)));
            if (B.length < 2) return X;
            const ee = new Set(B.map((te) => u(te)?.startMs));
            if (ee.size < 2) return X;
            const re = e.doc.createElement("details");
            re.className = "ff-occurrences";
            const Ce = e.doc.createElement("summary");
            ((Ce.textContent = "Jump to occurrences"), re.append(Ce));
            for (const te of ee) {
              if (te === void 0) continue;
              const oe = e.doc.createElement("button");
              ((oe.type = "button"),
                (oe.textContent =
                  Math.floor(te / 6e4) + ":" + String(Math.floor(te / 1e3) % 60).padStart(2, "0")),
                (oe.onclick = () => e.onJumpToMs?.(te)),
                re.append(oe));
            }
            return (X.append(re), X);
          }),
        ),
        x)
      ) {
        const B = e.doc.createElement("button");
        ((B.type = "button"),
          (B.textContent = "Show more phrases"),
          (B.onclick = () => {
            if (!t) return;
            const O = c;
            ((c += a), D(t), z.children[O]?.querySelector("button")?.focus());
          }),
          z.append(B));
      }
    }
    return {
      hasResult() {
        return !!t;
      },
      activeWindowKey() {
        return r;
      },
      setActiveWindowKey(w) {
        r = w;
      },
      clear(w = "Ready") {
        ((o = []),
          Q.clear(),
          l.clear(),
          i.clear(),
          (s = ""),
          (c = a),
          H++,
          (S = new Map()),
          (C = false),
          (y = t = void 0),
          (L.hidden = true),
          (q.disabled = true),
          (e.byId("ff-study").dataset.filtered = "false"),
          (n = []),
          (r = ""),
          (e.root.dataset.hasResult = "false"),
          (e.byId("ff-panel").dataset.hasResult = "false"),
          E([]),
          e.byId("ff-current-phrase").replaceChildren(),
          e.byId("ff-video-now").querySelector(".ff-now-cards").replaceChildren(),
          (e.byId("ff-video-now").hidden = true),
          e.byId("ff-phrase-list").replaceChildren(),
          e.setStatus(w),
          e.setProgress(w));
      },
      setResult(w, N = "Learning subtitles ready") {
        ((w = Lt(w)),
          t && t.videoId !== w.videoId && ((c = a), e.byId("ff-phrase-list").replaceChildren()),
          t?.videoId !== w.videoId && Y(w.videoId),
          (y = {
            ...w,
            phrases: Et(w.phrases),
          }),
          W(),
          l.clear(),
          i.clear(),
          w.subtitles.forEach((x, T) => i.set(x.id, T)),
          (n = w.subtitles),
          (r = ""),
          (e.root.dataset.hasResult = "true"),
          (e.byId("ff-panel").dataset.hasResult = "true"));
        const I = n.slice(0, Z);
        ((m = I[0]?.startMs ?? 0),
          D(t),
          E(I),
          U(I[0]?.startMs ?? 0),
          (r = `${I[0]?.id ?? "none"}|${V(I[0]?.startMs ?? 0)
            .map((x) => x.id)
            .join("|")}`),
          e.setStatus(N),
          e.setProgress(N));
      },
      sync(w) {
        if (((m = w), !t)) return;
        const { activeCue: N, cues: I } = Vt(n, w),
          x = V(w),
          T = `${N?.id ?? "none"}|${x.map((z) => z.id).join("|")}`;
        T !== r && ((r = T), E(I, N), U(w));
      },
      renderCueWindowEmpty() {
        E([]);
      },
    };
  }
  function P(e, t, n) {
    const r = t.replace(/[A-Z]/g, (o) => `-${o.toLowerCase()}`);
    e.style.getPropertyValue(r) !== n && e.style.setProperty(r, n);
  }
  function pe(e) {
    const t = {};
    return (
      e.style.left && (t.left = e.style.left),
      e.style.top && (t.top = e.style.top),
      e.style.right && (t.right = e.style.right),
      e.style.bottom && (t.bottom = e.style.bottom),
      e.style.transform && (t.transform = e.style.transform),
      t
    );
  }
  function me(e, t) {
    t &&
      (P(e, "left", t.left ?? ""),
      P(e, "top", t.top ?? ""),
      P(e, "right", t.right ?? ""),
      P(e, "bottom", t.bottom ?? ""),
      P(e, "transform", t.transform ?? ""));
  }
  function ie(e) {
    (P(e, "left", ""), P(e, "top", ""), P(e, "right", ""), P(e, "bottom", ""), P(e, "transform", ""));
  }
  const UI_STATE_KEY = "fluentFramePlus.uiState.v1";
  function isLayout(e) {
    return e === "panel" || e === "toolbar" || e === "drawer";
  }
  function isTextSize(e) {
    return e === "small" || e === "medium" || e === "large";
  }
  function isSubtitleMode(e) {
    return e === "bilingual" || e === "english";
  }
  function readUiState(e) {
    try {
      const t = e?.localStorage?.getItem(UI_STATE_KEY),
        n = t ? JSON.parse(t) : void 0;
      return n && typeof n == "object" ? n : {};
    } catch {
      return {};
    }
  }
  function saveUiState(e, t) {
    try {
      e?.localStorage?.setItem(UI_STATE_KEY, JSON.stringify(t));
    } catch {}
  }
  function clearUiState(e) {
    try {
      e?.localStorage?.removeItem(UI_STATE_KEY);
    } catch {}
  }
  function createLayoutController(e) {
    let t = readUiState(e.win);
    function n() {
      const { subtitleLanguageMode: a } = readUiState(e.win);
      saveUiState(e.win, {
        ...(a === void 0
          ? {}
          : {
              subtitleLanguageMode: a,
            }),
        layout: isLayout(e.root.dataset.layout) ? e.root.dataset.layout : "panel",
        panelCollapsed: e.root.dataset.panelCollapsed === "true",
        overlayHidden: e.root.dataset.overlayHidden === "true",
        nowPaneHidden: e.root.dataset.nowPaneHidden === "true",
        nowSize: isTextSize(e.root.dataset.nowSize) ? e.root.dataset.nowSize : "medium",
        panelDragged: e.root.dataset.dragged === "true",
        subtitleAnchor: "bottom-v1",
        subtitleDragged: e.root.dataset.subtitleDragged === "true",
        videoNowDragged: e.root.dataset.videoNowDragged === "true",
        panelPosition: pe(e.panel),
        overlayPosition: pe(e.overlay),
        videoNowPosition: pe(e.videoNow),
      });
    }
    function r(a, c = true) {
      ((e.root.dataset.layout = a),
        a !== "panel" && (delete e.root.dataset.dragged, ie(e.panel)),
        e.root.querySelectorAll("[data-layout-option]").forEach((s) => {
          s.setAttribute("aria-pressed", String(s.dataset.layoutOption === a));
        }),
        c && n());
    }
    function o(a, c = true) {
      ((e.root.dataset.panelCollapsed = String(a)),
        e.panelToggle.setAttribute("aria-expanded", String(!a)),
        e.panelToggle.setAttribute(
          "aria-label",
          a ? "Show FluentFrame Plus pane" : "Hide FluentFrame Plus pane",
        ),
        e.panelToggle.setAttribute("title", a ? "Show FluentFrame Plus" : "Hide FluentFrame Plus"),
        a ? e.panel.setAttribute("aria-hidden", "true") : e.panel.removeAttribute("aria-hidden"),
        c && n());
    }
    function i(a, c = true) {
      ((e.root.dataset.overlayHidden = String(a)), (e.overlay.hidden = a));
      const s = e.root.querySelector("#ff-toggle-overlay"),
        d = s?.querySelector(".ff-command-title"),
        h = s?.querySelector(".ff-command-meta");
      (d && (d.textContent = "Subtitles"),
        h && (h.textContent = a ? "Hidden" : "Visible"),
        s?.setAttribute("aria-pressed", String(a)),
        c && n());
    }
    function l(a, c = true) {
      ((e.root.dataset.nowPaneHidden = String(a)),
        (e.videoNow.hidden = a || !e.videoNow.querySelector(".ff-video-now-item")));
      const s = e.root.querySelector("#ff-toggle-now"),
        d = s?.querySelector(".ff-command-meta");
      (d && (d.textContent = a ? "Hidden" : "Visible"),
        s?.setAttribute("aria-pressed", String(a)),
        c && n());
    }
    function u(a, c = true) {
      ((e.root.dataset.nowSize = a),
        (e.videoNow.dataset.nowSize = a),
        e.videoNow.style.removeProperty("width"),
        e.videoNow.style.removeProperty("height"),
        e.videoNow.querySelectorAll("[data-zoom]").forEach((s) => {
          s.disabled = s.dataset.zoom === a;
        }),
        e.root.querySelectorAll("button[data-now-size]").forEach((s) => {
          s.setAttribute("aria-pressed", String(s.dataset.nowSize === a));
        }),
        c && n());
    }
    return {
      applySaved() {
        const a = t;
        (isLayout(a.layout) && r(a.layout, false),
          typeof a.panelCollapsed == "boolean" && o(a.panelCollapsed, false),
          typeof a.overlayHidden == "boolean" && i(a.overlayHidden, false),
          typeof a.nowPaneHidden == "boolean" && l(a.nowPaneHidden, false),
          isTextSize(a.nowSize) && u(a.nowSize, false),
          a.panelDragged && ((e.root.dataset.dragged = "true"), me(e.panel, a.panelPosition)),
          a.subtitleAnchor === "bottom-v1" &&
            a.subtitleDragged &&
            ((e.root.dataset.subtitleDragged = "true"), me(e.overlay, a.overlayPosition)),
          a.videoNowDragged &&
            ((e.root.dataset.videoNowDragged = "true"), me(e.videoNow, a.videoNowPosition)));
      },
      persist: n,
      reset() {
        (clearUiState(e.win),
          (t = {}),
          delete e.root.dataset.dragged,
          delete e.root.dataset.subtitleDragged,
          delete e.root.dataset.videoNowDragged,
          ie(e.panel),
          ie(e.overlay),
          ie(e.videoNow),
          r("panel", false),
          o(false, false),
          i(false, false),
          l(false, false),
          u("medium", false));
      },
      setLayout: r,
      setPanelCollapsed: o,
      togglePanel() {
        o(e.root.dataset.panelCollapsed !== "true");
      },
      toggleOverlay() {
        i(e.root.dataset.overlayHidden !== "true");
      },
      toggleVideoNow() {
        l(e.root.dataset.nowPaneHidden !== "true");
      },
      setNowSize: u,
    };
  }
  function Ft(e, t) {
    const n =
      t?.closest(".html5-video-player") ??
      e.querySelector(
        ".html5-video-player.playing-mode,.html5-video-player.paused-mode,.html5-video-player",
      );
    return n instanceof HTMLElement ? n : void 0;
  }
  function Ot(e, t) {
    return !!(
      t.closest("#shorts-player,#player-shorts-container") ??
      e.querySelector("#shorts-player,#player-shorts-container")
    );
  }
  function Ht(e) {
    const t = e.querySelector(".ytp-ad-player-overlay");
    return t instanceof HTMLElement && !t.hidden;
  }
  function Dt(e) {
    let n;
    function r() {
      const a = e.videoNow;
      if (!n || a.hidden || a.parentElement !== n) return;
      const c = n.clientWidth,
        s = n.clientHeight;
      if (!c || !s || !a.offsetWidth || !a.offsetHeight) return;
      const d = e.root.dataset.videoNowDragged === "true",
        h = Math.max(8, Math.min(d ? a.offsetLeft : 14, c - a.offsetWidth - 8)),
        p = Math.max(8, Math.min(d ? a.offsetTop : 96, s - a.offsetHeight - 8));
      (P(a, "left", h + "px"), P(a, "top", p + "px"));
    }
    const o = typeof ResizeObserver > "u" ? void 0 : new ResizeObserver(r);
    function i(a) {
      n !== a && (o?.disconnect(), (n = a), a && (o?.observe(a), o?.observe(e.videoNow)));
    }
    function u() {
      const a = e.panelToggle;
      (a.parentElement !== e.root && e.root.insertBefore(a, e.root.firstChild),
        a.classList.remove("ff-in-player-controls"),
        a.classList.remove("ff-in-shorts-controls"),
        P(a, "left", ""),
        P(a, "top", ""),
        P(a, "right", ""),
        P(a, "bottom", ""));
    }
    return {
      updatePlayerState(a) {
        const c = Ft(e.doc, a),
          s = !!(c && Ht(c));
        return (
          (e.root.dataset.adPlayback = String(s)),
          c && Ot(e.doc, c) ? (e.root.dataset.videoMode = "shorts") : delete e.root.dataset.videoMode,
          s
            ? (e.setActiveWindowKey("ad"), e.renderCueWindowEmpty())
            : e.activeWindowKey() === "ad" && e.setActiveWindowKey(""),
          c
        );
      },
      placeVideoNow(a) {
        if (a && e.hasResult()) {
          (e.videoNow.parentElement !== a && a.appendChild(e.videoNow),
            e.videoNow.classList.add("ff-video-now-in-player"),
            (e.videoNow.hidden =
              e.root.dataset.nowPaneHidden === "true" ||
              !e.videoNow.querySelector(".ff-video-now-item")),
            e.root.dataset.videoNowDragged !== "true" &&
              n !== a &&
              (P(e.videoNow, "left", "14px"),
              P(e.videoNow, "top", "96px"),
              P(e.videoNow, "right", "auto"),
              P(e.videoNow, "bottom", "auto")),
            i(a));
          return;
        }
        (i(),
          (e.videoNow.hidden = true),
          e.videoNow.classList.remove("ff-video-now-in-player"),
          e.videoNow.parentElement !== e.root && e.root.appendChild(e.videoNow));
      },
      placeSubtitleOverlay(a) {
        if (!a) return;
        const c = this.updatePlayerState(a);
        if ((this.placeVideoNow(c), e.root.dataset.subtitleDragged === "true")) return;
        if (((e.overlay.hidden = e.root.dataset.overlayHidden === "true"), c)) {
          (e.overlay.parentElement !== c && c.appendChild(e.overlay),
            e.overlay.classList.add("ff-overlay-in-player"),
            P(e.overlay, "width", "90%"),
            P(e.overlay, "left", "50%"),
            P(e.overlay, "right", "auto"),
            P(e.overlay, "top", "auto"),
            P(e.overlay, "bottom", "var(--ff-safe-offset,clamp(52px,10%,92px))"),
            P(e.overlay, "transform", "translateX(-50%)"));
          return;
        }
        const s = a.getBoundingClientRect();
        if (s.width <= 0 || s.height <= 0) {
          u();
          return;
        }
        const d = Math.min(s.width * 0.92, 920),
          h = Math.max(52, Math.min(92, s.height * 0.1));
        (e.overlay.classList.remove("ff-overlay-in-player"),
          P(e.overlay, "width", `${Math.round(d)}px`),
          P(e.overlay, "left", `${Math.round(s.left + s.width / 2)}px`),
          P(e.overlay, "top", `${Math.round(s.top + s.height - h)}px`),
          P(e.overlay, "right", "auto"),
          P(e.overlay, "bottom", "auto"),
          P(e.overlay, "transform", "translate(-50%,-100%)"));
      },
      attachPlayerButton(a) {
        const c = e.panelToggle,
          s = e.doc.querySelector("#right-controls"),
          d = s ?? e.doc.querySelector(".ytp-right-controls");
        if (d instanceof HTMLElement) {
          const p = s ? d.firstElementChild : d.querySelector(".ytp-subtitles-button"),
            f = p?.parentElement === d && p !== c ? p : void 0;
          (f
            ? c.nextElementSibling !== f && d.insertBefore(c, f)
            : (c.parentElement !== d || d.firstElementChild !== c) &&
              d.insertBefore(c, d.firstElementChild),
            c.classList.add("ff-in-player-controls"),
            c.classList.toggle("ff-in-shorts-controls", !!s),
            P(c, "left", ""),
            P(c, "top", ""),
            P(c, "right", ""),
            P(c, "bottom", ""));
          return;
        }
        if (!a) {
          u();
          return;
        }
        const h = a.getBoundingClientRect();
        h.width <= 0 ||
          h.height <= 0 ||
          (u(),
          P(c, "left", `${Math.round(h.right - 76)}px`),
          P(c, "top", `${Math.round(h.bottom - 46)}px`),
          P(c, "right", "auto"),
          P(c, "bottom", "auto"));
      },
    };
  }
  function createPanelRoot(e) {
    const t = e.createElement("section");
    ((t.id = "ff-root"),
      (t.dataset.fluentFramePlus = "1"),
      (t.dataset.overlayHidden = "false"),
      (t.dataset.layout = "panel"),
      (t.dataset.panelCollapsed = "false"),
      (t.dataset.hasResult = "false"),
      (t.dataset.nowPaneHidden = "false"),
      (t.dataset.nowSize = "medium"),
      (t.dataset.subtitleLanguageMode = "bilingual"));
    const n = `<svg class="ff-brand-mark" viewBox="0 0 32 32" aria-hidden="true">
            <path d="M5 9h14M5 16h10M5 23h8" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M22 14v10M17 19h10" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>`;
    return (
      (t.innerHTML = `
    <button id="ff-video-badge" type="button" aria-controls="ff-panel" aria-expanded="true" aria-label="Hide FluentFrame Plus pane" title="Hide FluentFrame Plus">
      ${n}
    </button>
    <div id="ff-overlay" aria-live="polite">
      <div class="ff-caption-card" aria-label="Drag learning subtitles">
        <div id="ff-english"></div>
        <div id="ff-chinese"></div>
      </div>
    </div>
    <aside id="ff-video-now" aria-label="Current learning events in video" data-now-size="medium" hidden>
      <div class="ff-now-zoom">
        <button type="button" data-zoom="small" aria-label="Shrink phrase pane" title="Shrink phrase pane"></button>
        <button type="button" data-zoom="large" aria-label="Enlarge phrase pane" title="Enlarge phrase pane"></button>
      </div>
      <div class="ff-now-cards"></div>
    </aside>
    <aside id="ff-panel" aria-label="FluentFrame Plus">
      <div class="ff-header">
        <div class="ff-drag-handle" aria-label="Drag panel">
          <span aria-hidden="true"></span>
        </div>
        <div class="ff-brand">
          ${n}
          <div>
            <div class="ff-title">FluentFrame Plus</div>
            <div class="ff-subtitle">English captions</div>
          </div>
        </div>
        <div class="ff-header-actions">
          <button id="ff-reset-layout" class="ff-icon-button" type="button" aria-label="Reset FluentFrame Plus layout" title="Reset layout">↺</button>
          <button id="ff-hide-panel" class="ff-icon-button" type="button" aria-label="Hide FluentFrame Plus pane" title="Hide panel and keep subtitles" aria-controls="ff-panel">
            <span aria-hidden="true">×</span>
          </button>
        </div>
      </div>

      <div class="ff-actions">
        <button id="ff-generate" class="ff-command ff-primary" type="button" aria-label="Generate learning subtitles">
          <span class="ff-command-title">Generate subtitles</span>
        </button>
        <button id="ff-save-video" hidden class="ff-command" type="button" aria-label="Save to Library">
          <svg width="15" height="17" viewBox="0 0 16 18" aria-hidden="true"><path d="M3 2h10v14l-5-3.5L3 16z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg><span>Save to Library</span>
        </button>
        <button id="ff-enqueue" title="Queue subtitle generation" class="ff-command" type="button" aria-label="Add current video to FluentFrame Plus queue">
          <svg width="19" height="19" viewBox="0 0 20 20" aria-hidden="true" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3 5h13M3 10h6M3 15h5M15 10v7m-3.5-3.5h7"/></svg>
        </button>
      </div>
      <div id="ff-live-status" role="status" hidden></div>
      <button type="button" id="ff-stop" hidden>Stop generation</button>
      <div id="ff-status" role="status">Ready</div>
      <button type="button" id="ff-caption-fallback" hidden>Translate English CC with Chrome</button>
      <progress id="ff-completion" hidden aria-label="Generation progress"></progress>
      <div id="ff-progress" aria-live="off" hidden></div>

      <details id="ff-display">
        <summary>Display settings</summary>
        <button type="button" id="ff-reopen" hidden>Reload subtitles</button>
        <div class="ff-control-row">
          <button id="ff-toggle-overlay" class="ff-quiet-button" type="button" aria-pressed="false">
            <span class="ff-command-title">Subtitles</span>
            <span class="ff-command-meta">Visible</span>
          </button>

          <button id="ff-toggle-now" data-learning-only class="ff-quiet-button" type="button" aria-pressed="false">
            <span class="ff-command-title">Now pane</span>
            <span class="ff-command-meta">Visible</span>
          </button>

          <button id="ff-toggle-subtitle-language" class="ff-quiet-button" type="button" aria-pressed="false">
            <span class="ff-command-title">Subtitle text</span>
            <span class="ff-command-meta">Bilingual</span>
          </button>

          <details id="ff-caption-look">
            <summary>字幕外观</summary>
            <div class="ff-look-body">
              <div class="ff-look-example" aria-hidden="true">
                <div class="ff-look-sample"><div id="ff-look-line-en">Just in time.</div><div id="ff-look-line-zh">刚好赶上。</div></div>
              </div>
              <div class="ff-look-palette">
                <label>英文<input aria-label="英文颜色" id="ff-look-en" type="color" value="#ffffff"></label>
                <label>中文<input aria-label="中文颜色" id="ff-look-zh" type="color" value="#bcf8e7"></label>
                <label>背景<input aria-label="背景颜色" id="ff-look-bg" type="color" value="#080d14"></label>
              </div>
              <label class="ff-look-range"><span>文字透明度</span><input aria-label="文字透明度" id="ff-look-text" type="range" min="0" max="100" step="1" value="0"><output id="ff-look-text-value" for="ff-look-text">0%</output></label>
              <label class="ff-look-range"><span>背景透明度</span><input aria-label="背景透明度" id="ff-look-back" type="range" min="0" max="100" step="1" value="100"><output id="ff-look-back-value" for="ff-look-back">100%</output></label>
              <div class="ff-look-end"><span id="ff-look-hint" role="status">100% 为完全透明</span><button type="button" id="ff-look-reset">恢复默认</button></div>
            </div>
          </details>
          <label class="ff-language-row" data-learning-only>US pronunciation (IPA)<input type="checkbox" id="ff-ipa" checked></label>
          <label class="ff-language-row" data-learning-only>Fill missing IPA offline<input type="checkbox" id="ff-fill-ipa"></label>
          <label class="ff-language-row">Interface language<select aria-label="Interface language" id="ff-ui-language"><option value="en" lang="en">English</option><option value="zh-CN" lang="zh-CN">简体中文</option></select></label>
          <span class="ff-setting-label">Panel layout</span>
          <div class="ff-layout-switch ff-layout-options" aria-label="Display style">
            <button type="button" data-layout-option="panel" aria-pressed="true">Panel</button>
            <button type="button" data-layout-option="toolbar" aria-pressed="false">Bar</button>
            <button type="button" data-layout-option="drawer" aria-pressed="false">Study</button>
            <button type="button" id="ff-layout-hide" aria-controls="ff-panel" title="Hide panel and keep subtitles">Hide</button>
          </div>

          <span class="ff-setting-label" data-learning-only>Now pane text size</span>
          <div class="ff-layout-switch" data-learning-only aria-label="Now pane text size">
            <button type="button" data-now-size="small" aria-pressed="false">Small</button>
            <button type="button" data-now-size="medium" aria-pressed="true">Medium</button>
            <button type="button" data-now-size="large" aria-pressed="false">Large</button>
          </div>
        </div>
      </details>
      <section id="ff-study">
        <section id="ff-filters" hidden>
          <label>Level<select id="ff-level" aria-label="Learning level">
            <option value="basic">Foundation</option>
            <option value="useful" selected>Standard</option>
            <option value="advanced">Advanced</option>
          </select></label>
          <label><input id="ff-hide-known" type="checkbox" />Hide known</label>
          <button id="ff-export-notes" type="button" disabled title="Download filtered phrases as Markdown">Export notes</button>
        </section>
        <nav class="ff-layout-switch" aria-label="Learning">
          <button type="button" aria-controls="ff-current-phrase" aria-pressed="true">Now</button>
          <button type="button" aria-controls="ff-phrase-list" aria-pressed="false">Phrases</button>
          <button type="button" aria-controls="ff-notes-list" aria-pressed="false">Notes</button>
        </nav>
        <div id="ff-current-phrase" aria-live="polite"></div>
        <div id="ff-phrase-list" hidden></div>
        <div id="ff-notes-list" aria-label="Personal Notes" aria-live="polite" hidden></div>
      </section>
    </aside>
  `),
      t
    );
  }
  function Ut(e) {
    if (e?.startsWith("Generating learning subtitles... ETA about "))
      return e.replace("Generating learning subtitles... ", "");
    if (e === "Generating learning subtitles... ETA after first run")
      return "ETA after first successful run";
    if (e?.startsWith("Learning subtitles ready in "))
      return e.replace("Learning subtitles ready in ", "Ready in ");
  }
  function createPlayerUi(e, t = {}) {
    const n = createPanelRoot(e),
      r = n.querySelector("#ff-video-badge");
    if (!(r instanceof HTMLElement)) throw new Error("Missing UI element ff-video-badge");
    const o = r,
      i = n.querySelector("#ff-overlay");
    if (!(i instanceof HTMLElement)) throw new Error("Missing UI element ff-overlay");
    const l = i,
      u = n.querySelector("#ff-video-now");
    if (!(u instanceof HTMLElement)) throw new Error("Missing UI element ff-video-now");
    const a = u;
    let c = "bilingual";
    function s(m) {
      const y =
        {
          "ff-overlay": l,
          "ff-video-badge": o,
          "ff-video-now": a,
        }[m] ??
        n.querySelector(`#${m}`) ??
        e.getElementById(m);
      if (!(y instanceof HTMLElement)) throw new Error(`Missing UI element ${m}`);
      return y;
    }
    function d(m) {
      return t.writeClipboard
        ? Promise.resolve(t.writeClipboard(m))
        : navigator.clipboard?.writeText
          ? navigator.clipboard.writeText(m)
          : Promise.reject(new Error("Clipboard unavailable"));
    }
    function h(m) {
      ((s("ff-status").textContent = m), n.removeAttribute("data-error"));
    }
    function p(m) {
      const y = s("ff-progress"),
        A = Ut(m);
      ((y.textContent = A ?? ""), (y.hidden = !A || A.startsWith("Ready in ")));
    }
    function f() {
      n.dataset.subtitleLanguageMode = c;
      const m = c === "english",
        y = s("ff-toggle-subtitle-language");
      y.setAttribute("aria-pressed", String(m));
      const A = y.querySelector(".ff-command-meta");
      (A && (A.textContent = m ? "English only" : "Bilingual"), (s("ff-chinese").hidden = m));
    }
    function b() {
      const m = readUiState(e.defaultView);
      saveUiState(e.defaultView, {
        ...m,
        subtitleLanguageMode: c,
      });
    }
    function S(m) {
      const y = s("ff-notes-list");
      if (m.length === 0) {
        y.replaceChildren();
        return;
      }
      y.replaceChildren(
        ...m.map((A) =>
          yt(e, {
            note: A,
            onJump: (F) => {
              t.onJumpToMs?.(F);
            },
            onRemove: (F) => {
              C.remove(F).then(() => {
                if (C.notes().some((j) => j.id === F)) return;
                const W = e.createElement("button");
                ((W.textContent = "Undo"),
                  (W.className = "ff-undo"),
                  (W.onclick = () => {
                    C.restore?.(A);
                  }),
                  s("ff-status").append(" ", W));
              });
            },
          }),
        ),
      );
    }
    const C = wt({
        ...(t.notesStore
          ? {
              store: t.notesStore,
            }
          : {}),
        render: S,
        setStatus: h,
        setError(m) {
          ((s("ff-status").textContent = m), n.setAttribute("data-error", "true"));
        },
      }),
      k = createCaptionController({
        doc: e,
        root: n,
        byId: s,
        notesController: C,
        ...(t.onJumpToMs
          ? {
              onJumpToMs: t.onJumpToMs,
            }
          : {}),
        writeClipboard: d,
        setStatus: h,
        setProgress: p,
        applySubtitleLanguageMode: f,
      }),
      g = createLayoutController({
        win: e.defaultView,
        root: n,
        panel: s("ff-panel"),
        overlay: l,
        videoNow: a,
        panelToggle: o,
      });
    ffBindCaptionAppearance(e, s("ff-caption-look"));
    (s("ff-toggle-overlay").addEventListener("click", () => {
      g.toggleOverlay();
      ffQ?.update();
    }),
      s("ff-toggle-now").addEventListener("click", () => {
        g.toggleVideoNow();
      }),
      s("ff-toggle-subtitle-language").addEventListener("click", () => {
        ((c = c === "english" ? "bilingual" : "english"), f(), b());
      }));
    const M = Array.from(n.querySelectorAll("#ff-study button[aria-controls]"));
    for (const m of M)
      m.addEventListener("click", () => {
        t.deferNotes && m.getAttribute("aria-controls") === "ff-notes-list" && C.load();
        for (const y of M)
          (y.setAttribute("aria-pressed", String(y === m)),
            (s(y.getAttribute("aria-controls")).hidden = y !== m));
      });
    (o.addEventListener("click", () => {
      g.togglePanel();
    }),
      s("ff-hide-panel").addEventListener("click", () => {
        g.setPanelCollapsed(true);
      }),
      s("ff-layout-hide").addEventListener("click", () => {
        g.setPanelCollapsed(true);
      }),
      s("ff-reset-layout").addEventListener("click", () => {
        g.reset();
      }),
      s("ff-enqueue").addEventListener("click", (event) => {
        if (!event.isTrusted) return;
        t.onEnqueueVideo?.();
      }),
      n.querySelectorAll("[data-layout-option]").forEach((m) => {
        m.addEventListener("click", () => {
          const y = m.dataset.layoutOption;
          (y === "panel" || y === "toolbar" || y === "drawer") && g.setLayout(y);
        });
      }),
      a.querySelectorAll("[data-zoom]").forEach((m) => {
        (m.addEventListener("click", (y) => {
          y.stopPropagation();
          const A = m.dataset.zoom === "small" ? "small" : "large";
          g.setNowSize(a.dataset.nowSize === "medium" ? A : "medium");
        }),
          m.addEventListener("dblclick", (y) => y.stopPropagation()),
          m.addEventListener("keydown", (y) => y.stopPropagation()));
      }),
      n.querySelectorAll("button[data-now-size]").forEach((m) => {
        m.addEventListener("click", () => {
          const y = m.dataset.nowSize;
          (y !== "small" && y !== "medium" && y !== "large") || g.setNowSize(y);
        });
      }));
    const L = readUiState(e.defaultView);
    ((c = isSubtitleMode(L.subtitleLanguageMode) ? L.subtitleLanguageMode : "bilingual"),
      g.applySaved(),
      f(),
      bindDragControls({
        doc: e,
        root: n,
        byId: s,
        onChange: g.persist,
      }).bind());
    const q = Dt({
      doc: e,
      root: n,
      overlay: l,
      videoNow: a,
      panelToggle: o,
      hasResult: k.hasResult,
      activeWindowKey: k.activeWindowKey,
      setActiveWindowKey(m) {
        k.setActiveWindowKey(m);
      },
      renderCueWindowEmpty() {
        k.renderCueWindowEmpty();
      },
    });
    return {
      mount(m) {
        e.getElementById("ff-root") || (m.appendChild(n), t.deferNotes || C.load());
      },
      togglePanel() {
        g.togglePanel();
      },
      resetUiState() {
        g.reset();
      },
      setStatus(m) {
        (h(m), p());
      },
      setProgress(m) {
        const y = s("ff-progress");
        (y.textContent !== (m ?? "") && (y.textContent = m ?? ""), (y.hidden = !m));
      },
      setError(m) {
        ((s("ff-status").textContent = m), p(m), n.setAttribute("data-error", "true"));
      },
      clearResult(m = "Ready") {
        k.clear(m);
      },
      setResult(m, y = "Learning subtitles ready") {
        k.setResult(m, y);
      },
      sync(m) {
        k.sync(m);
      },
      placeSubtitleOverlay(m) {
        q.placeSubtitleOverlay(m);
      },
      attachPlayerButton(m) {
        q.attachPlayerButton(m);
      },
    };
  }
  const _t = /^[A-Za-z0-9_-]{11}$/;
  function Gt(e) {
    return e && _t.test(e) ? e : void 0;
  }
  function videoIdFromUrl(e) {
    try {
      const t = new URL(e),
        n = t.hostname.replace(/^www\./, ""),
        r = t.pathname.split("/").filter(Boolean),
        o = n === "youtu.be" ? r[0] : r[0] === "shorts" ? r[1] : t.searchParams.get("v");
      return Gt(o);
    } catch {
      return;
    }
  }
  function Kt() {
    const e = document.querySelector("#movie_player video");
    return e instanceof HTMLVideoElement
      ? e
      : Array.from(
          document.querySelectorAll(
            ".html5-video-player.playing-mode video,.html5-video-player.paused-mode video,.html5-video-player video,video",
          ),
        ).sort((n, r) => {
          const o = n.getBoundingClientRect(),
            i = r.getBoundingClientRect();
          return i.width * i.height - o.width * o.height;
        })[0];
  }
  function createPlayerAdapter(e) {
    return {
      currentVideoId() {
        return videoIdFromUrl(e.location.href);
      },
      mainVideo() {
        return Kt();
      },
    };
  }
  var DEFAULT_TRANSLATION = {
    engine: "codex",
    mode: "learn",
    target: "zh-Hans",
    profile: "default",
    enhance: false,
  };
  const PLAYER_TICK_MS = 50,
    VIDEO_ITEM_SELECTOR = [
      "ytd-compact-video-renderer",
      "ytd-video-renderer",
      "ytd-rich-item-renderer",
      "ytd-grid-video-renderer",
      "ytd-playlist-panel-video-renderer",
    ].join(",");
  function contextMenuTitle(e) {
    const t = e.closest(VIDEO_ITEM_SELECTOR),
      n = t?.querySelector("#video-title, a#video-title, h3, h3 a, yt-formatted-string#video-title");
    return (
      cleanTitle(n?.textContent) ??
      cleanTitle(e.getAttribute("title")) ??
      cleanTitle(e.getAttribute("aria-label")) ??
      cleanTitle(t?.querySelector("[title]")?.getAttribute("title")) ??
      cleanTitle(t?.querySelector("[aria-label]")?.getAttribute("aria-label"))
    );
  }
  let ffQ;
  function mountPlayer(e, t, n) {
    const r = t;
    if (r.__fluentFrameBootstrapped || e.getElementById("ff-root")) return;
    r.__fluentFrameBootstrapped = true;
    const o = typeof chrome < "u" ? chrome.storage : void 0;
    let i,
      l = !o?.local;
    const u = createPlayerAdapter(e),
      a = createLibraryActions(n, {
        fallbackTitle: () => e.title,
      });
    let c = "";
    e.addEventListener(
      "contextmenu",
      (v) => {
        const E = v.target;
        if (!(E instanceof Element)) return;
        const V = E.closest("a[href]");
        if (!V) return;
        let R;
        try {
          R = videoIdFromUrl(V.href);
        } catch {
          return;
        }
        if (!R) return;
        const $ = contextMenuTitle(V);
        a.rememberContextMenuLink({
          videoId: R,
          url: V.href,
          ...($
            ? {
                title: $,
              }
            : {}),
        });
      },
      true,
    );
    function s() {
      if (!l || i?.engine === "chrome" || !ffQ?.running()) return;
      const v = u.currentVideoId(),
        E = cleanTitle(e.title);
      if (!v || !E) return;
      const V = `${v}:en:${E}`;
      V !== c &&
        ((c = V),
        a.markVideoWatched({
          videoId: v,
          captionLanguage: "en",
          title: E,
        }));
    }
    const d = createPlayerUi(e, {
      notesStore: createNotesStore(n),
      deferNotes: true,
      onJumpToMs(v) {
        const E = u.mainVideo();
        E && (E.currentTime = v / 1e3);
      },
      onEnqueueVideo() {
        const v = u.currentVideoId();
        if (!v) {
          d.setError("Open a YouTube video first.");
          return;
        }
        (d.setStatus("Adding video to queue..."),
          a.enqueueVideo(
            {
              videoId: v,
              url: e.location.href,
              title: e.title,
            },
            {
              onSuccess(E) {
                d.setStatus(E);
              },
              onError(E) {
                d.setError(E);
              },
            },
          ));
      },
    });
    d.mount(e.body);
    const h = o?.local ? bindVideoBookmark(e, u.currentVideoId, o) : void 0;
    function p(v) {
      const E = e.getElementById("ff-generate"),
        V = E?.querySelector(".ff-command-title");
      if (!E || !V) return;
      ((M = false), (e.getElementById("ff-reopen").hidden = true));
      const R = i?.engine === "chrome";
      ((V.textContent = R
        ? v
          ? "Stop live translation"
          : "Start live translation"
        : "Generate subtitles"),
        E.setAttribute("aria-label", R ? V.textContent : "Generate learning subtitles"),
        R || (V.textContent = "Generate"));
    }
    const f = e.getElementById("ff-stop"),
      b = e.getElementById("ff-live-status"),
      S = e.querySelector("#ff-caption-fallback"),
      C = createChromeTranslator(
        e,
        t,
        u.currentVideoId,
        (v) => {
          i?.engine === "chrome" && i.enhance
            ? ((b.hidden = false), (b.textContent = v))
            : d.setStatus(v);
        },
        (v) => {
          i?.engine === "chrome"
            ? p(v)
            : (S.textContent = v ? "Stop live translation" : "Translate English CC with Chrome");
        },
      );
    S.onclick = () => {
      const v = u.currentVideoId();
      !v ||
        S.hidden ||
        L.active() ||
        (C.active()
          ? (C.stop(), d.setStatus("Live translation stopped."))
          : C.start(v, i?.target ?? "zh-Hans"),
        H());
    };
    function k() {
      const v = C.active();
      if (!u.currentVideoId()) {
        d.attachPlayerButton();
        return;
      }
      const E = u.mainVideo();
      if ((v && C.update(E), !E)) {
        d.attachPlayerButton();
        return;
      }
      (d.attachPlayerButton(E), d.placeSubtitleOverlay(E), d.sync(E.currentTime * 1e3), ffQ?.update());
      const parent = E.closest(".html5-video-player");
      if (parent && e.getElementById("ff-root")?.dataset.subtitleActive === "true")
        ffAvoidOverlap(
          parent,
          e.getElementById("ff-overlay"),
          e.getElementById("ff-english"),
          e.getElementById("ff-chinese"),
        );
      const box = e.getElementById("ff-quick-lines");
      if (parent && box && !box.hidden)
        ffAvoidOverlap(parent, box, e.getElementById("ff-quick-en"), e.getElementById("ff-quick-zh"));
    }
    const g = e.querySelector("#ff-completion");
    let M = false;
    const L = createGenerationController({
      doc: e,
      win: t,
      engine: () => (i ? [i.engine, i.mode, i.enhance].join("/") : void 0),
      generationClient: createGenerationStream(n, e),
      onProgress(v, E) {
        ((g.max = Math.max(1, E)), (g.value = v), (g.hidden = !E));
      },
      onComplete(v, E) {
        ffQ?.complete(v === "complete");
        if (
          i?.engine !== "chrome" &&
          ((M = v === "complete" && E),
          (e.getElementById("ff-reopen").hidden = !M),
          M || v === "partial")
        ) {
          const V = M ? "Open phrases" : "Finish subtitles";
          ((e.querySelector("#ff-generate .ff-command-title").textContent = V),
            e.getElementById("ff-generate").setAttribute("aria-label", V));
        }
      },
      onFailure(v) {
        if (ffQ?.failed(v)) {
          S.hidden = true;
          return;
        }
        (i?.engine !== "chrome" &&
          (v === downloadErrors.verification || v === downloadErrors.missing) &&
          d.setError(
            v === downloadErrors.verification
              ? "YouTube requires verification. Turn on English CC, wait for subtitles, then generate again."
              : "No English track received. Turn on English CC, wait for subtitles, then generate again.",
          ),
          (S.hidden = i?.engine === "chrome" || !("Translator" in t) || !isCaptionError(v)));
      },
      onRunning(v) {
        ffQ?.onNoteStatus(v);
        (v && (S.hidden = true),
          (M = false),
          (g.hidden = true),
          (f.hidden = !v),
          (e.getElementById("ff-reopen").hidden = true),
          (f.textContent = i?.engine === "chrome" ? "Stop AI notes" : "Stop generation"));
        const E = e.querySelector("#ff-generate");
        if (E && i?.engine !== "chrome") {
          (E.setAttribute("aria-label", "Generate learning subtitles"),
            E.setAttribute("aria-busy", String(v)));
          const V = E.querySelector(".ff-command-title");
          V && (V.textContent = v ? "Generating…" : "Generate subtitles");
        }
      },
      ui: d,
      currentVideoId: u.currentVideoId,
      markVideoWatched(v, E) {
        a.markVideoWatched({
          videoId: v,
          captionLanguage: E,
        });
      },
      reconcilePlayerUi() {
        (k(), H());
      },
    });
    ((e.getElementById("ff-reopen").onclick = (event) => {
      if (!event.isTrusted) return;
      const v = u.currentVideoId();
      v && !L.active() && ((e.getElementById("ff-display").open = false), y(v));
    }),
      f.addEventListener("click", () => {
        if (ffQ?.running() && ffQ.notesRunning()) {
          ffQ.stopNotes();
          return;
        }
        ffRelease("Generation stopped.");
      }));
    let q;
    function m() {
      !q || C.active() || L.active() || (A(q.newValue), (q = void 0));
    }
    function y(v) {
      ffInvalidateGesture();
      if ((!S.hidden && C.active() && (C.stop(), H()), m(), !l)) {
        d.setError("Translation settings unavailable. Reload the page.");
        return;
      }
      if (i?.engine === "chrome") {
        if (C.active()) {
          (C.stop(), (b.hidden = true), L.active() || d.setStatus("Live translation stopped."), H());
          return;
        }
        if (
          (L.active() || d.clearResult("Starting live translation…"),
          C.start(v, i.target),
          H(),
          !i.enhance || L.active())
        )
          return;
      }
      if ((!i || i.engine === "codex") && ffQ) {
        void ffQ.start(v);
        return;
      }
      L.start(v);
    }
    function A(v) {
      const E = v ?? DEFAULT_TRANSLATION;
      ((S.hidden = true), (i = E), (l = true));
      const V = E?.engine === "chrome",
        R = e.getElementById("ff-enqueue");
      (R && (R.hidden = V), p(false));
      const $ = e.querySelector("#ff-panel .ff-subtitle");
      if ($) {
        const D = {
          "zh-Hans": "简体中文",
          "zh-Hant": "繁體中文",
        };
        $.textContent = E
          ? "English → " +
            (D[E.target] ??
              new Intl.DisplayNames(["en"], {
                type: "language",
              }).of(E.target) ??
              E.target)
          : "English captions";
      }
      const U = E && E.mode !== "learn" && !E.enhance;
      for (const D of Array.from(e.querySelectorAll("#ff-display [data-learning-only]"))) D.hidden = !!U;
    }
    o?.local &&
      (o.onChanged.addListener((v, E) => {
        if (!(E !== "local" || !v.translation)) {
          if (ffQ?.running()) ffQ.end();
          if (((c = ""), C.active() || L.active())) {
            ((q = v.translation), d.setStatus("New settings apply after the current session."));
            return;
          }
          ((q = void 0), A(v.translation.newValue), d.setStatus("Translation settings updated."));
        }
      }),
      o.local.get("translation").then(
        (v) => {
          l || A(v.translation);
        },
        () => d.setError("Cannot read translation settings."),
      ),
      t.addEventListener("pagehide", () => C.stop()));
    function F() {
      e.getElementById("ff-generate")?.addEventListener("click", (evt) => {
        if (!evt.isTrusted) return;
        const E = u.currentVideoId();
        if (!E) {
          d.setError("Open a YouTube video first.");
          return;
        }
        if (M) {
          e.querySelector('[aria-controls="ff-phrase-list"]')?.click();
          return;
        }
        y(E);
      });
    }
    function W() {
      n.onMessage?.addListener((v, E, V) => {
        const R = (U) => {
          typeof V == "function" && V(U);
        };
        if (!v || typeof v != "object") return;
        if (v.type === "popupTogglePanel")
          return (
            d.togglePanel(),
            R({
              ok: true,
            }),
            true
          );
        if (v.type === "popupResetUi")
          return (
            d.resetUiState(),
            R({
              ok: true,
            }),
            true
          );
        if (v.type === "popupLiveState")
          return (
            R({
              ok: true,
              active: C.active(),
            }),
            true
          );
        if (v.type !== "popupGenerate") return;
        const $ = u.currentVideoId();
        return $
          ? (y($),
            R(
              i?.engine === "chrome"
                ? {
                    ok: true,
                    active: C.active(),
                  }
                : {
                    ok: true,
                  },
            ),
            true)
          : (d.setError("Open a YouTube video first."),
            R({
              ok: false,
              message: "Open a YouTube video first.",
            }),
            true);
      });
    }
    let j;
    function H() {
      const v = !e.hidden,
        E =
          C.active() ||
          (e.getElementById("ff-panel")?.dataset.hasResult === "true" &&
            u.mainVideo()?.paused === false),
        V = v && (E || !r.MutationObserver);
      !V && j !== void 0
        ? (t.clearInterval(j), (j = void 0))
        : V &&
          j === void 0 &&
          (j = t.setInterval(() => {
            (k(), !C.active() && e.getElementById("ff-panel")?.dataset.hasResult !== "true" && H());
          }, PLAYER_TICK_MS));
    }
    function Y() {
      const v = () => {
        (e.hidden || k(), H());
      };
      for (const E of [
        "play",
        "pause",
        "seeked",
        "timeupdate",
        "loadedmetadata",
        "ended",
        "visibilitychange",
        "fullscreenchange",
      ])
        e.addEventListener(E, v, true);
      H();
    }
    function J() {
      const v = t.MutationObserver;
      if (!v) return;
      function E(R) {
        const $ = e.defaultView?.Element;
        if (!$) return false;
        const U = R.target;
        if (U instanceof $ && U.closest("#ff-root,#ff-overlay,#ff-video-now,#ff-video-badge,#ff-panel"))
          return true;
        const D = [...Array.from(R.addedNodes), ...Array.from(R.removedNodes)];
        return (
          D.length > 0 &&
          D.every(
            (w) =>
              w instanceof $ &&
              !!w.closest("#ff-root,#ff-overlay,#ff-video-now,#ff-video-badge,#ff-panel"),
          )
        );
      }
      (new v((R) => {
        (R.length > 0 && R.every(E)) ||
          e.hidden ||
          !R.some(($) => {
            const U = $.target;
            return U instanceof Element
              ? U.closest("#movie_player,.html5-video-player")
                ? true
                : [...Array.from($.addedNodes), ...Array.from($.removedNodes)].some(
                    (D) =>
                      D instanceof Element &&
                      (D.matches("video,#movie_player,.html5-video-player") || D.querySelector("video")),
                  )
              : false;
          }) ||
          k();
      }).observe(e.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["class", "style", "hidden"],
      }),
        k());
    }
    function Q() {
      let v = u.currentVideoId();
      const heartbeat = t.setInterval(() => {
        if (!n.id) {
          t.clearInterval(heartbeat);
          ffRelease("FluentFrame Plus 已停用");
          return;
        }
        const E = u.currentVideoId();
        (E !== v &&
          (ffInvalidateGesture(),
          ffQ?.end(),
          (v = E),
          (S.hidden = true),
          p(false),
          C.stop(),
          (b.hidden = true),
          L.handleNavigation(E),
          k()),
          m(),
          !e.hidden && e.getElementById("ff-panel")?.dataset.hasResult === "true" && j === void 0 && k(),
          h?.(),
          s());
      }, 500);
    }
    function ffBusy() {
      return !!(
        ffQ?.running() ||
        L.active() ||
        C.active() ||
        e.getElementById("ff-panel")?.dataset.hasResult === "true"
      );
    }
    function ffRelease(message) {
      ffInvalidateGesture();
      if (!ffBusy()) return;
      ffQ?.end();
      L.cancel();
      C.stop();
      b.hidden = true;
      S.hidden = true;
      d.clearResult(message);
      p(false);
      H();
    }
    const ffInvalidateGesture = ffBindNative(
      e,
      t,
      u.mainVideo,
      ffRelease,
      () => !C.active() && ffBusy(),
    );
    ffQ = makeFFQuick({
      doc: e,
      app: t,
      videoId: u.currentVideoId,
      video: u.mainVideo,
      run: (id) => L.start(id),
      active: () => L.active(),
      cancel: () => L.cancel(),
      notify: (msg) => d.setStatus(msg),
      error: (msg) => d.setError(msg),
      clear: (msg) => d.clearResult(msg),
    });
    (F(), W(), J(), Y(), s(), Q());
  }
  typeof chrome < "u" && chrome.runtime && mountPlayer(document, window, chrome.runtime);
})();

// Place validated variables at document level. The player reparents captions
// outside the panel in fullscreen, live and quick-preview modes.
function ffBindCaptionAppearance(doc, section) {
  const key = "ffCaptionAppearanceV1";
  const defaults = {
    en: "#ffffff",
    zh: "#bcf8e7",
    bg: "#080d14",
    text: 0,
    back: 100,
  };
  const lookup = (name) => section.querySelector("#ff-look-" + name);
  const keys = Object.keys(defaults),
    inputs = Object.fromEntries(keys.map((name) => [name, lookup(name)]));
  const prefs = globalThis.chrome?.storage;
  const hint = lookup("hint");
  let touched = 0,
    changed = 0,
    writing = 0;
  function normalize(data) {
    const out = {
      ...defaults,
    };
    for (const name of ["en", "zh", "bg"]) {
      const hex = data?.[name];
      if (typeof hex === "string" && /^#[0-9a-f]{6}$/i.test(hex)) out[name] = hex.toLowerCase();
    }
    for (const name of ["text", "back"]) {
      const n = data?.[name];
      if (Number.isFinite(n)) out[name] = Math.max(0, Math.min(100, Math.round(n)));
    }
    return out;
  }
  function read() {
    return normalize({
      en: inputs.en.value,
      zh: inputs.zh.value,
      bg: inputs.bg.value,
      text: Number(inputs.text.value),
      back: Number(inputs.back.value),
    });
  }
  function rgba(hex, alpha) {
    const n = Number.parseInt(hex.slice(1), 16);
    return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + alpha + ")";
  }
  function paint(data, updateInputs = true) {
    const v = normalize(data);
    if (updateInputs) for (const name of keys) inputs[name].value = String(v[name]);
    for (const name of ["text", "back"]) {
      const value = v[name] + "%";
      lookup(name + "-value").textContent = value;
      inputs[name].setAttribute("aria-valuetext", value);
    }
    const style = doc.documentElement.style,
      opacity = (100 - v.text) / 100;
    style.setProperty("--ff-look-en", rgba(v.en, opacity));
    style.setProperty("--ff-look-zh", rgba(v.zh, opacity));
    style.setProperty("--ff-look-background", rgba(v.bg, (100 - v.back) / 100));
    style.setProperty(
      "--ff-look-shadow",
      opacity === 0
        ? "none"
        : "0 1px 2px rgba(0,0,0," + opacity * 0.88 + "), 0 0 4px rgba(0,0,0," + opacity * 0.55 + ")",
    );
    hint.textContent = v.text === 100 ? "文字已完全透明" : "100% 为完全透明";
  }
  function fail() {
    hint.textContent = "仅在当前页面生效";
  }
  async function save(v) {
    const sequence = ++changed;
    touched = 0;
    writing++;
    try {
      await prefs.local.set({
        [key]: v,
      });
    } catch {
      if (sequence === changed) fail();
    } finally {
      writing--;
    }
  }
  paint(defaults);
  for (const input of Object.values(inputs)) {
    input.addEventListener("input", (ev) => {
      if (!ev.isTrusted) return;
      ++changed;
      touched = 1;
      paint(read(), false);
    });
    input.addEventListener("change", (ev) => {
      if (!ev.isTrusted) return;
      const v = read();
      paint(v);
      void save(v);
    });
  }
  lookup("reset").addEventListener("click", (ev) => {
    if (!ev.isTrusted) return;
    paint(defaults);
    void save(defaults);
  });
  section.addEventListener("keydown", (ev) => {
    if (ev.target?.tagName === "INPUT") ev.stopPropagation();
  });
  prefs?.onChanged?.addListener((changes, area) => {
    if (area !== "local" || !changes[key] || touched || writing) return;
    ++changed;
    paint(changes[key].newValue);
  });
  if (!prefs?.local) {
    fail();
    return;
  }
  try {
    prefs.local
      .get(key)
      .then((data) => {
        if (!changed) paint(data?.[key]);
      })
      .catch(fail);
  } catch {
    fail();
  }
}

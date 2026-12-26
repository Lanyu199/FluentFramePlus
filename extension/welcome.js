// FluentFrame Plus for Windows · derived from FluentFrame (MIT, OctopusGarage).
const el = (id) => document.getElementById(id);
let zh = navigator.language.startsWith("zh");
el("version").textContent = chrome.runtime.getManifest().version_name;
function render() {
  document.documentElement.lang = zh ? "zh-CN" : "en";
  for (const node of document.querySelectorAll("[data-zh]")) {
    node.dataset.en ??= node.textContent;
    node.textContent = zh ? node.dataset.zh : node.dataset.en;
  }
  el("lang").textContent = zh ? "English" : "简体中文";
  el("result").textContent = "";
}
el("lang").onclick = () => {
  zh = !zh;
  render();
};
el("check").onclick = async () => {
  el("check").disabled = true;
  try {
    const response = await chrome.runtime.sendMessage({ type: "healthCheck" });
    if (!response?.ok || !response.health?.checks) throw Error();
    const labels = zh
      ? { localText: "本机翻译", localSpeech: "听译", ytDlp: "yt-dlp", codex: "Codex" }
      : { localText: "Local translation", localSpeech: "Speech", ytDlp: "yt-dlp", codex: "Codex" };
    el("result").textContent =
      (zh ? "已连接 · " : "Connected · ") +
      Object.entries(labels)
        .map(([k, label]) => label + (response.health.checks[k] ? " ✓" : " —"))
        .join(" · ");
  } catch {
    el("result").textContent = zh
      ? "无法连接 Plus 助手，请检查安装目录与浏览器注册。"
      : "Cannot reach the Plus helper. Check the installation and browser registration.";
  } finally {
    el("check").disabled = false;
  }
};
chrome.storage.local.get("uiLanguage").then(({ uiLanguage }) => {
  if (uiLanguage) zh = uiLanguage === "zh-CN";
  render();
}, render);

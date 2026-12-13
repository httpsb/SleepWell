/* =====================================================================
   Settings and start-up
   ===================================================================== */
function renderPrefs() {
  $("#pref-mode").value = S.prefs.mode; $("#pref-motion").value = S.prefs.motion; $("#pref-theme").value = S.prefs.theme;
}
const CONFIRMS = {
  "reset-aquarium": ["Reset the aquarium? Fish food, fish and reward history go back to the start.", () => { S.aquarium = freshAquarium(); award("welcome", "welcome"); updateProgress(false); Tanks.list.forEach(t => t.fish = []); Tanks.syncAll(); toast("Aquarium reset"); }],
  "delete-entries": ["Delete all your check-ins and bedtime notes? This can't be undone.", () => { S.checkins = []; S.bedNotes = []; toast("Your entries were deleted"); }],
  "remove-sleep": ["Remove the sleep file you loaded?", () => { S.sleep = null; selectedNight = null; renderDataSettings(); toast("Sleep file removed"); }],
};
function wire() {
  document.addEventListener("click", e => {
    const n = e.target.closest("[data-nav]"); if (n) { e.preventDefault(); go(n.dataset.nav); }
  });
  window.addEventListener("hashchange", () => go(location.hash.slice(1), false));
  wireFoodJar();
  $("#breath-btn").onclick = toggleBreath;
  $("#hdr-sound").onclick = () => Amb.playing ? Amb.pause() : Amb.play();
  $("#motion-on").onclick = () => { S.prefs.motion = "full"; save(); applyMotion(); renderPrefs(); Tanks.visibilityChanged(); toast("Animations are on. You can change this in Settings."); };
  $("#bed-note-save").onclick = () => {
    const t = $("#bed-note").value.trim(); if (!t) { $("#bed-note-status").textContent = "Nothing to save yet."; return; }
    S.bedNotes.push({ id: uid(), date: dayKey(), text: t.slice(0, 1000), source_type: "user_input", created_at: new Date().toISOString() }); save();
    $("#bed-note").value = ""; $("#bed-note-status").textContent = "Your note was saved. It will be useful for reflections";
  };
  $("#ready-bed").onclick = () => { $("#goodnight").hidden = false; $("#gn-close").focus(); };
  $("#gn-close").onclick = () => { $("#goodnight").hidden = true; };
  $("#gn-fade").onclick = async () => { S.prefs.fadeMin = 15; save(); if (!Amb.playing) await Amb.play(); else Amb.startFade(15); renderAmb(); toast("Water sounds will fade out in 15 minutes"); };
  $("#pref-mode").onchange = e => { S.prefs.mode = e.target.value; save(); renderHome(); };
  $("#pref-theme").onchange = e => { S.prefs.theme = e.target.value; save(); applyTheme(); };
  $$(".mode-toggle [data-mode]").forEach(b => b.onclick = () => {
    if (currentMode() === b.dataset.mode && S.prefs.mode !== "auto") return;
    S.prefs.mode = b.dataset.mode; S.prefs.theme = "auto"; save(); renderPrefs(); renderHome();
    toast(b.dataset.mode === "evening" ? "Night view: before bed 🌙" : "Morning view: after waking ☀️");
  });
  $("#pref-motion").onchange = e => { S.prefs.motion = e.target.value; save(); applyMotion(); Tanks.visibilityChanged(); };
  mq.addEventListener?.("change", () => { applyMotion(); Tanks.visibilityChanged(); });
  $$("[data-confirm]").forEach(b => b.onclick = () => {
    const [q, fn] = CONFIRMS[b.dataset.confirm], box = $("#confirm-box");
    box.hidden = false; box.innerHTML = `<p class="small" style="flex:1"><b>${esc(q)}</b></p><button class="btn small peach" id="cf-yes">Yes, do it</button><button class="btn small ghost" id="cf-no">Cancel</button>`;
    $("#cf-yes").onclick = () => { fn(); save(); box.hidden = true; refreshFood(); renderHome(); };
    $("#cf-no").onclick = () => { box.hidden = true; };
  });
  $("#chat-form").onsubmit = e => { e.preventDefault(); if (!$("#chat-send").disabled) sendChat($("#chat-input").value); };
  $("#chat-input").addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("#chat-form").requestSubmit(); } });
  $("#chat-clear").onclick = () => { chatAbort?.abort(); chatTurns = []; chatThinking = false; $("#chat-send").disabled = false; renderHistory(); };
  $("#suggestions").innerHTML = SUGGESTED.map(q => `<button class="chip" style="border:1px solid var(--line-strong);cursor:pointer" data-q="${esc(q)}">${esc(q)}</button>`).join("");
  $$("[data-q]").forEach(b => b.onclick = () => sendChat(b.dataset.q));
}
function greet() { renderHistory(); }

/* ---------- demo personas: banner, picker, full refresh ---------- */
function renderPersonaUI() {
  const P = persona(), strip = $("#persona-strip"), pick = $("#persona-pick");
  document.documentElement.classList.toggle("is-persona", !!P);
  if (strip) {
    strip.hidden = !P;
    if (P) strip.innerHTML = `<span class="ps-av ${personaId}" aria-hidden="true">${P.name[0]}</span><span class="ps-txt"><b>${esc(P.name)}</b> · ${esc(P.watch)}<small>Demo persona · simulated data</small></span><button type="button" class="btn small ghost" id="ps-switch">Switch</button>`;
    $("#ps-switch") && ($("#ps-switch").onclick = () => { go("preferences"); $("#demo-card")?.scrollIntoView({ block: "start" }); });
  }
  if (pick && HAS_PERSONAS) {
    const opt = (id, P) => `<button type="button" class="persona-opt ${personaId === id ? "on" : ""}" data-persona="${id}" aria-pressed="${personaId === id}">
        <span class="ps-av ${id}" aria-hidden="true">${P.name[0]}</span><span><b>${esc(P.name)}</b><small>${esc(P.role)} · ${esc(P.watch)}</small></span></button>`;
    pick.innerHTML = `<div><b>Demo persona</b><p class="small muted">Load a fictional person with two weeks of simulated nights, check-ins and notes. Each persona's history is kept separate from yours, and from each other.</p></div>
      <div class="persona-opts">${Object.entries(SW_PERSONAS).map(([id, P]) => opt(id, P)).join("")}
        <button type="button" class="persona-opt ${personaId ? "" : "on"}" data-persona="" aria-pressed="${!personaId}"><span class="ps-av you" aria-hidden="true">🫧</span><span><b>Off</b><small>Your own SleepWell</small></span></button></div>
      ${personaId ? `<p class="small">${esc(persona().blurb)}</p><button type="button" class="btn small soft" id="persona-reset">Restart ${esc(persona().name)}'s demo</button>` : ""}`;
    $$("[data-persona]", pick).forEach(b => b.onclick = () => { if ((b.dataset.persona || null) !== personaId) switchPersona(b.dataset.persona || null); });
    $("#persona-reset") && ($("#persona-reset").onclick = () => switchPersona(personaId, true));
  }
}
function refreshAll() {
  const view = VIEWS.find(v => !$("#v-" + v).hidden) || "home";
  selectedNight = null; chatTurns = []; chatThinking = false; Unlocks.queue = [];
  if (typeof lessonIdx !== "undefined") lessonIdx = null;
  applyTheme.done = false; applyTheme(); renderPrefs(); refreshFood();
  Tanks.list.forEach(t => t.fish = []); Tanks.syncAll();
  renderKB(); renderHistory(); renderPersonaUI(); renderHome();
  go(view, false);
}

/* Marina's live AI. Paste your Cloudflare Worker address from server/marina-proxy
   (see docs/MARINA_AI_SETUP.md). Leave "" to keep Marina on pre-written answers. */
const MARINA_ENDPOINT = "https://sleepwell-marina.httpsb-sleepwell.workers.dev";

async function askProxy(prompt, { signal } = {}) {
  const r = await fetch(MARINA_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ prompt }),
    signal,
  });
  if (r.status === 429) throw { code: "rate_limited" };
  if (!r.ok) throw { code: "unavailable" };
  return r.json();
}

async function connectClaude() {
  try {
    if (window.claude?.use) {                       // inside a Claude artifact
      const s = await window.claude.use("sample");
      if (s) { sampleFn = s; setGuideMode("live"); return; }
    }
    if (MARINA_ENDPOINT) {                          // your own proxy (Cloudflare Worker)
      sampleFn = { json: (prompt, opts) => askProxy(prompt, opts) };
      setGuideMode("live"); return;
    }
    throw 0;
  } catch (e) { sampleFn = null; setGuideMode("offline"); }
}
async function loadBundled() {
  try {
    if (typeof SAMPLE_SLEEP !== "undefined") bundled = validateSleep(SAMPLE_SLEEP);  // built into the page
    renderHomeReport(); if (!$("#v-journal").hidden) renderJournal();
    if (!location.protocol.startsWith("http")) return;                                 // opened from disk: no fetch
    const r = await fetch("sleep_data.json", { cache: "no-store" });                   // optional file next to the page
    if (!r.ok) return;
    bundled = validateSleep(await r.json());
    renderHomeReport(); if (!$("#v-journal").hidden) renderJournal();
  } catch (e) { /* no sleep_data.json beside the page (or opened from disk): sample data stays */ }
}

function init() {
  load(); applyMotion(); applyTheme();
  if (!S.aquarium.reward_history.welcome) award("welcome", "welcome");
  updateProgress(false);
  mountOtter($("#hero-otter")); mountOtter($("#gn-otter")); $("#gn-otter").classList.add("is-night");
  mountMermaid($("#mermaid-fig"));
  $$(".mermaid-mini").forEach(el => mountMermaid(el));
  $$(".mermaid-mini svg").forEach(s => { s.style.width = "100%"; s.style.height = "auto"; });
  loadArt(() => { Tanks.list.forEach(t => t.draw()); if (!$("#v-aquarium").hidden) renderFishGrid(); });
  buildCheckinForm(); wire(); applyMotion(); renderPrefs(); renderKB(); renderAmb(); renderHistory(); greet();
  mainTank = Tanks.add(new Tank($("#tank-main"), { interactive: true, onTap: (x, y) => feedFish(x, y) }));
  Tanks.add(new Tank($("#tank-preview")));
  Tanks.add(new Tank($("#tank-night")));
  refreshFood();
  const start = location.hash.slice(1);
  go(VIEWS.includes(start) ? start : "home", false);
  renderHome();
  renderPersonaUI();
  setGuideMode("connecting"); connectClaude(); loadBundled();
}
init();
setInterval(() => { if (S.prefs.theme === "auto") applyTheme(); }, 5 * 60 * 1000);

/* ---------- installable app (PWA): offline support when served over http(s) ----------
   Skipped when the page is opened as a file or inside a Claude artifact; see app/sw.js. */
if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
  addEventListener("load", () => { navigator.serviceWorker.register("sw.js").catch(() => {}); });
}

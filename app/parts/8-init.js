/* =====================================================================
   Settings and start-up
   ===================================================================== */
function renderPrefs() {
  $("#pref-mode").value = S.prefs.mode; $("#pref-motion").value = S.prefs.motion; $("#pref-theme").value = S.prefs.theme; $("#pref-persona").value = S.prefs.persona;
}
const CONFIRMS = {
  "reset-aquarium": ["Reset the aquarium? Fish food, fish and reward history go back to the start.", () => { S.aquarium = freshAquarium(); award("welcome", "welcome"); updateProgress(false); Tanks.list.forEach(t => t.fish = []); Tanks.syncAll(); toast("Aquarium reset"); }],
  "delete-entries": ["Delete all your check-ins and bedtime notes? This can't be undone.", () => { S.checkins = []; S.bedNotes = []; toast("Your entries were deleted"); }],
  "remove-sleep": ["Remove the sleep file you loaded?", () => { S.sleep = null; selectedNight = null; toast("Sleep file removed"); }],
};
function wire() {
  document.addEventListener("click", e => {
    const n = e.target.closest("[data-nav]"); if (n) { e.preventDefault(); go(n.dataset.nav); }
  });
  window.addEventListener("hashchange", () => go(location.hash.slice(1), false));
  $("#feed-btn").onclick = () => feedFish();
  $("#breath-btn").onclick = toggleBreath;
  $("#hdr-sound").onclick = () => Amb.playing ? Amb.pause() : Amb.play();
  $("#motion-on").onclick = () => { S.prefs.motion = "full"; save(); applyMotion(); renderPrefs(); Tanks.visibilityChanged(); toast("Animations are on. You can change this in Settings."); };
  $("#bed-note-save").onclick = () => {
    const t = $("#bed-note").value.trim(); if (!t) { $("#bed-note-status").textContent = "Nothing to save yet."; return; }
    S.bedNotes.push({ id: uid(), date: dayKey(), text: t.slice(0, 1000), source_type: "user_input", created_at: new Date().toISOString() }); save();
    $("#bed-note").value = ""; $("#bed-note-status").textContent = "Saved. It can wait until morning.";
  };
  $("#ready-bed").onclick = () => { $("#goodnight").hidden = false; $("#gn-close").focus(); };
  $("#gn-close").onclick = () => { $("#goodnight").hidden = true; };
  $("#gn-fade").onclick = async () => { S.prefs.fadeMin = 15; save(); if (!Amb.playing) await Amb.play(); else Amb.startFade(15); renderAmb(); toast("Water sounds will fade out in 15 minutes"); };
  $$("#diary-switch button").forEach(b => b.onclick = () => { diary = b.dataset.diary; editingId = deletingId = null; calFor = null; renderDiary(); renderPatterns(); });
  $("#pref-mode").onchange = e => { S.prefs.mode = e.target.value; save(); renderHome(); };
  $("#pref-theme").onchange = e => { S.prefs.theme = e.target.value; save(); applyTheme(); };
  $("#hdr-theme").onclick = () => { S.prefs.theme = isDark() ? "light" : "dark"; save(); renderPrefs(); applyTheme(); toast(isDark() ? "Dark mode on" : "Light mode on"); };
  $("#pref-motion").onchange = e => { S.prefs.motion = e.target.value; save(); applyMotion(); Tanks.visibilityChanged(); };
  $("#pref-persona").onchange = e => { S.prefs.persona = e.target.value; diary = e.target.value === "none" ? "me" : e.target.value; save(); renderDemoNotice(); };
  mq.addEventListener?.("change", () => { applyMotion(); Tanks.visibilityChanged(); });
  $$("[data-confirm]").forEach(b => b.onclick = () => {
    const [q, fn] = CONFIRMS[b.dataset.confirm], box = $("#confirm-box");
    box.hidden = false; box.innerHTML = `<p class="small" style="flex:1"><b>${esc(q)}</b></p><button class="btn small peach" id="cf-yes">Yes, do it</button><button class="btn small ghost" id="cf-no">Cancel</button>`;
    $("#cf-yes").onclick = () => { fn(); save(); box.hidden = true; refreshFood(); renderHome(); };
    $("#cf-no").onclick = () => { box.hidden = true; };
  });
  $("#chat-form").onsubmit = e => { e.preventDefault(); if (!$("#chat-send").disabled) sendChat($("#chat-input").value); };
  $("#chat-input").addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("#chat-form").requestSubmit(); } });
  $("#chat-clear").onclick = () => { chatTurns = []; renderHistory(); greet(); };
  $("#suggestions").innerHTML = SUGGESTED.map(q => `<button class="chip" style="border:1px solid var(--line-strong);cursor:pointer" data-q="${esc(q)}">${esc(q)}</button>`).join("");
  $$("[data-q]").forEach(b => b.onclick = () => sendChat(b.dataset.q));
}
function greet() { showCloud({ message: "Hi, I'm Marina! Ask me anything about sleep, or about what the overnight report shows. I can't diagnose anything, but I'm happy to explain, and to listen.", origin: "app" }); }

async function connectClaude() {
  try {
    if (!window.claude?.use) throw 0;
    const s = await window.claude.use("sample");
    if (!s) throw 0;
    sampleFn = s; setGuideMode("live");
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
  mainTank = Tanks.add(new Tank($("#tank-main"), { interactive: true, onTap: x => feedFish(x) }));
  Tanks.add(new Tank($("#tank-preview")));
  Tanks.add(new Tank($("#tank-night")));
  refreshFood();
  const start = location.hash.slice(1);
  go(VIEWS.includes(start) ? start : "home", false);
  renderHome();
  setGuideMode("connecting"); connectClaude(); loadBundled();
  if (diary === "me" && S.prefs.persona !== "none") diary = S.prefs.persona;
}
init();
setInterval(() => { if (S.prefs.theme === "auto") applyTheme(); }, 5 * 60 * 1000);

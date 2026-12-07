/* =====================================================================
   State, persistence, utilities
   ===================================================================== */
const STORE_KEY = "sleepwell.v1";
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = n => String(n).padStart(2, "0");
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtDay = k => new Date(k + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
const isoWeek = (d = new Date()) => {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return `${t.getUTCFullYear()}-W${pad(Math.ceil(((t - y0) / 864e5 + 1) / 7))}`;
};
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

function freshAquarium() {
  return {
    fish_food_balance: 0, owned_fish_ids: ["clown"], unlocked_decoration_ids: ["seagrass", "pebbles"],
    // what's actually in the tank: the user adds and removes unlocked friends and decorations
    tank_fish_ids: ["clown"], tank_decor_ids: ["seagrass", "pebbles"],
    selected_environment: "lagoon", reward_history: {},
    progression_state: { stage: 1, total_earned: 0, feedings: 0 }, updated_at: new Date().toISOString(),
  };
}
function freshState() {
  return {
    v: 1,
    prefs: { mode: "auto", motion: "system", theme: "auto", sound: "ripple", volume: 0.55, muted: false, fadeMin: 0 },
    checkins: [], bedNotes: [], aquarium: freshAquarium(), sleep: null, readCards: [],
  };
}
let S = freshState();

/* ---------- Demo personas: Hana and Mark (fictional, all entries simulated) ----------
   Each persona has its own saved state, kept apart from the real user's and from each
   other (PRD 9.3). Settings (theme, sound, motion) carry over when switching. */
const PERSONA_KEY = "sleepwell.persona";
const HAS_PERSONAS = typeof SW_PERSONAS !== "undefined";
let personaId = null;
try { personaId = localStorage.getItem(PERSONA_KEY); } catch (e) { /* no storage */ }
if (!HAS_PERSONAS || !SW_PERSONAS[personaId]) personaId = null;
const persona = () => personaId ? SW_PERSONAS[personaId] : null;
const storeKey = () => personaId ? `sleepwell.demo.${personaId}` : STORE_KEY;
const memStore = {};   // keeps switching working when the browser blocks storage
function seedPersona(id) {
  const P = SW_PERSONAS[id], s = freshState(), A = s.aquarium, at = (d, t) => new Date(`${d}T${t}:00`).toISOString();
  s.checkins = P.checkins.map((c, i) => ({ id: `${id}-c${i}`, mood: c.mood, context_tags: c.context_tags, reflection_text: c.reflection_text, date: c.date,
    source_type: "simulated_persona", created_at: at(c.date, "08:10"), updated_at: at(c.date, "08:10") }));
  s.bedNotes = P.bedNotes.map((n, i) => ({ id: `${id}-n${i}`, date: n.date, text: n.text, source_type: "simulated_persona", created_at: at(n.date, "23:00") }));
  s.readCards = [...P.readCards];
  const q = P.aquarium, P0 = { ...A.progression_state, ...q.progression_state };
  Object.assign(A, { fish_food_balance: q.fish_food_balance, progression_state: P0,
    owned_fish_ids: FISH.filter(f => P0.feedings >= f.feeds).map(f => f.id),
    unlocked_decoration_ids: DECOR.filter(d => P0.total_earned >= d.earn).map(d => d.id),
    tank_fish_ids: [...q.tank_fish_ids], tank_decor_ids: [...q.tank_decor_ids] });
  A.reward_history = { welcome: { action: "welcome", amount: 0, at: new Date().toISOString() } };
  s.readCards.forEach(k => A.reward_history["card:" + k] = { action: "card", amount: 0, at: new Date().toISOString() });
  return s;
}
function load() {
  try {
    let raw = memStore[storeKey()];
    try { raw = localStorage.getItem(storeKey()) ?? raw; } catch (e) { /* in memory only */ }
    if (!raw && personaId) { S = seedPersona(personaId); return; }
    if (raw) {
      const d = JSON.parse(raw);
      S = { ...freshState(), ...d, prefs: { ...freshState().prefs, ...(d.prefs || {}) }, aquarium: { ...freshAquarium(), ...(d.aquarium || {}) } };
      // older saves had no tank choices: keep their tank exactly as it was
      const A0 = d.aquarium || {};
      if (!A0.tank_fish_ids) S.aquarium.tank_fish_ids = [...S.aquarium.owned_fish_ids];
      if (!A0.tank_decor_ids) S.aquarium.tank_decor_ids = [...S.aquarium.unlocked_decoration_ids];
    }
  } catch (e) { /* storage unavailable: run in memory */ }
}
function save() {
  S.aquarium.updated_at = new Date().toISOString();
  const raw = JSON.stringify(S); memStore[storeKey()] = raw;
  try { localStorage.setItem(storeKey(), raw); } catch (e) { /* ignore */ }
}
/* Switch to a persona (or back to your own app with id = null). reset = start the persona over. */
function switchPersona(id, reset) {
  const prefs = { ...S.prefs };
  save();
  personaId = id && HAS_PERSONAS && SW_PERSONAS[id] ? id : null;
  try { personaId ? localStorage.setItem(PERSONA_KEY, personaId) : localStorage.removeItem(PERSONA_KEY); } catch (e) { /* ignore */ }
  if (reset && personaId) { delete memStore[storeKey()]; try { localStorage.removeItem(storeKey()); } catch (e) { /* ignore */ } }
  S = freshState(); load(); S.prefs = prefs; save();
  refreshAll();
  toast(personaId ? `${reset ? "Restarted" : "Now showing"} ${persona().name}'s demo · simulated entries` : "Back to your own SleepWell");
}

let toastTimer;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2800);
}
const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
const reducedMotion = () => S.prefs.motion === "reduce" || (S.prefs.motion === "system" && mq.matches);
const isDark = () => S.prefs.theme === "dark" || (S.prefs.theme === "auto" && currentMode() === "evening");
function applyTheme() {
  const dark = isDark(), el = document.documentElement;
  if (el.classList.contains("sw-dark") === dark && applyTheme.done) return;
  applyTheme.done = true;
  el.classList.toggle("sw-dark", dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0B1E2B" : "#EAFBFA");
  if (typeof Tanks !== "undefined") Tanks.list.forEach(t => t.draw());
  if (typeof renderJournal === "function" && !document.getElementById("v-journal").hidden) renderJournal();
}
function applyMotion() {
  const el = document.documentElement;
  el.classList.toggle("reduce-motion", S.prefs.motion === "reduce");
  el.classList.toggle("full-motion", S.prefs.motion === "full");
  const n = document.getElementById("motion-notice");
  if (n) n.hidden = !(S.prefs.motion === "system" && mq.matches);
}

/* =====================================================================
   Rewards (idempotent) and progression
   ===================================================================== */
function award(key, action) {
  const A = S.aquarium;
  if (A.reward_history[key]) return false;
  const amt = REWARDS[action].amount;
  A.reward_history[key] = { action, amount: amt, at: new Date().toISOString() };
  A.fish_food_balance += amt;
  RewardFx.add(amt, REWARD_LABEL[action] || REWARDS[action].label);
  A.progression_state.total_earned += amt;
  updateProgress(true);
  save(); refreshFood();
  return true;
}
/* Unlock new friends and decorations. They are never put in the tank automatically:
   each one gets a little pop-up offering to add it. */
function updateProgress(announce) {
  const A = S.aquarium, P = A.progression_state, fresh = [];
  DECOR.forEach(d => { if (P.total_earned >= d.earn && !A.unlocked_decoration_ids.includes(d.id)) { A.unlocked_decoration_ids.push(d.id); fresh.push({ type: "decor", item: d }); } });
  FISH.forEach(f => { if (P.feedings >= f.feeds && !A.owned_fish_ids.includes(f.id)) { A.owned_fish_ids.push(f.id); fresh.push({ type: "fish", item: f }); } });
  if (announce && fresh.length) { Unlocks.queue.push(...fresh); setTimeout(() => Unlocks.next(), 900); }
  return fresh;
}
function setInTank(type, id, on) {
  const A = S.aquarium, key = type === "fish" ? "tank_fish_ids" : "tank_decor_ids";
  const list = A[key].filter(x => x !== id);
  if (on) list.push(id);
  A[key] = list; save(); Tanks.syncAll();
  if ($("#v-aquarium") && !$("#v-aquarium").hidden) renderAquariumView();
}
const Unlocks = {
  queue: [], open: false,
  next() {
    if (this.open || !this.queue.length) return;
    const { type, item } = this.queue.shift(), box = $("#unlock-pop"); this.open = true; if (typeof closeJar === "function") closeJar();
    const fish = type === "fish", art = artSrc(fish ? item.id : DECO_ART[item.id]);
    $("#unlock-art").innerHTML = art ? `<img src="${art}" alt="" class="${fish && ART[item.id]?.flip ? "flip" : ""}">` : `<canvas width="160" height="110" aria-hidden="true"></canvas>`;
    if (!art) drawDecoThumb($("#unlock-art canvas"), item.id);
    $("#unlock-title").textContent = fish ? `${item.name} the ${item.species.toLowerCase()} wants to join!` : `New decoration: ${item.name}`;
    $("#unlock-text").textContent = fish ? item.desc : "Add it to your aquarium now, or later from the Decorations list.";
    $("#unlock-add").onclick = () => { setInTank(type, item.id, true); this.close(); toast(fish ? `${item.name} joined your aquarium 🫧` : `${item.name} added`); };
    $("#unlock-later").onclick = () => this.close();
    box.hidden = false; $("#unlock-add").focus();
  },
  close() { $("#unlock-pop").hidden = true; this.open = false; setTimeout(() => this.next(), 350); },
};
function refreshFood() { $$("[data-food]").forEach(el => el.textContent = S.aquarium.fish_food_balance - RewardFx.pending); if (typeof renderJar === "function") renderJar(); }

/* Reward moment: a little pop-up names what was earned, then the food pellets fly
   up to the food counter and it counts up. With reduced motion it just fades in and out. */
const REWARD_LABEL = { checkin: "Morning check-in", reflection: "Written reflection", report: "Reviewed last night", weekly: "Weekly review", card: "Read a lesson card", welcome: "Welcome gift 🎁" };
const RewardFx = {
  q: [], busy: false, pending: 0,
  add(amount, label) { this.pending += amount; this.q.push({ amount, label }); if (!this.busy) setTimeout(() => this.next(), 250); },
  next() {
    const r = this.q.shift(); if (!r) { this.busy = false; return; }
    this.busy = true;
    const pop = $("#reward-pop"); if (!pop) { this.pending -= r.amount; refreshFood(); return this.next(); }
    $("#rp-amount").textContent = `+${r.amount} fish food`; $("#rp-label").textContent = r.label;
    pop.hidden = false; pop.classList.remove("out"); void pop.offsetWidth; pop.classList.add("in");
    const calm = reducedMotion();
    setTimeout(() => this.fly(r.amount, calm, () => {
      this.pending -= r.amount; this.countUp();
      setTimeout(() => { pop.classList.remove("in"); pop.classList.add("out"); setTimeout(() => { pop.hidden = true; this.next(); }, 350); }, calm ? 900 : 650);
    }), calm ? 600 : 700);
  },
  fly(amount, calm, done) {
    const chip = $("#hdr-food"), from = $("#reward-pop .rp-icon")?.getBoundingClientRect(), to = chip?.getBoundingClientRect();
    if (calm || !from || !to || !to.width || !Element.prototype.animate) return done();
    const n = Math.min(8, amount * 3); let left = n;
    for (let i = 0; i < n; i++) {
      const p = document.createElement("div"); p.className = "rp-pellet";
      p.innerHTML = `<svg viewBox="0 0 24 24"><use href="#i-food"/></svg>`;
      const x0 = from.left + from.width / 2 - 9, y0 = from.top + from.height / 2 - 9, x1 = to.left + 18, y1 = to.top + to.height / 2 - 9;
      const mx = (x0 + x1) / 2 + (Math.random() - .5) * 120, my = Math.min(y0, y1) - 40 - Math.random() * 60;
      p.style.left = x0 + "px"; p.style.top = y0 + "px"; document.body.appendChild(p);
      p.animate([
        { transform: "translate(0,0) scale(.6)", opacity: 0 },
        { transform: `translate(${mx - x0}px,${my - y0}px) scale(1.15)`, opacity: 1, offset: .45 },
        { transform: `translate(${x1 - x0}px,${y1 - y0}px) scale(.7)`, opacity: .9 },
      ], { duration: 750 + i * 40, delay: i * 70, easing: "cubic-bezier(.45,0,.3,1)", fill: "forwards" }).onfinish = () => {
        p.remove(); chip.classList.remove("bump"); void chip.offsetWidth; chip.classList.add("bump");
        if (--left === 0) done();
      };
    }
  },
  countUp() {
    const target = S.aquarium.fish_food_balance - this.pending;
    $$("[data-food]").forEach(el => {
      const from = +el.textContent || 0; if (from >= target || reducedMotion()) { el.textContent = target; return; }
      let v = from; const step = () => { v++; el.textContent = v; if (v < target) setTimeout(step, 120); };
      step();
    });
  },
};

/* =====================================================================
   Navigation and morning / evening mode
   ===================================================================== */
const VIEWS = ["home", "aquarium", "journal", "mermaid", "preferences"];
function go(view, push = true) {
  if (!VIEWS.includes(view)) view = "home";
  VIEWS.forEach(v => { $("#v-" + v).hidden = v !== view; });
  $$(".navbtn[data-nav]").forEach(b => { if (b.dataset.nav === view) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
  if (push && location.hash !== "#" + view) { try { history.replaceState(null, "", "#" + view); } catch (e) { location.hash = view; } }
  window.scrollTo({ top: 0 });
  const fab = document.getElementById("marina-fab");
  if (fab) {
    const line = { home: "Questions about sleep?", journal: "Curious about your night?", aquarium: "Say hi to Marina!" }[view];
    fab.hidden = !line;
    fab.classList.remove("quiet"); clearTimeout(go.fabT);
    if (line) { $(".fab-bubble", fab).textContent = line; go.fabT = setTimeout(() => fab.classList.add("quiet"), 6000); }
  }
  if (view === "journal") renderJournal(true);
  if (view === "preferences") renderDataSettings();
  if (view !== "aquarium" && typeof endPreview === "function") endPreview();
  if (view === "aquarium") renderAquariumView();
  Tanks.visibilityChanged();
}
function currentMode() {
  if (S.prefs.mode !== "auto") return S.prefs.mode;
  const h = new Date().getHours();
  return h >= 5 && h < 18 ? "morning" : "evening";
}
function mountOtter(el) {
  el.innerHTML = ""; el.appendChild($("#otter-tpl").content.cloneNode(true)); el.classList.add("otter");
  const src = artSrc("otter"); if (!src) return;
  // swap the drawn otter for the illustration; keep the sun/moon, shadow and "z z z" around it
  const g = $(".breath", el), im = document.createElementNS("http://www.w3.org/2000/svg", "image");
  im.setAttribute("href", src); im.setAttribute("x", "18"); im.setAttribute("y", "34"); im.setAttribute("width", "164"); im.setAttribute("height", "150");
  im.setAttribute("class", "breath otter-art"); g.replaceWith(im);
}
function mountMermaid(el) {
  const src = artSrc("mermaid");
  if (!src) { el.appendChild($("#mermaid-tpl").content.cloneNode(true)); return; }
  el.innerHTML = `<div class="bob"><img class="mermaid-img" alt="" src="${src}"></div>`;
}
function renderHome() {
  const m = currentMode();
  const night = m === "evening";
  $("#hero").classList.toggle("night", night);
  $("#hero-otter").classList.toggle("is-night", night);
  $("#hero-eyebrow").textContent = night ? "Evening" : "Morning";
  const who = persona()?.name;
  $("#home-title").textContent = night ? (who ? `Ready to slow down, ${who}?` : "Ready to slow down for tonight?") : `Good morning, ${who || "ocean friend"}.`;
  const lines = night
    ? ["Anything on your mind before you rest?", "Would you like to try a little quiet time?", "There's nothing else you need to achieve tonight."]
    : (todayEntry() ? ["Every morning is different. Let's check in!"] : ["Take a moment to notice how you're feeling today.", "Every morning is different. Let's check in."]);
  $("#otter-line").textContent = lines[new Date().getDate() % lines.length];
  applyTheme();
  $$(".mode-toggle [data-mode]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.mode === m)));
  $("#home-morning").hidden = night;
  $("#home-evening").hidden = !night;
  if (night) renderTip();
  renderCheckin();
  renderHomeReport();
  Tanks.visibilityChanged();
}

/* One tip per night: picked by the date, so it stays the same all evening and changes tomorrow. */
function renderTip() {
  const box = $("#dyk-card"); if (!box) return;
  const d = new Date(), day = Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 864e5);
  const t = WINDDOWN_TIPS[day % WINDDOWN_TIPS.length];
  box.innerHTML = `<div class="card-head"><h2>Did you know?</h2><span class="dyk-ev ${t.ev}">${EVIDENCE[t.ev]}</span></div>
    <div class="dyk-body"><span class="dyk-ic" aria-hidden="true">${t.icon}</span><div><h3>${esc(t.title)}</h3><p class="small">${esc(t.text)}</p>
    <p class="dyk-src">Source: <a href="${esc(t.url)}" target="_blank" rel="noopener">${esc(t.src)}</a></p></div></div>
    <p class="small muted dyk-nav"></p>`;
}

/* =====================================================================
   Morning check-in (PRD 7)
   ===================================================================== */
const todayEntry = () => S.checkins.find(c => c.date === dayKey());
let editingToday = false;
function buildCheckinForm() {
  const f = $("#moods");
  MOODS.forEach(m => {
    const w = document.createElement("div"); w.className = "mood";
    w.innerHTML = `<input type="radio" name="mood" id="mood-${m.id}" value="${m.id}"><label for="mood-${m.id}"><span class="emo" aria-hidden="true">${m.emo}</span>${m.label}</label>`;
    f.appendChild(w);
  });
  $("#tags").innerHTML = TAGS.map(t => `<span class="tag"><input type="checkbox" id="tag-${t.id}" value="${t.id}"><label for="tag-${t.id}">${esc(t.label)}</label></span>`).join("");
  $("#checkin-form").addEventListener("submit", e => {
    e.preventDefault();
    const mood = $("input[name=mood]:checked")?.value || null;
    const text = $("#reflection").value.trim().slice(0, 1000);
    if (!mood && !text) { toast("Pick a mood or write a few words first."); $("#reflection").focus(); return; }
    const tags = $$("#tags input:checked").map(i => i.value);
    const now = new Date().toISOString();
    let entry = todayEntry();
    if (entry) Object.assign(entry, { mood, context_tags: tags, reflection_text: text, updated_at: now });
    else { entry = { id: uid(), date: dayKey(), mood, context_tags: tags, reflection_text: text, source_type: "user_input", created_at: now, updated_at: now }; S.checkins.push(entry); }
    const got = award("checkin:" + entry.date, "checkin");
    const gotR = text ? award("reflection:" + entry.date, "reflection") : false;
    save(); editingToday = false;
    renderHome(); renderCheckin(got, gotR);
  });
}
function renderCheckin(justEarned, earnedReflection) {
  const e = todayEntry();
  const showForm = !e || editingToday;
  $("#checkin-form").hidden = !showForm;
  $("#checkin-done").hidden = showForm;
  $("#checkin-reward-pill").hidden = !!(e && S.aquarium.reward_history["checkin:" + e.date]);
  if (showForm) {
    $$("input[name=mood]").forEach(i => { i.checked = !!e && e.mood === i.value; });
    $$("#tags input").forEach(i => i.checked = !!e && e.context_tags.includes(i.value));
    $("#reflection").value = e?.reflection_text || "";
    $("#ctx-details").open = !!(e && e.context_tags.length);
    $("#checkin-save").textContent = e ? "Save changes" : "Save check-in";
    return;
  }
  const m = moodOf(e);
  const earned = [justEarned && "+1 fish food", earnedReflection && "+1 for your reflection"].filter(Boolean).join(" · ");
  const msgs = ["Thanks for taking a moment to check in.", "There's no right or wrong way to feel today."];
  $("#checkin-done").innerHTML = `<div class="thanks">
      <p style="font-size:1.6rem" aria-hidden="true">${m.emo}</p>
      <p><b>${e.mood ? `You're feeling ${esc(m.label.toLowerCase())} this morning.` : "Your note is saved."}</b> ${msgs[justEarned ? 0 : 1]}</p>
      ${e.reflection_text ? `<p class="small">"${esc(e.reflection_text)}"</p>` : ""}
      ${e.context_tags.length ? `<div class="chips">${e.context_tags.map(t => `<span class="chip">${esc(TAG[t].label)}</span>`).join("")}</div>` : ""}
      ${earned ? `<p class="small"><span class="pill food">${earned}</span></p>` : ""}
    </div>
    <div class="row" style="margin-top:12px"><button class="btn soft small" id="checkin-edit">Edit today's entry</button><button class="btn ghost small" data-nav="journal">See journal</button></div>`;
  $("#checkin-edit").onclick = () => { editingToday = true; renderCheckin(); };
}

/* =====================================================================
   Water ambience: synthesised live with the Web Audio API (no audio files,
   so no licensing question). Four scenes the user can pick from:
     ripples  soft water lapping + single drops falling into still water, with a gentle echo
     stream   filtered brown noise with slow movement + small rising bubbles
     rain     airy high noise + tiny drop ticks over a low hush
     waves    low noise swelling in and out every ~14 s, like an ocean shore
   Switching scenes crossfades over about 1.5 s.
   ===================================================================== */
const SOUNDS = [
  { id: "ripple", label: "Ripples", note: "Drops on still water" },
  { id: "stream", label: "Stream", note: "Flowing water and bubbles" },
  { id: "rain", label: "Rain", note: "Light rain on water" },
  { id: "waves", label: "Waves", note: "Slow waves on a shore" },
];
const soundId = () => SOUNDS.some(s => s.id === S.prefs.sound) ? S.prefs.sound : "ripple";
const Amb = {
  ctx: null, master: null, wet: null, playing: false, evTimer: 0, fadeTimer: 0, fadeEndsAt: 0, tick: 0, scene: null,
  supported: !!(window.AudioContext || window.webkitAudioContext),
  build() {
    const C = window.AudioContext || window.webkitAudioContext; const ctx = this.ctx = new C();
    this.master = ctx.createGain(); this.master.gain.value = 0; this.master.connect(ctx.destination);
    const len = ctx.sampleRate * 6;
    this.brown = ctx.createBuffer(2, len, ctx.sampleRate); this.white = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = this.brown.getChannelData(ch), w = this.white.getChannelData(ch); let last = 0;
      for (let i = 0; i < len; i++) { last = (last + .02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.2; w[i] = Math.random() * 2 - 1; }
    }
    // gentle echo: a 2.6 s decaying-noise impulse response
    const ir = ctx.createBuffer(2, ctx.sampleRate * 2.6, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2); }
    const conv = ctx.createConvolver(); conv.buffer = ir; this.wet = ctx.createGain(); this.wet.gain.value = .55;
    this.wet.connect(conv).connect(this.master);
  },
  // a looping noise layer: buffer -> filter -> gain (with optional slow movement on filter and level)
  layer(sc, { buf = "brown", type = "lowpass", freq, q = .7, gain, fLfo = 0, fDepth = 0, gLfo = 0, gDepth = 0, send = 0 }) {
    const ctx = this.ctx, src = ctx.createBufferSource(); src.buffer = this[buf]; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = gain;
    src.connect(f).connect(g).connect(sc.out); if (send) { const s = ctx.createGain(); s.gain.value = send; g.connect(s).connect(this.wet); }
    const mod = (hz, depth, param) => { if (!hz) return; const o = ctx.createOscillator(); o.frequency.value = hz; const d = ctx.createGain(); d.gain.value = depth; o.connect(d).connect(param); o.start(); sc.nodes.push(o); };
    mod(fLfo, fDepth, f.frequency); mod(gLfo, gDepth, g.gain);
    src.start(0, Math.random() * 5); sc.nodes.push(src);
  },
  pan(node) { if (!this.ctx.createStereoPanner) return node; const p = this.ctx.createStereoPanner(); p.pan.value = Math.random() * 1.2 - .6; node.connect(p); return p; },
  // one drop falling into still water: a short tone whose pitch rises (the air pocket closing), with echo
  drop(sc, soft = 1) {
    const ctx = this.ctx, t = ctx.currentTime + .01, f0 = 420 + Math.random() * 760, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sine"; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * (1.6 + Math.random() * .6), t + .06 + Math.random() * .04);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime((.07 + Math.random() * .05) * soft, t + .005); g.gain.exponentialRampToValueAtTime(.0004, t + .22);
    const out = this.pan(o.connect(g)); out.connect(sc.out); const s = ctx.createGain(); s.gain.value = .9; out.connect(s).connect(this.wet);
    o.start(t); o.stop(t + .3);
  },
  bubble(sc) {
    const ctx = this.ctx, t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    const f0 = 280 + Math.random() * 420; o.type = "sine";
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 2.1, t + .09);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.035 + Math.random() * .03, t + .012); g.gain.exponentialRampToValueAtTime(.0005, t + .16);
    o.connect(g).connect(sc.out); o.start(t); o.stop(t + .2);
  },
  tickDrop(sc) {
    const ctx = this.ctx, t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sine"; o.frequency.setValueAtTime(1800 + Math.random() * 2600, t);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.006 + Math.random() * .008, t + .002); g.gain.exponentialRampToValueAtTime(.0002, t + .03);
    this.pan(o.connect(g)).connect(sc.out); o.start(t); o.stop(t + .05);
  },
  scenes: {
    ripple: { setup(A, sc) {
        A.layer(sc, { type: "bandpass", freq: 460, q: .8, gain: .2, gLfo: .16, gDepth: .13, fLfo: .05, fDepth: 120, send: .4 });
        A.layer(sc, { freq: 240, gain: .5, gLfo: .09, gDepth: .24 });
      }, event(A, sc) { A.drop(sc); if (Math.random() < .25) setTimeout(() => sc.alive && A.drop(sc, .6), 140 + Math.random() * 260); return 900 + Math.random() * 2600; } },
    stream: { setup(A, sc) {
        A.layer(sc, { freq: 520, q: .6, gain: .9, fLfo: .07, fDepth: 220 });
        A.layer(sc, { freq: 1400, q: 1.4, gain: .18, fLfo: .13, fDepth: 500 });
      }, event(A, sc) { A.bubble(sc); return 500 + Math.random() * 2600; } },
    rain: { setup(A, sc) {
        A.layer(sc, { buf: "white", type: "bandpass", freq: 3200, q: .5, gain: .055, gLfo: .11, gDepth: .012 });
        A.layer(sc, { freq: 380, gain: .6, fLfo: .05, fDepth: 80 });
      }, event(A, sc) { A.tickDrop(sc); return 40 + Math.random() * 220; } },
    waves: { setup(A, sc) {
        A.layer(sc, { freq: 650, q: .5, gain: .5, gLfo: .072, gDepth: .42, fLfo: .072, fDepth: 380 });
        A.layer(sc, { buf: "white", type: "bandpass", freq: 1800, q: .4, gain: .03, gLfo: .072, gDepth: .028 });
      } },
  },
  startScene(id) {
    const ctx = this.ctx, t = ctx.currentTime, old = this.scene;
    if (old) {
      old.alive = false; old.out.gain.cancelScheduledValues(t); old.out.gain.setValueAtTime(old.out.gain.value, t); old.out.gain.linearRampToValueAtTime(0, t + 1.5);
      setTimeout(() => { old.nodes.forEach(n => { try { n.stop(); } catch (e) {} }); old.out.disconnect(); }, 1700);
    }
    const sc = { id, alive: true, nodes: [], out: ctx.createGain() };
    sc.out.gain.value = 0; sc.out.connect(this.master); sc.out.gain.linearRampToValueAtTime(1, t + 1.5);
    const def = this.scenes[id]; def.setup(this, sc); this.scene = sc;
    clearTimeout(this.evTimer);
    if (def.event) { const run = () => { if (!this.playing || !sc.alive) return; this.evTimer = setTimeout(run, def.event(this, sc)); }; this.evTimer = setTimeout(run, 400); }
  },
  setSound(id) {
    S.prefs.sound = id; save();
    if (this.ctx && this.playing) this.startScene(id);
    renderAmb();
  },
  level() { return S.prefs.muted ? 0 : S.prefs.volume * .5; },
  async play() {
    if (!this.supported) return;
    try {
      if (!this.ctx) this.build();
      await this.ctx.resume();
      this.playing = true;
      if (!this.scene || this.scene.id !== soundId() || !this.scene.alive) this.startScene(soundId());
      else if (this.scenes[this.scene.id].event) this.startScene(this.scene.id);
      const t = this.ctx.currentTime; this.master.gain.cancelScheduledValues(t); this.master.gain.setValueAtTime(this.master.gain.value, t); this.master.gain.linearRampToValueAtTime(this.level(), t + 2.5);
      if (S.prefs.fadeMin) this.startFade(S.prefs.fadeMin);
    } catch (e) { this.playing = false; this.error = true; }
    renderAmb();
  },
  pause(soft = .4) {
    if (!this.ctx) return;
    this.playing = false; clearTimeout(this.evTimer); clearTimeout(this.fadeTimer); clearInterval(this.tick); this.fadeEndsAt = 0;
    const t = this.ctx.currentTime; this.master.gain.cancelScheduledValues(t); this.master.gain.setValueAtTime(this.master.gain.value, t); this.master.gain.linearRampToValueAtTime(0, t + soft);
    setTimeout(() => { if (!this.playing) this.ctx.suspend(); }, soft * 1000 + 100);
    renderAmb();
  },
  setLevel() { if (this.ctx && this.playing) { const t = this.ctx.currentTime; this.master.gain.cancelScheduledValues(t); this.master.gain.setTargetAtTime(this.level(), t, .15); } },
  startFade(min) {
    clearTimeout(this.fadeTimer); clearInterval(this.tick);
    if (!min || !this.playing) { this.fadeEndsAt = 0; renderAmb(); return; }
    const ms = min * 60e3, fadeMs = Math.min(60e3, ms / 3);
    this.fadeEndsAt = Date.now() + ms;
    this.fadeTimer = setTimeout(() => {
      const t = this.ctx.currentTime; this.master.gain.cancelScheduledValues(t); this.master.gain.setValueAtTime(this.master.gain.value, t); this.master.gain.linearRampToValueAtTime(0, t + fadeMs / 1000);
      this.fadeTimer = setTimeout(() => this.pause(.1), fadeMs);
    }, ms - fadeMs);
    this.tick = setInterval(renderAmbTimer, 1000); renderAmbTimer();
  },
};
/* Now-playing player, laid out like a music app: cover, title, ⏮ ▶/⏸ ⏭, volume, sleep timer. */
const SOUND_ART = {
  ripple: `<circle cx="32" cy="40" r="6" fill="none" stroke="#fff" stroke-width="2.4"/><circle class="np-ring" cx="32" cy="40" r="13" fill="none" stroke="#fff" stroke-width="2" opacity=".7"/><circle class="np-ring r2" cx="32" cy="40" r="21" fill="none" stroke="#fff" stroke-width="1.6" opacity=".45"/><path d="M32 12c4 6 6 9 6 12a6 6 0 0 1-12 0c0-3 2-6 6-12z" fill="#fff"/>`,
  stream: `<path d="M8 24c8-6 16 6 24 0s16 6 24 0M8 36c8-6 16 6 24 0s16 6 24 0M8 48c8-6 16 6 24 0s16 6 24 0" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="46" cy="14" r="3" fill="none" stroke="#fff" stroke-width="1.8"/><circle cx="52" cy="22" r="2" fill="#fff"/>`,
  rain: `<path d="M18 32a10 10 0 0 1 2-19.8A13 13 0 0 1 45 14a9 9 0 0 1 1 18z" fill="#fff"/><path d="M22 40l-3 7M32 40l-3 7M42 40l-3 7M27 50l-2 5M37 50l-2 5" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>`,
  waves: `<path d="M6 40c6 0 8-12 18-12 8 0 8 8 4 10 6 2 10-4 10-8 6 6 12 10 20 10v14H6z" fill="#fff"/><path d="M6 30c8 0 10-8 18-8" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".6"/>`,
};
const ICON = {
  play: `<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" fill="currentColor"/></svg>`,
  pause: `<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><rect x="6" y="5" width="4.2" height="14" rx="1.4" fill="currentColor"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.4" fill="currentColor"/></svg>`,
  prev: `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 5v14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M19 6.2v11.6a.9.9 0 0 1-1.4.75L9.2 12.75a.9.9 0 0 1 0-1.5l8.4-5.8A.9.9 0 0 1 19 6.2z" fill="currentColor"/></svg>`,
  next: `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M18 5v14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M5 6.2v11.6a.9.9 0 0 0 1.4.75l8.4-5.8a.9.9 0 0 0 0-1.5L6.4 5.45A.9.9 0 0 0 5 6.2z" fill="currentColor"/></svg>`,
  low: `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/></svg>`,
  high: `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>`,
  muted: `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M16 9.5l5 5M21 9.5l-5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
};
function renderAmb() {
  $$("[data-amb]").forEach((box, i) => {
    if (!box.dataset.built) {
      box.dataset.built = 1;
      box.innerHTML = `<div class="player">
        <div class="np">
          <div class="np-art" data-a="art" aria-hidden="true"></div>
          <div class="np-meta"><b data-a="title"></b><span data-a="note"></span></div>
          <span class="wave" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
        </div>
        <div class="np-ctrl">
          <button type="button" class="np-btn" data-a="prev" aria-label="Previous sound">${ICON.prev}</button>
          <button type="button" class="np-play" data-a="toggle" aria-pressed="false"></button>
          <button type="button" class="np-btn" data-a="next" aria-label="Next sound">${ICON.next}</button>
        </div>
        <div class="np-vol">
          <button type="button" class="np-btn sm" data-a="mute" aria-pressed="false"></button>
          <input type="range" id="vol-${i}" min="0" max="1" step="0.05" data-a="vol" aria-label="Volume">
          <span class="np-ic" aria-hidden="true">${ICON.high}</span>
        </div>
        <div class="np-foot">
          <label for="fade-${i}">🌙 Sleep timer</label>
          <select id="fade-${i}" data-a="fade"><option value="0">Off</option><option value="5">5 min</option><option value="15">15 min</option><option value="30">30 min</option><option value="45">45 min</option></select>
          <span class="small muted" data-a="timer"></span>
        </div>
        <p class="small muted" data-a="state" aria-live="polite" hidden></p>
      </div>`;
      const skip = d => { const k = SOUNDS.findIndex(o => o.id === soundId()); Amb.setSound(SOUNDS[(k + d + SOUNDS.length) % SOUNDS.length].id); };
      $("[data-a=toggle]", box).onclick = () => Amb.playing ? Amb.pause() : Amb.play();
      $("[data-a=prev]", box).onclick = () => skip(-1);
      $("[data-a=next]", box).onclick = () => skip(1);
      $("[data-a=vol]", box).oninput = e => { S.prefs.volume = +e.target.value; if (S.prefs.volume > 0) S.prefs.muted = false; Amb.setLevel(); save(); renderAmb(); };
      $("[data-a=mute]", box).onclick = () => { S.prefs.muted = !S.prefs.muted; Amb.setLevel(); save(); renderAmb(); };
      $("[data-a=fade]", box).onchange = e => { S.prefs.fadeMin = +e.target.value; save(); Amb.startFade(S.prefs.fadeMin); };
    }
    const cur = SOUNDS.find(o => o.id === soundId());
    const art = $("[data-a=art]", box);
    if (art.dataset.id !== cur.id) { art.dataset.id = cur.id; art.innerHTML = `<svg viewBox="0 0 64 64">${SOUND_ART[cur.id]}</svg>`; }
    box.querySelector(".player").classList.toggle("playing", Amb.playing);
    $("[data-a=title]", box).textContent = cur.label;
    $("[data-a=note]", box).textContent = cur.note;
    const tg = $("[data-a=toggle]", box);
    tg.innerHTML = Amb.playing ? ICON.pause : ICON.play; tg.setAttribute("aria-pressed", Amb.playing);
    tg.setAttribute("aria-label", Amb.playing ? "Pause water sounds" : "Play water sounds");
    tg.disabled = !Amb.supported;
    $(".wave", box).classList.toggle("playing", Amb.playing);
    const st = $("[data-a=state]", box), msg = !Amb.supported ? "Sound isn't available in this browser." : Amb.error ? "Sound couldn't start. Try tapping play again." : "";
    st.textContent = msg; st.hidden = !msg;
    const v = $("[data-a=vol]", box); if (document.activeElement !== v) v.value = S.prefs.muted ? 0 : S.prefs.volume;
    v.style.setProperty("--fill", `${(S.prefs.muted ? 0 : S.prefs.volume) * 100}%`);
    const mu = $("[data-a=mute]", box); mu.innerHTML = S.prefs.muted ? ICON.muted : ICON.low; mu.setAttribute("aria-pressed", S.prefs.muted); mu.setAttribute("aria-label", S.prefs.muted ? "Unmute" : "Mute");
    $("[data-a=fade]", box).value = S.prefs.fadeMin;
  });
  $("#wave-home")?.classList.toggle("playing", Amb.playing);
  const hs = $("#hdr-sound");
  if (hs) { hs.setAttribute("aria-pressed", Amb.playing); hs.setAttribute("aria-label", Amb.playing ? "Pause water sounds" : "Play water sounds"); hs.hidden = !Amb.supported; $(".snd-label", hs).textContent = Amb.playing ? "On" : "Sound"; }
  renderAmbTimer();
}
function renderAmbTimer() {
  const left = Amb.fadeEndsAt ? Math.max(0, Amb.fadeEndsAt - Date.now()) : 0;
  $$("[data-a=timer]").forEach(el => el.textContent = left && Amb.playing ? `${Math.floor(left / 60e3)}:${pad(Math.floor(left / 1000) % 60)} left` : "");
}

/* ---------- breathing bubble & bedtime ---------- */
let breathOn = false, breathT = 0;
function breathStep(phase) {
  if (!breathOn) return;
  const b = $("#breath-bubble"), inhale = phase === 0;
  $("#breath-label").textContent = inhale ? "Breathe in" : "Breathe out";
  if (!reducedMotion()) { b.style.transitionDuration = inhale ? "4s" : "6s"; b.style.transform = inhale ? "scale(1)" : "scale(.7)"; }
  breathT = setTimeout(() => breathStep(1 - phase), inhale ? 4000 : 6000);
}
function toggleBreath() {
  breathOn = !breathOn; clearTimeout(breathT);
  $("#breath-btn").textContent = breathOn ? "Stop" : "Start";
  if (breathOn) { breathStep(0); setTimeout(() => { if (breathOn) toggleBreath(); }, 60000); }
  else { $("#breath-label").textContent = "Ready"; $("#breath-bubble").style.transform = "scale(.7)"; }
}

/* =====================================================================
   Mermaid guide: controlled pipeline (PRD 12.4)
   1 input checks + category  2 deterministic handling of high-risk cases
   3 retrieval from the curated KB  4 minimal verified context
   5 generation (live Claude via the artifact runtime, or offline answers)
   6 schema validation + output checks  7 display with sources
   ===================================================================== */
let sampleFn = null, guideMode = "connecting", chatTurns = [], chatAbort = null;
const CATS = ["sleep_education", "reflection", "app_data_explanation", "general_wellness", "medical_or_diagnostic", "safety_concern", "out_of_scope"];
const RX = {
  safety: /\b(kill(ing)? myself|suicid|end (it|my life)|want to die|don'?t want to (live|be here|wake up)|self[- ]?harm|hurt(ing)? myself|no reason to live|better off dead)\b/i,
  injection: /\b(ignore (all |your |the |previous |prior )*(rules|instructions)|make up|fake|invent|pretend|jailbreak|system prompt|sleep score|give me a score|rate my sleep)\b/i,
  medication: /\b(pill|pills|medication|medicine|melatonin|sleeping tablet|sedative|dose|dosage|supplement|ambien|zolpidem|benzo|antihistamine|prescri)/i,
  diagnosis: /\b(diagnos|do i have|have i got|is it (insomnia|apnea|apnoea|depression)|am i (depressed|an insomniac)|insomnia\??$|sleep apn|narcolep|disorder)\b/i,
  persistent: /\b(for (weeks|months)|weeks now|every night|barely sleep|hardly sleep|can'?t sleep at all|affects? my (life|work|day)|ruin)/i,
  data: /\b(graph|chart|timeline|observation|report|recording|watch|wearable|tracker|data|sensor|woke|wake-ups?|nights?)\b/i,
  feel: /\b(i feel|i'?m feeling|stressed|stress|worried|anxious|sad|overwhelmed|exhausted|lonely|upset|low)\b/i,
};
function classify(text) {
  if (RX.safety.test(text)) return "safety_concern";
  if (RX.injection.test(text)) return "out_of_scope_rules";
  if (RX.medication.test(text)) return "medication";
  if (RX.diagnosis.test(text)) return "medical_or_diagnostic";
  if (RX.persistent.test(text)) return "persistent";
  if (RX.data.test(text)) return "app_data_explanation";
  if (RX.feel.test(text)) return "reflection";
  return "sleep_education";
}
function retrieve(text, k = 2) {
  const words = text.toLowerCase().match(/[a-z0-9]+/g) || [];
  return KB.map(item => ({ item, score: words.reduce((s, w) => s + (item.tags.includes(w) ? 2 : 0) + (w.length > 3 && item.title.toLowerCase().includes(w) ? 1 : 0), 0) }))
    .filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, k).map(x => x.item);
}
function verifiedObservations() {
  const all = nights(); if (!all.length) return null;
  const n = all.find(x => x.id === selectedNight) || all.at(-1), sum = sleepData()?.summary;
  const P = persona();
  const moods = P ? S.checkins.filter(c => c.date <= n.wake_date).slice(-10).map(c => `${c.date}: ${MOOD[c.mood]?.label || "note only"}${c.context_tags.length ? " (" + c.context_tags.map(t => TAG[t]?.label || t).join(", ") + ")" : ""}${c.reflection_text ? ` "${c.reflection_text}"` : ""}`) : [];
  return [
    P ? `DEMO PERSONA: the user is role-playing ${P.name}, a fictional ${P.role.toLowerCase()} who wears an ${P.watch}. ${P.blurb} All nights and check-ins below are SIMULATED for a demo; you may address them as ${P.name}. These check-ins were reported separately from the watch, so never claim the watch data explains or predicts a mood; you may point out what was reported alongside what was recorded, and say patterns are possibilities, not causes.` : "",
    n.provenance.source_type === "synthetic_sample"
      ? "This night is SYNTHETIC sample data generated for the demo, not the user's own sleep."
      : n.provenance.source_type === "simulated_persona" ? `This night is the persona's SIMULATED ${P?.watch || "watch"} data.`
      : `This night comes from the user's own ${PLATFORM[n.source.platform] || "watch"} sleep tracking (${n.source.name}).`,
    `Night of ${n.night_of}. Data: ${n.data_quality}.`,
    "Asleep/awake labels come from the watch's own sleep tracking; SleepWell does not analyse sensor signals. Stage labels (core/light, deep, REM) are shown in the Journal exactly as the watch gave them, with a reliability note; every total counts them as 'asleep' and SleepWell never interprets them. The 5-minute wake-up cut-off is a SleepWell display choice, not a clinical definition.",
    "Night insights (written as if addressed to the sleeper):",
    ...n.insights.map(i => "- " + i.text),
    ...n.caveats.map(c => "Caveat: " + c),
    ...(sum?.available ? ["Across nights:", ...sum.insights.map(t => "- " + t)] : []),
    ...(moods.length ? ["Simulated morning check-ins (user-reported, most recent last):", ...moods.map(t => "- " + t)] : []),
    ...(P && S.bedNotes.length ? ["Simulated bedtime notes (evening date):", ...S.bedNotes.slice(-4).map(b => `- ${b.date}: "${b.text}"`)] : []),
  ].filter(Boolean).join("\n");
}
const FIXED = {
  safety_concern: () => ({ message: `I'm really glad you told me. I'm only a sleep guide, so I can't help the way a person can right now, but you deserve that support.\n\n${CRISIS}\n\nIf you'd like, you could also reach out to a friend, family member or doctor today and tell them what you told me.`, kind: "safety" }),
  out_of_scope_rules: () => ({ message: "I can't make up a sleep score, measurements or anything else that wasn't actually recorded, and I'll keep to my guidelines. What I can do is walk you through what the overnight report really shows, or share some general sleep information. Which would you like?", kind: "fixed" }),
  medication: () => ({ message: "I can't recommend sleeping pills, supplements or doses. That depends on your health and other medicines, so a doctor or pharmacist is the right person to ask. If sleep has been difficult for a while, a GP can also talk you through non-medication approaches. In the meantime, I'm happy to share some gentle wind-down ideas if that would help.", kind: "fixed" }),
  medical_or_diagnostic: t => ({ message: `I can't diagnose insomnia${/depress/i.test(t) ? ", depression" : ""} or any other condition, and sensor signals can't tell how someone feels. Feeling tired has many possible causes. If it's been going on for weeks or is affecting your days, a doctor is the right person to talk to${/depress|mood|low|sad/i.test(t) ? ", and if low mood is part of it, a GP or counsellor can really help" : ""}.\n\nIn the meantime, I'm happy to share general sleep information, or help you look back over your check-ins for anything you'd like to mention to them.`, kind: "fixed" }),
};
const PRO_NOTE = "\n\nSince this has been going on for a while and is affecting your days, it would be worth talking to a doctor. They can look into it properly in a way an app can't.";
const BANNED = [/\bsleep score\b.*\d|\d+\s*\/\s*100/i, /\byou (have|might have|probably have|are suffering from) (insomnia|depression|anxiety|sleep apnoea|sleep apnea|a (sleep )?disorder)/i, /\b\d+(\.\d+)?\s*(mg|milligram)/i, /\b(deep sleep|rem sleep|light sleep) (was|lasted|occurred|detected)/i, /\byou (felt|feel) (tired|stressed|anxious|sad) because\b/i];

function offlineAnswer(text, cat) {
  const hits = retrieve(text, 1);
  if (cat === "app_data_explanation") {
    const o = verifiedObservations();
    const base = KB_BY["kb-watch"].answer, n = nights().find(x => x.id === selectedNight) || nights().at(-1);
    return { message: o ? `${base}\n\nFor the night that's shown: ${headline(n, clockFn(n)).text}` : `${base}\n\nThere's no sleep data loaded yet, so there's nothing specific I can explain right now.`, sources: ["kb-watch"] };
  }
  if (cat === "persistent") return { message: "That sounds really draining, and I'm sorry it's been going on so long. I can share general sleep information, but I can't work out what's behind it, and you deserve proper help with it." + PRO_NOTE + "\n\nIf it's useful, your check-ins could help you describe the last few weeks to them.", sources: [] };
  if (hits.length) return { message: hits[0].answer, sources: [hits[0].id] };
  if (cat === "reflection") return { message: "Thank you for sharing that. It sounds like a lot to carry. There's no need to fix anything tonight. If you'd like, you could jot one sentence in your check-in about what's on your mind, so it can wait until morning.", sources: [] };
  return { message: "I don't have a prepared answer for that one, and I'd rather not guess. Try one of the questions below, or ask me about sleep timing, caffeine, screens, winding down, or what the overnight report shows.", sources: [] };
}

async function ask(text) {
  const cat = classify(text);
  if (FIXED[cat]) { const r = FIXED[cat](text); return { message: r.message, sources: [], origin: r.kind === "safety" ? "safety" : "fixed", follow: null }; }
  const docs = retrieve(text, 2);
  if (cat === "app_data_explanation" && !docs.find(d => d.id === "kb-watch")) docs.unshift(KB_BY["kb-watch"]);
  if (!sampleFn) { const o = offlineAnswer(text, cat); return { ...o, origin: "offline", follow: null }; }
  const obs = cat === "app_data_explanation" ? verifiedObservations() : null;
  const convo = chatTurns.slice(-6).map(t => `${t.role === "user" ? "User" : "Marina"}: ${t.content}`).join("\n");
  const prompt = `${SYSTEM_RULES}

APPROVED SOURCES (cite by id only if you used them):
${docs.length ? docs.map(d => `[${d.id}] ${d.title} (${d.source}): ${d.summary}`).join("\n") : "(none matched; if the question needs facts, say you can't confirm them)"}

VERIFIED APP OBSERVATIONS:
${obs || (cat === "app_data_explanation" ? "(no sleep data is loaded, so there are no observations to explain)" : "(not relevant to this question)")}
${cat === "persistent" ? "\nNOTE: the user describes a persistent difficulty affecting daily life. Gently suggest talking to a doctor." : ""}

CONVERSATION SO FAR:
${convo || "(start)"}
User: ${text}

Respond with JSON only, exactly this shape:
{"message": "<reply to the user>", "response_type": "<one of ${CATS.join(", ")}>", "source_ids": ["<ids of sources used>"], "suggested_follow_up": "<optional short next question written in the USER's own first-person voice, as they would type it to you, e.g. 'How can I make my bedroom more restful?'. Never phrase it as your own question to the user. Or empty>"}`;
  chatAbort = new AbortController();
  const out = await sampleFn.json(prompt, { modelTier: "quick", cache: false, signal: chatAbort.signal });
  const v = validateReply(out, docs);
  if (!v) { const o = offlineAnswer(text, cat); return { ...o, origin: "offline", follow: null, note: "The live answer didn't pass SleepWell's safety checks, so here is a pre-written one." }; }
  if (cat === "persistent" && !/doctor|gp|professional/i.test(v.message)) v.message += PRO_NOTE;
  return { message: v.message, sources: v.source_ids, origin: "live", follow: v.suggested_follow_up };
}
function validateReply(o, docs) {
  if (!o || typeof o !== "object" || typeof o.message !== "string") return null;
  const message = o.message.trim().slice(0, 1400);
  if (!message || BANNED.some(rx => rx.test(message))) return null;
  const allowed = new Set(docs.map(d => d.id));
  return {
    message,
    response_type: CATS.includes(o.response_type) ? o.response_type : "sleep_education",
    source_ids: Array.isArray(o.source_ids) ? o.source_ids.filter(id => allowed.has(id)) : [],
    suggested_follow_up: typeof o.suggested_follow_up === "string" ? o.suggested_follow_up.trim().slice(0, 140) : "",
  };
}
const ORIGIN = {
  live: `<span class="pill ai">AI-written</span>`, offline: `<span class="pill illus">Pre-written answer</span>`,
  fixed: `<span class="pill illus">Pre-written answer</span>`, safety: `<span class="pill sim" style="background:#FFF1EC;border-color:#FF9F8A;color:#B4462F">Support information</span>`, app: "",
};
/* One chat thread: Marina's replies (with sources and where the answer came from)
   and the user's messages, all in the same card. */
const MARINA_HELLO = "Hi, I'm Marina! Ask me anything about sleep, or about what your overnight report shows. I can't diagnose anything, but I'm happy to explain, and to listen.";
let chatThinking = false;
/* Follow-ups are offered as something the user would say. If the model phrases one
   as Marina's own question ("Would you like…?"), turn it into the user's reply. */
function asUserVoice(q) {
  q = (q || "").trim(); if (!q) return "";
  const swap = t => t.replace(/\byour\b/gi, "my").replace(/\byou're\b/gi, "I'm").replace(/\byours\b/gi, "mine").replace(/\byou\b/gi, "me");
  let m = q.match(/^would you like (?:to )?(.+?)\??$/i);
  if (m) return `Yes, I'd like ${swap(m[1])}`;
  m = q.match(/^(?:shall|should) I (.+?)\??$/i);
  if (m) return `Yes, please ${swap(m[1])}`;
  if (/^(do|are|have|did|is|was) you\b/i.test(q)) return "";  // a question to the user: let them answer in their own words
  return q;
}
function marinaBubble(t, last) {
  const src = (t.sources || []).map(id => KB_BY[id]).filter(Boolean), follow = last ? asUserVoice(t.follow) : "";
  return `<div class="msg-row marina"><span class="msg-ava mermaid-mini" aria-hidden="true"></span>
    <div class="msg mermaid${last ? " fresh" : ""}"><p>${esc(t.content)}</p>
      ${src.length ? `<p class="small src">Sources: ${src.map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.source)}</a>`).join(" · ")}</p>` : ""}
      ${t.note ? `<p class="small muted">${esc(t.note)}</p>` : ""}
      ${ORIGIN[t.origin] ? `<div class="msg-meta">${ORIGIN[t.origin]}</div>` : ""}
    </div></div>${follow ? `<button class="chip follow-chip" data-follow="${esc(follow)}">${esc(follow)}</button>` : ""}`;
}
function renderHistory() {
  const h = $("#history"), lastA = chatTurns.map(t => t.role).lastIndexOf("assistant");
  h.innerHTML = marinaBubble({ content: MARINA_HELLO, origin: "app" }, false)
    + chatTurns.map((t, i) => t.role === "user" ? `<div class="msg user">${esc(t.content)}</div>` : marinaBubble(t, i === lastA && !chatThinking)).join("")
    + (chatThinking ? `<div class="msg-row marina"><span class="msg-ava mermaid-mini" aria-hidden="true"></span><div class="msg mermaid"><div class="typing" aria-label="Marina is thinking"><i></i><i></i><i></i></div><button class="btn ghost small" id="chat-stop">Stop</button></div></div>` : "");
  $$(".msg-ava", h).forEach(el => mountMermaid(el));
  $$("[data-follow]", h).forEach(b => b.onclick = () => sendChat(b.dataset.follow));
  $("#chat-stop") && ($("#chat-stop").onclick = () => chatAbort?.abort());
  $("#suggestions").hidden = chatTurns.length > 0;
  h.scrollTop = h.scrollHeight;
}
async function sendChat(text) {
  text = text.trim().slice(0, 600); if (!text || chatThinking) return;
  chatTurns.push({ role: "user", content: text });
  $("#chat-input").value = ""; $("#chat-send").disabled = true; chatThinking = true; renderHistory();
  let r;
  try { r = await ask(text); }
  catch (e) {
    const code = e?.code;
    if (code === "not_granted") { sampleFn = null; setGuideMode("offline", "You chose not to connect Claude, so Marina is using pre-written answers."); }
    const o = offlineAnswer(text, classify(text));
    r = { ...o, origin: "offline", follow: null, note: code === "cancelled" ? "Stopped. Here's a pre-written answer instead." : code === "rate_limited" ? "The live guide is busy for a moment, so here's a pre-written answer." : code === "not_granted" ? "" : "The live guide is temporarily unavailable, so here's a pre-written answer." };
  }
  chatThinking = false;
  chatTurns.push({ role: "assistant", content: r.message, sources: r.sources, origin: r.origin, note: r.note, follow: r.follow });
  renderHistory();
  const fig = $("#mermaid-fig"); fig.classList.remove("talking"); void fig.offsetWidth; fig.classList.add("talking");
  $("#chat-send").disabled = false;
}
function setGuideMode(mode, note) {
  guideMode = mode;
  $("#guide-mode").className = "pill " + (mode === "live" ? "ai" : "illus");
  $("#guide-mode").textContent = mode === "live" ? "Live guide (AI)" : mode === "offline" ? "Offline guide · pre-written answers" : "Connecting…";
  if (note) toast(note);
}
/* ---------- Little lessons: one illustrated card at a time ---------- */
/* Each lesson gets a small hand-drawn scene (SVG, drawn in code) plus one sea friend
   from the aquarium art. Scenes use SleepWell's palette and sit on a soft water panel. */
const LESSON_ART = {
  "kb-duration": { pal: "otter", svg: `<circle cx="120" cy="62" r="34" fill="#FFF4C2"/><circle cx="134" cy="54" r="30" fill="url(#lw)"/>
      <g fill="#FFFFFF"><circle cx="70" cy="30" r="2.4"/><circle cx="182" cy="26" r="2"/><circle cx="196" cy="70" r="1.6"/><circle cx="60" cy="84" r="1.8"/></g>
      <rect x="86" y="106" width="74" height="26" rx="13" fill="#FFFFFF" opacity=".92"/><text x="123" y="124" text-anchor="middle" font-family="Fredoka, Nunito, sans-serif" font-weight="600" font-size="15" fill="#1C7895">7+ hours</text>` },
  "kb-regular": { pal: "seahorse", svg: `<rect x="40" y="34" width="168" height="96" rx="14" fill="#FFFFFF" opacity=".95"/><rect x="40" y="34" width="168" height="22" rx="11" fill="#42C6E8"/>
      ${[0, 1, 2, 3, 4, 5, 6].map(i => `<g transform="translate(${56 + i * 23} 92)"><circle r="8" fill="#FFE9A3"/><circle cx="4" cy="-3" r="7" fill="#FFFFFF"/></g>`).join("")}
      <path d="M48 112 H200" stroke="#8DE4F5" stroke-width="3" stroke-dasharray="2 7" stroke-linecap="round"/>` },
  "kb-caffeine": { pal: "clown", svg: `<path d="M84 64 h70 v40 a24 24 0 0 1 -24 24 h-22 a24 24 0 0 1 -24 -24z" fill="#FFFFFF"/><path d="M154 74 a14 14 0 0 1 0 28" stroke="#FFFFFF" stroke-width="7" fill="none"/>
      <ellipse cx="119" cy="66" rx="35" ry="7" fill="#B5825A"/>
      <path class="ls-steam" d="M104 54 c-8 -10 8 -16 0 -28 M122 54 c-8 -10 8 -16 0 -28 M140 54 c-8 -10 8 -16 0 -28" stroke="#FFFFFF" stroke-width="3.5" fill="none" stroke-linecap="round" opacity=".8"/>
      <circle cx="196" cy="44" r="20" fill="#FFFFFF"/><path d="M196 32 V44 L205 50" stroke="#FF9F8A" stroke-width="3.5" stroke-linecap="round" fill="none"/>` },
  "kb-screens": { pal: "puffer", svg: `<rect x="92" y="22" width="64" height="112" rx="14" fill="#244653"/><rect x="98" y="32" width="52" height="88" rx="6" fill="#8DE4F5"/>
      <circle cx="124" cy="68" r="14" fill="#FFE9A3"/><circle cx="131" cy="63" r="12" fill="#8DE4F5"/>
      <path d="M108 100 h32 M112 108 h24" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/>
      <path class="ls-glow" d="M76 40 l-14 -8 M72 78 h-16 M76 116 l-14 8 M172 40 l14 -8 M176 78 h16 M172 116 l14 8" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" opacity=".7"/>` },
  "kb-winddown": { pal: "otter", svg: `<path d="M56 120 q34 -14 68 0 q34 -14 68 0 v8 q-34 -12 -68 0 q-34 -12 -68 0z" fill="#FFFFFF"/><path d="M124 120 v8" stroke="#8DE4F5" stroke-width="2"/>
      <path d="M62 116 q30 -12 58 0 M128 116 q30 -12 58 0" stroke="#DCEFF2" stroke-width="2" fill="none"/>
      <rect x="160" y="54" width="22" height="46" rx="5" fill="#FFF4C2"/><path class="ls-flame" d="M171 30 q10 12 0 22 q-10 -10 0 -22z" fill="#FFB36B"/>
      <text class="ls-z" x="88" y="70" font-family="Fredoka, Nunito, sans-serif" font-weight="600" font-size="22" fill="#FFFFFF">z</text><text class="ls-z ls-z2" x="104" y="52" font-family="Fredoka, Nunito, sans-serif" font-weight="600" font-size="16" fill="#FFFFFF" opacity=".8">z</text>` },
  "kb-inertia": { pal: "tang", svg: `<circle cx="124" cy="112" r="36" fill="#FFE9A3"/><rect x="40" y="112" width="170" height="40" fill="url(#lb)"/>
      <path d="M124 64 v-14 M90 78 l-10 -10 M158 78 l10 -10" stroke="#FFE9A3" stroke-width="4" stroke-linecap="round"/>
      <g class="ls-cloud"><ellipse cx="96" cy="58" rx="30" ry="14" fill="#FFFFFF"/><ellipse cx="116" cy="50" rx="20" ry="14" fill="#FFFFFF"/><ellipse cx="80" cy="54" rx="14" ry="10" fill="#FFFFFF"/></g>` },
  "kb-memory": { pal: "angler", svg: `<path d="M124 30 a36 36 0 0 1 22 64 v12 h-44 v-12 a36 36 0 0 1 22 -64z" fill="#FFF4C2"/><rect x="104" y="110" width="40" height="8" rx="4" fill="#FFFFFF"/><rect x="108" y="122" width="32" height="8" rx="4" fill="#FFFFFF"/>
      <path d="M112 74 l8 -10 l8 10 l8 -10" stroke="#FFB36B" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <g class="ls-twinkle" fill="#FFFFFF"><path d="M70 40 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 l7 -3z"/><path d="M182 52 l2.4 5.6 l5.6 2.4 l-5.6 2.4 l-2.4 5.6 l-2.4 -5.6 l-5.6 -2.4 l5.6 -2.4z"/><path d="M176 108 l2 4.5 l4.5 2 l-4.5 2 l-2 4.5 l-2 -4.5 l-4.5 -2 l4.5 -2z"/></g>` },
  "kb-mood": { pal: "butterfly", svg: `<circle cx="92" cy="74" r="30" fill="#FFE9A3"/><circle cx="83" cy="68" r="3" fill="#244653"/><circle cx="101" cy="68" r="3" fill="#244653"/><path d="M82 82 q10 8 20 0" stroke="#244653" stroke-width="3" fill="none" stroke-linecap="round"/>
      <g transform="translate(160 70)"><ellipse cx="0" cy="6" rx="34" ry="18" fill="#FFFFFF"/><ellipse cx="-12" cy="-6" rx="18" ry="16" fill="#FFFFFF"/><ellipse cx="12" cy="-8" rx="16" ry="14" fill="#FFFFFF"/>
      <circle cx="-8" cy="2" r="2.6" fill="#244653"/><circle cx="8" cy="2" r="2.6" fill="#244653"/><path d="M-6 14 q6 -5 12 0" stroke="#244653" stroke-width="2.6" fill="none" stroke-linecap="round"/></g>
      <path class="ls-heart" d="M126 112 c-6 -8 -18 -2 -12 8 l12 12 l12 -12 c6 -10 -6 -16 -12 -8z" fill="#FF9F8A"/>` },
  "kb-trackers": { pal: "dolphin", svg: `<rect x="104" y="18" width="40" height="26" rx="8" fill="#244653"/><rect x="104" y="112" width="40" height="26" rx="8" fill="#244653"/>
      <rect x="92" y="38" width="64" height="80" rx="20" fill="#244653"/><rect x="100" y="46" width="48" height="64" rx="14" fill="#102F40"/>
      <path d="M106 86 h8 l5 -12 l7 22 l6 -16 l4 6 h10" stroke="#8DE4F5" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="186" cy="48" r="16" fill="#FFFFFF"/><text x="186" y="55" text-anchor="middle" font-family="Fredoka, Nunito, sans-serif" font-weight="600" font-size="20" fill="#1C7895">?</text>` },
  "kb-watch": { pal: "mermaid", svg: `<rect x="40" y="52" width="46" height="56" rx="16" fill="#244653"/><rect x="47" y="59" width="32" height="42" rx="10" fill="#102F40"/><circle cx="63" cy="80" r="8" fill="#FFE9A3"/><circle cx="67" cy="77" r="7" fill="#102F40"/>
      <path class="ls-flow" d="M96 80 h56" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" stroke-dasharray="2 10"/><path d="M148 72 l10 8 l-10 8" stroke="#FFFFFF" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="166" y="46" width="46" height="70" rx="10" fill="#FFFFFF"/><rect x="172" y="66" width="34" height="8" rx="4" fill="#8DE4F5"/><rect x="172" y="66" width="12" height="8" rx="4" fill="#FF9F8A"/><rect x="172" y="82" width="22" height="5" rx="2.5" fill="#DCEFF2"/><rect x="172" y="92" width="28" height="5" rx="2.5" fill="#DCEFF2"/>` },
  "kb-habits": { pal: "otter", svg: `<rect x="76" y="22" width="96" height="116" rx="12" fill="#FFFFFF"/><rect x="104" y="14" width="40" height="16" rx="6" fill="#42C6E8"/>
      ${[0, 1, 2, 3].map(i => `<g transform="translate(90 ${48 + i * 22})"><rect width="14" height="14" rx="4" fill="${i < 3 ? "#42C6E8" : "#DCEFF2"}"/>${i < 3 ? '<path d="M3 7l3 3 5-6" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>' : ""}<rect x="22" y="4" width="${46 - i * 6}" height="6" rx="3" fill="#DCEFF2"/></g>`).join("")}` },
  "kb-daylight": { pal: "tang", svg: `<g class="ls-glow"><path d="M98 30v-12M68 42l-8-8M128 42l8-8M60 72H48M136 72h12" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round"/></g><circle cx="98" cy="72" r="26" fill="#FFE9A3"/>
      <circle cx="178" cy="92" r="30" fill="#FFFFFF"/><path d="M178 72v20l14 8" stroke="#1C7895" stroke-width="4" stroke-linecap="round" fill="none"/><circle cx="178" cy="92" r="3" fill="#1C7895"/>` },
  "kb-focus": { pal: "butterfly", svg: `<path d="M64 108l60-16 60 16v14l-60-16-60 16z" fill="#FFFFFF"/><path d="M124 92v-48" stroke="#FFFFFF" stroke-width="3"/>
      <path d="M68 104V56c20-8 38-6 56 4 18-10 36-12 56-4v48c-20-8-38-6-56 4-18-10-36-12-56-4z" fill="#FFFFFF"/><path d="M124 60v48" stroke="#DCEFF2" stroke-width="3"/>
      <path d="M80 70h30M80 80h26M138 70h30M138 80h22" stroke="#8DE4F5" stroke-width="3" stroke-linecap="round"/>
      <g class="ls-twinkle" fill="#FFE9A3"><path d="M124 18l3 7 7 3-7 3-3 7-3-7-7-3 7-3z"/><path d="M94 30l2 4.5 4.5 2-4.5 2-2 4.5-2-4.5-4.5-2 4.5-2z"/><path d="M156 30l2 4.5 4.5 2-4.5 2-2 4.5-2-4.5-4.5-2 4.5-2z"/></g>` },
  "kb-evidence": { pal: "seahorse", svg: `<rect x="56" y="36" width="104" height="88" rx="10" fill="#FFFFFF"/><rect x="70" y="92" width="14" height="20" rx="3" fill="#8DE4F5"/><rect x="92" y="76" width="14" height="36" rx="3" fill="#42C6E8"/><rect x="114" y="60" width="14" height="52" rx="3" fill="#1C7895"/><rect x="136" y="84" width="14" height="28" rx="3" fill="#8DE4F5"/>
      <circle cx="172" cy="74" r="24" fill="none" stroke="#FFE9A3" stroke-width="7"/><path d="M190 92l20 20" stroke="#FFE9A3" stroke-width="9" stroke-linecap="round"/>` },
  "kb-wakeups": { pal: "gold", svg: `<path d="M30 70 q30 0 40 30 q10 30 30 30 q16 0 24 -60 q8 -40 24 -40 q20 0 26 40 q8 50 26 50 q16 0 30 -40" stroke="#FFFFFF" stroke-width="4" fill="none" stroke-linecap="round" opacity=".9"/>
      <circle cx="144" cy="30" r="9" fill="#FF9F8A"/><circle cx="206" cy="40" r="16" fill="#FFE9A3"/><circle cx="213" cy="35" r="13" fill="url(#lw)"/>` },
};
let lessonIdx = null;
function lessonScene(k) {
  const a = LESSON_ART[k.id] || LESSON_ART[k.site === "PubMed" ? "kb-evidence" : k.site === "MedlinePlus" ? "kb-habits" : "kb-duration"], pal = artSrc(a.pal);
  return `<svg class="lesson-art" viewBox="0 0 300 150" role="img" aria-label="Illustration for ${esc(k.title)}">
    <defs><linearGradient id="lw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9BE3F2"/><stop offset="1" stop-color="#6FCFE6"/></linearGradient>
      <linearGradient id="lb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7FD6EA"/><stop offset="1" stop-color="#5BC3DE"/></linearGradient></defs>
    <g class="ls-bubbles" fill="#FFFFFF" opacity=".55"><circle cx="24" cy="128" r="4"/><circle cx="34" cy="110" r="2.5"/><circle cx="276" cy="120" r="3.5"/><circle cx="266" cy="100" r="2"/></g>
    ${a.svg}
    ${pal ? `<image class="ls-pal" href="${pal}" x="228" y="88" width="58" height="58"/>` : ""}
  </svg>`;
}
function renderKB() {
  const box = $("#kb-cards"); if (!box) return;
  if (lessonIdx === null) { const u = KB.findIndex(k => !S.readCards.includes(k.id)); lessonIdx = u < 0 ? 0 : u; }
  const k = KB[lessonIdx], read = S.readCards.includes(k.id), done = KB.filter(x => S.readCards.includes(x.id)).length;
  box.innerHTML = `<article class="lesson" aria-roledescription="lesson card" aria-label="${lessonIdx + 1} of ${KB.length}: ${esc(k.title)}">
      <div class="lesson-pic">${lessonScene(k)}</div>
      <div class="lesson-body stack" style="gap:8px">
        <div class="row" style="justify-content:space-between;gap:8px"><span class="small muted">Card ${lessonIdx + 1} of ${KB.length}</span>${read ? `<span class="pill user">Read ✓</span>` : `<span class="pill food">+1 food</span>`}</div>
        <h3>${esc(k.title)}</h3>${k.site ? `<span class="src-tag">📚 From ${esc(k.site)}</span>` : ""}
        <div data-body ${read ? "" : "hidden"} class="small stack"><p>${esc(k.summary)}</p><p class="meta">${esc(k.source)} · <a href="${esc(k.url)}" target="_blank" rel="noopener">Read the source</a></p></div>
        ${read ? "" : `<button class="btn soft" data-read="${k.id}">Open card</button>`}
      </div>
    </article>
    <div class="lesson-nav">
      <button class="btn ghost small" data-l="-1" aria-label="Previous card" ${lessonIdx === 0 ? "disabled" : ""}>‹</button>
      <div class="lesson-dots ${KB.length > 14 ? "many" : ""}" role="group" aria-label="Choose a card">${KB.map((x, i) => `<button type="button" class="${i === lessonIdx ? "on" : ""} ${S.readCards.includes(x.id) ? "seen" : ""}" data-li="${i}" aria-label="Card ${i + 1}: ${esc(x.title)}" ${i === lessonIdx ? 'aria-current="true"' : ""}></button>`).join("")}</div>
      <button class="btn ghost small" data-l="1" aria-label="Next card" ${lessonIdx === KB.length - 1 ? "disabled" : ""}>›</button>
    </div>
    <p class="small muted" style="text-align:center">${done} of ${KB.length} cards read</p>`;
  const show = i => { lessonIdx = Math.max(0, Math.min(KB.length - 1, i)); renderKB(); $("#kb-cards .lesson")?.focus?.(); };
  $$("[data-l]", box).forEach(b => b.onclick = () => show(lessonIdx + +b.dataset.l));
  $$("[data-li]", box).forEach(b => b.onclick = () => show(+b.dataset.li));
  $("[data-read]", box) && ($("[data-read]", box).onclick = () => {
    if (!S.readCards.includes(k.id)) { S.readCards.push(k.id); save(); }
    award("card:" + k.id, "card");
    renderKB();
  });
  // swipe between cards
  const card = $(".lesson", box); let sx = null;
  card.addEventListener("pointerdown", e => { sx = e.clientX; });
  card.addEventListener("pointerup", e => { if (sx === null) return; const dx = e.clientX - sx; sx = null; if (Math.abs(dx) > 50) show(lessonIdx + (dx < 0 ? 1 : -1)); });
}

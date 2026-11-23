/* =====================================================================
   Water ambience: synthesised live with the Web Audio API (no audio file,
   so no licensing question). Flowing water = filtered brown noise with slow
   modulation; bubbles = short rising sine blips at irregular intervals.
   ===================================================================== */
const Amb = {
  ctx: null, master: null, playing: false, bubbleTimer: 0, fadeTimer: 0, fadeEndsAt: 0, tick: 0,
  supported: !!(window.AudioContext || window.webkitAudioContext),
  build() {
    const C = window.AudioContext || window.webkitAudioContext; const ctx = this.ctx = new C();
    this.master = ctx.createGain(); this.master.gain.value = 0; this.master.connect(ctx.destination);
    const len = ctx.sampleRate * 6, buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); let last = 0; for (let i = 0; i < len; i++) { last = (last + .02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.2; } }
    const layer = (freq, q, gain, lfoHz, depth) => {
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = gain;
      const lfo = ctx.createOscillator(); lfo.frequency.value = lfoHz; const lg = ctx.createGain(); lg.gain.value = depth;
      lfo.connect(lg).connect(f.frequency); src.connect(f).connect(g).connect(this.master);
      src.start(0, Math.random() * 5); lfo.start();
    };
    layer(520, .6, .9, .07, 220);
    layer(1400, 1.4, .18, .13, 500);
  },
  bubble() {
    if (!this.playing) return;
    const ctx = this.ctx, t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    const f0 = 280 + Math.random() * 420; o.type = "sine";
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 2.1, t + .09);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.035 + Math.random() * .03, t + .012); g.gain.exponentialRampToValueAtTime(.0005, t + .16);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + .2);
    this.bubbleTimer = setTimeout(() => this.bubble(), 500 + Math.random() * 2600);
  },
  level() { return S.prefs.muted ? 0 : S.prefs.volume * .5; },
  async play() {
    if (!this.supported) return;
    try {
      if (!this.ctx) this.build();
      await this.ctx.resume();
      this.playing = true;
      const t = this.ctx.currentTime; this.master.gain.cancelScheduledValues(t); this.master.gain.setValueAtTime(this.master.gain.value, t); this.master.gain.linearRampToValueAtTime(this.level(), t + 2.5);
      clearTimeout(this.bubbleTimer); this.bubble();
      if (S.prefs.fadeMin) this.startFade(S.prefs.fadeMin);
    } catch (e) { this.playing = false; this.error = true; }
    renderAmb();
  },
  pause(soft = .4) {
    if (!this.ctx) return;
    this.playing = false; clearTimeout(this.bubbleTimer); clearTimeout(this.fadeTimer); clearInterval(this.tick); this.fadeEndsAt = 0;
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
function renderAmb() {
  $$("[data-amb]").forEach((box, i) => {
    if (!box.dataset.built) {
      box.dataset.built = 1;
      box.innerHTML = `<div class="amb-row"><button class="btn" data-a="toggle" aria-pressed="false" style="min-width:150px"></button><span class="wave" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span class="small muted" data-a="state" aria-live="polite"></span></div>
        <div class="amb-row"><label class="small" for="vol-${i}"><b>Volume</b></label><input type="range" id="vol-${i}" min="0" max="1" step="0.05" data-a="vol"><button class="btn soft small" data-a="mute" aria-pressed="false"></button></div>
        <div class="amb-row"><label class="small" for="fade-${i}"><b>Fade out after</b></label><select id="fade-${i}" data-a="fade" style="width:auto"><option value="0">Don't fade</option><option value="5">5 minutes</option><option value="15">15 minutes</option><option value="30">30 minutes</option><option value="45">45 minutes</option></select><span class="small muted" data-a="timer"></span></div>`;
      $("[data-a=toggle]", box).onclick = () => Amb.playing ? Amb.pause() : Amb.play();
      $("[data-a=vol]", box).oninput = e => { S.prefs.volume = +e.target.value; if (S.prefs.volume > 0) S.prefs.muted = false; Amb.setLevel(); save(); renderAmb(); };
      $("[data-a=mute]", box).onclick = () => { S.prefs.muted = !S.prefs.muted; Amb.setLevel(); save(); renderAmb(); };
      $("[data-a=fade]", box).onchange = e => { S.prefs.fadeMin = +e.target.value; save(); Amb.startFade(S.prefs.fadeMin); };
    }
    const tg = $("[data-a=toggle]", box);
    tg.textContent = Amb.playing ? "Pause water sounds" : "Play water sounds"; tg.setAttribute("aria-pressed", Amb.playing);
    tg.disabled = !Amb.supported;
    $(".wave", box).classList.toggle("playing", Amb.playing);
    $("[data-a=state]", box).textContent = !Amb.supported ? "Sound isn't available in this browser." : Amb.error ? "Sound couldn't start. Try tapping play again." : Amb.playing ? (S.prefs.muted ? "Playing, muted" : "Playing") : "Off. Sound only starts when you press play.";
    const v = $("[data-a=vol]", box); if (document.activeElement !== v) v.value = S.prefs.volume;
    const mu = $("[data-a=mute]", box); mu.textContent = S.prefs.muted ? "Unmute" : "Mute"; mu.setAttribute("aria-pressed", S.prefs.muted);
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
  data: /\b(graph|chart|timeline|observation|movement|report|recording|bcg|signal|episode|data|sensor)\b/i,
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
  const recs = recordings(); if (!recs.length) return null;
  const r = recs.find(x => x.id === selectedRec) || recs[recs.length - 1];
  return [
    `Recording from an anonymous participant in the published research dataset (not the user's own sensor).`,
    `Length: ${hrs(r.recording_duration_seconds)}. Signal completeness: ${fv(r, "data_completeness")}%. Data quality: ${r.data_quality_status}.`,
    `Movement-related episodes (exploratory amplitude method, not validated, not awakenings): ${fv(r, "movement_episode_count")} (${fv(r, "movement_episodes_per_hour")} per hour); by thirds of the night: ${fv(r, "movement_by_thirds").join(" / ")}.`,
    `Longest stretch of stable signal: ${Math.round(fv(r, "longest_stable_period"))} minutes (not a sleep stage).`,
    ...r.observations.map(o => "Observation: " + o),
    ...(r.night?.available ? [
      "Night insights (exploratory, from movement and bed presence; written as if addressed to the sleeper):",
      ...r.night.insights.map(i => "- " + i.text),
      ...r.night.caveats.map(c => "Caveat: " + c),
    ] : []),
  ].join("\n");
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
    const base = KB_BY["kb-bcg"].answer;
    return { message: o ? `${base}\n\nFor the recording that's loaded: ${recordings().find(x => x.id === selectedRec)?.observations?.[0] || recordings().at(-1).observations[0]}` : `${base}\n\nThere's no recording loaded yet, so there's nothing specific I can explain right now.`, sources: ["kb-bcg"] };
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
  if (cat === "app_data_explanation" && !docs.find(d => d.id === "kb-bcg")) docs.unshift(KB_BY["kb-bcg"]);
  if (!sampleFn) { const o = offlineAnswer(text, cat); return { ...o, origin: "offline", follow: null }; }
  const obs = cat === "app_data_explanation" ? verifiedObservations() : null;
  const convo = chatTurns.slice(-6).map(t => `${t.role === "user" ? "User" : "Marina"}: ${t.content}`).join("\n");
  const prompt = `${SYSTEM_RULES}

APPROVED SOURCES (cite by id only if you used them):
${docs.length ? docs.map(d => `[${d.id}] ${d.title} (${d.source}): ${d.summary}`).join("\n") : "(none matched; if the question needs facts, say you can't confirm them)"}

VERIFIED APP OBSERVATIONS:
${obs || (cat === "app_data_explanation" ? "(no recording is loaded, so there are no observations to explain)" : "(not relevant to this question)")}
${cat === "persistent" ? "\nNOTE: the user describes a persistent difficulty affecting daily life. Gently suggest talking to a doctor." : ""}

CONVERSATION SO FAR:
${convo || "(start)"}
User: ${text}

Respond with JSON only, exactly this shape:
{"message": "<reply to the user>", "response_type": "<one of ${CATS.join(", ")}>", "source_ids": ["<ids of sources used>"], "suggested_follow_up": "<optional short question the user might ask next, or empty>"}`;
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
  live: `<span class="pill ai">AI-written · Claude</span>`, offline: `<span class="pill illus">Pre-written answer</span>`,
  fixed: `<span class="pill illus">Pre-written answer</span>`, safety: `<span class="pill sim" style="background:#FFF1EC;border-color:#FF9F8A;color:#B4462F">Support information</span>`, app: "",
};
function showCloud(r, thinking) {
  const b = $("#cloud-body"); b.classList.remove("fresh"); void b.offsetWidth; b.classList.add("fresh");
  const fig = $("#mermaid-fig");
  if (thinking) { b.innerHTML = `<div class="typing" aria-label="Marina is thinking"><i></i><i></i><i></i></div><button class="btn ghost small" id="chat-stop" style="justify-self:start">Stop</button>`; $("#chat-stop").onclick = () => chatAbort?.abort(); return; }
  fig.classList.remove("talking"); void fig.offsetWidth; fig.classList.add("talking");
  const src = (r.sources || []).map(id => KB_BY[id]).filter(Boolean);
  b.innerHTML = `<p class="cloud-msg">${esc(r.message)}</p>
    ${src.length ? `<p class="small src">Sources: ${src.map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.source)}</a>`).join(" · ")}</p>` : ""}
    ${r.note ? `<p class="small muted">${esc(r.note)}</p>` : ""}
    <div class="row">${ORIGIN[r.origin] || ""}${r.follow ? `<button class="btn soft small" data-follow>${esc(r.follow)}</button>` : ""}</div>`;
  $("[data-follow]", b) && ($("[data-follow]", b).onclick = () => { $("#chat-input").value = r.follow; $("#chat-input").focus(); });
}
function renderHistory() {
  const h = $("#history");
  h.innerHTML = chatTurns.map(t => `<div class="msg ${t.role === "user" ? "user" : "mermaid"}">${esc(t.content)}</div>`).join("") || `<p class="small muted">Your conversation will appear here.</p>`;
  h.scrollTop = h.scrollHeight;
}
async function sendChat(text) {
  text = text.trim().slice(0, 600); if (!text) return;
  chatTurns.push({ role: "user", content: text }); renderHistory();
  $("#chat-input").value = ""; $("#chat-send").disabled = true; showCloud(null, true);
  let r;
  try { r = await ask(text); }
  catch (e) {
    const code = e?.code;
    if (code === "not_granted") { sampleFn = null; setGuideMode("offline", "You chose not to connect Claude, so Marina is using pre-written answers."); }
    const o = offlineAnswer(text, classify(text));
    r = { ...o, origin: "offline", follow: null, note: code === "cancelled" ? "Stopped. Here's a pre-written answer instead." : code === "rate_limited" ? "The live guide is busy for a moment, so here's a pre-written answer." : code === "not_granted" ? "" : "The live guide is temporarily unavailable, so here's a pre-written answer." };
  }
  chatTurns.push({ role: "assistant", content: r.message }); renderHistory(); showCloud(r);
  $("#chat-send").disabled = false;
}
function setGuideMode(mode, note) {
  guideMode = mode;
  $("#guide-mode").className = "pill " + (mode === "live" ? "ai" : "illus");
  $("#guide-mode").textContent = mode === "live" ? "Live guide (Claude)" : mode === "offline" ? "Offline guide · pre-written answers" : "Connecting…";
  if (note) toast(note);
}
function renderKB() {
  $("#kb-cards").innerHTML = KB.map(k => {
    const read = S.readCards.includes(k.id);
    return `<article class="kb-card"><h3>${esc(k.title)}</h3><p class="meta">${esc(k.source)}</p>
      <div data-body="${k.id}" ${read ? "" : "hidden"} class="small stack"><p>${esc(k.summary)}</p><p><a href="${esc(k.url)}" target="_blank" rel="noopener">Read the source</a> <span class="muted">· review pending</span></p></div>
      <button class="btn small ${read ? "ghost" : "soft"}" data-read="${k.id}">${read ? "Read ✓" : "Read card"}</button></article>`;
  }).join("");
  $$("[data-read]").forEach(b => b.onclick = () => {
    const id = b.dataset.read; $(`[data-body="${id}"]`).hidden = false;
    if (!S.readCards.includes(id)) { S.readCards.push(id); save(); }
    if (award("card:" + id, "card")) toast("+1 fish food for learning something new");
    b.textContent = "Read ✓"; b.className = "btn small ghost";
  });
}

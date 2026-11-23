/* =====================================================================
   Research recordings, nightly report, diary and patterns
   ===================================================================== */
let bundled = null;          // features.json published with the app, if present
let selectedRec = null;
let diary = "me";
function research() { return S.research || bundled; }
function recordings() { return research()?.recordings || []; }
const feat = (r, name) => r.features.find(f => f.feature_name === name);
const fv = (r, name) => feat(r, name)?.feature_value;
const hrs = s => { const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return `${h}h ${pad(m)}m`; };
const recLabel = (r, i) => r.start_timestamp ? new Date(r.start_timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric" }) + ` · ${r.participant_id}` : `Night ${i + 1} · ${r.source_file}`;

function validateResearch(d) {
  if (!d || typeof d !== "object" || !Array.isArray(d.recordings)) throw new Error("This doesn't look like a SleepWell features file (no recordings list).");
  if (!d.recordings.length) throw new Error("The file has no processed recordings.");
  d.recordings.forEach((r, i) => {
    if (!Array.isArray(r.features) || !r.timeline || typeof r.recording_duration_seconds !== "number") throw new Error(`Recording ${i + 1} is missing features or its timeline.`);
    if (r.provenance?.source_type !== "research_dataset") throw new Error(`Recording ${i + 1} isn't marked as research data.`);
  });
  return d;
}

function renderHomeReport() {
  const box = $("#home-report"), recs = recordings();
  if (!recs.length) {
    box.innerHTML = `<p class="small">No overnight recording is loaded yet. SleepWell only shows overnight numbers that were computed from real sensor files, so this stays empty until one is processed.</p>
      <button class="btn small soft" data-nav="journal" style="margin-top:10px">How to add one</button>`;
    return;
  }
  const r = recs[recs.length - 1];
  box.innerHTML = `<div class="stats">
      <div class="stat"><b>${hrs(r.recording_duration_seconds)}</b><span>recording length</span></div>
      <div class="stat"><b>${fv(r, "movement_episode_count")}</b><span>movement episodes (exploratory)</span></div>
    </div>
    <p class="small" style="margin-top:10px">${esc(r.observations[0] || "")}</p>
    <button class="btn small soft" data-nav="journal" style="margin-top:10px">Open the full report</button>`;
}

function renderResearchPanel(viewing) {
  const box = $("#research-panel"), recs = recordings();
  if (!recs.length) {
    box.innerHTML = `<div class="empty">
      <p><b>No recording loaded yet.</b> To keep the report honest, SleepWell never invents overnight numbers. Once a real BCG file has been processed, its report appears here.</p>
      <ol class="small" style="margin:0;padding-left:20px;display:grid;gap:4px">
        <li>Download one or more nights from the <a href="https://figshare.com/articles/dataset/A_ballistocardiogram_dataset_with_reference_sensor_signals_in_long-term_natural_sleep_environments/26013157" target="_blank" rel="noopener">Beijing Sport University BCG dataset</a>.</li>
        <li>Run <code>python scripts/bcg_pipeline.py process &lt;files&gt; -o features.json</code>.</li>
        <li>Load the resulting <code>features.json</code> here.</li>
      </ol>
      <label class="btn file-btn small"><input type="file" id="research-file" accept=".json,application/json">Load features.json</label>
      <p class="small" id="research-err" role="alert"></p>
    </div>`;
    $("#research-file").onchange = onResearchFile;
    return;
  }
  if (!selectedRec || !recs.find(r => r.id === selectedRec)) selectedRec = recs[recs.length - 1].id;
  const idx = recs.findIndex(r => r.id === selectedRec), r = recs[idx];
  if (viewing) {
    const key = `report:${r.id}:${dayKey()}`;
    if (award(key, "report")) toast("+1 fish food for reviewing this report");
  }
  const origin = S.research ? "Loaded from your file" : "Bundled with the app";
  const persona = S.prefs.persona !== "none" ? PERSONAS[S.prefs.persona] : null;
  const pEntry = persona ? persona.entries[idx % persona.entries.length] : null;
  box.innerHTML = `
    <div class="row" style="justify-content:space-between;margin-bottom:12px">
      <label class="sr" for="rec-select">Recording</label>
      <select id="rec-select" style="width:auto;max-width:100%">${recs.map((x, i) => `<option value="${esc(x.id)}" ${x.id === r.id ? "selected" : ""}>${esc(recLabel(x, i))}</option>`).join("")}</select>
      <span class="small muted">${esc(origin)} · ${recs.length} night${recs.length > 1 ? "s" : ""}</span>
    </div>
    <div class="stats">
      <div class="stat"><b>${hrs(r.recording_duration_seconds)}</b><span>recording length</span></div>
      <div class="stat"><b>${fv(r, "data_completeness")}%</b><span>signal completeness · ${esc(r.data_quality_status)}</span></div>
      <div class="stat"><b>${fv(r, "movement_episode_count")}</b><span>movement episodes · ${fv(r, "movement_episodes_per_hour")}/h</span></div>
      <div class="stat"><b>${Math.round(fv(r, "longest_stable_period"))} min</b><span>longest stable stretch</span></div>
    </div>
    <h3 style="margin:18px 0 8px">Overnight timeline</h3>
    <div class="timeline-wrap">${timelineSVG(r)}</div>
    <div class="legend" style="margin-top:8px">
      <span><i style="background:#FF9F8A"></i>Movement-related activity (share of each minute)</span>
      <span><i style="background:#42DCC3"></i>Stable signal (10+ min)</span>
      <span><i style="background:#D9C7FF"></i>Low signal</span>
      <span><i style="background:repeating-linear-gradient(135deg,#B9C9CE 0 3px,#EEF3F4 3px 6px)"></i>Missing data</span>
    </div>
    <p class="small muted" style="margin-top:6px">This is not a sleep-stage chart. It shows only what the sensor signal looked like over time.</p>
    <h3 style="margin:18px 0 8px">What we observed <span class="pill computed">Computed</span></h3>
    <div class="stack">${r.observations.map(o => `<div class="obs"><span aria-hidden="true">🔎</span><p>${esc(o)}</p></div>`).join("")}</div>
    ${pEntry ? `<div class="entry sim" style="margin-top:14px"><div class="entry-top"><b>Demo pairing</b><span class="pill sim">Simulated</span></div>
      <p class="small">For this demonstration only, this night is shown beside ${esc(persona.name)}'s invented diary entry from ${esc(fmtDay(pEntry.date))}: <b>${MOOD[pEntry.mood].emo} ${esc(MOOD[pEntry.mood].label)}</b>${pEntry.text ? ` · "${esc(pEntry.text)}"` : ""}. The recording belongs to an anonymous research participant, not to ${esc(persona.name)}, and the two are not connected.</p></div>` : ""}
    <div class="notice" style="margin-top:14px;border-color:var(--line-strong)"><span aria-hidden="true">🌊</span><p><b>Keep in mind.</b> ${r.limitations.map(esc).join(" ")}</p></div>
    <details class="method" style="margin-top:12px"><summary>How these numbers were calculated</summary><ul>
      <li>Source file: ${esc(r.source_file)} (column "${esc(r.signal_column)}"), sampled at ${r.sampling_frequency_hz} Hz.</li>
      ${r.features.map(f => `<li><b>${esc(f.feature_name.replace(/_/g, " "))}</b>: ${esc(Array.isArray(f.feature_value) ? f.feature_value.join(" / ") : f.feature_value)} ${esc(f.unit)}. <span class="muted">${esc(f.method)} [${esc(f.quality_status)}]</span></li>`).join("")}
      ${(r.loading_notes || []).map(n => `<li class="muted">${esc(n)}</li>`).join("")}
    </ul></details>
    <div class="row" style="margin-top:14px"><p class="small"><b>How did you feel when you woke up?</b></p><button class="btn small soft" data-nav="home">Check in</button></div>
    ${recs.length >= 2 ? nightsTable(recs) : ""}`;
  $("#rec-select").onchange = e => { selectedRec = e.target.value; renderResearchPanel(true); };
}

function timelineSVG(r) {
  const tl = r.timeline, n = tl.movement_fraction.length, W = 1000, top = 14, H = 92, x0 = 40;
  const sx = (W - x0 - 10) / n, maxv = Math.max(.1, Math.ceil(Math.max(...tl.movement_fraction) * 10) / 10);
  const y = v => top + H - (v / maxv) * H;
  let s = `<svg viewBox="0 0 ${W} 170" role="img" aria-label="Overnight timeline of movement-related activity, stable signal, low signal and missing data">
    <defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#EEF3F4"/><rect width="3" height="6" fill="#B9C9CE"/></pattern></defs>
    <rect x="${x0}" y="${top}" width="${W - x0 - 10}" height="${H}" fill="#F4FCFD" rx="6"/>`;
  [0, maxv / 2, maxv].forEach(v => { s += `<line x1="${x0}" x2="${W - 10}" y1="${y(v)}" y2="${y(v)}" stroke="#DCEFF2"/><text x="${x0 - 6}" y="${y(v) + 4}" font-size="11" text-anchor="end" fill="#557682">${Math.round(v * 100)}%</text>`; });
  tl.gap_fraction.forEach((g, i) => { if (g > .5) s += `<rect x="${x0 + i * sx}" y="${top}" width="${sx + .5}" height="${H}" fill="url(#hatch)"/>`; });
  tl.movement_fraction.forEach((v, i) => { if (v > 0) s += `<rect x="${x0 + i * sx}" y="${y(v)}" width="${Math.max(1, sx - .4)}" height="${top + H - y(v)}" fill="#FF9F8A"/>`; });
  const binSec = tl.bin_seconds, rowY = top + H + 8;
  s += `<rect x="${x0}" y="${rowY}" width="${W - x0 - 10}" height="10" fill="#F4FCFD" rx="3"/>`;
  (r.stable_periods || []).forEach(p => { s += `<rect x="${x0 + p.start_s / binSec * sx}" y="${rowY}" width="${Math.max(2, (p.end_s - p.start_s) / binSec * sx)}" height="10" rx="3" fill="#42DCC3"/>`; });
  tl.low_signal_fraction.forEach((v, i) => { if (v > .5) s += `<rect x="${x0 + i * sx}" y="${rowY + 13}" width="${sx + .5}" height="6" fill="#D9C7FF"/>`; });
  const totalH = n * binSec / 3600;
  for (let h = 0; h <= Math.floor(totalH); h++) {
    const x = x0 + h * 3600 / binSec * sx;
    let lab = `${h}h`;
    if (r.start_timestamp) { const d = new Date(new Date(r.start_timestamp).getTime() + h * 3600e3); lab = d.toLocaleTimeString(undefined, { hour: "numeric" }); }
    s += `<line x1="${x}" x2="${x}" y1="${top + H}" y2="${top + H + 4}" stroke="#557682"/><text x="${x}" y="160" font-size="11" text-anchor="middle" fill="#557682">${esc(lab)}</text>`;
  }
  return s + `</svg>`;
}

function nightsTable(recs) {
  return `<h3 style="margin:22px 0 8px">Across nights</h3>
    <div class="timeline-wrap"><table class="nights"><thead><tr><th>Night</th><th>Length</th><th>Episodes / hour</th><th>Movement time</th><th>Completeness</th></tr></thead><tbody>
    ${recs.map((r, i) => `<tr><td>${esc(recLabel(r, i))}</td><td>${hrs(r.recording_duration_seconds)}</td><td>${fv(r, "movement_episodes_per_hour")}</td><td>${fv(r, "movement_time")}%</td><td>${fv(r, "data_completeness")}%</td></tr>`).join("")}
    </tbody></table></div>
    <p class="small muted" style="margin-top:6px">${recs.length} nights. These are descriptive differences between nights${recs.length < 5 ? ", too few to describe a trend" : ""}. They don't explain why a night looked different.</p>`;
}

function onResearchFile(e) {
  const f = e.target.files[0]; if (!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    try { S.research = validateResearch(JSON.parse(rd.result)); save(); selectedRec = null; renderJournal(true); renderHomeReport(); toast("Research recording loaded"); }
    catch (err) { $("#research-err").textContent = "Couldn't load that file: " + err.message; }
  };
  rd.readAsText(f);
}

/* ---------- diary ---------- */
function diaryEntries() {
  if (diary === "me") return [...S.checkins].sort((a, b) => a.date < b.date ? 1 : -1);
  return PERSONAS[diary].entries.map((e, i) => ({ id: diary + i, date: e.date, mood: e.mood, context_tags: e.tags, reflection_text: e.text, source_type: "simulated_persona" })).reverse();
}
let editingId = null, deletingId = null;
function renderDiary() {
  const list = diaryEntries(), sim = diary !== "me";
  $$("#diary-switch button").forEach(b => b.setAttribute("aria-pressed", b.dataset.diary === diary));
  $("#diary-pill").innerHTML = sim ? `<span class="pill sim">Simulated</span>` : `<span class="pill user">Your entries</span>`;
  const pn = $("#persona-notice"); pn.hidden = !sim;
  if (sim) pn.innerHTML = `<span aria-hidden="true">🫧</span><p><b>${esc(PERSONAS[diary].name)} is a fictional persona.</b> ${esc(PERSONAS[diary].blurb)} These diary entries are invented for the demo. They aren't research-participant data and aren't linked to any recording.</p>`;
  $("#mood-strip").innerHTML = list.slice(0, 14).reverse().map(e => `<div class="strip-day" title="${esc(MOOD[e.mood].label)}"><span class="emo" aria-hidden="true">${MOOD[e.mood].emo}</span><span>${esc(MOOD[e.mood].label)}</span><span class="muted">${esc(fmtDay(e.date).replace(/^\w+,?\s*/, ""))}</span></div>`).join("") || `<p class="small muted">No check-ins yet.</p>`;
  const box = $("#entries");
  if (!list.length) { box.innerHTML = `<div class="empty"><p>Your morning check-ins will gather here. Each one takes a few seconds and earns a little fish food.</p><button class="btn small" data-nav="home">Check in now</button></div>`; return; }
  box.innerHTML = list.map(e => {
    if (e.id === editingId) return editForm(e);
    const m = MOOD[e.mood];
    return `<article class="entry ${sim ? "sim" : ""}">
      <div class="entry-top"><span class="mood-tag">${m.emo} ${esc(m.label)}</span><span class="row" style="gap:6px"><span class="small muted">${esc(fmtDay(e.date))}</span>${sim ? `<span class="pill sim">Simulated</span>` : `<span class="pill user">Your entry</span>`}</span></div>
      ${e.context_tags.length ? `<div class="chips">${e.context_tags.map(t => `<span class="chip">${esc(TAG[t].label)}</span>`).join("")}</div>` : ""}
      ${e.reflection_text ? `<p class="small">"${esc(e.reflection_text)}"</p>` : ""}
      ${sim ? "" : deletingId === e.id
        ? `<div class="row"><span class="small"><b>Delete this entry?</b> This can't be undone.</span><button class="btn small peach" data-del-yes="${e.id}">Delete</button><button class="btn small ghost" data-del-no>Keep it</button></div>`
        : `<div class="row"><button class="btn small ghost" data-edit="${e.id}">Edit</button><button class="btn small ghost" data-del="${e.id}">Delete</button></div>`}
    </article>`;
  }).join("");
  $$("[data-edit]", box).forEach(b => b.onclick = () => { editingId = b.dataset.edit; deletingId = null; renderDiary(); });
  $$("[data-del]", box).forEach(b => b.onclick = () => { deletingId = b.dataset.del; renderDiary(); });
  $$("[data-del-no]", box).forEach(b => b.onclick = () => { deletingId = null; renderDiary(); });
  $$("[data-del-yes]", box).forEach(b => b.onclick = () => { S.checkins = S.checkins.filter(c => c.id !== b.dataset.delYes); deletingId = null; save(); renderJournal(); renderCheckin(); toast("Entry deleted"); });
  const ef = $("#edit-form");
  if (ef) {
    ef.onsubmit = ev => {
      ev.preventDefault();
      const c = S.checkins.find(x => x.id === editingId); if (!c) return;
      c.mood = $("input[name=emood]:checked", ef).value; c.context_tags = $$("input[type=checkbox]:checked", ef).map(i => i.value);
      c.reflection_text = $("textarea", ef).value.trim().slice(0, 1000); c.updated_at = new Date().toISOString();
      editingId = null; save(); renderJournal(); renderCheckin(); toast("Entry updated");
    };
    $("[data-cancel]", ef).onclick = () => { editingId = null; renderDiary(); };
  }
}
function editForm(e) {
  return `<form class="entry stack" id="edit-form"><b>Edit ${esc(fmtDay(e.date))}</b>
    <fieldset class="moods"><legend class="sr">Mood</legend>${MOODS.map(m => `<div class="mood"><input type="radio" name="emood" id="em-${m.id}" value="${m.id}" ${e.mood === m.id ? "checked" : ""}><label for="em-${m.id}"><span class="emo" aria-hidden="true">${m.emo}</span>${m.label}</label></div>`).join("")}</fieldset>
    <div class="tags">${TAGS.map(t => `<span class="tag"><input type="checkbox" id="et-${t.id}" value="${t.id}" ${e.context_tags.includes(t.id) ? "checked" : ""}><label for="et-${t.id}">${esc(t.label)}</label></span>`).join("")}</div>
    <label class="sr" for="et-text">Reflection</label><textarea id="et-text">${esc(e.reflection_text)}</textarea>
    <div class="row"><button class="btn small" type="submit">Save changes</button><button class="btn small ghost" type="button" data-cancel>Cancel</button></div></form>`;
}

const MIN_PATTERN = 5;
function renderPatterns() {
  const list = diaryEntries(), box = $("#pattern-card"), sim = diary !== "me";
  const head = `<div class="card-head"><h2>Patterns</h2>${sim ? `<span class="pill sim">Simulated</span>` : `<span class="pill computed">Computed</span>`}</div>`;
  if (list.length < MIN_PATTERN) {
    box.innerHTML = head + `<p class="small">Patterns appear after at least ${MIN_PATTERN} check-ins, so a couple of unusual mornings don't look like a trend. ${list.length ? `There ${list.length === 1 ? "is" : "are"} ${list.length} so far.` : ""}</p>`;
    return;
  }
  const counts = Object.fromEntries(MOODS.map(m => [m.id, 0])); list.forEach(e => counts[e.mood]++);
  const max = Math.max(...Object.values(counts));
  const tired = list.filter(e => e.mood === "tired");
  const tc = {}; tired.forEach(e => e.context_tags.forEach(t => tc[t] = (tc[t] || 0) + 1));
  const topTags = Object.entries(tc).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const who = sim ? PERSONAS[diary].name : "you";
  const recent = S.checkins.filter(c => (Date.now() - new Date(c.date + "T12:00:00")) / 864e5 < 7);
  box.innerHTML = head + `
    <div class="stack" aria-label="Mood counts">${MOODS.map(m => `<div class="row" style="flex-wrap:nowrap"><span style="width:110px;flex:none" class="small"><span aria-hidden="true">${m.emo}</span> ${m.label}</span><div class="progress" style="flex:1"><i style="width:${max ? 100 * counts[m.id] / max : 0}%;background:var(--ocean)"></i></div><b style="width:24px;text-align:right" class="small">${counts[m.id]}</b></div>`).join("")}</div>
    <p class="small muted" style="margin-top:6px">Based on ${list.length} check-ins.</p>
    ${tired.length >= 3 ? `<div class="obs" style="margin-top:12px"><span aria-hidden="true">💭</span><p class="small">Across these entries, ${esc(who)} reported feeling tired on ${tired.length} mornings.${topTags.length ? ` The notes added most often on those mornings were ${topTags.map(([t, n]) => `"${esc(TAG[t].label.toLowerCase())}" (${n})`).join(", ")}.` : ""} This only describes what was written down. It doesn't show that any of these caused the tiredness.</p></div>
      <p class="small" style="margin-top:8px">Would ${sim ? "it" : "you"} like to reflect on recent routines? <button class="btn small ghost" data-nav="mermaid">Talk it over with Marina</button></p>` : ""}
    ${!sim && recent.length ? `<div class="row" style="margin-top:12px"><button class="btn small soft" id="weekly-btn">I've reviewed this week</button><span class="small muted">${S.aquarium.reward_history["weekly:" + isoWeek()] ? "Reviewed this week" : "+2 fish food, once a week"}</span></div>` : ""}`;
  $("#weekly-btn") && ($("#weekly-btn").onclick = () => { toast(award("weekly:" + isoWeek(), "weekly") ? "+2 fish food for reflecting on your week" : "You've already reviewed this week. Thanks for coming back."); renderPatterns(); });
}
function renderJournal(viewing) { renderResearchPanel(viewing); renderDiary(); renderPatterns(); }

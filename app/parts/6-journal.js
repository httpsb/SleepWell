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
  const r = recs[recs.length - 1], N = r.night;
  if (N?.available) {
    const m = N.metrics, clk = clockFn(N);
    const est = m.estimated_sleep_min ?? (m.settling_time_min == null ? null : m.time_in_bed_min - m.settling_time_min - m.possibly_awake_min);
    const breaks = N.segments.filter(g => g.kind === "possibly_awake" || g.kind === "out_of_bed");
    const woke = N.last_settled_end_min ?? N.bed_end_min;
    const moves = N.heavy_movements.slice(0, 4).map(h => clk(h.start_min));
    box.innerHTML = `
      <div class="timeline-wrap">${nightSVG(r, true)}</div>
      <div class="ln-grid">
        <div class="stat"><b>${clk(N.bed_start_min)}</b><span>went to bed</span></div>
        <div class="stat"><b>${clk(woke)}</b><span>woke up (est.)</span></div>
        <div class="stat"><b>${mins(est)}</b><span>estimated sleep</span></div>
        <div class="stat"><b>${breaks.length ? `${breaks.length}×` : "None"}</b><span>interrupted sleep</span></div>
      </div>
      <div class="stack" style="margin-top:10px;gap:8px">
        ${breaks.length
          ? breaks.map(g => `<p class="ln-note notice"><span aria-hidden="true">${g.kind === "out_of_bed" ? "🚶" : "👀"}</span><span>${g.kind === "out_of_bed" ? "You may have got up" : "You may have been awake"} from ${clk(g.start_min)} to ${clk(g.end_min)} (${mins(g.end_min - g.start_min)}), then settled again.</span></p>`).join("")
          : `<p class="ln-note"><span aria-hidden="true">🌊</span><span>No long wake-ups were detected in the middle of the night.</span></p>`}
        ${moves.length ? `<p class="ln-note"><span aria-hidden="true">〰️</span><span>Heavier movement detected around ${moves.length > 1 ? moves.slice(0, -1).join(", ") + " and " + moves.at(-1) : moves[0]}.</span></p>` : ""}
      </div>
      <p class="small muted" style="margin-top:8px">Example night from research data, estimated from movement. Not a sleep score.</p>
      <button class="btn small soft" data-nav="journal" style="margin-top:10px">See the full night</button>`;
    return;
  }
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
    box.innerHTML = `<div class="card"><div class="empty">
      <p><b>No recording loaded yet.</b> To keep the report honest, SleepWell never invents overnight numbers. Once a real BCG file has been processed, last night's graph and insights appear here.</p>
      <ol class="small" style="margin:0;padding-left:20px;display:grid;gap:4px">
        <li>Download one or more nights from the <a href="https://figshare.com/articles/dataset/A_ballistocardiogram_dataset_with_reference_sensor_signals_in_long-term_natural_sleep_environments/26013157" target="_blank" rel="noopener">Beijing Sport University BCG dataset</a>.</li>
        <li>Run <code>python scripts/bcg_pipeline.py process &lt;files&gt; -o features.json</code>.</li>
        <li>Load the resulting <code>features.json</code> here.</li>
      </ol>
      <label class="btn file-btn small"><input type="file" id="research-file" accept=".json,application/json">Load features.json</label>
      <p class="small" id="research-err" role="alert"></p>
    </div></div>`;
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
  const N = r.night?.available ? r.night : null;
  const picker = recs.length > 1 ? `<div class="row" style="justify-content:space-between">
      <label class="sr" for="rec-select">Recording</label>
      <select id="rec-select" style="width:auto;max-width:100%">${recs.map((x, i) => `<option value="${esc(x.id)}" ${x.id === r.id ? "selected" : ""}>${esc(recLabel(x, i))}</option>`).join("")}</select>
      <span class="small muted">${esc(origin)} · ${recs.length} nights</span></div>` : "";
  const quality = { good: ["✓ Good", "q-good"], partial: ["Partial", "q-part"], poor: ["Low", "q-poor"] }[r.data_quality_status] || ["–", "q-part"];
  const method = `<details class="method"><summary>How these numbers were calculated</summary><ul>
      <li>Source file: ${esc(r.source_file)} (column "${esc(r.signal_column)}"), sampled at ${r.sampling_frequency_hz} Hz. Signal completeness ${fv(r, "data_completeness")}% (${esc(r.data_quality_status)}).</li>
      ${N ? `<li>Night insights: ${esc(N.method)}. Times shown in ${esc(N.timezone || "recording time")}. Settled = at least ${N.parameters.settle_quiet_min} min of low movement; possibly awake = sustained movement for ${N.parameters.awake_min}+ min; out of bed = the mattress sensor reads empty for ${N.parameters.out_of_bed_min}+ min. Estimated sleep = first settling to the end of the last quiet stretch, minus possibly-awake and out-of-bed time.</li>` : ""}
      ${r.observations.map(o => `<li>${esc(o)}</li>`).join("")}
      ${r.features.map(f => `<li><b>${esc(f.feature_name.replace(/_/g, " "))}</b>: ${esc(Array.isArray(f.feature_value) ? f.feature_value.join(" / ") : f.feature_value)} ${esc(f.unit)}. <span class="muted">${esc(f.method)} [${esc(f.quality_status)}]</span></li>`).join("")}
      ${(r.loading_notes || []).map(n => `<li class="muted">${esc(n)}</li>`).join("")}
    </ul></details>`;

  if (!N) {
    box.innerHTML = picker + `<div class="card">${legacyBlock(r)}${method}</div>`;
    $("#rec-select") && ($("#rec-select").onchange = e => { selectedRec = e.target.value; renderResearchPanel(true); });
    return;
  }
  const m = N.metrics, clk = clockFn(N);
  const est = m.estimated_sleep_min ?? (m.settling_time_min == null ? null : m.time_in_bed_min - m.settling_time_min - m.possibly_awake_min);
  const moves = N.heavy_movements.map(h => clk(h.start_min));
  const head = headline(N, clk);
  const rep = reportedFor(r, idx);
  box.innerHTML = picker + `
    <div class="card split2">
      <div><p class="lbl">Time in bed</p><p class="big">${mins(m.time_in_bed_min)}</p></div>
      <div style="text-align:right"><p class="lbl">Signal quality</p><span class="qpill ${quality[1]}">${quality[0]}</span></div>
    </div>
    <div class="card glimpse">
      <h3>A glimpse of your night</h3>
      ${glimpseSVG(N, clk)}
      <div class="legend" style="margin-top:6px">
        <span><i style="background:#8DE4F5"></i>Settled</span><span><i style="background:#FF9F8A"></i>Possibly awake</span>${m.out_of_bed_min ? `<span><i style="background:#D9C7FF"></i>Out of bed</span>` : ""}<span><i style="background:#E8734F;width:4px;border-radius:2px"></i>Movement</span>
      </div>
      <div class="ln-grid" style="margin-top:12px">
        <div class="stat"><b>${mins(est)}</b><span>estimated sleep</span></div>
        <div class="stat"><b>${mins(m.settling_time_min)}</b><span>to fall asleep</span></div>
      </div>
      <p class="small" style="margin-top:10px"><b>Movement detected</b> ${moves.length ? `around ${moves.length > 1 ? moves.slice(0, -1).join(", ") + " and " + moves.at(-1) : moves[0]}` : "only in small amounts"}.</p>
    </div>
    <div class="card headline ${head.tone}"><p>${esc(head.text)}</p>${head.sub ? `<p class="small" style="margin-top:8px;font-weight:600">${esc(head.sub)}</p>` : ""}</div>
    <div class="pair">
      <div class="card"><span class="ptag sensor">From the sensor</span><p class="small">${esc(head.short)}</p></div>
      <div class="card"><span class="ptag you">${rep.sim ? "Reported (demo)" : "You reported"}</span>${rep.html}</div>
    </div>
    <p class="small muted">Example night from research data, written as if it were your night. The person who slept is an anonymous study participant${rep.sim ? `, not ${esc(rep.name)}` : ""}.</p>
    <details class="card flat more"><summary>See the detailed graph and every observation</summary>${insightsBlock(r)}${method}${recs.length >= 2 ? nightsTable(recs) : ""}</details>`;
  $("#rec-select") && ($("#rec-select").onchange = e => { selectedRec = e.target.value; renderResearchPanel(true); });
  $$("[data-ins]", box).forEach(el => {
    const on = () => highlight(el.dataset.s, el.dataset.e, true), off = () => highlight(0, 0, false);
    el.addEventListener("mouseenter", on); el.addEventListener("mouseleave", off);
    el.addEventListener("focus", on); el.addEventListener("blur", off);
  });
}

/* The one sentence that sums the night up. Descriptive only: "may have", never a diagnosis. */
function headline(N, clk) {
  const awake = N.segments.filter(g => g.kind === "possibly_awake");
  const oob = N.segments.filter(g => g.kind === "out_of_bed");
  const m = N.metrics, morning = N.heavy_movements.some(h => h.phase === "near_morning");
  const span = g => `${clk(g.start_min)} to ${clk(g.end_min)}`;
  if (awake.length || oob.length) {
    const all = [...awake, ...oob].sort((a, b) => (b.end_min - b.start_min) - (a.end_min - a.start_min));
    const g = all[0], len = g.end_min - g.start_min;
    const text = all.length === 1
      ? `You seem to have ${g.kind === "out_of_bed" ? "got up" : "woken up"} in the middle of the night, from ${span(g)}, and it took about ${mins(len)} before you settled back to sleep.`
      : `Your sleep looks interrupted: you seem to have been awake ${all.length} times in the middle of the night. The longest was from ${span(g)} (${mins(len)}) before you settled again.`;
    return { tone: "warn", text, sub: "Waking in the night now and then is common. If it keeps happening and leaves you tired, it's worth talking to a doctor.",
             short: `Awake around ${clk(g.start_min)}${morning ? ", more movement near the end" : ""}` };
  }
  if ((m.settling_time_min ?? 0) >= 30)
    return { tone: "", text: `It took about ${mins(m.settling_time_min)} to settle after getting into bed, but once you did, the night stayed fairly calm.`, short: "Slow to settle, then calm" };
  if (morning)
    return { tone: "", text: "Movement-related activity was more concentrated toward the end of the night, before you got up.", short: "More movement near the end" };
  return { tone: "", text: "A calm night: after you settled, no long wake-ups were detected.", short: "Calm, no long wake-ups" };
}

/* What the person reported for the morning after this night. */
function reportedFor(r, idx) {
  const persona = S.prefs.persona !== "none" ? PERSONAS[S.prefs.persona] : null;
  if (persona) {
    const e = persona.entries[idx % persona.entries.length], mo = moodOf(e);
    return { sim: true, name: persona.name, html: `<p class="small">${mo.emo} ${esc(mo.label)}${e.tags.length ? " · " + e.tags.slice(0, 2).map(t => esc(TAG[t].label)).join(" · ") : ""}</p>` };
  }
  const e = todayEntry() || [...S.checkins].sort((a, b) => a.date < b.date ? 1 : -1)[0];
  if (!e) return { sim: false, html: `<p class="small muted">No check-in yet.</p><button class="btn small soft" data-nav="home" style="margin-top:6px">Check in</button>` };
  const mo = moodOf(e);
  return { sim: false, html: `<p class="small">${mo.emo} ${esc(mo.label)}${e.context_tags.length ? " · " + e.context_tags.slice(0, 2).map(t => esc(TAG[t].label)).join(" · ") : ""}</p>${e.date !== dayKey() ? `<p class="small muted">${esc(fmtDay(e.date))}</p>` : ""}` };
}

/* Simple rounded bar of the night, like a progress track, with movement ticks. */
function glimpseSVG(N, clk) {
  const n = N.movement_smoothed.length, W = 360, x0 = 8, x1 = W - 8, y = 22, h = 22, x = m => x0 + (m / n) * (x1 - x0);
  const col = { settling: "#FFE9A3", settled: "#8DE4F5", restless: "#B5ECF7", possibly_awake: "#FF9F8A", out_of_bed: "#D9C7FF", missing: "#E3ECEE" };
  let s = `<svg viewBox="0 0 ${W} 74" role="img" aria-label="Bar showing the night from going to bed at ${clk(N.bed_start_min)} to getting up at ${clk(N.bed_end_min)}, with possibly-awake periods and movement">
    <defs><clipPath id="gclip"><rect x="${x(N.bed_start_min)}" y="${y}" width="${x(N.bed_end_min) - x(N.bed_start_min)}" height="${h}" rx="${h / 2}"/></clipPath></defs>
    <rect x="${x0}" y="${y}" width="${x1 - x0}" height="${h}" rx="${h / 2}" fill="#EEF6F7"/>
    <g clip-path="url(#gclip)">`;
  N.segments.forEach(g => { if (col[g.kind]) s += `<rect x="${x(g.start_min)}" y="${y}" width="${x(g.end_min) - x(g.start_min) + .5}" height="${h}" fill="${col[g.kind]}"/>`; });
  N.heavy_movements.forEach(hm => { const cx = x((hm.start_min + hm.end_min) / 2); s += `<rect x="${cx - 2.5}" y="${y + 3}" width="5" height="${h - 6}" rx="2.5" fill="#E8734F"/>`; });
  s += `</g>`;
  // label the longest breaks first, skipping any that would overlap a label already placed
  const placed = [];
  N.segments.filter(g => (g.kind === "possibly_awake" || g.kind === "out_of_bed") && g.end_min - g.start_min >= 8)
    .sort((a, b) => (b.end_min - b.start_min) - (a.end_min - a.start_min)).forEach(g => {
      const cx = Math.min(W - 44, Math.max(44, (x(g.start_min) + x(g.end_min)) / 2));
      if (placed.some(px => Math.abs(px - cx) < 84)) return;
      placed.push(cx);
      s += `<text x="${cx}" y="${y - 7}" font-size="10" font-weight="800" text-anchor="middle" fill="${g.kind === "out_of_bed" ? "#6B4FB8" : "#B4462F"}">${g.kind === "out_of_bed" ? "Up" : "Awake"} ${clk(g.start_min)}</text>`;
    });
  s += `<text x="${x(N.bed_start_min)}" y="${y + h + 18}" font-size="11.5" font-weight="800" fill="#244653">${clk(N.bed_start_min)}</text>
        <text x="${x(N.bed_end_min)}" y="${y + h + 18}" font-size="11.5" font-weight="800" text-anchor="end" fill="#244653">${clk(N.bed_end_min)}</text>`;
  return s + `</svg>`;
}

/* ---------- sleep insights (night structure) ---------- */
const mins = m => m == null ? "–" : m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${pad(m % 60)}m`;
const INS_ICON = { time_in_bed: "🛏️", settling: "🌙", heavy_settling: "〰️", settled: "🫧", possibly_awake: "👀", out_of_bed: "🚶", no_disruption: "🌊", heavy_night: "〰️", heavy_morning: "🌅" };
const SEG = {
  not_in_bed: { c: "#EEF3F4", l: "Not in bed" }, settling: { c: "#FFE16A", l: "Settling in" },
  settled: { c: "#42DCC3", l: "Settled (low movement)" }, restless: { c: "#BDF5DF", l: "Some movement" },
  possibly_awake: { c: "#FF9F8A", l: "Possibly awake" }, out_of_bed: { c: "#D9C7FF", l: "Out of bed" },
  missing: { c: "url(#nhatch)", l: "Missing data" },
};
function clockFn(N) {
  if (!N.start_local) return m => `${Math.floor(m / 60)}h${m % 60 ? pad(m % 60) : ""}`;
  const base = new Date(N.start_local).getTime() + N.utc_offset_minutes * 60000;
  return (m, hourOnly) => { const d = new Date(base + m * 60000), h = d.getUTCHours(), mm = d.getUTCMinutes();
    return hourOnly ? `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}` : `${h % 12 || 12}:${pad(mm)} ${h < 12 ? "AM" : "PM"}`; };
}
function insightsBlock(r) {
  const N = r.night, m = N.metrics;
  const notice = N.insights.filter(i => i.tone === "notice").length;
  return `
    <div class="stats">
      <div class="stat"><b>${mins(m.time_in_bed_min)}</b><span>time in bed</span></div>
      <div class="stat"><b>${mins(m.settling_time_min)}</b><span>to settle</span></div>
      <div class="stat"><b>${mins(m.settled_time_min)}</b><span>settled, low movement</span></div>
      <div class="stat"><b>${m.possibly_awake_periods + (m.out_of_bed_min ? 1 : 0) ? mins(m.possibly_awake_min + m.out_of_bed_min) : "None"}</b><span>possibly awake or up</span></div>
    </div>
    <h3 style="margin:18px 0 4px">Your night</h3>
    <div class="timeline-wrap">${nightSVG(r)}</div>
    <div class="legend" style="margin-top:8px">${["settling", "settled", "restless", "possibly_awake", "out_of_bed"].map(k => `<span><i style="background:${SEG[k].c}"></i>${SEG[k].l}</span>`).join("")}<span><i style="background:#E0533D;border-radius:50%"></i>Heavier movement</span></div>
    <h3 style="margin:18px 0 8px">What we noticed <span class="pill computed">Computed</span></h3>
    <ul class="ins-list">${N.insights.map(i => `<li class="ins ${i.tone}" tabindex="${i.start_min != null ? 0 : -1}" ${i.start_min != null ? `data-ins data-s="${i.start_min}" data-e="${i.end_min}"` : ""}><span class="ins-ic" aria-hidden="true">${INS_ICON[i.kind] || "•"}</span><span>${esc(i.text)}</span></li>`).join("")}</ul>
    <p class="small muted" style="margin-top:6px">${N.insights.some(i => i.start_min != null) ? "Hover or tap an insight to see it on the graph. " : ""}${notice ? "Restless stretches happen to everyone now and then. If disrupted nights keep happening and affect your days, it's worth talking to a doctor." : ""}</p>
    <div class="notice" style="margin-top:14px;border-color:var(--line-strong)"><span aria-hidden="true">🌊</span><p class="small"><b>How to read this.</b> ${N.caveats.map(esc).join(" ")}</p></div>`;
}
function legacyBlock(r) {
  return `<div class="stats">
      <div class="stat"><b>${hrs(r.recording_duration_seconds)}</b><span>recording length</span></div>
      <div class="stat"><b>${fv(r, "data_completeness")}%</b><span>signal completeness · ${esc(r.data_quality_status)}</span></div>
      <div class="stat"><b>${fv(r, "movement_episode_count")}</b><span>movement episodes · ${fv(r, "movement_episodes_per_hour")}/h</span></div>
      <div class="stat"><b>${Math.round(fv(r, "longest_stable_period"))} min</b><span>longest stable stretch</span></div>
    </div>
    <h3 style="margin:18px 0 8px">Overnight timeline</h3>
    <div class="timeline-wrap">${timelineSVG(r)}</div>
    <p class="small muted" style="margin-top:6px">This file was processed before sleep insights existed. Re-run the pipeline to see them.</p>
    <h3 style="margin:18px 0 8px">What we observed <span class="pill computed">Computed</span></h3>
    <div class="stack">${r.observations.map(o => `<div class="obs"><span aria-hidden="true">🔎</span><p>${esc(o)}</p></div>`).join("")}</div>
    <div class="notice" style="margin-top:14px;border-color:var(--line-strong)"><span aria-hidden="true">🌊</span><p><b>Keep in mind.</b> ${r.limitations.map(esc).join(" ")}</p></div>`;
}
let nightGeom = null;
function nightSVG(r, compact = false) {
  const N = r.night, sm = N.movement_smoothed, n = sm.length, clk = clockFn(N);
  const W = 400, L = compact ? 8 : 36, R = 8, plotW = W - L - R, x = m => L + (m / n) * plotW;
  const top = compact ? 26 : 30, stripH = compact ? 12 : 16, cTop = top + stripH + (compact ? 8 : 12), cH = compact ? 64 : 110, cBot = cTop + cH;
  const sfx = compact ? "c" : "";
  const vmax = Math.max(0.3, Math.ceil(Math.max(...sm) * 10) / 10), y = v => cBot - (v / vmax) * cH;
  if (!compact) nightGeom = { x, top, bot: cBot };
  let s = `<svg viewBox="0 0 ${W} ${cBot + 26}" role="img" aria-label="Graph of the night: time in bed, settled periods, possibly-awake periods and movement intensity over time">
    <defs><pattern id="nhatch${sfx}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#EEF3F4"/><rect width="3" height="6" fill="#B9C9CE"/></pattern>
    <linearGradient id="mvfill${sfx}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#FF9F8A" stop-opacity=".75"/><stop offset="1" stop-color="#FF9F8A" stop-opacity=".12"/></linearGradient></defs>
    <rect x="${L}" y="${cTop}" width="${plotW}" height="${cH}" fill="#F4FCFD" rx="6"/>`;
  // shaded possibly-awake / out-of-bed bands across the chart
  N.segments.filter(g => g.kind === "possibly_awake" || g.kind === "out_of_bed").forEach(g => {
    s += `<rect x="${x(g.start_min)}" y="${top - 4}" width="${Math.max(2, x(g.end_min) - x(g.start_min))}" height="${cBot - top + 4}" fill="${g.kind === "out_of_bed" ? "#D9C7FF" : "#FF9F8A"}" opacity=".22" rx="4"/>`;
  });
  if (!compact) s += `<rect id="ins-hl" x="0" y="${top - 6}" width="0" height="${cBot - top + 10}" fill="none" stroke="#1C7895" stroke-width="2.5" stroke-dasharray="5 3" rx="5" opacity="0"/>`;
  // phase strip
  N.segments.forEach(g => { s += `<rect x="${x(g.start_min)}" y="${top}" width="${Math.max(1, x(g.end_min) - x(g.start_min)) + .4}" height="${stripH}" fill="${SEG[g.kind].c.replace("nhatch", "nhatch" + sfx)}"><title>${esc(SEG[g.kind].l)}: ${clk(g.start_min)}–${clk(g.end_min)}</title></rect>`; });
  if (!compact) s += `<text x="${L - 5}" y="${top + 12}" font-size="9" text-anchor="end" fill="#557682">phase</text>`;
  // grid + y labels
  [0, vmax / 2, vmax].forEach((v, i) => { s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#DCEFF2"/>`; });
  if (!compact) s += `<text x="${L - 5}" y="${cTop + 10}" font-size="9" text-anchor="end" fill="#557682">more</text><text x="${L - 5}" y="${cBot - 2}" font-size="9" text-anchor="end" fill="#557682">calm</text>`;
  // movement area
  let d = `M${x(0)},${cBot}`; sm.forEach((v, i) => { d += ` L${x(i + .5).toFixed(1)},${y(v).toFixed(1)}`; }); d += ` L${x(n)},${cBot} Z`;
  s += `<path d="${d}" fill="url(#mvfill${sfx})"/>`;
  let ln = ""; sm.forEach((v, i) => { ln += `${i ? "L" : "M"}${x(i + .5).toFixed(1)},${y(v).toFixed(1)} `; });
  s += `<path d="${ln}" fill="none" stroke="#E0533D" stroke-width="1.6" stroke-linejoin="round"/>`;
  // heavy movement markers
  N.heavy_movements.forEach(h => { const cx = x((h.start_min + h.end_min) / 2); s += `<circle cx="${cx}" cy="${cTop - 5}" r="3.5" fill="#E0533D" stroke="#FFFFFF" stroke-width="1.5"><title>Heavier movement around ${clk(h.start_min)}</title></circle>`; });
  // labels for awake / out of bed
  N.segments.filter(g => (g.kind === "possibly_awake" || g.kind === "out_of_bed") && g.end_min - g.start_min >= 8).forEach(g => {
    s += `<text x="${(x(g.start_min) + x(g.end_min)) / 2}" y="${top - 10}" font-size="10" font-weight="700" text-anchor="middle" fill="${g.kind === "out_of_bed" ? "#6B4FB8" : "#B4462F"}">${g.kind === "out_of_bed" ? "Out" : "Awake?"}</text>`;
  });
  // bed start / end
  [[N.bed_start_min, "In bed"], [N.bed_end_min, "Up"]].forEach(([m, lab], i) => {
    s += `<line x1="${x(m)}" x2="${x(m)}" y1="${top}" y2="${cBot}" stroke="#244653" stroke-width="1.2" stroke-dasharray="3 3"/>`;
    s += `<text x="${x(m) + (i ? -4 : 4)}" y="${top - 10}" font-size="10" font-weight="700" text-anchor="${i ? "end" : "start"}" fill="#244653">${lab} ${clk(m)}</text>`;
  });
  // x axis: hourly ticks
  const hourly = []; if (N.start_local) { const off = (60 - clockOffsetMin(N)) % 60; for (let m = off; m <= n; m += 60) hourly.push(m); } else for (let m = 0; m <= n; m += 60) hourly.push(m);
  const stepH = hourly.length > 8 ? 2 : 1;
  hourly.forEach((m, hi) => { if (hi % stepH) { s += `<line x1="${x(m)}" x2="${x(m)}" y1="${cBot}" y2="${cBot + 3}" stroke="#557682"/>`; return; } s += `<line x1="${x(m)}" x2="${x(m)}" y1="${cBot}" y2="${cBot + 4}" stroke="#557682"/><text x="${x(m)}" y="${cBot + 16}" font-size="10" text-anchor="${x(m) < L + 16 ? "start" : x(m) > W - R - 16 ? "end" : "middle"}" fill="#557682">${clk(m, true)}</text>`; });
  return s + `</svg>`;
}
function clockOffsetMin(N) { const d = new Date(new Date(N.start_local).getTime() + N.utc_offset_minutes * 60000); return d.getUTCMinutes(); }
function highlight(a, b, on) {
  const r = $("#ins-hl"); if (!r || !nightGeom) return;
  if (!on) { r.setAttribute("opacity", 0); return; }
  const x1 = nightGeom.x(+a), x2 = nightGeom.x(+b);
  r.setAttribute("x", x1 - 3); r.setAttribute("width", Math.max(6, x2 - x1 + 6)); r.setAttribute("opacity", 1);
}

function timelineSVG(r) {
  const tl = r.timeline, n = tl.movement_fraction.length, W = 1000, top = 14, H = 92, x0 = 40;
  const sx = (W - x0 - 10) / n, maxv = Math.max(.1, Math.ceil(Math.max(...tl.movement_fraction) * 10) / 10);
  const y = v => top + H - (v / maxv) * H;
  let s = `<svg class="legacy" viewBox="0 0 ${W} 170" role="img" aria-label="Overnight timeline of movement-related activity, stable signal, low signal and missing data">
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
  return PERSONAS[diary].entries.map((e, i) => ({ id: diary + i, date: e.date, mood: e.mood, context_tags: e.tags, reflection_text: e.text, bed: e.bed || "", source_type: "simulated_persona" })).reverse();
}
let editingId = null, deletingId = null;
function renderDiary() {
  const list = diaryEntries(), sim = diary !== "me";
  $$("#diary-switch button").forEach(b => b.setAttribute("aria-pressed", b.dataset.diary === diary));
  $("#diary-pill").innerHTML = sim ? `<span class="pill sim">Simulated</span>` : `<span class="pill user">Your entries</span>`;
  const pn = $("#persona-notice"); pn.hidden = !sim;
  if (sim) pn.innerHTML = `<span aria-hidden="true">🫧</span><p><b>${esc(PERSONAS[diary].name)} is a fictional persona.</b> ${esc(PERSONAS[diary].blurb)} These diary entries are invented for the demo. They aren't research-participant data and aren't linked to any recording.</p>`;
  $("#mood-strip").innerHTML = list.slice(0, 14).reverse().map(e => `<div class="strip-day" title="${esc(moodOf(e).label)}"><span class="emo" aria-hidden="true">${moodOf(e).emo}</span><span>${esc(e.mood ? moodOf(e).label : "Note")}</span><span class="muted">${esc(fmtDay(e.date).replace(/^\w+,?\s*/, ""))}</span></div>`).join("") || `<p class="small muted">No check-ins yet.</p>`;
  const box = $("#entries");
  if (!list.length) { box.innerHTML = `<div class="empty"><p>Your morning check-ins will gather here. Each one takes a few seconds and earns a little fish food.</p><button class="btn small" data-nav="home">Check in now</button></div>`; return; }
  box.innerHTML = list.map(e => {
    if (e.id === editingId) return editForm(e);
    const m = moodOf(e);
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
      const nm = $("input[name=emood]:checked", ef)?.value || null, nt = $("textarea", ef).value.trim();
      if (!nm && !nt) { toast("Pick a mood or write a few words."); return; }
      c.mood = nm; c.context_tags = $$("input[type=checkbox]:checked", ef).map(i => i.value);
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

/* ---------- monthly calendar ---------- */
let calMonth = null, calSel = null, calFor = null;
function dayRecords() {
  // date -> { checkin, bed: [notes], sim }
  const out = {};
  const get = d => out[d] || (out[d] = { checkin: null, bed: [] });
  if (diary === "me") {
    S.checkins.forEach(c => get(c.date).checkin = c);
    S.bedNotes.forEach(b => get(b.date).bed.push(b.text));
  } else {
    diaryEntries().forEach(e => { get(e.date).checkin = e; if (e.bed) get(e.date).bed.push(e.bed); });
  }
  return out;
}
function renderPatterns() {
  const box = $("#pattern-card"), sim = diary !== "me", recs = dayRecords();
  if (calFor !== diary || !calMonth) {
    calFor = diary;
    const dates = Object.keys(recs).sort();
    const anchor = sim && dates.length ? new Date(dates.at(-1) + "T12:00:00") : new Date();
    calMonth = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    calSel = sim && dates.length ? dates.at(-1) : dayKey();
  }
  const y = calMonth.getFullYear(), mo = calMonth.getMonth();
  const first = new Date(y, mo, 1), days = new Date(y, mo + 1, 0).getDate(), lead = (first.getDay() + 6) % 7;
  const monthName = first.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const today = dayKey();
  let cells = "";
  for (let i = 0; i < lead; i++) cells += `<span class="cal-pad" aria-hidden="true"></span>`;
  const counts = {}; let tiredCtx = {}, inMonth = 0;
  for (let d = 1; d <= days; d++) {
    const k = `${y}-${pad(mo + 1)}-${pad(d)}`, rec = recs[k], c = rec?.checkin;
    if (c) { inMonth++; counts[c.mood || "note"] = (counts[c.mood || "note"] || 0) + 1; if (c.mood === "tired") c.context_tags.forEach(t => tiredCtx[t] = (tiredCtx[t] || 0) + 1); }
    const label = `${fmtDay(k)}${c ? ", " + moodOf(c).label : ""}${rec?.bed.length ? ", bedtime note" : ""}${c?.context_tags.length ? ", " + c.context_tags.length + " context" : ""}`;
    cells += `<button type="button" class="cal-day ${k === today ? "today" : ""} ${k === calSel ? "sel" : ""} ${rec ? "has" : ""}" data-day="${k}" aria-label="${esc(label)}" aria-pressed="${k === calSel}">
      <span class="cal-n">${d}</span><span class="cal-emo" aria-hidden="true">${c ? moodOf(c).emo : ""}</span>
      <span class="cal-dots" aria-hidden="true">${rec?.bed.length ? `<i class="d-bed"></i>` : ""}${c?.context_tags.length ? `<i class="d-ctx"></i>` : ""}</span></button>`;
  }
  const sel = recs[calSel], sc = sel?.checkin;
  const detail = `<div class="cal-detail">
      <h3>${esc(fmtDay(calSel))}</h3>
      <div class="cal-row"><span class="cal-k">🌙 Before sleep</span><span>${sel?.bed.length ? sel.bed.map(t => `"${esc(t)}"`).join("<br>") : `<span class="muted">No bedtime note</span>`}</span></div>
      <div class="cal-row"><span class="cal-k">☀️ After waking</span><span>${sc ? `${moodOf(sc).emo} <b>${esc(moodOf(sc).label)}</b>${sc.reflection_text ? `<br>"${esc(sc.reflection_text)}"` : ""}` : `<span class="muted">No check-in</span>`}</span></div>
      <div class="cal-row"><span class="cal-k">📌 Context</span><span>${sc?.context_tags.length ? `<span class="chips">${sc.context_tags.map(t => `<span class="chip">${esc(TAG[t].label)}</span>`).join("")}</span>` : `<span class="muted">Nothing noted</span>`}</span></div>
      ${!sim && calSel === today && !sc ? `<button class="btn small soft" data-nav="home">Check in for today</button>` : ""}
    </div>`;
  const tired = counts.tired || 0, top = Object.entries(tiredCtx).sort((a, b) => b[1] - a[1]).slice(0, 2);
  const summary = inMonth ? `<p class="small muted">${esc(first.toLocaleDateString(undefined, { month: "long" }))}: ${[...MOODS.map(m => [m, counts[m.id] || 0]).filter(([, n]) => n).map(([m, n]) => `${m.emo} ${n} ${m.label.toLowerCase()}`), counts.note ? `📝 ${counts.note} note${counts.note > 1 ? "s" : ""}` : ""].filter(Boolean).join(" · ")}</p>
      ${tired >= 3 && top.length ? `<div class="obs"><span aria-hidden="true">💭</span><p class="small">On the ${tired} tired mornings this month, the context noted most often was ${top.map(([t, n]) => `"${esc(TAG[t].label.toLowerCase())}" (${n})`).join(" and ")}. This describes what was written down, not a cause.</p></div>` : ""}` : `<p class="small muted">No entries this month yet.</p>`;
  const recent = S.checkins.filter(c => (Date.now() - new Date(c.date + "T12:00:00")) / 864e5 < 7);
  box.innerHTML = `<div class="card-head"><h2>Your month</h2>${sim ? `<span class="pill sim">Simulated</span>` : `<span class="pill user">Your entries</span>`}</div>
    <div class="cal-nav"><button class="btn ghost small" id="cal-prev" aria-label="Previous month">‹</button><b>${esc(monthName)}</b><button class="btn ghost small" id="cal-next" aria-label="Next month">›</button></div>
    <div class="cal-grid" role="group" aria-label="${esc(monthName)}">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(d => `<span class="cal-h">${d[0]}</span>`).join("")}${cells}</div>
    <div class="legend" style="margin-top:8px"><span><i class="d-bed" style="border-radius:50%"></i>Bedtime note</span><span><i class="d-ctx" style="border-radius:50%"></i>Context added</span></div>
    ${detail}
    <div class="stack" style="margin-top:12px">${summary}</div>
    ${!sim && recent.length ? `<div class="row" style="margin-top:12px"><button class="btn small soft" id="weekly-btn">I've reviewed this week</button><span class="small muted">${S.aquarium.reward_history["weekly:" + isoWeek()] ? "Reviewed this week" : "+2 fish food, once a week"}</span></div>` : ""}`;
  $$(".cal-day", box).forEach(b => b.onclick = () => { calSel = b.dataset.day; renderPatterns(); $(`.cal-day[data-day="${calSel}"]`)?.focus(); });
  $("#cal-prev").onclick = () => { calMonth = new Date(y, mo - 1, 1); renderPatterns(); };
  $("#cal-next").onclick = () => { calMonth = new Date(y, mo + 1, 1); renderPatterns(); };
  $("#weekly-btn") && ($("#weekly-btn").onclick = () => { toast(award("weekly:" + isoWeek(), "weekly") ? "+2 fish food for reflecting on your week" : "You've already reviewed this week. Thanks for coming back."); renderPatterns(); });
}
function renderJournal(viewing) { renderResearchPanel(viewing); renderDiary(); renderPatterns(); }

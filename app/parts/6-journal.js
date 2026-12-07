/* =====================================================================
   Sleep data from a watch (Apple Watch / Galaxy Watch), nightly report,
   across-nights dashboard, diary and patterns
   ===================================================================== */
let bundled = null;          // sample data built into the page, or sleep_data.json next to it
let selectedNight = null;
function sleepData() { return S.sleep || persona()?.sleep || bundled; }
function nights() { return sleepData()?.nights || []; }
const isSampleData = () => !S.sleep && !persona() && !!bundled?.synthetic;
const isPersonaData = () => !S.sleep && !!persona();
const PLATFORM = { apple_health: "Apple Watch", samsung_health: "Galaxy Watch", synthetic: "Sample data" };
const watchName = n => n.provenance?.source_type === "synthetic_sample" ? "sample watch data"
  : n.provenance?.source_type === "simulated_persona" ? `${persona()?.name || "the persona"}'s ${PLATFORM[n.source?.platform] || "watch"} (simulated)`
  : `your ${PLATFORM[n.source?.platform] || "watch"}`;
const nightLabel = n => new Date(n.night_of + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
const mins = m => m == null ? "–" : m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${pad(m % 60)}m`;

function validateSleep(d) {
  if (!d || typeof d !== "object" || d.kind !== "sleepwell_nights" || !Array.isArray(d.nights))
    throw new Error("This doesn't look like a SleepWell sleep file. Make one from your watch export with scripts/wearable_pipeline.py.");
  if (!d.nights.length) throw new Error("The file has no nights in it.");
  d.nights.forEach((n, i) => {
    if (!Array.isArray(n.segments) || !n.metrics || typeof n.window_minutes !== "number" || !n.start_utc)
      throw new Error(`Night ${i + 1} is missing its timeline.`);
    if (!["wearable_export", "synthetic_sample"].includes(n.provenance?.source_type))
      throw new Error(`Night ${i + 1} isn't marked as watch or sample data.`);
  });
  return d;
}
function sourcePill() {
  if (!nights().length) return `<span class="pill watch">Your watch</span>`;
  if (isPersonaData()) return `<span class="pill sim">Simulated · ${esc(PLATFORM[nights().at(-1).source?.platform] || "watch")}</span>`;
  if (isSampleData() || sleepData()?.synthetic) return `<span class="pill sim">Sample data</span>`;
  const p = nights().at(-1).source?.platform;
  return `<span class="pill watch">${esc(PLATFORM[p] || "Your watch")}</span>`;
}
function clockFn(n) {
  const base = Date.parse(n.start_utc) + n.utc_offset_minutes * 60000;
  return (m, hourOnly) => { const d = new Date(base + m * 60000), h = d.getUTCHours(), mm = d.getUTCMinutes();
    return hourOnly ? `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}` : `${h % 12 || 12}:${pad(mm)} ${h < 12 ? "AM" : "PM"}`; };
}
const SEG = {
  in_bed: { c: "#FFE9A3", l: "In bed, awake" }, asleep: { c: "#8DE4F5", l: "Asleep" },
  awake: { c: "#FF9F8A", l: "Awake" }, no_data: { c: "url(#nhatch)", l: "No data" },
};
/* Sleep stage colours: SleepWell's ocean palette, from surface (awake) to the deep. */
const STAGE = {
  awake: { c: "#FF9F8A", row: 0 }, rem: { c: "#8DE4F5", row: 1 }, light: { c: "#42C6E8", row: 2 },
  deep: { c: "#3E63C4", row: 3 }, unspecified: { c: "#BFD6DD", row: 2 },
};
const hasStages = n => !!(n.stages && n.stages.available && Array.isArray(n.stages.segments));
const INS_ICON = { sleep_window: "🌙", asleep: "🫧", fell_asleep: "🛏️", wake: "👀", no_long_wake: "🌊", brief_wakes: "〰️", no_data: "❔", other_sleep: "☀️" };

function emptyState(where) {
  return `<p class="small">${where === "home" ? "No sleep data yet." : "<b>No sleep data loaded yet.</b>"} SleepWell shows nights from your own Apple Watch or Galaxy Watch, and never invents overnight numbers.</p>`;
}

/* ---------- home: last night ---------- */
function renderHomeReport() {
  const box = $("#home-report"), all = nights();
  $("#home-sleep-pill") && ($("#home-sleep-pill").innerHTML = sourcePill());
  if (!all.length) {
    box.innerHTML = emptyState("home") + `<button class="btn small soft" data-nav="journal" style="margin-top:10px">How to add yours</button>`;
    return;
  }
  const n = all.at(-1), m = n.metrics, clk = clockFn(n);
  box.innerHTML = `
    <div class="timeline-wrap">${glimpseSVG(n, clk)}</div>
    <div class="legend home-legend" aria-label="Colour key">${(n.has_in_bed ? ["in_bed", "asleep", "awake"] : ["asleep", "awake"]).map(k => `<span><i style="background:${SEG[k].c}"></i>${SEG[k].l}</span>`).join("")}${m.no_data_min ? `<span><i style="background:#D5DEE1"></i>No data</span>` : ""}</div>
    <div class="ln-grid">
      <div class="stat"><b>${clk(n.sleep_start_min)}</b><span>fell asleep</span></div>
      <div class="stat"><b>${clk(n.sleep_end_min)}</b><span>woke up</span></div>
      <div class="stat"><b>${mins(m.asleep_min)}</b><span>asleep</span></div>
      <div class="stat"><b>${m.long_wakes ? `${m.long_wakes}×` : "None"}</b><span>wake-ups (5+ min)</span></div>
    </div>
    <div class="stack" style="margin-top:10px;gap:8px">
      ${n.wakes.length
        ? n.wakes.map(w => `<p class="ln-note notice"><span aria-hidden="true">👀</span><span>You were awake from ${esc(w.at)} to ${esc(w.until)} (${mins(w.end_min - w.start_min)}), then fell back asleep.</span></p>`).join("")
        : `<p class="ln-note"><span aria-hidden="true">🌊</span><span>No long wake-ups were recorded in the night.</span></p>`}
    </div>
    <p class="small muted" style="margin-top:8px">${isSampleData() ? "Sample night (synthetic data) until you load your own." : `${esc(nightLabel(n))}, from ${esc(watchName(n))}.`} Not a sleep score.</p>
    <button class="btn small soft" data-nav="journal" style="margin-top:10px">See your nights</button>`;
}

/* ---------- journal: one night ---------- */
/* Loading your own data lives in Settings, to keep the Journal short. */
function loaderBlock() {
  return `<h2>Your sleep data</h2><p class="small muted">${S.sleep ? `Using your file (${S.sleep.nights.length} nights).` : isPersonaData() ? `Showing ${esc(persona().name)}'s simulated ${esc(persona().watch)} nights (demo persona).` : "Until you load your own file, SleepWell shows synthetic sample nights."}</p>
    <details class="more"><summary>How to load your own Apple Watch or Galaxy Watch data</summary>
    <ol class="small" style="margin:0;padding-left:20px;display:grid;gap:6px">
      <li><b>Export from your phone.</b> Apple Watch: iPhone Health app → your profile picture → <i>Export All Health Data</i> (gives <code>export.zip</code>). Galaxy Watch: Samsung Health → Settings → <i>Download personal data</i> (gives a folder of CSV files).</li>
      <li><b>Convert it on your computer.</b> <code>python scripts/wearable_pipeline.py process --apple export.zip -o sleep_data.json</code> (or <code>--samsung &lt;folder&gt;</code>). Nothing is uploaded anywhere.</li>
      <li><b>Load the result here.</b></li>
    </ol>
    <label class="btn file-btn small" style="margin-top:10px"><input type="file" id="sleep-file" accept=".json,application/json">Load sleep_data.json</label>
    </details>
    <p class="small" id="sleep-err" role="alert"></p>`;
}
function renderDataSettings() {
  const box = $("#data-card"); if (!box) return;
  box.innerHTML = loaderBlock(); $("#sleep-file").onchange = onSleepFile;
  const n = nights().at(-1), mb = $("#method-box");
  if (mb) mb.innerHTML = n ? methodBlock(n) : `<p class="small muted">No sleep data loaded.</p>`;
}
function renderSleepPanel(viewing) {
  const box = $("#sleep-panel"), all = nights();
  $("#journal-sleep-pill") && ($("#journal-sleep-pill").innerHTML = sourcePill());
  if (!all.length) {
    box.innerHTML = `<div class="card"><div class="empty">${emptyState("journal")}<button class="btn small soft" data-nav="preferences" style="margin-top:10px">Add your sleep data</button></div></div>`;
    return;
  }
  if (!selectedNight || !all.find(n => n.id === selectedNight)) selectedNight = all.at(-1).id;
  const idx = all.findIndex(n => n.id === selectedNight), n = all[idx], m = n.metrics, clk = clockFn(n);
  if (viewing) award(`report:${n.id}:${dayKey()}`, "report");
  const picker = all.length > 1 ? `<div class="row" style="justify-content:space-between">
      <div class="night-pick">
        <button type="button" class="night-btn" id="night-btn" aria-haspopup="dialog" aria-expanded="false" aria-controls="night-cal">
          <span aria-hidden="true">📅</span> ${esc(nightLabel(n))} <span class="chev" aria-hidden="true">▾</span></button>
        <div class="night-cal card" id="night-cal" role="dialog" aria-label="Choose a night" hidden></div>
      </div>
      <span class="small muted">${S.sleep ? "Loaded from your file" : isPersonaData() ? `${esc(persona().name)} · simulated` : isSampleData() ? "Sample data" : "Bundled with the app"} · ${all.length} nights</span></div>` : "";
  const quality = { complete: ["✓ Complete", "q-good"], partial: ["Partial", "q-part"], short: ["Short", "q-poor"] }[n.data_quality] || ["–", "q-part"];
  const head = headline(n, clk), rep = reportedFor(n, idx);
  box.innerHTML = picker + `
    <div class="card split2">
      <div><p class="lbl">Asleep</p><p class="big">${mins(m.asleep_min)}</p></div>
      <div style="text-align:right"><p class="lbl">Watch data</p><span class="qpill ${quality[1]}">${quality[0]}</span></div>
    </div>
    <div class="card glimpse">
      ${hasStages(n) ? stageBlock(n, clk) : `<h3>A glimpse of your night</h3>
      ${glimpseSVG(n, clk)}
      <div class="legend" style="margin-top:6px">${(n.has_in_bed ? ["in_bed", "asleep", "awake"] : ["asleep", "awake"]).map(k => `<span><i style="background:${SEG[k].c}"></i>${SEG[k].l}</span>`).join("")}${m.no_data_min ? `<span><i style="background:#D5DEE1"></i>No data</span>` : ""}</div>`}
      <div class="ln-grid" style="margin-top:12px">
        <div class="stat"><b>${n.has_in_bed ? mins(m.time_in_bed_min) : mins(m.sleep_window_min)}</b><span>${n.has_in_bed ? "in bed" : "from falling asleep to waking"}</span></div>
        <div class="stat"><b>${n.has_in_bed ? mins(m.fell_asleep_min) : mins(m.awake_during_sleep_min)}</b><span>${n.has_in_bed ? "to fall asleep" : "awake during the night"}</span></div>
      </div>
    </div>
    <div class="card headline ${head.tone}"><p>${esc(head.text)}</p>${head.sub ? `<p class="small" style="margin-top:8px;font-weight:600">${esc(head.sub)}</p>` : ""}</div>
    <div class="pair">
      <div class="card"><span class="ptag sensor">From the watch</span><p class="small">${esc(head.short)}</p></div>
      <div class="card"><span class="ptag you">You reported</span>${rep.html}</div>
    </div>
    ${isSampleData() ? `<p class="small muted">Sample night: synthetic data generated for the demo.</p>` : isPersonaData() ? `<p class="small muted">Simulated night and check-in for the fictional persona ${esc(persona().name)}.</p>` : ""}
    <details class="card flat more"><summary>See the full night and every observation</summary>${insightsBlock(n, clk)}</details>`;
  $("#night-btn") && wireNightPicker(all, n);
  $$("[data-ins]", box).forEach(el => {
    const on = () => highlight(el.dataset.s, el.dataset.e, true), off = () => highlight(0, 0, false);
    el.addEventListener("mouseenter", on); el.addEventListener("mouseleave", off);
    el.addEventListener("focus", on); el.addEventListener("blur", off);
    const go = () => { $$(".ins.picked", box).forEach(x => x.classList.remove("picked")); el.classList.add("picked"); spotlight(el.dataset.s, el.dataset.e); };
    el.addEventListener("click", e => { if (!e.target.closest("a")) go(); });
    el.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
  });
}

/* Night picker: a small month calendar. Only nights the watch recorded can be picked. */
let nightCalMonth = null;
function wireNightPicker(all, cur) {
  const btn = $("#night-btn"), pop = $("#night-cal");
  const byDay = Object.fromEntries(all.map(x => [x.night_of, x]));
  const months = [...new Set(all.map(x => x.night_of.slice(0, 7)))].sort();
  const draw = () => {
    const ym = nightCalMonth, [y, mo] = ym.split("-").map(Number), i = months.indexOf(ym);
    const first = new Date(y, mo - 1, 1), days = new Date(y, mo, 0).getDate(), lead = (first.getDay() + 6) % 7;
    let cells = "";
    for (let k = 0; k < lead; k++) cells += `<span aria-hidden="true"></span>`;
    for (let d = 1; d <= days; d++) {
      const key = `${ym}-${pad(d)}`, x = byDay[key], sel = x && x.id === cur.id;
      cells += x
        ? `<button type="button" class="nc-day has ${sel ? "sel" : ""}" data-id="${esc(x.id)}" aria-pressed="${sel}" aria-label="Night of ${esc(nightLabel(x))}, ${mins(x.metrics.asleep_min)} asleep">${d}<i aria-hidden="true"></i></button>`
        : `<span class="nc-day" aria-hidden="true">${d}</span>`;
    }
    pop.innerHTML = `<div class="cal-nav"><button type="button" class="btn ghost small" data-m="-1" aria-label="Previous month" ${i <= 0 ? "disabled" : ""}>‹</button>
        <b>${first.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</b>
        <button type="button" class="btn ghost small" data-m="1" aria-label="Next month" ${i >= months.length - 1 ? "disabled" : ""}>›</button></div>
      <div class="nc-grid">${["M", "T", "W", "T", "F", "S", "S"].map(h => `<span class="cal-h">${h}</span>`).join("")}${cells}</div>
      <p class="small muted" style="margin-top:8px">Dates are the evening each night started. Dotted days have watch data.</p>`;
    $$("[data-m]", pop).forEach(b => b.onclick = e => { e.stopPropagation(); nightCalMonth = months[i + +b.dataset.m]; draw(); });
    $$(".nc-day.has", pop).forEach(b => b.onclick = () => { close(); selectedNight = b.dataset.id; renderSleepPanel(true); });
  };
  const outside = e => { if (!pop.contains(e.target) && e.target !== btn && !btn.contains(e.target)) close(); };
  const esc_ = e => { if (e.key === "Escape") { close(); btn.focus(); } };
  function close() { pop.hidden = true; btn.setAttribute("aria-expanded", "false"); document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", esc_); }
  btn.onclick = () => {
    if (!pop.hidden) return close();
    nightCalMonth = cur.night_of.slice(0, 7); draw();
    pop.hidden = false; btn.setAttribute("aria-expanded", "true");
    document.addEventListener("pointerdown", outside); document.addEventListener("keydown", esc_);
    ($(".nc-day.sel", pop) || $(".nc-day.has", pop))?.focus();
  };
}

/* The one sentence that sums the night up. Descriptive only, never a verdict. */
function headline(n, clk) {
  const m = n.metrics, w = n.wakes;
  if (w.length) {
    const g = [...w].sort((a, b) => (b.end_min - b.start_min) - (a.end_min - a.start_min))[0], len = g.end_min - g.start_min;
    const text = w.length === 1
      ? `Your watch recorded you awake from ${g.at} to ${g.until} (${mins(len)}), and then asleep again.`
      : `Your watch recorded ${w.length} awake periods of 5+ minutes. The longest was from ${g.at} to ${g.until} (${mins(len)}).`;
    return { tone: "warn", text, sub: "Brief awakenings are a normal part of sleep (Bonnet & Arand, 2007). If long wake-ups keep happening and affect your days, it's worth talking to a doctor.",
             short: `Awake ${g.at}–${g.until}${w.length > 1 ? `, ${w.length} periods in all` : ""}` };
  }
  if (n.data_quality !== "complete")
    return { tone: "", text: "The watch only recorded part of this night, so there's less to go on than usual.", short: "Partly recorded" };
  return { tone: "", text: `Your watch recorded you asleep from ${clk(n.sleep_start_min)} to ${clk(n.sleep_end_min)}, with no awake periods of 5+ minutes.`, short: `Asleep ${clk(n.sleep_start_min)}–${clk(n.sleep_end_min)}` };
}

/* What the person reported the morning after this night. */
function reportedFor(n, idx) {
  const e = S.checkins.find(c => c.date === n.wake_date);
  if (!e) return { html: `<p class="small muted">No check-in for ${esc(fmtDay(n.wake_date))}.</p>${n.wake_date === dayKey() ? `<button class="btn small soft" data-nav="home" style="margin-top:6px">Check in</button>` : ""}` };
  const mo = moodOf(e);
  return { html: `<p class="small">${mo.emo} ${esc(mo.label)}${e.context_tags.length ? " · " + e.context_tags.slice(0, 2).map(t => esc(TAG[t].label)).join(" · ") : ""}</p>` };
}

/* Rounded bar of the night with wake-ups marked. */
function glimpseSVG(n, clk) {
  const W = 360, x0 = 8, x1 = W - 8, y = 22, h = 22, N = n.window_minutes, x = m => x0 + (m / N) * (x1 - x0);
  const col = { in_bed: "#FFE9A3", asleep: "#8DE4F5", awake: "#FF9F8A", no_data: "#D5DEE1" };
  let s = `<svg viewBox="0 0 ${W} 74" role="img" aria-label="Bar showing the night from ${clk(n.bed_start_min)} to ${clk(n.bed_end_min)}, with time asleep and awake">
    <defs><clipPath id="gclip-${esc(n.id).replace(/\W/g, "")}"><rect x="${x(n.bed_start_min)}" y="${y}" width="${x(n.bed_end_min) - x(n.bed_start_min)}" height="${h}" rx="${h / 2}"/></clipPath></defs>
    <rect x="${x0}" y="${y}" width="${x1 - x0}" height="${h}" rx="${h / 2}" fill="#EEF6F7"/>
    <g clip-path="url(#gclip-${esc(n.id).replace(/\W/g, "")})">`;
  n.segments.forEach(g => { if (col[g.kind]) s += `<rect x="${x(g.start_min)}" y="${y}" width="${x(g.end_min) - x(g.start_min) + .5}" height="${h}" fill="${col[g.kind]}"/>`; });
  s += `</g>`;
  const placed = [];
  [...n.wakes].sort((a, b) => (b.end_min - b.start_min) - (a.end_min - a.start_min)).forEach(w => {
    const cx = Math.min(W - 44, Math.max(44, (x(w.start_min) + x(w.end_min)) / 2));
    if (placed.some(px => Math.abs(px - cx) < 84)) return;
    placed.push(cx);
    s += `<text x="${cx}" y="${y - 7}" font-size="10" font-weight="800" text-anchor="middle" fill="#B4462F">Awake ${esc(w.at)}</text>`;
  });
  s += `<text x="${x(n.bed_start_min)}" y="${y + h + 18}" font-size="11.5" font-weight="800" fill="#244653">${clk(n.bed_start_min)}</text>
        <text x="${x(n.bed_end_min)}" y="${y + h + 18}" font-size="11.5" font-weight="800" text-anchor="end" fill="#244653">${clk(n.bed_end_min)}</text>`;
  return s + spotLayer() + `</svg>`;
}

/* Sleep stages, drawn like the Apple Health / Samsung Health stage charts:
   one row per stage, rounded bars, soft lines joining each change. Stages are the
   watch's own labels, passed through untouched. */
function stageBlock(n, clk) {
  const st = n.stages, nm = st.names, mn = st.minutes, src = n.source?.name || "your watch";
  const keys = ["awake", "rem", "light", "deep"];
  return `<div class="row" style="justify-content:space-between;align-items:baseline">
      <h3>Sleep stages</h3><span class="small muted">${clk(n.sleep_start_min)} – ${clk(n.sleep_end_min)}</span></div>
    ${stageSVG(n, clk)}
    <div class="stage-tot">${keys.map(k => `<div><span><i style="background:${STAGE[k].c}"></i>${esc(nm[k])}</span><b>${mins(mn[k] || 0)}</b></div>`).join("")}</div>
    ${mn.unspecified || mn.no_data ? `<p class="small muted" style="margin-top:6px">${mn.unspecified ? `${mins(mn.unspecified)} asleep without a stage label. ` : ""}${mn.no_data ? `${mins(mn.no_data)} with no data.` : ""}</p>` : ""}
    <p class="small muted" style="margin-top:8px">Stages as labelled by ${esc(src)}.</p>`;
}
function stageSVG(n, clk) {
  const st = n.stages, nm = st.names, id = esc(n.id).replace(/\W/g, "");
  const W = 360, L = 50, R = 6, top = 6, rowH = 32, barH = 18, a = n.sleep_start_min, b = n.sleep_end_min;
  const x = m => L + ((m - a) / Math.max(1, b - a)) * (W - L - R), bot = top + 4 * rowH;
  const cy = r => top + r * rowH + rowH / 2;
  const segs = st.segments.filter(g => STAGE[g.stage]);
  let s = `<svg viewBox="0 0 ${W} ${bot + 22}" role="img" aria-label="Sleep stages from ${clk(a)} to ${clk(b)}: ${["awake", "rem", "light", "deep"].map(k => `${nm[k]} ${mins(st.minutes[k] || 0)}`).join(", ")}"><defs>`;
  const joins = [];
  segs.forEach((g, i) => {
    const p = segs[i - 1];
    if (!p || p.end_min !== g.start_min || STAGE[p.stage].row === STAGE[g.stage].row) return;
    const y1 = cy(STAGE[p.stage].row), y2 = cy(STAGE[g.stage].row);
    s += `<linearGradient id="sj${id}${i}" gradientUnits="userSpaceOnUse" x1="0" y1="${y1}" x2="0" y2="${y2}"><stop offset="0" stop-color="${STAGE[p.stage].c}"/><stop offset="1" stop-color="${STAGE[g.stage].c}"/></linearGradient>`;
    joins.push(`<line x1="${x(g.start_min)}" x2="${x(g.start_min)}" y1="${y1}" y2="${y2}" stroke="url(#sj${id}${i})" stroke-width="1.6" opacity=".8"/>`);
  });
  s += `</defs>`;
  ["awake", "rem", "light", "deep"].forEach((k, r) => {
    s += `<text x="0" y="${cy(r) + 4}" font-size="11" font-weight="800" fill="#557682">${esc(nm[k])}</text>`;
    if (r) s += `<line x1="${L}" x2="${W - R}" y1="${top + r * rowH}" y2="${top + r * rowH}" stroke="#DCEFF2" stroke-dasharray="3 4"/>`;
  });
  s += joins.join("");
  segs.forEach(g => {
    const k = STAGE[g.stage], x1 = x(g.start_min), w = Math.max(2.5, x(g.end_min) - x1);
    s += `<rect x="${x1}" y="${cy(k.row) - barH / 2}" width="${w}" height="${barH}" rx="${Math.min(5, w / 2)}" fill="${k.c}"><title>${esc(nm[g.stage] || g.stage)}: ${clk(g.start_min)}–${clk(g.end_min)}</title></rect>`;
  });
  // hour ticks along the bottom, with the first and last time pinned to the ends
  s += `<line x1="${L}" x2="${W - R}" y1="${bot}" y2="${bot}" stroke="#DCEFF2"/>`;
  const off = new Date(Date.parse(n.start_utc) + n.utc_offset_minutes * 60000).getUTCMinutes();
  const ticks = []; for (let m = a + ((60 - (off + a) % 60) % 60); m <= b; m += 60) ticks.push(m);
  const step = ticks.length > 6 ? 2 : 1;
  ticks.forEach((m, i) => {
    s += `<line x1="${x(m)}" x2="${x(m)}" y1="${bot}" y2="${bot + 4}" stroke="#557682"/>`;
    if (!(i % step) && x(m) - L > 48 && W - R - x(m) > 52) s += `<text x="${x(m)}" y="${bot + 16}" font-size="10" text-anchor="middle" fill="#557682">${clk(m, true)}</text>`;
  });
  s += `<text x="${L}" y="${bot + 16}" font-size="10" font-weight="800" fill="#244653">${clk(a)}</text>
        <text x="${W - R}" y="${bot + 16}" font-size="10" font-weight="800" text-anchor="end" fill="#244653">${clk(b)}</text>`;
  return s + spotLayer() + `</svg>`;
}

/* Detailed timeline: a strip per state, so asleep and awake read at a glance. */
let nightGeom = null;
function nightSVG(n, clk) {
  const W = 400, L = 70, R = 8, N = n.window_minutes, x = m => L + (m / N) * (W - L - R);
  const rows = (n.has_in_bed ? ["in_bed"] : []).concat(["asleep", "awake"], n.metrics.no_data_min ? ["no_data"] : []);
  const top = 26, rowH = 20, gap = 6, bot = top + rows.length * (rowH + gap) - gap;
  nightGeom = { x, top, bot };
  let s = `<svg viewBox="0 0 ${W} ${bot + 26}" ${spotAttrs(0, N, L, W - R, top - 4, bot + 4)} role="img" aria-label="Timeline of the night showing when you were in bed, asleep and awake">
    <defs><pattern id="nhatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#EEF3F4"/><rect width="3" height="6" fill="#B9C9CE"/></pattern></defs>`;
  rows.forEach((k, i) => {
    const ry = top + i * (rowH + gap);
    s += `<text x="${L - 6}" y="${ry + 14}" font-size="10" text-anchor="end" fill="#557682">${k === "in_bed" ? "In bed" : k === "no_data" ? "No data" : SEG[k].l}</text>
      <rect x="${L}" y="${ry}" width="${W - L - R}" height="${rowH}" fill="#F4FCFD" rx="5"/>`;
    n.segments.filter(g => g.kind === k).forEach(g => {
      s += `<rect x="${x(g.start_min)}" y="${ry}" width="${Math.max(1.5, x(g.end_min) - x(g.start_min))}" height="${rowH}" rx="3" fill="${SEG[k].c}"><title>${esc(SEG[k].l)}: ${clk(g.start_min)}–${clk(g.end_min)}</title></rect>`;
    });
  });
  s += `<rect id="ins-hl" x="0" y="${top - 6}" width="0" height="${bot - top + 12}" fill="none" stroke="#1C7895" stroke-width="2.5" stroke-dasharray="5 3" rx="5" opacity="0"/>`;
  [[n.sleep_start_min, "Asleep"], [n.sleep_end_min, "Woke"]].forEach(([m, lab], i) => {
    s += `<line x1="${x(m)}" x2="${x(m)}" y1="${top - 4}" y2="${bot}" stroke="#244653" stroke-width="1.2" stroke-dasharray="3 3"/>
      <text x="${x(m) + (i ? -4 : 4)}" y="${top - 10}" font-size="10" font-weight="700" text-anchor="${i ? "end" : "start"}" fill="#244653">${lab} ${clk(m)}</text>`;
  });
  s += spotLayer();
  const first = (60 - new Date(Date.parse(n.start_utc) + n.utc_offset_minutes * 60000).getUTCMinutes()) % 60;
  const ticks = []; for (let m = first; m <= N; m += 60) ticks.push(m);
  const step = ticks.length > 8 ? 2 : 1;
  ticks.forEach((m, i) => {
    s += `<line x1="${x(m)}" x2="${x(m)}" y1="${bot}" y2="${bot + (i % step ? 3 : 4)}" stroke="#557682"/>`;
    if (!(i % step)) s += `<text x="${x(m)}" y="${bot + 16}" font-size="10" text-anchor="middle" fill="#557682">${clk(m, true)}</text>`;
  });
  return s + `</svg>`;
}
/* Spotlight on the "Your night" timeline: tapping a "What we noticed" item scrolls up
   to it and lights up that stretch of the night, dimming the rest. */
const spotAttrs = (a, b, x0, x1, y0, y1) => `data-spot="${a},${b},${x0},${x1},${y0},${y1}"`;
const spotLayer = () => `<g class="spot" aria-hidden="true"><rect class="spot-dim l"/><rect class="spot-dim r"/><rect class="spot-box" rx="6"/></g>`;
let spotTimer = 0;
function spotlight(s, e) {
  const svg = $("#sleep-panel .timeline-wrap svg[data-spot]"); if (!svg) return;
  const [a, b, x0, x1, y0, y1] = svg.dataset.spot.split(",").map(Number);
  const x = m => x0 + (Math.max(a, Math.min(b, m)) - a) / Math.max(1, b - a) * (x1 - x0);
  let p = x(+s), q = x(+e); if (q - p < 8) { const c = (p + q) / 2; p = Math.max(x0, c - 4); q = Math.min(x1, c + 4); }
  const set = (el, o) => Object.entries(o).forEach(([k, v]) => el.setAttribute(k, v)), g = $(".spot", svg);
  set($(".spot-dim.l", g), { x: x0 - 2, y: y0, width: Math.max(0, p - x0 + 2), height: y1 - y0 });
  set($(".spot-dim.r", g), { x: q, y: y0, width: Math.max(0, x1 - q + 2), height: y1 - y0 });
  set($(".spot-box", g), { x: p - 2, y: y0 - 2, width: q - p + 4, height: y1 - y0 + 4 });
  const card = svg.closest(".timeline-wrap");
  card.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
  g.classList.remove("on"); void g.getBBox(); g.classList.add("on");
  clearTimeout(spotTimer); spotTimer = setTimeout(() => g.classList.remove("on"), 5000);
}
function highlight(a, b, on) {
  const r = $("#ins-hl"); if (!r || !nightGeom) return;
  if (!on) { r.setAttribute("opacity", 0); return; }
  const x1 = nightGeom.x(+a), x2 = nightGeom.x(+b);
  r.setAttribute("x", x1 - 3); r.setAttribute("width", Math.max(6, x2 - x1 + 6)); r.setAttribute("opacity", 1);
}
function insightsBlock(n, clk) {
  const m = n.metrics;
  return `
    <div class="stats">
      <div class="stat"><b>${mins(m.asleep_min)}</b><span>asleep</span></div>
      <div class="stat"><b>${n.has_in_bed ? mins(m.time_in_bed_min) : "–"}</b><span>in bed${n.has_in_bed ? "" : " (not recorded)"}</span></div>
      <div class="stat"><b>${mins(m.awake_during_sleep_min)}</b><span>awake during the night</span></div>
      <div class="stat"><b>${m.long_wakes}</b><span>wake-ups of 5+ min · ${m.brief_wakes} brief</span></div>
    </div>
    <h3 style="margin:18px 0 4px">Your night</h3>
    <div class="timeline-wrap">${nightSVG(n, clk)}</div>
    <h3 style="margin:18px 0 8px">What we noticed <span class="pill computed">Computed</span></h3>
    <ul class="ins-list">${n.insights.map(i => `<li class="ins ${i.tone}" tabindex="${i.start_min != null ? 0 : -1}" ${i.start_min != null ? `data-ins data-s="${i.start_min}" data-e="${i.end_min}"` : ""}><span class="ins-ic" aria-hidden="true">${INS_ICON[i.kind] || "•"}</span><span>${esc(i.text)}${KB_BY[i.basis] ? ` <a class="small" href="${esc(KB_BY[i.basis].url)}" target="_blank" rel="noopener">Source</a>` : ""}</span></li>`).join("")}</ul>
    <p class="small muted" style="margin-top:6px">Tap an insight to see it on the timeline.${m.long_wakes ? " Brief awakenings are a normal part of sleep. If long wake-ups keep happening and affect your days, it's worth talking to a doctor." : ""}</p>
    <div class="notice" style="margin-top:14px;border-color:var(--line-strong)"><span aria-hidden="true">🌊</span><p class="small"><b>How to read this.</b> ${n.caveats.map(esc).join(" ")}</p></div>`;
}
function methodBlock(n) {
  const d = sleepData(), p = d.parameters || {};
  return `<details class="method"><summary>Where the sleep numbers come from</summary><ul>
    <li>Source: ${esc(n.source?.name || "watch")}${n.source?.devices?.length ? ` (${esc(n.source.devices.join(", "))})` : ""}${n.source?.in_bed_from?.length ? `; time in bed from ${esc(n.source.in_bed_from.join(", "))}` : ""}.</li>
    <li><b>SleepWell never analyses raw sensor signals.</b> Whether you were asleep or awake comes only from your watch's own labels (Apple HealthKit sleep analysis; Samsung Health sleep stages).</li>
    ${(d.rules || []).map(r => `<li>${esc(r.rule)} <span class="muted">${r.official ? "Basis: " : ""}${esc(r.basis)}</span></li>`).join("")}
    ${(d.sources || []).flatMap(s => s.notes).map(x => `<li class="muted">${esc(x)}</li>`).join("")}
    <li class="muted">Converted with scripts/wearable_pipeline.py (schema ${esc(d.schema_version)}) using the open-source parse-apple-health-data and samsung-health-sdk libraries.</li>
  </ul></details>`;
}

/* ---------- journal: across nights ---------- */
function renderTrends() {
  const box = $("#trend-card"); if (!box) return;
  const all = nights(), sum = sleepData()?.summary;
  if (all.length < 2) { box.hidden = true; return; }
  box.hidden = false;
  const recent = all.slice(-14);
  box.innerHTML = `<div class="card-head"><h2>Across nights</h2>${sourcePill()}</div>
    <p class="small muted" style="margin-bottom:8px">this is just a picture of your rhythm across different nights.</p>
    <div class="timeline-wrap">${windowsSVG(recent)}</div>
    <div class="legend" style="margin-top:6px"><span><i style="background:#8DE4F5"></i>Asleep</span><span><i style="background:#FFE9A3"></i>In bed</span><span><i style="background:#E0533D;border-radius:50%"></i>Wake-up (5+ min)</span></div>
    ${sum?.available ? `<h3 style="margin:16px 0 8px">What stands out <span class="pill computed">Computed</span></h3><ul class="ins-list">${sum.insights.map(t => `<li class="ins"><span class="ins-ic" aria-hidden="true">🔎</span><span>${esc(t)}</span></li>`).join("")}</ul>` : `<p class="small muted" style="margin-top:10px">A few more nights are needed before SleepWell describes patterns.</p>`}
    <details class="method" style="margin-top:12px"><summary>See the numbers</summary>${nightsTable(recent)}</details>
    <p class="small muted" style="margin-top:8px">These describe what the watch recorded. They don't explain why a night looked different.</p>`;
}
function windowsSVG(list) {
  const lo = Math.floor((Math.min(...list.map(n => n.since_noon.bed)) - 30) / 60) * 60;
  const hi = Math.ceil((Math.max(...list.map(n => n.since_noon.up)) + 30) / 60) * 60;
  const W = 400, L = 44, R = 6, top = 18, H = 190, colW = (W - L - R) / list.length, bw = Math.min(18, colW * .55);
  const y = v => top + ((v - lo) / (hi - lo)) * H, hourLab = v => { const h = (12 + v / 60) % 24; return `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`; };
  let s = `<svg viewBox="0 0 ${W} ${top + H + 30}" role="img" aria-label="Chart of when you fell asleep and woke up on each of the last ${list.length} nights">`;
  for (let v = lo; v <= hi; v += 60) {
    s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#DCEFF2"/>`;
    if (((v - lo) / 60) % 2 === 0) s += `<text x="${L - 6}" y="${y(v) + 3.5}" font-size="9.5" text-anchor="end" fill="#557682">${hourLab(v)}</text>`;
  }
  list.forEach((n, i) => {
    const cx = L + colW * (i + .5), sn = n.since_noon, clk = clockFn(n);
    if (n.has_in_bed) s += `<rect x="${cx - bw / 2 - 2}" y="${y(sn.bed)}" width="${bw + 4}" height="${Math.max(2, y(sn.up) - y(sn.bed))}" rx="${(bw + 4) / 2}" fill="#FFE9A3"/>`;
    s += `<rect x="${cx - bw / 2}" y="${y(sn.asleep)}" width="${bw}" height="${Math.max(2, y(sn.woke) - y(sn.asleep))}" rx="${bw / 2}" fill="#8DE4F5"><title>${esc(nightLabel(n))}: asleep ${clk(n.sleep_start_min)} to ${clk(n.sleep_end_min)} (${mins(n.metrics.asleep_min)})</title></rect>`;
    n.wakes.forEach(w => { const v = sn.asleep + (w.start_min - n.sleep_start_min); s += `<circle cx="${cx}" cy="${y(v)}" r="3.2" fill="#E0533D" stroke="#FFFFFF" stroke-width="1.2"><title>Awake ${esc(w.at)}–${esc(w.until)}</title></circle>`; });
    const d = new Date(n.night_of + "T12:00:00");
    if (list.length <= 8 || i % 2 === (list.length - 1) % 2)
      s += `<text x="${cx}" y="${top + H + 14}" font-size="9" text-anchor="middle" fill="#557682">${d.toLocaleDateString(undefined, { weekday: "short" }).slice(0, 2)}</text><text x="${cx}" y="${top + H + 25}" font-size="9" text-anchor="middle" fill="#557682">${d.getDate()}</text>`;
  });
  return s + `</svg>`;
}
function nightsTable(list) {
  return `<div class="timeline-wrap"><table class="nights"><thead><tr><th>Night</th><th>Fell asleep</th><th>Woke</th><th>Asleep</th><th>Wake-ups</th></tr></thead><tbody>
    ${list.map(n => `<tr><td>${esc(nightLabel(n))}</td><td>${esc(n.clock.asleep)}</td><td>${esc(n.clock.woke)}</td><td>${mins(n.metrics.asleep_min)}</td><td>${n.metrics.long_wakes}</td></tr>`).join("")}
    </tbody></table></div>`;
}

function onSleepFile(e) {
  const f = e.target.files[0]; if (!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    try { S.sleep = validateSleep(JSON.parse(rd.result)); save(); selectedNight = null; renderJournal(true); renderHomeReport(); renderDataSettings(); toast(`Loaded ${S.sleep.nights.length} nights`); }
    catch (err) { const el = $("#sleep-err"); el.textContent = "Couldn't load that file: " + err.message; el.closest("details")?.setAttribute("open", ""); }
  };
  rd.readAsText(f);
}

/* ---------- diary ---------- */
function diaryEntries() {
  return [...S.checkins].sort((a, b) => a.date < b.date ? 1 : -1);
}
let editingId = null, deletingId = null;
function renderDiary() {
  const list = diaryEntries();
  $("#diary-pill").innerHTML = persona() ? `<span class="pill sim">${esc(persona().name)}'s entries · simulated</span>` : `<span class="pill user">Your entries</span>`;
  $("#mood-strip").innerHTML = list.slice(0, 14).reverse().map(e => `<div class="strip-day" title="${esc(moodOf(e).label)}"><span class="emo" aria-hidden="true">${moodOf(e).emo}</span><span>${esc(e.mood ? moodOf(e).label : "Note")}</span><span class="muted">${esc(fmtDay(e.date).replace(/^\w+,?\s*/, ""))}</span></div>`).join("") || `<p class="small muted">No check-ins yet.</p>`;
  const box = $("#entries");
  if (!list.length) { box.innerHTML = `<div class="empty"><p>Your morning check-ins will gather here. Each one takes a few seconds and earns a little fish food.</p><button class="btn small" data-nav="home">Check in now</button></div>`; return; }
  box.innerHTML = list.map(e => {
    if (e.id === editingId) return editForm(e);
    const m = moodOf(e);
    return `<article class="entry">
      <div class="entry-top"><span class="mood-tag">${m.emo} ${esc(m.label)}</span><span class="row" style="gap:6px"><span class="small muted">${esc(fmtDay(e.date))}</span>${e.source_type === "simulated_persona" ? `<span class="pill sim">Simulated</span>` : `<span class="pill user">Your entry</span>`}</span></div>
      ${e.context_tags.length ? `<div class="chips">${e.context_tags.map(t => `<span class="chip">${esc(TAG[t].label)}</span>`).join("")}</div>` : ""}
      ${e.reflection_text ? `<p class="small">"${esc(e.reflection_text)}"</p>` : ""}
      ${deletingId === e.id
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
let calMonth = null, calSel = null;
function dayRecords() {
  // date -> { checkin, bed: [notes] }
  const out = {};
  const get = d => out[d] || (out[d] = { checkin: null, bed: [] });
  S.checkins.forEach(c => get(c.date).checkin = c);
  S.bedNotes.forEach(b => get(b.date).bed.push(b.text));
  return out;
}
function renderPatterns() {
  const box = $("#pattern-card"), recs = dayRecords();
  if (!calMonth) {
    const now = new Date();
    calMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    calSel = dayKey();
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
      ${calSel === today && !sc ? `<button class="btn small soft" data-nav="home">Check in for today</button>` : ""}
    </div>`;
  const tired = counts.tired || 0, top = Object.entries(tiredCtx).sort((a, b) => b[1] - a[1]).slice(0, 2);
  const summary = inMonth ? `<p class="small muted">${esc(first.toLocaleDateString(undefined, { month: "long" }))}: ${[...MOODS.map(m => [m, counts[m.id] || 0]).filter(([, n]) => n).map(([m, n]) => `${m.emo} ${n} ${m.label.toLowerCase()}`), counts.note ? `📝 ${counts.note} note${counts.note > 1 ? "s" : ""}` : ""].filter(Boolean).join(" · ")}</p>
      ${tired >= 3 && top.length ? `<div class="obs"><span aria-hidden="true">💭</span><p class="small">On the ${tired} tired mornings this month, the context noted most often was ${top.map(([t, n]) => `"${esc(TAG[t].label.toLowerCase())}" (${n})`).join(" and ")}. This describes what was written down, not a cause.</p></div>` : ""}` : `<p class="small muted">No entries this month yet.</p>`;
  const recent = S.checkins.filter(c => (Date.now() - new Date(c.date + "T12:00:00")) / 864e5 < 7);
  box.innerHTML = `<div class="card-head"><h2>Your month</h2>${persona() ? `<span class="pill sim">Simulated</span>` : `<span class="pill user">Your entries</span>`}</div>
    <div class="cal-nav"><button class="btn ghost small" id="cal-prev" aria-label="Previous month">‹</button><b>${esc(monthName)}</b><button class="btn ghost small" id="cal-next" aria-label="Next month">›</button></div>
    <div class="cal-grid" role="group" aria-label="${esc(monthName)}">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(d => `<span class="cal-h">${d[0]}</span>`).join("")}${cells}</div>
    <div class="legend" style="margin-top:8px"><span><i class="d-bed" style="border-radius:50%"></i>Bedtime note</span><span><i class="d-ctx" style="border-radius:50%"></i>Context added</span></div>
    ${detail}
    <div class="stack" style="margin-top:12px">${summary}</div>
    ${recent.length ? (S.aquarium.reward_history["weekly:" + isoWeek()]
      ? `<p class="small muted" style="margin-top:12px">✓ You've looked back on this week. Come back next week for another +2 fish food.</p>`
      : `<div class="weekly-row"><p class="small">Take a moment to look back on your week above, then tap to earn <b>+2 fish food</b>.</p><button class="btn small soft" id="weekly-btn">I've reviewed this week</button></div>`) : ""}`;
  $$(".cal-day", box).forEach(b => b.onclick = () => { calSel = b.dataset.day; renderPatterns(); $(`.cal-day[data-day="${calSel}"]`)?.focus(); });
  $("#cal-prev").onclick = () => { calMonth = new Date(y, mo - 1, 1); renderPatterns(); };
  $("#cal-next").onclick = () => { calMonth = new Date(y, mo + 1, 1); renderPatterns(); };
  $("#weekly-btn") && ($("#weekly-btn").onclick = () => { if (!award("weekly:" + isoWeek(), "weekly")) toast("You've already reviewed this week. Thanks for coming back."); renderPatterns(); });
}
function renderJournal(viewing) { renderSleepPanel(viewing); renderTrends(); renderDiary(); renderPatterns(); }

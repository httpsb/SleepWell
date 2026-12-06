/* =====================================================================
   Aquarium engine: canvas, procedurally drawn original fish and plants
   ===================================================================== */
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const TAU = Math.PI * 2;

/* Each painter draws a creature centred on (0,0) facing +x, roughly `s` wide. */
const PAINT = {
  clown(c, s, ph) {
    const w = Math.sin(ph) * s * .09;
    c.fillStyle = "#FF8A3D";
    c.beginPath(); c.moveTo(-s * .42, 0); c.lineTo(-s * .72, -s * .22 + w); c.quadraticCurveTo(-s * .64, w, -s * .72, s * .22 + w); c.closePath(); c.fill();
    c.beginPath(); c.ellipse(0, -s * .2, s * .2, s * .12, -.2, 0, TAU); c.fill();
    c.save(); c.beginPath(); c.ellipse(0, 0, s * .48, s * .28, 0, 0, TAU); c.fill(); c.clip();
    c.fillStyle = "#FFFFFF"; c.strokeStyle = "#244653"; c.lineWidth = s * .018;
    [[s * .16, .1], [-s * .17, .09]].forEach(([x, wd]) => { c.beginPath(); c.ellipse(x, 0, s * wd, s * .3, 0, 0, TAU); c.fill(); c.stroke(); });
    c.restore();
    PAINT._eye(c, s * .3, -s * .05, s);
  },
  tang(c, s, ph) {
    const w = Math.sin(ph) * s * .08;
    c.fillStyle = "#FFE16A";
    c.beginPath(); c.moveTo(-s * .44, 0); c.lineTo(-s * .74, -s * .2 + w); c.lineTo(-s * .66, w); c.lineTo(-s * .74, s * .2 + w); c.closePath(); c.fill();
    c.fillStyle = "#3BA8E6";
    c.beginPath(); c.ellipse(0, 0, s * .5, s * .32, 0, 0, TAU); c.fill();
    c.strokeStyle = "#1C6E9A"; c.lineWidth = s * .05; c.lineCap = "round";
    c.beginPath(); c.moveTo(s * .25, -s * .14); c.quadraticCurveTo(-s * .05, -s * .2, -s * .2, -s * .02); c.quadraticCurveTo(-s * .3, s * .1, -s * .1, s * .08); c.stroke();
    c.fillStyle = "#8DE4F5"; c.beginPath(); c.ellipse(s * .05, s * .12, s * .12, s * .05, .4 + Math.sin(ph * 1.3) * .2, 0, TAU); c.fill();
    PAINT._eye(c, s * .3, -s * .06, s);
  },
  gold(c, s, ph) {
    const w = Math.sin(ph) * s * .14;
    c.fillStyle = "rgba(255,159,138,.8)";
    for (const k of [-1, 1]) { c.beginPath(); c.moveTo(-s * .25, 0); c.bezierCurveTo(-s * .55, k * s * .1 + w, -s * .7, k * s * .45 + w, -s * .9, k * s * .3 + w * 1.4); c.quadraticCurveTo(-s * .6, k * s * .05, -s * .25, 0); c.fill(); }
    c.fillStyle = "#FFC23F"; c.beginPath(); c.ellipse(0, 0, s * .36, s * .3, 0, 0, TAU); c.fill();
    c.fillStyle = "#FFE16A"; c.beginPath(); c.ellipse(s * .05, s * .06, s * .2, s * .14, 0, 0, TAU); c.fill();
    c.fillStyle = "rgba(255,159,138,.85)"; c.beginPath(); c.ellipse(-s * .02, -s * .28, s * .14, s * .07, -.3 + Math.sin(ph) * .15, 0, TAU); c.fill();
    PAINT._eye(c, s * .2, -s * .07, s);
  },
  betta(c, s, ph) {
    const w = Math.sin(ph * .8) * s * .1;
    const g = c.createLinearGradient(-s, 0, s * .4, 0); g.addColorStop(0, "rgba(217,199,255,.85)"); g.addColorStop(1, "rgba(255,143,191,.9)");
    c.fillStyle = g;
    c.beginPath(); c.moveTo(-s * .2, -s * .1); c.bezierCurveTo(-s * .5, -s * .5 + w, -s * 1.0, -s * .3 + w, -s * .95, w);
    c.bezierCurveTo(-s * 1.0, s * .35 + w, -s * .5, s * .55 + w, -s * .2, s * .1); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(s * .1, -s * .1); c.quadraticCurveTo(-s * .2, -s * .5 + w * .6, -s * .45, -s * .2); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(s * .1, s * .1); c.quadraticCurveTo(-s * .1, s * .5 - w * .6, -s * .4, s * .2); c.closePath(); c.fill();
    c.fillStyle = "#FF7FB3"; c.beginPath(); c.ellipse(0, 0, s * .34, s * .15, 0, 0, TAU); c.fill();
    PAINT._eye(c, s * .2, -s * .03, s * .8);
  },
  seahorse(c, s, ph) {
    c.save(); c.scale(.9, .9);
    c.fillStyle = "#FFD24D"; c.strokeStyle = "#E3A92F"; c.lineWidth = s * .02;
    c.beginPath();
    c.moveTo(s * .05, -s * .45); c.quadraticCurveTo(s * .3, -s * .45, s * .28, -s * .3); c.lineTo(s * .5, -s * .28); c.lineTo(s * .5, -s * .2); c.lineTo(s * .25, -s * .18);
    c.quadraticCurveTo(s * .22, s * .05, s * .05, s * .25); c.quadraticCurveTo(-s * .05, s * .45, s * .12, s * .5); c.quadraticCurveTo(s * .2, s * .62, s * .05, s * .62);
    c.quadraticCurveTo(-s * .2, s * .55, -s * .12, s * .3); c.quadraticCurveTo(-s * .12, s * .05, -s * .1, -s * .15); c.quadraticCurveTo(-s * .12, -s * .4, s * .05, -s * .45); c.fill(); c.stroke();
    c.fillStyle = "#FFB8D2"; c.beginPath(); c.ellipse(-s * .14, 0, s * .06, s * .12 + Math.sin(ph * 2) * s * .03, 0, 0, TAU); c.fill();
    PAINT._eye(c, s * .12, -s * .32, s * .7);
    c.restore();
  },
  jelly(c, s, ph) {
    const p = (Math.sin(ph) + 1) / 2;
    c.strokeStyle = "rgba(217,199,255,.9)"; c.lineWidth = s * .03; c.lineCap = "round";
    for (let i = 0; i < 6; i++) {
      const x0 = -s * .3 + i * s * .12; c.beginPath(); c.moveTo(x0, 0);
      for (let k = 1; k <= 4; k++) c.lineTo(x0 + Math.sin(ph + i + k) * s * .06, k * s * .16 * (1.1 - p * .2));
      c.stroke();
    }
    c.fillStyle = "rgba(217,199,255,.75)";
    c.beginPath(); c.ellipse(0, 0, s * (.42 - p * .06), s * (.32 + p * .05), 0, Math.PI, TAU); c.closePath(); c.fill();
    c.strokeStyle = "rgba(255,184,210,.95)"; c.lineWidth = s * .03;
    for (const x of [-.14, -.04, .06, .16]) { c.beginPath(); c.arc(s * x, -s * .1, s * .04, 0, TAU); c.stroke(); }
    c.fillStyle = "rgba(255,255,255,.6)"; c.beginPath(); c.ellipse(-s * .14, -s * .22, s * .08, s * .04, -.4, 0, TAU); c.fill();
  },
  _eye(c, x, y, s) {
    c.fillStyle = "#FFFFFF"; c.beginPath(); c.arc(x, y, s * .07, 0, TAU); c.fill();
    c.fillStyle = "#244653"; c.beginPath(); c.arc(x + s * .015, y, s * .042, 0, TAU); c.fill();
    c.fillStyle = "#FFFFFF"; c.beginPath(); c.arc(x + s * .03, y - s * .02, s * .013, 0, TAU); c.fill();
  },
};
const UPRIGHT = { seahorse: true, jelly: true, crab: true, octopus: true, squid: true };
/* How each friend moves: "walk" stays on the sand, "low" keeps near the bottom, "burst" darts then glides. */
const GAIT = { crab: "walk", octopus: "low", squid: "burst" };
/* Decorations drawn from an illustration (the rest are drawn in code). */
const DECO_ART = { rocks: "rock", oyster: "oyster", conch: "conch", clam: "clam", fern: "fern", chest: "chest", lily: "lily" };

/* ---------- illustrations ---------- */
const artImg = {};
function artSrc(key) {
  const f = ART[key]?.file; if (!f) return null;
  if (typeof SW_ASSETS !== "undefined" && SW_ASSETS[f]) return SW_ASSETS[f];
  return location.protocol.startsWith("http") ? "assets/" + f.split("/").map(encodeURIComponent).join("/") : null;
}
const artReady = key => { const a = artImg[key]; return a && a.complete && a.naturalWidth > 0; };
function loadArt(onLoad) {
  Object.keys(ART).forEach(k => {
    const src = artSrc(k); if (!src) return;
    const im = new Image(); im.decoding = "async";
    im.onload = () => onLoad?.(k); im.src = src; artImg[k] = im;
  });
}
/* Draw a fish illustration facing right, centred on (0,0), with its tail section wagging. */
function drawArtFish(c, key, s, ph, happy) {
  const a = artImg[key], cfg = ART[key], nw = a.naturalWidth, nh = a.naturalHeight, tf = cfg.tail ?? .25;
  c.save();
  if (cfg.flip) c.scale(-1, 1);
  if (!tf) { c.rotate(Math.sin(ph) * .05); c.drawImage(a, -s / 2, -s / 2, s, s); c.restore(); return; }
  const sq = 1 + Math.sin(ph * 2) * .015;
  c.scale(sq, 2 - sq);
  const joint = -s / 2 + tf * s, ov = .025;
  // tail: left slice, rotating around the joint
  c.save(); c.translate(joint, 0); c.rotate(Math.sin(ph) * (happy > 0 ? .3 : .2) * (cfg.flip ? -1 : 1));
  c.drawImage(a, 0, 0, tf * nw, nh, -tf * s, -s / 2, tf * s, s); c.restore();
  // body: the rest, slightly overlapping the tail so no seam shows
  c.drawImage(a, (tf - ov) * nw, 0, (1 - tf + ov) * nw, nh, joint - ov * s, -s / 2, (1 - tf + ov) * s, s);
  c.restore();
}

class Fish {
  constructor(kind, W, H, r) {
    this.kind = kind; this.r = r;
    this.size = ({ clown: 46, tang: 52, gold: 46, betta: 50, seahorse: 50, jelly: 52, puffer: 48, butterfly: 50, angler: 54, dolphin: 60, crab: 40, octopus: 50, squid: 50 }[kind] || 48) * (0.9 + r() * .2);
    this.gait = GAIT[kind] || "swim"; this.rest = 0;
    this.x = W * (.15 + r() * .7); this.y = H * (.2 + r() * .5);
    this.vx = 0; this.vy = 0; this.face = 1; this.ph = r() * TAU; this.seed = r() * 100;
    this.base = { clown: 46, tang: 60, gold: 34, betta: 30, seahorse: 14, jelly: 12, puffer: 20, butterfly: 40, angler: 18, dolphin: 55, crab: 22, octopus: 14, squid: 30 }[kind] || 30;
    if (this.gait === "walk") this.y = H * .82;
    this.pick(W, H); this.happy = 0; this.target = null;
  }
  pick(W, H) {
    const r = this.r;
    this.tx = W * (.08 + r() * .84);
    this.ty = this.kind === "seahorse" ? H * (.45 + r() * .25) : this.gait === "low" ? H * (.55 + r() * .18) : H * (.12 + r() * .58);
    if (this.gait === "walk") { this.ty = H * .82; this.rest = r() < .4 ? 1 + r() * 3 : 0; }
  }
  /* Crab: scuttles sideways along the sand, stops now and then, never swims. */
  walk(dt, t, W, H) {
    const sandY = H * .82 + 6 - this.size * .32;
    let tx = this.target ? this.target.x : this.tx;
    if (this.rest > 0 && !this.target) { this.rest -= dt; this.vx *= .85; }
    else {
      const dx = tx - this.x;
      if (!this.target && Math.abs(dx) < 10) this.pick(W, H);
      const sp = (this.target ? 70 : this.base) * (this.happy > 0 ? 1.3 : 1);
      this.vx += (Math.sign(dx) * Math.min(sp, Math.abs(dx) * 2) - this.vx) * Math.min(1, dt * 4);
    }
    this.x = Math.max(24, Math.min(W - 24, this.x + this.vx * dt)); this.y = sandY;
    this.ph += dt * (2 + Math.abs(this.vx) * .25);
    if (this.happy > 0) this.happy -= dt;
  }
  update(dt, t, W, H) {
    if (this.gait === "walk") return this.walk(dt, t, W, H);
    let tx = this.tx, ty = this.ty;
    if (this.target) { tx = this.target.x; ty = this.target.y + (this.target.vy || 0) * 0.6; }
    const dx = tx - this.x, dy = ty - this.y, d = Math.hypot(dx, dy) || 1;
    if (!this.target && d < 24) this.pick(W, H);
    const mood = .65 + .35 * Math.sin(t * .27 + this.seed);
    let sp = this.base * mood * (this.target ? 1.8 : 1) * (this.happy > 0 ? 1.3 : 1);
    if (this.target) sp = Math.max(sp, 70);
    else if (d < 60) sp *= Math.max(.3, d / 60);
    const ax = (dx / d) * sp - this.vx, ay = (dy / d) * sp * (this.target ? 1 : .7) - this.vy;
    const k = Math.min(1, dt * (this.target ? 2.2 : 0.9));
    this.vx += ax * k; this.vy += ay * k;
    if (this.kind === "jelly") { this.vy += Math.sin(t * 1.6 + this.seed) * 6 * dt; }
    if (this.gait === "burst" && !this.target) { const p = Math.max(0, Math.sin(t * 1.1 + this.seed)); this.vx *= 1 + p * .02; this.vy *= 1 + p * .02; }
    this.x += this.vx * dt; this.y += this.vy * dt + (this.kind === "seahorse" ? Math.sin(t * 1.3 + this.seed) * 6 * dt : 0);
    this.x = Math.max(20, Math.min(W - 20, this.x)); this.y = Math.max(22, Math.min(H * .8, this.y));
    if (!UPRIGHT[this.kind] && Math.abs(this.vx) > 4) { const f = Math.sign(this.vx); this.face += (f - this.face) * Math.min(1, dt * 3.5); }
    if (this.kind === "seahorse" && Math.abs(this.vx) > 2) { const f = Math.sign(this.vx); this.face += (f - this.face) * Math.min(1, dt * 2); }
    const speed = Math.hypot(this.vx, this.vy);
    this.ph += dt * (this.kind === "jelly" ? 2.2 : 3 + speed * .09) * (this.happy > 0 ? 2 : 1);
    if (this.happy > 0) this.happy -= dt;
  }
  draw(c) {
    c.save(); c.translate(this.x, this.y);
    if (this.gait === "walk") {
      // little sideways steps: a quick bob and rock, no turning around
      const step = Math.abs(this.vx) > 3 ? Math.sin(this.ph * 3) : 0;
      c.translate(0, -Math.abs(step) * 2); c.rotate(step * .05);
      const s = this.size * 1.45 * (ART.crab?.scale || 1);
      if (artReady("crab")) c.drawImage(artImg.crab, -s / 2, -s / 2, s, s);
      c.restore(); return;
    }
    if (this.kind === "jelly") { const p = Math.sin(this.ph * 1.4); c.scale(1 + p * .05, 1 - p * .07); }
    if (this.kind === "octopus" || this.kind === "squid") c.rotate(Math.sin(this.ph * .8) * .08);
    const tilt = UPRIGHT[this.kind] ? 0 : Math.max(-.35, Math.min(.35, this.vy / 90));
    c.scale(UPRIGHT[this.kind] && this.kind === "jelly" ? 1 : (Math.abs(this.face) < .12 ? .12 * Math.sign(this.face || 1) : this.face), 1);
    c.rotate(tilt);
    if (artReady(this.kind)) drawArtFish(c, this.kind, this.size * 1.45 * (ART[this.kind].scale || 1), this.ph, this.happy);
    else (PAINT[this.kind] || PAINT.gold)(c, this.size, this.ph);
    c.restore();
  }
}

class Tank {
  constructor(el, opts = {}) {
    this.el = el; this.canvas = $("canvas", el); this.c = this.canvas.getContext("2d");
    this.opts = opts; this.fish = []; this.pellets = []; this.parts = []; this.bubbles = [];
    this.t = 0; this.selected = null; this.visible = true;
    new ResizeObserver(() => this.resize()).observe(el);
    if (opts.interactive) {
      this.canvas.addEventListener("click", e => {
        const b = this.canvas.getBoundingClientRect();
        opts.onTap?.(e.clientX - b.left, e.clientY - b.top);
      });
    }
    this.resize();
  }
  resize() {
    const b = this.el.getBoundingClientRect(); if (!b.width) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const first = !this.W;
    this.W = b.width; this.H = b.height;
    this.canvas.width = Math.round(b.width * dpr); this.canvas.height = Math.round(b.height * dpr);
    this.c.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (first) this.sync(); else { this.layout(); this.draw(); }
  }
  layout() {
    const r = rng(7), W = this.W, H = this.H, dk = this.dk = this.opts.decorScale ?? .72;
    this.sand = H * .82;
    this.plants = Array.from({ length: Math.max(4, Math.round(W / 70)) }, (_, i) => ({ x: (i + .3 + r() * .5) * W / Math.max(4, Math.round(W / 70)), h: H * (.18 + r() * .2) * dk, col: ["#42DCC3", "#7BE0B0", "#2FC6A8"][i % 3], ph: r() * TAU, kelp: false }));
    this.kelp = Array.from({ length: 3 }, (_, i) => ({ x: W * (.12 + i * .36 + r() * .08), h: H * (.45 + r() * .2) * (.3 + .7 * dk), col: "#4CC79A", ph: r() * TAU, kelp: true }));
    this.pebbles = Array.from({ length: Math.round(W / 22) }, () => ({ x: r() * W, y: this.sand + 8 + r() * (H - this.sand - 12), rx: (4 + r() * 7) * dk, col: ["#FFD9C7", "#D9C7FF", "#BDF5DF", "#FFFFFF", "#FFE7A3"][Math.floor(r() * 5)] }));
    this.shells = Array.from({ length: 3 }, (_, i) => ({ x: W * (.2 + i * .28 + r() * .1), y: this.sand + 10 + r() * 10 }));
    this.coral = [{ x: W * .82, s: H * .26 * dk, col: "#FF9F8A" }, { x: W * .07, s: H * .2 * dk, col: "#FFB8D2" }, { x: W * .58, s: H * .16 * dk, col: "#D9C7FF" }];
    this.flowers = Array.from({ length: 5 }, (_, i) => ({ x: W * (.15 + i * .18 + r() * .05), y: this.sand + 2, col: ["#FFE16A", "#FFB8D2", "#FF9F8A", "#D9C7FF", "#FFFFFF"][i] }));
    // depth: foreground tufts drawn in front of the fish
    this.front = [{ x: W * .04, h: H * .42 * (.3 + .7 * dk), ph: 1.3 }, { x: W * .95, h: H * .34 * (.3 + .7 * dk), ph: 4.1 }];
    // soft patches of light drifting through the water
    this.dapples = Array.from({ length: 5 }, () => ({ x: r() * W, y: H * (.08 + r() * .4), rx: 40 + r() * 60, ry: 18 + r() * 24, ph: r() * TAU, sp: .05 + r() * .08 }));
    // "marine snow": tiny drifting specks
    this.snow = Array.from({ length: Math.round(W / 14) }, () => ({ x: r() * W, y: r() * H, r: .6 + r() * 1.4, v: 3 + r() * 6, ph: r() * TAU, a: .25 + r() * .35 }));
    // a little school of tiny fish swimming in the distance
    if (this.opts.school !== false && !this.school) {
      this.school = { x: -40, y: H * .38, dir: 1, wait: 1 + r() * 3, sp: 20 + r() * 8,
        m: Array.from({ length: 7 }, (_, i) => ({ dx: -i * 11 + (r() - .5) * 8, dy: (r() - .5) * 22, ph: r() * TAU })) };
    }
    this.farCv = null;
  }
  /* Distant rocks and kelp, painted once to an offscreen canvas and softly blurred. */
  buildFar(dark) {
    const W = this.W, H = this.H, dpr = Math.min(2, window.devicePixelRatio || 1), r = rng(11);
    const cv = document.createElement("canvas"); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const c = cv.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    if ("filter" in c) c.filter = `blur(${dark ? 2.5 : 3}px)`;
    const haze1 = dark ? "#17475D" : "#7FD3E6", haze2 = dark ? "#143E52" : "#6CC7DE";
    c.fillStyle = haze1; c.beginPath(); c.moveTo(-10, this.sand);
    for (let x = -10; x <= W + 10; x += 24) c.lineTo(x, this.sand - H * (.12 + .08 * Math.sin(x * .012 + 1) + .03 * Math.sin(x * .05)));
    c.lineTo(W + 10, H); c.lineTo(-10, H); c.fill();
    c.strokeStyle = haze2; c.lineCap = "round";
    for (let i = 0; i < 6; i++) {
      const x = W * (.08 + i * .17 + r() * .06), h = H * (.3 + r() * .25); c.lineWidth = 5 + r() * 4;
      c.beginPath(); c.moveTo(x, this.sand); c.bezierCurveTo(x - 10, this.sand - h * .4, x + 12, this.sand - h * .7, x + 2, this.sand - h); c.stroke();
    }
    c.fillStyle = haze2; c.beginPath(); c.moveTo(-10, this.sand + 4);
    for (let x = -10; x <= W + 10; x += 30) c.lineTo(x, this.sand - H * (.05 + .04 * Math.sin(x * .02 + 3)));
    c.lineTo(W + 10, H); c.lineTo(-10, H); c.fill();
    this.farCv = cv; this.farDark = dark;
  }
  sync() {
    if (!this.W) return;
    const A = S.aquarium;
    this.decor = new Set(this.opts.decor || A.tank_decor_ids);
    const owned = this.opts.only || A.tank_fish_ids;
    const have = new Set(this.fish.map(f => f.kind));
    owned.forEach((k, i) => { if (!have.has(k)) { const f = new Fish(k, this.W, this.H, rng(31 + i * 97 + k.length)); f.size0 = f.size; if (this.opts.fishScale) f.base *= this.opts.fishScale; this.fish.push(f); } });
    this.fish = this.fish.filter(f => owned.includes(f.kind));
    // fish get a little smaller as the collection grows, so the tank never feels crowded
    const n = this.fish.length, k = this.opts.fishScale ?? Math.max(.56, .8 - Math.max(0, n - 3) * .04);
    this.fish.forEach(f => f.size = f.size0 * k);
    this.layout();
    if (!this.bubbles.length) { const r = rng(3); this.bubbles = Array.from({ length: 14 }, () => ({ x: r() * this.W, y: r() * this.H, r: 2 + r() * 5, v: 12 + r() * 20, ph: r() * TAU })); }
    this.draw();
  }
  /* Drop food pellets; every fish chases the nearest one and whoever reaches it first eats it.
     `done` runs once the whole batch has been eaten. */
  drop(count, atX, done, atY) {
    if (!this.fish.length) { done?.(); return; }
    if (reducedMotion() || !this.visible) { this.fish.forEach(f => f.happy = 1); this.draw(); done?.(); return; }
    const batch = { left: count, done };
    for (let i = 0; i < count; i++) {
      const x = atX != null ? atX + (i - (count - 1) / 2) * 14 : this.W * (.2 + .6 * (i + Math.random() * .6) / count);
      const y = atY != null ? Math.max(10, Math.min(this.sand - 30, atY + (Math.random() - .5) * 12)) : 10 - i * 8;
      this.pellets.push({ x: Math.max(24, Math.min(this.W - 24, x + (atY != null ? (Math.random() - .5) * 10 : 0))), y, vy: 24 + Math.random() * 10, ph: Math.random() * TAU, batch });
    }
  }
  step(dt) {
    this.t += dt; const t = this.t, W = this.W, H = this.H;
    // each fish heads for the nearest pellet, if there are any
    this.fish.forEach(f => {
      let best = null, bd = Infinity;
      this.pellets.forEach(p => { const d = Math.hypot(p.x - f.x, p.y - f.y); if (d < bd) { bd = d; best = p; } });
      if (best) f.target = best; else if (f.target) { f.target = null; f.pick(W, H); }
    });
    this.fish.forEach(f => f.update(dt, t, W, H));
    this.pellets = this.pellets.filter(p => {
      p.y += p.vy * dt; p.x += Math.sin(t * 3 + p.ph) * 10 * dt;
      if (p.y > this.sand - 6) { p.y = this.sand - 6; }
      const eater = this.fish.find(f => Math.hypot(f.x - p.x, f.y - p.y) < f.size * .45);
      if (eater) {
        eater.happy = 1.4;
        for (let i = 0; i < 6; i++) this.parts.push({ x: p.x, y: p.y, vx: (Math.random() - .5) * 50, vy: -20 - Math.random() * 40, life: 1, heart: i < 2 });
        if (--p.batch.left === 0) p.batch.done?.();
        return false;
      }
      return true;
    });
    this.parts = this.parts.filter(q => { q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt * .9; return q.life > 0; });
    this.snow.forEach(p => { p.y += p.v * dt; p.x += Math.sin(t * .5 + p.ph) * 4 * dt; if (p.y > this.sand) { p.y = -4; p.x = Math.random() * W; } });
    const sc = this.school;
    if (sc) {
      if (sc.wait > 0) sc.wait -= dt;
      else {
        sc.x += sc.dir * sc.sp * dt; sc.y += Math.sin(t * .4) * 6 * dt;
        if ((sc.dir > 0 && sc.x > W + 110) || (sc.dir < 0 && sc.x < -110)) {
          sc.dir *= -1; sc.wait = 4 + Math.random() * 6; sc.y = H * (.22 + Math.random() * .3);
          sc.m.forEach(q => q.dx = -q.dx);
        }
      }
    }
    const extra = this.decor.has("bubbler");
    this.bubbles.forEach((b, i) => {
      b.y -= b.v * dt; b.x += Math.sin(t * 1.5 + b.ph) * 8 * dt;
      if (b.y < -10) { b.y = H + 10; b.x = extra && i % 3 === 0 ? W * .82 + (Math.random() - .5) * 16 : Math.random() * W; }
    });
  }
  draw() {
    const c = this.c, W = this.W, H = this.H, t = this.t, D = this.decor; if (!W) return;
    const dark = document.documentElement.classList.contains("sw-dark");
    const g = c.createLinearGradient(0, 0, 0, H);
    if (dark) { g.addColorStop(0, "#1B5670"); g.addColorStop(.55, "#123F57"); g.addColorStop(1, "#0C2E42"); }
    else { g.addColorStop(0, "#C9F3FB"); g.addColorStop(.55, "#8DE4F5"); g.addColorStop(1, "#5FD0EA"); }
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    // soft light patches drifting through the water
    this.dapples.forEach(d => {
      const x = (d.x + Math.sin(t * d.sp + d.ph) * 40), y = d.y + Math.cos(t * d.sp * .8 + d.ph) * 10;
      const rg = c.createRadialGradient(x, y, 0, x, y, d.rx);
      rg.addColorStop(0, dark ? "rgba(140,220,255,.10)" : "rgba(255,255,255,.28)"); rg.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = rg; c.beginPath(); c.ellipse(x, y, d.rx, d.ry, 0, 0, TAU); c.fill();
    });
    // distant scenery (blurred, for depth)
    if (!this.farCv || this.farDark !== dark) this.buildFar(dark);
    c.save(); c.globalAlpha = .85; c.drawImage(this.farCv, Math.sin(t * .12) * 3, 0, W, H); c.restore();
    // distant school of tiny fish
    if (this.school) {
      const sc = this.school; c.fillStyle = dark ? "rgba(120,190,215,.55)" : "rgba(40,130,165,.45)";
      const art = artReady("school") ? artImg.school : null;
      sc.m.forEach(q => {
        const x = sc.x + q.dx + Math.sin(t * 1.3 + q.ph) * 3, y = sc.y + q.dy + Math.cos(t * 1.1 + q.ph) * 3, k = sc.dir, w = Math.sin(t * 9 + q.ph) * 1.5;
        if (art) {
          c.save(); c.globalAlpha = dark ? .5 : .6; c.translate(x, y); c.scale(k, 1); c.rotate(w * .03);
          c.drawImage(art, -11, -11, 22, 22); c.restore(); return;
        }
        c.beginPath(); c.ellipse(x, y, 6, 2.6, 0, 0, TAU); c.fill();
        c.beginPath(); c.moveTo(x - k * 5, y); c.lineTo(x - k * 10, y - 3 + w); c.lineTo(x - k * 10, y + 3 + w); c.closePath(); c.fill();
      });
    }
    // gentle surface shimmer
    c.fillStyle = dark ? "rgba(190,240,255,.14)" : "rgba(255,255,255,.35)";
    for (let i = 0; i < 6; i++) { c.beginPath(); c.ellipse((i * W / 5 + Math.sin(t * .4 + i) * 20) % (W + 40), 8, 40, 4, 0, 0, TAU); c.fill(); }
    if (D.has("rays")) {
      c.save(); c.globalAlpha = (dark ? .07 : .18) + Math.sin(t * .3) * .04; c.fillStyle = dark ? "#BDEBFF" : "#FFFFFF";
      for (let i = 0; i < 4; i++) { const x = W * (.15 + i * .25) + Math.sin(t * .2 + i) * 14; c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 40, 0); c.lineTo(x + 120, H); c.lineTo(x + 50, H); c.closePath(); c.fill(); }
      c.restore();
    }
    if (D.has("hills")) {
      c.fillStyle = dark ? "#1E4A45" : "#BDF5DF"; c.beginPath(); c.moveTo(0, this.sand); c.quadraticCurveTo(W * .2, H * .55, W * .45, this.sand); c.quadraticCurveTo(W * .7, H * .6, W, this.sand - 10); c.lineTo(W, H); c.lineTo(0, H); c.fill();
    }
    if (D.has("kelp")) this.kelp.forEach(p => this.plant(p));
    if (D.has("arch")) {
      c.fillStyle = dark ? "#4A5560" : "#E9D9C9"; c.beginPath(); const ax = W * .3, aw = Math.min(150, W * .28) * this.dk;
      c.moveTo(ax, this.sand); c.bezierCurveTo(ax, this.sand - aw * .9, ax + aw, this.sand - aw * .9, ax + aw, this.sand);
      c.lineTo(ax + aw * .78, this.sand); c.bezierCurveTo(ax + aw * .78, this.sand - aw * .55, ax + aw * .22, this.sand - aw * .55, ax + aw * .22, this.sand); c.closePath(); c.fill();
    }
    // sand
    c.fillStyle = dark ? "#5E5743" : "#FFF1C9"; c.beginPath(); c.moveTo(0, this.sand);
    for (let x = 0; x <= W; x += 20) c.lineTo(x, this.sand + Math.sin(x * .03) * 4); c.lineTo(W, H); c.lineTo(0, H); c.fill();
    // caustics: rippling light on the sand
    c.save(); c.beginPath(); c.rect(0, this.sand - 2, W, H - this.sand + 2); c.clip();
    c.strokeStyle = dark ? "rgba(150,230,255,.16)" : "rgba(255,255,255,.55)"; c.lineWidth = 1.6; c.lineCap = "round";
    const band = H - this.sand;
    for (let j = 0; j < 7; j++) {
      const y0 = this.sand + 4 + j * band / 7;
      c.beginPath();
      for (let x = 0; x <= W; x += 8) {
        const y = y0 + Math.sin(x * .045 + t * 1.2 + j * 1.7) * 3 + Math.sin(x * .11 - t * .9 + j) * 1.6;
        if (x === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.stroke();
    }
    c.restore();
    if (D.has("rocks")) { this.decoArt("rock", .07, 46); this.decoArt("rock", .94, 34); }
    if (D.has("fern")) { this.decoArt("fern", .33, 92, true); this.decoArt("fern", .63, 76, true); }
    if (D.has("lily")) this.decoArt("lily", .84, 62, true);
    if (D.has("chest")) this.decoArt("chest", .2, 60);
    if (D.has("clam")) this.decoArt("clam", .47, 46);
    if (D.has("conch")) this.decoArt("conch", .56, 40);
    if (D.has("pebbles")) this.pebbles.forEach(p => { c.fillStyle = p.col; c.beginPath(); c.ellipse(p.x, p.y, p.rx, p.rx * .6, 0, 0, TAU); c.fill(); });
    if (D.has("coral")) this.coral.forEach(k => this.coralDraw(k));
    if (D.has("seagrass")) this.plants.forEach(p => this.plant(p));
    if (D.has("shells")) this.shells.forEach(s => this.shell(s.x, s.y));
    if (D.has("oyster") && artReady("oyster")) { const os = Math.min(64, W * .16) * this.dk; c.drawImage(artImg.oyster, W * .7 - os / 2, this.sand + (H - this.sand) * .2 - os * .45, os, os); }
    if (D.has("flowers")) this.flowers.forEach(f => this.flower(f));
    // drifting specks
    this.snow.forEach(p => { c.fillStyle = dark ? `rgba(200,240,255,${p.a * .6})` : `rgba(255,255,255,${p.a})`; c.beginPath(); c.arc(p.x, p.y, p.r, 0, TAU); c.fill(); });
    // pellets
    this.pellets.forEach(p => { c.fillStyle = "#E89A3C"; c.beginPath(); c.arc(p.x, p.y, 4, 0, TAU); c.fill(); c.fillStyle = "#FFE16A"; c.beginPath(); c.arc(p.x - 1, p.y - 1, 1.6, 0, TAU); c.fill(); });
    this.fish.forEach(f => f.draw(c));
    this.parts.forEach(q => {
      c.globalAlpha = Math.max(0, q.life);
      if (q.heart) { c.fillStyle = "#FF8FBF"; c.save(); c.translate(q.x, q.y); c.scale(.6, .6); c.beginPath(); c.moveTo(0, 4); c.bezierCurveTo(-10, -4, -4, -12, 0, -5); c.bezierCurveTo(4, -12, 10, -4, 0, 4); c.fill(); c.restore(); }
      else { c.strokeStyle = "#FFFFFF"; c.lineWidth = 1.5; c.beginPath(); c.arc(q.x, q.y, 3, 0, TAU); c.stroke(); }
      c.globalAlpha = 1;
    });
    // foreground tufts, in front of the fish
    if (D.has("seagrass")) this.front.forEach(p => this.frontPlant(p, dark));
    c.strokeStyle = dark ? "rgba(200,240,255,.55)" : "rgba(255,255,255,.85)"; c.lineWidth = 1.4;
    this.bubbles.forEach(b => { c.beginPath(); c.arc(b.x, b.y, b.r, 0, TAU); c.stroke(); c.fillStyle = "rgba(255,255,255,.5)"; c.beginPath(); c.arc(b.x - b.r * .35, b.y - b.r * .35, b.r * .25, 0, TAU); c.fill(); });
    // light falls off toward the edges and the deep
    const vg = c.createRadialGradient(W / 2, -H * .1, H * .25, W / 2, H * .4, Math.max(W, H) * .95);
    vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, dark ? "rgba(2,14,24,.45)" : "rgba(10,70,100,.16)");
    c.fillStyle = vg; c.fillRect(0, 0, W, H);
  }
  /* An illustration standing on the sand at a fraction of the width; `sway` bends it gently from its base. */
  decoArt(key, fx, px, sway) {
    if (!artReady(key)) return;
    const c = this.c, sz = Math.min(px, this.W * px / 360) * this.dk, x = this.W * fx, y = this.sand + 6;
    c.save(); c.translate(x, y);
    if (sway) c.transform(1, 0, Math.sin(this.t * .7 + fx * 9) * .06, 1, 0, 0);
    c.drawImage(artImg[key], -sz / 2, -sz, sz, sz); c.restore();
  }
  frontPlant(p, dark) {
    const c = this.c, t = this.t, base = this.H + 4, segs = 8;
    c.strokeStyle = dark ? "#185B4E" : "#1FA88E"; c.lineCap = "round";
    [-10, 0, 10, 18].forEach((off, n) => {
      c.lineWidth = (9 - n * 1.2) * (.45 + .55 * this.dk); c.beginPath(); c.moveTo(p.x + off, base);
      for (let i = 1; i <= segs; i++) { const k = i / segs; c.lineTo(p.x + off + Math.sin(t * .7 + p.ph + i * .45 + n) * 16 * k, base - p.h * k * (1 - n * .12)); }
      c.stroke();
    });
  }
  plant(p) {
    const c = this.c, t = this.t, segs = 7, base = this.sand + 6;
    c.strokeStyle = p.col; c.lineWidth = (p.kelp ? 9 : 6) * (.4 + .6 * this.dk); c.lineCap = "round";
    for (const off of p.kelp ? [0] : [-6, 0, 6]) {
      c.beginPath(); c.moveTo(p.x + off, base);
      let x = p.x + off, y = base;
      for (let i = 1; i <= segs; i++) { const k = i / segs; x = p.x + off + Math.sin(t * .9 + p.ph + i * .5 + off) * 12 * k; y = base - p.h * k * (off ? .8 : 1); c.lineTo(x, y); }
      c.stroke();
      if (p.kelp) for (let i = 2; i < segs; i += 2) { const k = i / segs; const lx = p.x + Math.sin(t * .9 + p.ph + i * .5) * 12 * k, ly = base - p.h * k; c.fillStyle = "#7BE0B0"; c.beginPath(); c.ellipse(lx + 8 * this.dk, ly, 10 * this.dk, 4 * this.dk, .5, 0, TAU); c.fill(); }
    }
  }
  coralDraw(k) {
    const c = this.c, sw = Math.sin(this.t * .5 + k.x) * 2;
    c.strokeStyle = k.col; c.lineCap = "round";
    const br = (x, y, len, ang, w, d) => { if (d > 3) return; const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len; c.lineWidth = w; c.beginPath(); c.moveTo(x, y); c.lineTo(x2 + sw * d, y2); c.stroke(); br(x2 + sw * d, y2, len * .7, ang - .5, w * .75, d + 1); br(x2 + sw * d, y2, len * .7, ang + .45, w * .75, d + 1); };
    br(k.x, this.sand + 4, k.s * .4, -Math.PI / 2, 10 * this.dk, 0);
  }
  shell(x, y) {
    const c = this.c; c.save(); c.translate(x, y); c.scale(this.dk, this.dk); c.translate(-x, -y); c.fillStyle = "#FFB8D2"; c.beginPath(); c.moveTo(x - 10, y + 4); c.quadraticCurveTo(x, y - 14, x + 10, y + 4); c.closePath(); c.fill();
    c.strokeStyle = "#F38AB3"; c.lineWidth = 1.2; for (const dx of [-5, 0, 5]) { c.beginPath(); c.moveTo(x, y + 4); c.lineTo(x + dx, y - 6); c.stroke(); }
    c.restore();
  }
  flower(f) {
    const c = this.c, sw = Math.sin(this.t + f.x) * 3;
    c.save(); c.translate(f.x, f.y); c.scale(this.dk, this.dk); c.translate(-f.x, -f.y);
    c.strokeStyle = "#42DCC3"; c.lineWidth = 3; c.beginPath(); c.moveTo(f.x, f.y + 6); c.lineTo(f.x + sw, f.y - 26); c.stroke();
    c.fillStyle = f.col; for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + this.t * .2; c.beginPath(); c.ellipse(f.x + sw + Math.cos(a) * 6, f.y - 26 + Math.sin(a) * 6, 5, 3, a, 0, TAU); c.fill(); }
    c.fillStyle = "#FFE16A"; c.beginPath(); c.arc(f.x + sw, f.y - 26, 3, 0, TAU); c.fill();
    c.restore();
  }
}

/* One shared animation loop. Only visible tanks animate; nothing runs with
   reduced motion or when the tab is hidden. */
const Tanks = {
  list: [], last: 0, raf: 0,
  add(t) { this.list.push(t); return t; },
  syncAll() { this.list.forEach(t => t.sync()); },
  visibilityChanged() {
    this.list.forEach(t => { t.visible = !!t.el.offsetParent; if (t.visible && !t.W) t.resize(); });
    this.list.forEach(t => t.draw());
    this.kick();
  },
  kick() {
    if (this.raf || document.hidden || reducedMotion()) return;
    this.last = performance.now();
    const loop = now => {
      const dt = Math.min(.05, (now - this.last) / 1000); this.last = now;
      const active = this.list.filter(t => t.visible && t.W);
      active.forEach(t => { t.step(dt); t.draw(); });
      this.raf = active.length && !document.hidden && !reducedMotion() ? requestAnimationFrame(loop) : 0;
    };
    this.raf = requestAnimationFrame(loop);
  },
};
document.addEventListener("visibilitychange", () => { if (!document.hidden) Tanks.kick(); });

function drawFishThumb(canvas, kind, locked) {
  const dpr = Math.min(2, window.devicePixelRatio || 1); canvas.width = 96 * dpr; canvas.height = 64 * dpr;
  const c = canvas.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, 96, 64);
  c.save(); c.translate(kind === "crab" || UPRIGHT[kind] ? 48 : 52, 32);
  if (locked) { c.filter = "grayscale(1) brightness(1.25)"; c.globalAlpha = .45; }
  if (artReady(kind)) { c.translate(-4, 0); drawArtFish(c, kind, UPRIGHT[kind] ? 60 : 72, 1, 0); }
  else (PAINT[kind] || PAINT.gold)(c, kind === "seahorse" ? 52 : 56, 1);
  c.restore();
}

/* ---------- aquarium view ---------- */
function tankToggle(type, id, on) {
  return `<button type="button" class="btn small ${on ? "ghost" : "soft"} tank-tg" data-tg="${type}:${id}" aria-pressed="${on}" aria-label="${on ? "In aquarium. Tap to take out" : "Add to aquarium"}">${on ? "✓ In tank" : "+ Add"}</button>`;
}
function wireToggles(box) {
  $$("[data-tg]", box).forEach(b => b.onclick = () => {
    const [type, id] = b.dataset.tg.split(":"), on = b.getAttribute("aria-pressed") !== "true";
    setInTank(type, id, on);
    const nm = type === "fish" ? FISH_BY[id].name : DECOR_BY[id].name;
    toast(on ? `${nm} added to your aquarium` : `${nm} is resting outside the tank`);
  });
}
function renderFishGrid() {
  const A = S.aquarium;
  $("#fish-count").textContent = `${A.tank_fish_ids.length} in tank · ${A.owned_fish_ids.length} of ${FISH.length} met`;
  $("#fish-grid").innerHTML = FISH.map(f => {
    const own = A.owned_fish_ids.includes(f.id), inTank = A.tank_fish_ids.includes(f.id);
    return `<div class="fish-card ${own ? "" : "locked"} ${inTank ? "in" : ""}">
      <canvas data-thumb="${f.id}" aria-hidden="true"></canvas>
      <span class="name">${own ? esc(f.name) : "Not yet"}</span>
      <span class="desc">${esc(f.species)}${own ? "" : ` · after ${f.feeds} feedings`}</span>
      ${own ? tankToggle("fish", f.id, inTank) : ""}
    </div>`;
  }).join("");
  $$("#fish-grid canvas").forEach(cv => drawFishThumb(cv, cv.dataset.thumb, !A.owned_fish_ids.includes(cv.dataset.thumb)));
  wireToggles($("#fish-grid"));
}
/* A still picture of one decoration in a little patch of water, using the tank's own drawing code. */
function drawDecoThumb(canvas, id) {
  const W = 160, H = 110, dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * dpr; canvas.height = H * dpr;
  const c = canvas.getContext("2d"), art = DECO_ART[id], z = art ? 1 : 1.6;
  // draw a small patch of the tank, zoomed in so the piece is easy to see
  const t = Object.create(Tank.prototype);
  Object.assign(t, { W: W / z, H: H / z, c, t: 2, opts: { decorScale: 1, school: false }, decor: new Set(art ? [] : [id]), fish: [], pellets: [], parts: [], bubbles: [] });
  c.setTransform(dpr * z, 0, 0, dpr * z, 0, 0); t.layout(); t.snow = []; t.dapples = [];
  if (id === "bubbler") t.bubbles = [[.5, .7, 3], [.54, .55, 2.4], [.48, .4, 3.4], [.53, .26, 2], [.5, .12, 2.8]].map(([x, y, r]) => ({ x: t.W * x, y: t.H * y, r, v: 0, ph: 0 }));
  t.draw();
  if (art && artReady(art)) { c.setTransform(dpr, 0, 0, dpr, 0, 0); const sz = 70; c.drawImage(artImg[art], W / 2 - sz / 2, H * .82 + 8 - sz, sz, sz); }
}
function renderDecorGrid() {
  const A = S.aquarium;
  $("#decor-count").textContent = `${A.tank_decor_ids.length} in tank · ${A.unlocked_decoration_ids.length} of ${DECOR.length} found`;
  $("#decor-grid").innerHTML = DECOR.map(d => {
    const own = A.unlocked_decoration_ids.includes(d.id), inTank = A.tank_decor_ids.includes(d.id);
    return `<div class="fish-card deco-card ${own ? "" : "locked"} ${inTank ? "in" : ""}">
      <canvas data-deco="${d.id}" aria-hidden="true"></canvas>
      <span class="name">${own ? esc(d.name) : "Not yet"}</span>
      ${own ? tankToggle("decor", d.id, inTank) : `<span class="desc">🔒 at ${d.earn} food earned</span>`}
      ${inTank ? "" : `<button type="button" class="btn ghost small preview-btn" data-preview="${d.id}" aria-label="Preview ${esc(d.name)} in your aquarium">👀 Preview</button>`}
    </div>`;
  }).join("");
  $$("#decor-grid canvas").forEach(cv => drawDecoThumb(cv, cv.dataset.deco));
  $$("[data-preview]", $("#decor-grid")).forEach(b => b.onclick = () => previewDecor(b.dataset.preview));
  wireToggles($("#decor-grid"));
}
/* Try a decoration before adding it: a small pop-up shows your own tank (your fish and
   decorations) with the new piece in it. Locked pieces can be previewed too. */
let previewTank = null;
function previewDecor(id) {
  const d = DECOR_BY[id], A = S.aquarium, own = A.unlocked_decoration_ids.includes(id), pop = $("#deco-preview");
  closeJar(); $("#dp-title").textContent = d.name;
  const note = $("#dp-note"); note.hidden = own; note.textContent = own ? "" : `Unlocks at ${d.earn} fish food earned. Here's a sneak peek.`;
  const add = $("#dp-add"); add.hidden = !own;
  add.onclick = () => { closePreview(); setInTank("decor", id, true); toast(`${d.name} added to your aquarium`); };
  $("#dp-close").onclick = closePreview;
  pop.onclick = e => { if (e.target === pop) closePreview(); };
  pop.hidden = false;
  const base = [...A.tank_decor_ids], fish = [...A.tank_fish_ids];
  const show = withIt => {
    $$("[data-dp]", pop).forEach(b => b.setAttribute("aria-pressed", String((b.dataset.dp === "with") === withIt)));
    previewTank.opts = { decor: withIt ? [...base, id] : base, only: fish };
    previewTank.decor = new Set(previewTank.opts.decor); previewTank.layout(); previewTank.draw();
  };
  if (!previewTank) previewTank = Tanks.add(new Tank($("#dp-tank"), { decor: [...base, id], only: fish }));
  else { previewTank.opts = { decor: [...base, id], only: fish }; previewTank.fish = []; }
  $$("[data-dp]", pop).forEach(b => b.onclick = () => show(b.dataset.dp === "with"));
  requestAnimationFrame(() => { previewTank.resize(); previewTank.sync(); show(true); Tanks.visibilityChanged(); });
  (own ? add : $("#dp-close")).focus();
}
function closePreview() {
  const pop = $("#deco-preview"); if (!pop || pop.hidden) return;
  pop.hidden = true; Tanks.visibilityChanged();
}
const endPreview = () => { closePreview(); closeJar(); };
document.addEventListener("keydown", e => { if (e.key === "Escape") closePreview(); });
function renderAquariumView() {
  const P = S.aquarium.progression_state;
  const nextFish = FISH.find(f => !S.aquarium.owned_fish_ids.includes(f.id)), nextDeco = DECOR.find(d => !S.aquarium.unlocked_decoration_ids.includes(d.id));
  $("#next-unlock").textContent = [nextFish ? `Next friend after ${nextFish.feeds - P.feedings} more feeding${nextFish.feeds - P.feedings === 1 ? "" : "s"}.` : "You've met every sea friend.",
    nextDeco ? `Next decoration after ${nextDeco.earn - P.total_earned} more fish food earned.` : "Every decoration is found."].join(" ");
  $("#reward-rules").innerHTML = Object.entries(REWARDS).filter(([k]) => k !== "welcome").map(([, r]) => `<li>${esc(r.label)}: <b>+${r.amount}</b> <span class="muted">(${esc(r.per)})</span></li>`).join("");
  renderFishGrid(); renderDecorGrid();
  renderJar();
}
let feeding = false;
/* Feeding: drag a pinch of food from the jar and let go over the water (or tap the jar
   or the water). Each pinch uses 1 fish food and drops 3 pellets where you let go. */
function feedFish(atX, atY) {
  const A = S.aquarium;
  closeJar();  // any way of feeding (incl. tapping the water) puts the jar away
  if (feeding) return false;
  if (A.fish_food_balance <= 0) { $("#feed-status").innerHTML = "You're out of fish food. Check in, read a lesson card or review a report to earn more. Your fish are perfectly fine in the meantime."; return false; }
  A.fish_food_balance -= 1; A.progression_state.feedings += 1; save(); refreshFood();
  feeding = true; renderJar();
  $("#feed-status").textContent = "Food's in! Watch them race for it…";
  mainTank.drop(3, atX, () => {
    feeding = false; renderJar();
    $("#feed-status").innerHTML = "All gone. Your fish enjoyed that. 🫧 Grab another pinch any time.";
    updateProgress(true); save(); renderAquariumView();
  }, atY);
  return true;
}
function renderJar() {
  const jar = $("#food-jar"); if (!jar) return;
  const n = S.aquarium.fish_food_balance;
  jar.classList.toggle("empty", n <= 0); jar.classList.toggle("busy", feeding);
  jar.setAttribute("aria-label", n > 0 ? `Food jar, ${n} left. Drag a pinch into the water, or press to drop one.` : "Food jar is empty");
  $(".jar-fill", jar).style.height = `${Math.min(100, 18 + n * 9)}%`;
}
/* Tap the jar: it pops up big, the lid comes off and a hint says "grab a pinch".
   Press on the open jar, drag your finger over the water and let go. On a computer you can
   also drag straight from the small jar. Enter/Space on the open jar drops a pinch for you. */
let jarOpen = false;
function openJar(byKey) {
  if (jarOpen || feeding || $$(".overlay:not([hidden])").length) return;
  if (S.aquarium.fish_food_balance <= 0) { feedFish(); return; }
  const stage = $("#jar-stage"), small = $("#food-jar"), big = $("#jar-big"), tankEl = $("#tank-main");
  jarOpen = true; document.body.classList.add("jar-open");
  // bring the tank into view first (instantly, so the jar can fly from the right spot)
  const vis = visibleBox(tankEl), tr = tankEl.getBoundingClientRect();
  if (vis.h < Math.min(tr.height, vis.room) * .75) tankEl.scrollIntoView({ behavior: "auto", block: "start" });
  stage.hidden = false; placeJar();
  const sb = small.getBoundingClientRect(), bb = big.getBoundingClientRect();
  big.style.setProperty("--from-x", `${sb.left + sb.width / 2 - (bb.left + bb.width / 2)}px`);
  big.style.setProperty("--from-y", `${sb.top + sb.height / 2 - (bb.top + bb.height / 2)}px`);
  stage.classList.remove("show"); void stage.offsetWidth; stage.classList.add("show");
  $("#jar-hint").textContent = "Grab a pinch 🤏";
  $("#jar-big-count").textContent = S.aquarium.fish_food_balance;
  tankEl.classList.add("drop-target");
  const scrim = $("#jar-scrim"); scrim.hidden = false; requestAnimationFrame(() => scrim.classList.add("show"));
  if (byKey) big.focus({ preventScroll: true });
}
/* Where the open jar goes: in the gap under the tank if there's room, otherwise
   floating over the tank's bottom-right corner (above the water, fully on screen). */
function visibleBox(el) {
  const r = el.getBoundingClientRect(), top = $(".mobile-brand")?.getBoundingClientRect().bottom || 0;
  const tab = $(".tabbar"), bottom = tab && tab.offsetParent ? tab.getBoundingClientRect().top : innerHeight;
  return { h: Math.max(0, Math.min(r.bottom, bottom) - Math.max(r.top, top)), room: bottom - top, top, bottom };
}
function placeJar() {
  const stage = $("#jar-stage"), tr = $("#tank-main").getBoundingClientRect(), v = visibleBox($("#tank-main"));
  const w = stage.offsetWidth, h = stage.offsetHeight, gap = v.bottom - tr.bottom;
  let x, y, over = false;
  if (gap >= h + 16) { x = tr.left + tr.width / 2 - w / 2; y = tr.bottom + (gap - h) / 2; }
  else { over = true; x = tr.right - w - 14; y = Math.min(tr.bottom, v.bottom) - h - 10; }
  y = Math.max(v.top + 8, Math.min(y, v.bottom - h - 8)); x = Math.max(8, Math.min(x, innerWidth - w - 8));
  stage.style.left = `${x}px`; stage.style.top = `${y}px`; stage.classList.toggle("over-tank", over);
}
addEventListener("resize", () => { if (jarOpen) placeJar(); });
function closeJar() {
  if (!jarOpen) return;
  jarOpen = false; document.body.classList.remove("jar-open");
  const stage = $("#jar-stage"), scrim = $("#jar-scrim"); stage.classList.remove("show"); stage.classList.add("closing"); scrim.classList.remove("show");
  $("#tank-main").classList.remove("drop-target", "drop-ready");
  setTimeout(() => { stage.classList.remove("closing"); if (!jarOpen) { stage.hidden = true; scrim.hidden = true; } }, 260);
}
function attachPinchDrag(src, { onTap, onDrop, onMiss }) {
  const tankEl = $("#tank-main"); let drag = null;
  const overTank = (x, y) => { const b = tankEl.getBoundingClientRect(); return x > b.left && x < b.right && y > b.top && y < b.bottom ? b : null; };
  const place = (p, x, y) => p.style.transform = `translate(${x - 16}px, ${y - 40}px)`;  // sits just above the fingertip
  src.addEventListener("pointerdown", e => {
    if (feeding || S.aquarium.fish_food_balance <= 0) return;
    e.preventDefault();
    const p = document.createElement("div"); p.className = "drag-pinch"; p.innerHTML = `<i></i><i></i><i></i>`;
    document.body.appendChild(p); place(p, e.clientX, e.clientY);
    drag = { p, x0: e.clientX, y0: e.clientY, moved: false };
    src.setPointerCapture(e.pointerId); src.classList.add("lifting");
  });
  src.addEventListener("pointermove", e => {
    if (!drag) return;
    if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 6) drag.moved = true;
    place(drag.p, e.clientX, e.clientY);
    tankEl.classList.toggle("drop-ready", !!overTank(e.clientX, e.clientY - 24));
  });
  const end = (e, cancelled) => {
    if (!drag) return;
    const d = drag; drag = null; src.classList.remove("lifting"); tankEl.classList.remove("drop-ready");
    const b = !cancelled && overTank(e.clientX, e.clientY - 24);
    if (b && d.moved) { d.p.remove(); onDrop(e.clientX - b.left, e.clientY - 24 - b.top); return; }
    if (!d.moved && !cancelled) { d.p.remove(); onTap(); return; }
    const sb = src.getBoundingClientRect();
    d.p.style.transition = "transform .35s ease-in, opacity .35s";
    d.p.style.transform = `translate(${sb.left + sb.width / 2 - 16}px, ${sb.top + 10}px) scale(.5)`; d.p.style.opacity = "0";
    setTimeout(() => d.p.remove(), 380);
    if (!cancelled) onMiss();
  };
  src.addEventListener("pointerup", e => end(e, false));
  src.addEventListener("pointercancel", e => end(e, true));
}
function wireFoodJar() {
  const small = $("#food-jar"), big = $("#jar-big"); if (!small) return;
  const miss = () => { $("#jar-hint").textContent = "Let go over the water 🫧"; $("#feed-status").textContent = "Let go over the water to feed your fish."; };
  const drop = (x, y) => feedFish(x, y);
  attachPinchDrag(small, { onTap: openJar, onDrop: drop, onMiss: miss });
  attachPinchDrag(big, { onTap: () => { $("#jar-hint").textContent = "Hold, then drag into the water 👆"; }, onDrop: drop, onMiss: miss });
  small.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openJar(true); } });
  big.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); feedFish(); } });
  $("#jar-close").onclick = closeJar; $("#jar-scrim").onclick = closeJar;
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeJar(); });
  document.addEventListener("pointerdown", e => { if (jarOpen && !e.target.closest("#jar-stage, #tank-main, #food-jar")) closeJar(); });
  renderJar();
}
let mainTank;

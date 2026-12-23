(() => {
  "use strict";

  const CONFIG = {
    logicalWidth: 1280,
    logicalHeight: 720,
    aspectRatio: 1280 / 720,
    moteCount: 38,
    palette: {
      baseInner: "#12172b",
      baseOuter: "#05060d",
      leadDark: "#0b0d17",
      leadEdge: "#2a3048",
      goldAccent: "#d4a84f",
      glass: [
        ["rgba(32, 74, 148, 0.34)", "rgba(15, 31, 70, 0.56)"],   // Sapphire
        ["rgba(96, 48, 138, 0.32)", "rgba(40, 18, 66, 0.56)"],   // Amethyst
        ["rgba(22, 104, 96, 0.30)", "rgba(10, 44, 46, 0.56)"],   // Emerald
        ["rgba(142, 42, 68, 0.30)", "rgba(56, 16, 30, 0.56)"],   // Ruby
        ["rgba(168, 120, 40, 0.28)", "rgba(62, 40, 14, 0.56)"]   // Amber
      ]
    }
  };

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const bgCanvas = document.createElement("canvas");
  const bgCtx = bgCanvas.getContext("2d");

  const state = {
    time: 0,
    lastTimestamp: 0,
    scale: 1,
    motes: []
  };

  function initMotes() {
    state.motes = Array.from({ length: CONFIG.moteCount }, () => ({
      x: Math.random() * CONFIG.logicalWidth,
      y: Math.random() * CONFIG.logicalHeight,
      radius: 0.9 + Math.random() * 1.8,
      speedY: -6 - Math.random() * 12,
      driftAmp: 8 + Math.random() * 18,
      driftFreq: 0.4 + Math.random() * 0.9,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.14 + Math.random() * 0.32
    }));
  }

  function resizeCanvas() {
    const padding = 24;
    const availW = Math.max(320, window.innerWidth - padding);
    const availH = Math.max(180, window.innerHeight - padding);

    let cssW = availW;
    let cssH = cssW / CONFIG.aspectRatio;

    if (cssH > availH) {
      cssH = availH;
      cssW = cssH * CONFIG.aspectRatio;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.width = `${Math.floor(cssW)}px`;
    canvas.style.height = `${Math.floor(cssH)}px`;
    canvas.width = Math.floor(CONFIG.logicalWidth * dpr);
    canvas.height = Math.floor(CONFIG.logicalHeight * dpr);

    state.scale = dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function fillGlassFacet(target, path, colorPair, cx, cy, r) {
    const grad = target.createRadialGradient(cx, cy, r * 0.12, cx, cy, r);
    grad.addColorStop(0, colorPair[0]);
    grad.addColorStop(1, colorPair[1]);
    target.fillStyle = grad;
    target.fill(path);

    // Subtle lead caming stroke
    target.lineWidth = 3.2;
    target.strokeStyle = CONFIG.palette.leadDark;
    target.stroke(path);

    target.lineWidth = 1;
    target.strokeStyle = "rgba(130, 148, 200, 0.12)";
    target.stroke(path);
  }

  function drawCornerTracery(target, w, h) {
    const size = 150;
    const corners = [
      { x: 0, y: 0, sx: 1, sy: 1 },
      { x: w, y: 0, sx: -1, sy: 1 },
      { x: 0, y: h, sx: 1, sy: -1 },
      { x: w, y: h, sx: -1, sy: -1 }
    ];

    corners.forEach((c, idx) => {
      target.save();
      target.translate(c.x, c.y);
      target.scale(c.sx, c.sy);

      // Outer triangular stained-glass corner pane
      const outer = new Path2D();
      outer.moveTo(0, 0);
      outer.lineTo(size, 0);
      outer.quadraticCurveTo(size * 0.35, size * 0.35, 0, size);
      outer.closePath();
      fillGlassFacet(
        target,
        outer,
        CONFIG.palette.glass[idx % CONFIG.palette.glass.length],
        size * 0.25,
        size * 0.25,
        size
      );

      // Inner diamond accent
      const inner = new Path2D();
      inner.moveTo(16, 16);
      inner.lineTo(54, 16);
      inner.lineTo(36, 36);
      inner.lineTo(16, 54);
      inner.closePath();
      fillGlassFacet(
        target,
        inner,
        CONFIG.palette.glass[(idx + 2) % CONFIG.palette.glass.length],
        28,
        28,
        56
      );

      target.restore();
    });
  }

  function buildBackground() {
    const w = CONFIG.logicalWidth;
    const h = CONFIG.logicalHeight;
    const cx = w * 0.5;
    const cy = h * 0.5;

    bgCanvas.width = w;
    bgCanvas.height = h;

    // 1. Deep cathedral backdrop
    const baseGrad = bgCtx.createRadialGradient(cx, cy, 40, cx, cy, w * 0.65);
    baseGrad.addColorStop(0, CONFIG.palette.baseInner);
    baseGrad.addColorStop(0.65, "#090b16");
    baseGrad.addColorStop(1, CONFIG.palette.baseOuter);
    bgCtx.fillStyle = baseGrad;
    bgCtx.fillRect(0, 0, w, h);

    // 2. Subtle vertical lancet panels behind the rose window
    const panelCount = 12;
    const panelW = w / panelCount;
    for (let i = 0; i < panelCount; i++) {
      const x = i * panelW;
      const distFromCenter = Math.abs(i + 0.5 - panelCount / 2) / (panelCount / 2);
      const panelAlpha = 0.08 + (1 - distFromCenter) * 0.06;
      const pair = CONFIG.palette.glass[i % CONFIG.palette.glass.length];

      const p = new Path2D();
      p.rect(x, 0, panelW, h);
      bgCtx.fillStyle = i % 2 === 0
        ? `rgba(18, 28, 56, ${panelAlpha})`
        : `rgba(28, 18, 46, ${panelAlpha * 0.9})`;
      bgCtx.fill(p);

      // Faint lead seam
      bgCtx.strokeStyle = "rgba(8, 10, 18, 0.72)";
      bgCtx.lineWidth = 2;
      bgCtx.strokeRect(x, 0, panelW, h);

      // Diagonal diamond lattice overlay
      bgCtx.strokeStyle = "rgba(120, 142, 196, 0.045)";
      bgCtx.lineWidth = 1;
      bgCtx.beginPath();
      bgCtx.moveTo(x, 0);
      bgCtx.lineTo(x + panelW, h * 0.5);
      bgCtx.lineTo(x, h);
      bgCtx.moveTo(x + panelW, 0);
      bgCtx.lineTo(x, h * 0.5);
      bgCtx.lineTo(x + panelW, h);
      bgCtx.stroke();

      // Suppress unused warning if linters check
      void pair;
    }

    // 3. Kaleidoscopic stained-glass rose window
    const petals = 12;
    const step = (Math.PI * 2) / petals;

    // Outer petal ring
    const rOuter1 = 230;
    const rOuter2 = 345;
    for (let i = 0; i < petals; i++) {
      const a0 = i * step - Math.PI / 2;
      const aMid = a0 + step * 0.5;
      const a1 = a0 + step;

      const path = new Path2D();
      path.moveTo(cx + Math.cos(a0) * rOuter1, cy + Math.sin(a0) * rOuter1);
      path.quadraticCurveTo(
        cx + Math.cos(aMid) * (rOuter2 + 26),
        cy + Math.sin(aMid) * (rOuter2 + 26),
        cx + Math.cos(a1) * rOuter1,
        cy + Math.sin(a1) * rOuter1
      );
      path.arc(cx, cy, rOuter1, a1, a0, true);
      path.closePath();

      fillGlassFacet(
        bgCtx,
        path,
        CONFIG.palette.glass[i % CONFIG.palette.glass.length],
        cx + Math.cos(aMid) * (rOuter1 + 52),
        cy + Math.sin(aMid) * (rOuter1 + 52),
        120
      );
    }

    // Middle diamond ring
    const rMid1 = 122;
    const rMid2 = 228;
    for (let i = 0; i < petals; i++) {
      const a0 = i * step - Math.PI / 2;
      const aMid = a0 + step * 0.5;
      const a1 = a0 + step;

      const path = new Path2D();
      path.moveTo(cx + Math.cos(a0) * rMid1, cy + Math.sin(a0) * rMid1);
      path.lineTo(cx + Math.cos(aMid) * rMid2, cy + Math.sin(aMid) * rMid2);
      path.lineTo(cx + Math.cos(a1) * rMid1, cy + Math.sin(a1) * rMid1);
      path.arc(cx, cy, rMid1, a1, a0, true);
      path.closePath();

      fillGlassFacet(
        bgCtx,
        path,
        CONFIG.palette.glass[(i + 2) % CONFIG.palette.glass.length],
        cx + Math.cos(aMid) * (rMid1 + 55),
        cy + Math.sin(aMid) * (rMid1 + 55),
        95
      );
    }

    // Inner heliostat aperture ring
    const rInner1 = 44;
    const rInner2 = 118;
    for (let i = 0; i < petals; i++) {
      const a0 = i * step - Math.PI / 2;
      const a1 = a0 + step;
      const aMid = a0 + step * 0.5;

      const path = new Path2D();
      path.moveTo(cx + Math.cos(a0) * rInner1, cy + Math.sin(a0) * rInner1);
      path.lineTo(cx + Math.cos(a0) * rInner2, cy + Math.sin(a0) * rInner2);
      path.arc(cx, cy, rInner2, a0, a1);
      path.lineTo(cx + Math.cos(a1) * rInner1, cy + Math.sin(a1) * rInner1);
      path.arc(cx, cy, rInner1, a1, a0, true);
      path.closePath();

      fillGlassFacet(
        bgCtx,
        path,
        CONFIG.palette.glass[(i + 4) % CONFIG.palette.glass.length],
        cx + Math.cos(aMid) * 80,
        cy + Math.sin(aMid) * 80,
        64
      );
    }

    // Concentric lead rings
    [rInner1, rInner2, rMid1, rOuter1, rOuter2].forEach((radius, idx) => {
      bgCtx.beginPath();
      bgCtx.arc(cx, cy, radius, 0, Math.PI * 2);
      bgCtx.lineWidth = idx === 4 ? 5 : 3;
      bgCtx.strokeStyle = CONFIG.palette.leadDark;
      bgCtx.stroke();

      bgCtx.beginPath();
      bgCtx.arc(cx, cy, radius, 0, Math.PI * 2);
      bgCtx.lineWidth = 1;
      bgCtx.strokeStyle = idx === 0
        ? "rgba(212, 168, 79, 0.38)"
        : "rgba(130, 148, 200, 0.14)";
      bgCtx.stroke();
    });

    // Center dark medallion
    bgCtx.beginPath();
    bgCtx.arc(cx, cy, rInner1 - 2, 0, Math.PI * 2);
    bgCtx.fillStyle = "#080a14";
    bgCtx.fill();

    // 4. Corner stained-glass tracery
    drawCornerTracery(bgCtx, w, h);

    // 5. Outer vignette & frame bevel
    const vignette = bgCtx.createRadialGradient(cx, cy, h * 0.25, cx, cy, w * 0.62);
    vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
    vignette.addColorStop(1, "rgba(2, 3, 8, 0.72)");
    bgCtx.fillStyle = vignette;
    bgCtx.fillRect(0, 0, w, h);

    bgCtx.strokeStyle = CONFIG.palette.leadEdge;
    bgCtx.lineWidth = 2;
    bgCtx.strokeRect(10, 10, w - 20, h - 20);
  }

  function update(dt) {
    state.time += dt;

    for (const mote of state.motes) {
      mote.y += mote.speedY * dt;
      if (mote.y < -12) {
        mote.y = CONFIG.logicalHeight + 12;
        mote.x = Math.random() * CONFIG.logicalWidth;
      }
    }
  }

  function render() {
    const w = CONFIG.logicalWidth;
    const h = CONFIG.logicalHeight;
    const cx = w * 0.5;
    const cy = h * 0.5;

    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(bgCanvas, 0, 0);

    // Subtle breathing glow at the central heliostat core
    const pulse = 0.5 + 0.5 * Math.sin(state.time * 1.4);
    const coreGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 90 + pulse * 24);
    coreGrad.addColorStop(0, `rgba(212, 168, 79, ${0.22 + pulse * 0.14})`);
    coreGrad.addColorStop(0.5, `rgba(110, 150, 235, ${0.07 + pulse * 0.05})`);
    coreGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, 120, 0, Math.PI * 2);
    ctx.fill();

    // Ambient floating dust motes
    for (const mote of state.motes) {
      const mx = mote.x + Math.sin(state.time * mote.driftFreq + mote.phase) * mote.driftAmp;
      const flicker = 0.7 + 0.3 * Math.sin(state.time * 1.8 + mote.phase);
      ctx.fillStyle = `rgba(232, 210, 158, ${mote.alpha * flicker})`;
      ctx.beginPath();
      ctx.arc(mx, mote.y, mote.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Minimal title plate centered on the lower-safe area
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.fillStyle = "rgba(212, 168, 79, 0.85)";
    ctx.font = "600 13px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText("G1462", cx, cy - 28);

    ctx.fillStyle = "rgba(236, 240, 250, 0.92)";
    ctx.font = "600 28px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText("KALEIDO HELIOSTAT", cx, cy + 4);

    ctx.fillStyle = "rgba(166, 180, 214, 0.65)";
    ctx.font = "400 13px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText("Single-Screen Stained-Glass Canvas Initialized", cx, cy + 32);
    ctx.restore();
  }

  function loop(timestamp) {
    if (!state.lastTimestamp) state.lastTimestamp = timestamp;
    const dt = Math.min((timestamp - state.lastTimestamp) / 1000, 0.05);
    state.lastTimestamp = timestamp;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  function init() {
    initMotes();
    buildBackground();
    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);
    requestAnimationFrame(loop);
  }

  init();
})();

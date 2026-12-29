(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const startOverlay = document.getElementById("startOverlay");
  const startButton = document.getElementById("startButton");
  const resetButton = document.getElementById("resetButton");
  const levelDisplay = document.getElementById("levelDisplay");
  const scoreDisplay = document.getElementById("scoreDisplay");

  const PALETTE = {
    backgroundInner: "#1a132b",
    backgroundOuter: "#07050c",
    lead: "#13101a",
    goldLine: "#c99b52",
    ruby: "#b82043",
    amber: "#e59a24",
    emerald: "#1b8a6b",
    sapphire: "#1e4fa3",
    amethyst: "#6b2fa0",
    teal: "#197e99",
  };

  const RING_COLORS = [
    [PALETTE.ruby, PALETTE.amber, PALETTE.sapphire, PALETTE.emerald],
    [PALETTE.amethyst, PALETTE.teal, PALETTE.amber, PALETTE.ruby],
    [PALETTE.sapphire, PALETTE.emerald, PALETTE.ruby, PALETTE.amethyst],
  ];

  const state = {
    width: 0,
    height: 0,
    dpr: 1,
    centerX: 0,
    centerY: 0,
    radius: 0,
    time: 0,
    isPlaying: false,
    level: 1,
    luminance: 0,
  };

  function resize() {
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);
    state.width = window.innerWidth;
    state.height = window.innerHeight;

    canvas.width = Math.floor(state.width * state.dpr);
    canvas.height = Math.floor(state.height * state.dpr);
    canvas.style.width = `${state.width}px`;
    canvas.style.height = `${state.height}px`;

    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);

    state.centerX = state.width / 2;
    state.centerY = state.height / 2 + 8;
    const minSide = Math.min(state.width, state.height);
    state.radius = Math.max(140, minSide * 0.39);
  }

  function drawBackdrop() {
    const { width, height, centerX, centerY, radius, time } = state;

    const bgGrad = ctx.createRadialGradient(
      centerX,
      centerY,
      radius * 0.1,
      centerX,
      centerY,
      Math.max(width, height) * 0.72
    );
    bgGrad.addColorStop(0, PALETTE.backgroundInner);
    bgGrad.addColorStop(0.55, "#100c1b");
    bgGrad.addColorStop(1, PALETTE.backgroundOuter);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Subtle atmospheric sun-glow behind the rose window
    const pulse = 0.22 + Math.sin(time * 0.6) * 0.04;
    const halo = ctx.createRadialGradient(
      centerX,
      centerY,
      radius * 0.65,
      centerX,
      centerY,
      radius * 1.45
    );
    halo.addColorStop(0, `rgba(244, 210, 139, ${pulse})`);
    halo.addColorStop(0.5, "rgba(107, 47, 160, 0.08)");
    halo.addColorStop(1, "rgba(7, 5, 12, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius * 1.45, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawPetalWedge(innerR, outerR, angleStart, angleEnd, fillColor, shimmer) {
    const midAngle = (angleStart + angleEnd) / 2;
    const grad = ctx.createRadialGradient(
      Math.cos(midAngle) * innerR,
      Math.sin(midAngle) * innerR,
      (outerR - innerR) * 0.05,
      Math.cos(midAngle) * (outerR * 0.85),
      Math.sin(midAngle) * (outerR * 0.85),
      outerR - innerR
    );

    grad.addColorStop(0, fillColor);
    grad.addColorStop(0.65, fillColor);
    grad.addColorStop(1, "#0f0a17");

    ctx.beginPath();
    ctx.arc(0, 0, outerR, angleStart, angleEnd);
    ctx.arc(0, 0, innerR, angleEnd, angleStart, true);
    ctx.closePath();

    ctx.save();
    ctx.globalAlpha = 0.78 + shimmer * 0.16;
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();

    ctx.lineWidth = Math.max(2, state.radius * 0.011);
    ctx.strokeStyle = PALETTE.lead;
    ctx.stroke();

    // Inner gold highlight tracery
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(244, 210, 139, 0.25)";
    ctx.stroke();
  }

  function drawRoseWindow() {
    const { centerX, centerY, radius, time } = state;

    ctx.save();
    ctx.translate(centerX, centerY);

    // Outer dark stone frame
    ctx.beginPath();
    ctx.arc(0, 0, radius * 1.07, 0, Math.PI * 2);
    ctx.fillStyle = "#161221";
    ctx.fill();
    ctx.lineWidth = Math.max(3, radius * 0.02);
    ctx.strokeStyle = "rgba(201, 155, 82, 0.35)";
    ctx.stroke();

    // Very slow ambient rotation of light shimmer
    const outerSegments = 16;
    const outerStep = (Math.PI * 2) / outerSegments;
    for (let i = 0; i < outerSegments; i++) {
      const a0 = i * outerStep;
      const a1 = a0 + outerStep;
      const shimmer = 0.5 + 0.5 * Math.sin(time * 0.9 + i * 0.8);
      const color = RING_COLORS[0][i % RING_COLORS[0].length];
      drawPetalWedge(radius * 0.7, radius * 0.98, a0, a1, color, shimmer);

      // Circular jewel medallion in each outer petal
      const mid = (a0 + a1) / 2;
      const jr = radius * 0.84;
      const jx = Math.cos(mid) * jr;
      const jy = Math.sin(mid) * jr;
      ctx.beginPath();
      ctx.arc(jx, jy, radius * 0.052, 0, Math.PI * 2);
      ctx.fillStyle = i % 2 === 0 ? PALETTE.amber : PALETTE.sapphire;
      ctx.globalAlpha = 0.75 + shimmer * 0.2;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = Math.max(1.5, radius * 0.008);
      ctx.strokeStyle = PALETTE.lead;
      ctx.stroke();
    }

    // Middle lancet ring
    const midSegments = 12;
    const midStep = (Math.PI * 2) / midSegments;
    for (let i = 0; i < midSegments; i++) {
      const a0 = i * midStep + midStep * 0.5;
      const a1 = a0 + midStep;
      const shimmer = 0.5 + 0.5 * Math.sin(time * 1.1 - i * 0.6);
      const color = RING_COLORS[1][i % RING_COLORS[1].length];
      drawPetalWedge(radius * 0.36, radius * 0.68, a0, a1, color, shimmer);
    }

    // Inner rosette ring
    const innerSegments = 8;
    const innerStep = (Math.PI * 2) / innerSegments;
    for (let i = 0; i < innerSegments; i++) {
      const a0 = i * innerStep;
      const a1 = a0 + innerStep;
      const shimmer = 0.5 + 0.5 * Math.sin(time * 1.3 + i * 1.1);
      const color = RING_COLORS[2][i % RING_COLORS[2].length];
      drawPetalWedge(radius * 0.14, radius * 0.34, a0, a1, color, shimmer);
    }

    // Concentric lead/gold structural rings
    const rings = [0.99, 0.7, 0.36, 0.14];
    rings.forEach((factor, idx) => {
      ctx.beginPath();
      ctx.arc(0, 0, radius * factor, 0, Math.PI * 2);
      ctx.lineWidth = Math.max(3, radius * (idx === 0 ? 0.022 : 0.015));
      ctx.strokeStyle = PALETTE.lead;
      ctx.stroke();

      ctx.lineWidth = 1.2;
      ctx.strokeStyle = "rgba(244, 210, 139, 0.45)";
      ctx.stroke();
    });

    // Center heliostat sun medallion
    const sunGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, radius * 0.13);
    sunGrad.addColorStop(0, "#fff5d6");
    sunGrad.addColorStop(0.55, PALETTE.amber);
    sunGrad.addColorStop(1, "#7c470b");
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.13, 0, Math.PI * 2);
    ctx.fillStyle = sunGrad;
    ctx.fill();
    ctx.lineWidth = Math.max(2, radius * 0.012);
    ctx.strokeStyle = PALETTE.goldLine;
    ctx.stroke();

    // Radial decorative spokes
    ctx.strokeStyle = "rgba(19, 16, 26, 0.9)";
    ctx.lineWidth = Math.max(1.5, radius * 0.008);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * radius * 0.14, Math.sin(a) * radius * 0.14);
      ctx.lineTo(Math.cos(a) * radius * 0.99, Math.sin(a) * radius * 0.99);
      ctx.stroke();
    }

    ctx.restore();
  }

  function updateHUD() {
    levelDisplay.textContent = state.level === 1 ? "I" : String(state.level);
    scoreDisplay.textContent = `${state.luminance}%`;
  }

  function render(timestamp) {
    state.time = timestamp * 0.001;
    drawBackdrop();
    drawRoseWindow();
    requestAnimationFrame(render);
  }

  // Basic UI interactions
  startButton.addEventListener("click", () => {
    state.isPlaying = true;
    startOverlay.classList.add("is-hidden");
  });

  resetButton.addEventListener("click", () => {
    state.isPlaying = false;
    state.luminance = 0;
    updateHUD();
    startOverlay.classList.remove("is-hidden");
  });

  window.addEventListener("resize", resize);

  // Initialize
  resize();
  updateHUD();
  requestAnimationFrame(render);
})();

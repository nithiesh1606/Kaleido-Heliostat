(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const startOverlay = document.getElementById("startOverlay");
  const startButton = document.getElementById("startButton");
  const resetButton = document.getElementById("resetButton");
  const victoryOverlay = document.getElementById("victoryOverlay");
  const victoryKicker = document.getElementById("victoryKicker");
  const victoryTitle = document.getElementById("victoryTitle");
  const victoryText = document.getElementById("victoryText");
  const nextLevelButton = document.getElementById("nextLevelButton");
  const failureOverlay = document.getElementById("failureOverlay");
  const failureKicker = document.getElementById("failureKicker");
  const failureText = document.getElementById("failureText");
  const retryButton = document.getElementById("retryButton");
  const timerDisplay = document.getElementById("timerDisplay");
  const statusDisplay = document.getElementById("statusDisplay");
  const collectorStatusDisplay = document.getElementById("collectorStatusDisplay");
  const mirrorStatusDisplay = document.getElementById("mirrorStatusDisplay");
  const soundButton = document.getElementById("soundButton");
  const levelDisplay = document.getElementById("levelDisplay");
  const scoreDisplay = document.getElementById("scoreDisplay");

  // Lightweight Web Audio API sound engine (ambient music + SFX)
  const audio = {
    ctx: null,
    muted: false,
    musicStarted: false,
    masterGain: null,
    stepTimer: 0,
  };

  function ensureAudio() {
    if (audio.muted) return null;
    if (!audio.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      audio.ctx = new AudioCtx();
      audio.masterGain = audio.ctx.createGain();
      audio.masterGain.gain.value = 0.28;
      audio.masterGain.connect(audio.ctx.destination);
    }
    if (audio.ctx.state === "suspended") {
      audio.ctx.resume().catch(() => {});
    }
    if (!audio.musicStarted && audio.ctx) {
      startAmbientMusic();
    }
    return audio.ctx;
  }

  function startAmbientMusic() {
    const ctxAudio = audio.ctx;
    if (!ctxAudio || audio.musicStarted) return;
    audio.musicStarted = true;

    // Gentle cathedral pad chord (D minor / F / A / E harmonic shimmer)
    const freqs = [146.83, 220.0, 261.63, 329.63];
    const musicGain = ctxAudio.createGain();
    musicGain.gain.value = 0.08;
    const filter = ctxAudio.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 520;
    musicGain.connect(filter);
    filter.connect(audio.masterGain);

    for (const f of freqs) {
      const osc = ctxAudio.createOscillator();
      osc.type = "sine";
      osc.frequency.value = f;
      osc.connect(musicGain);
      osc.start();
    }
  }

  function playMirrorSound() {
    const ctxAudio = ensureAudio();
    if (!ctxAudio) return;
    const now = ctxAudio.currentTime;
    const osc = ctxAudio.createOscillator();
    const gain = ctxAudio.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(990, now + 0.09);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(audio.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  function playStepSound() {
    const ctxAudio = ensureAudio();
    if (!ctxAudio) return;
    const now = ctxAudio.currentTime;
    const osc = ctxAudio.createOscillator();
    const gain = ctxAudio.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(70, now + 0.05);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(audio.masterGain);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  function playCollapseSound() {
    const ctxAudio = ensureAudio();
    if (!ctxAudio) return;
    const now = ctxAudio.currentTime;
    const osc = ctxAudio.createOscillator();
    const gain = ctxAudio.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.32);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.connect(gain);
    gain.connect(audio.masterGain);
    osc.start(now);
    osc.stop(now + 0.36);
  }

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
    lastFrame: 0,
    isPlaying: false,
    levelComplete: false,
    levelFailed: false,
    timeRemaining: 90,
    litSeconds: 0,
    level: 1,
    luminance: 0,
  };

  const LEVELS = {
    1: {
      roman: "I",
      timeLimit: 90,
      mirrors: [
        { id: "m1", x: 0, y: 0, angle: Math.PI / 8, targetAngle: -Math.PI / 4, halfLen: 0.095 },
      ],
      collectors: [
        { id: "c1", label: "East", x1: 0.62, y1: -0.14, x2: 0.62, y2: 0.14, t: 0.5, dir: 1, speed: 0.3, detectR: 0.1, color: "#2ab38a" },
      ],
      unstableTiles: [],
    },
    2: {
      roman: "II",
      timeLimit: 75,
      axisOffset: Math.PI / 12, // 15° skewed symmetry axes for increased difficulty
      tileCountdown: 1.6,       // Faster collapsing tiles for timing pressure
      narrowPathways: true,     // Narrower connecting corridors
      emitters: [
        { x: -0.62, y: -0.58, dirX: 0, dirY: 1 }, // West sunlit lane
        { x: 0.62, y: -0.58, dirX: 0, dirY: 1 },  // East sunlit lane
      ],
      mirrors: [
        { id: "m1", x: -0.62, y: 0, angle: Math.PI / 8, targetAngle: -Math.PI / 4, halfLen: 0.08 },
        { id: "m2", x: 0.62, y: 0, angle: -Math.PI / 8, targetAngle: Math.PI / 4, halfLen: 0.08 },
        { id: "m3", x: 0, y: -0.62, angle: Math.PI / 3, targetAngle: 0, halfLen: 0.08 },
        { id: "m4", x: 0, y: 0, angle: Math.PI / 2, targetAngle: Math.PI / 4, halfLen: 0.075 },
        { id: "m5", x: 0, y: 0.62, angle: -Math.PI / 3, targetAngle: 0, halfLen: 0.08 },
      ],
      collectors: [
        { id: "c1", label: "West", x1: -0.36, y1: -0.1, x2: -0.16, y2: -0.1, t: 0.2, dir: 1, speed: 0.46, detectR: 0.082, color: "#f0a93a" },
        { id: "c2", label: "East", x1: 0.16, y1: 0.1, x2: 0.36, y2: 0.1, t: 0.8, dir: -1, speed: 0.46, detectR: 0.082, color: "#2ab38a" },
      ],
      unstableTiles: [
        // Inner pathway tiles
        { id: "u1", x: 0, y: -0.26, w: 0.085, h: 0.095 },
        { id: "u2", x: 0, y: -0.40, w: 0.085, h: 0.095 },
        { id: "u3", x: 0.26, y: 0, w: 0.095, h: 0.085 },
        { id: "u4", x: 0.40, y: 0, w: 0.095, h: 0.085 },
        { id: "u5", x: 0, y: 0.26, w: 0.085, h: 0.095 },
        { id: "u6", x: 0, y: 0.40, w: 0.085, h: 0.095 },
        { id: "u7", x: -0.26, y: 0, w: 0.095, h: 0.085 },
        { id: "u8", x: -0.40, y: 0, w: 0.095, h: 0.085 },
      ],
    },
  };

  function loadLevel(levelNum) {
    const config = LEVELS[levelNum] || LEVELS[1];
    state.level = LEVELS[levelNum] ? levelNum : 1;
    state.levelComplete = false;
    state.levelFailed = false;
    state.timeRemaining = config.timeLimit || 90;
    state.litSeconds = 0;
    state.luminance = 0;

    mirrors = config.mirrors.map((m) => ({ ...m, flash: 0 }));
    ripples.length = 0;
    collectors = config.collectors.map((c) => ({
      ...c,
      x: c.x1 + (c.x2 - c.x1) * c.t,
      y: c.y1 + (c.y2 - c.y1) * c.t,
      lit: false,
      charge: 0,
      spin: 0,
      bouncePulse: 0,
    }));
    const tileTime = config.tileCountdown || UNSTABLE_COUNTDOWN;
    unstableTiles = config.unstableTiles.map((t) => ({
      ...t,
      state: "intact",
      timer: tileTime,
      maxTimer: tileTime,
    }));

    resetPlayer();
    victoryOverlay.classList.add("is-hidden");
    failureOverlay.classList.add("is-hidden");
    updateHUD();
  }

  // Player position is stored relative to the rose window center
  const player = {
    x: 0,
    y: 0,
    radius: 14,
    speed: 220,
    facingAngle: -Math.PI / 2,
  };

  // Chamber layout defined in normalized rose-window coordinates (scaled by state.radius)
  const CHAMBER = {
    // Explorable platforms (distinct colored sections)
    platforms: [
      { id: "hub", name: "Sanctuary Hub", x: 0, y: 0, w: 0.34, h: 0.34, accent: "#f4d28b", tint: "rgba(38, 28, 52, 0.72)" },
      { id: "north", name: "Solar Altar", x: 0, y: -0.62, w: 0.44, h: 0.24, accent: "#e04a6c", tint: "rgba(74, 20, 38, 0.72)" },
      { id: "east", name: "Prism Gallery", x: 0.62, y: 0, w: 0.24, h: 0.44, accent: "#2ab38a", tint: "rgba(16, 58, 48, 0.72)" },
      { id: "south", name: "Astral Terrace", x: 0, y: 0.62, w: 0.44, h: 0.24, accent: "#4d88e8", tint: "rgba(20, 38, 74, 0.72)" },
      { id: "west", name: "Amber Cloister", x: -0.62, y: 0, w: 0.24, h: 0.44, accent: "#f0a93a", tint: "rgba(72, 46, 16, 0.72)" },
    ],
    // Connecting pathways between hub and outer sections
    pathways: [
      { x: 0, y: -0.34, w: 0.14, h: 0.36 }, // North path
      { x: 0.34, y: 0, w: 0.36, h: 0.14 },  // East path
      { x: 0, y: 0.34, w: 0.14, h: 0.36 },  // South path
      { x: -0.34, y: 0, w: 0.36, h: 0.14 }, // West path
    ],
    // Solid obstacles / pillars separating exploration sections
    obstacles: [
      // Four diagonal stone buttresses dividing the chamber into quadrants
      { x: 0.34, y: -0.34, w: 0.18, h: 0.18 },
      { x: -0.34, y: -0.34, w: 0.18, h: 0.18 },
      { x: 0.34, y: 0.34, w: 0.18, h: 0.18 },
      { x: -0.34, y: 0.34, w: 0.18, h: 0.18 },
      // Inner sanctuary corner bollards
      { x: 0.15, y: -0.15, w: 0.045, h: 0.045 },
      { x: -0.15, y: -0.15, w: 0.045, h: 0.045 },
      { x: 0.15, y: 0.15, w: 0.045, h: 0.045 },
      { x: -0.15, y: 0.15, w: 0.045, h: 0.045 },
    ],
  };

  // Unstable floor tiles disabled in calm Level 1 (Chamber I)
  const DEFAULT_UNSTABLE_TILES = [];

  const UNSTABLE_COUNTDOWN = 2.0; // seconds before collapsing
  let unstableTiles = DEFAULT_UNSTABLE_TILES.map((t) => ({
    ...t,
    state: "intact", // "intact" | "cracking" | "collapsed"
    timer: UNSTABLE_COUNTDOWN,
  }));

  function resetUnstableTiles() {
    unstableTiles = DEFAULT_UNSTABLE_TILES.map((t) => ({
      ...t,
      state: "intact",
      timer: UNSTABLE_COUNTDOWN,
    }));
  }

  function updateUnstableTiles(dt) {
    if (!state.isPlaying) return;

    for (const tile of unstableTiles) {
      if (tile.state === "collapsed") continue;

      const rect = getObstacleRect(tile);
      const isPlayerOn =
        player.x >= rect.left &&
        player.x <= rect.right &&
        player.y >= rect.top &&
        player.y <= rect.bottom;

      if (tile.state === "intact" && isPlayerOn) {
        tile.state = "cracking";
      }

      if (tile.state === "cracking") {
        tile.timer -= dt;
        if (tile.timer <= 0) {
          tile.timer = 0;
          tile.state = "collapsed";
          playCollapseSound();
          // Push player off immediately if they are still inside when it collapses
          pushCircleOutOfRect(rect);
        }
      }
    }
  }

  function drawUnstableTiles() {
    const { centerX, centerY } = state;

    ctx.save();
    ctx.translate(centerX, centerY);

    for (const tile of unstableTiles) {
      const rect = getObstacleRect(tile);
      const cx = (rect.left + rect.right) / 2;
      const cy = (rect.top + rect.bottom) / 2;

      if (tile.state === "collapsed") {
        // Dark void pit with broken gold rim
        ctx.fillStyle = "rgba(6, 4, 12, 0.92)";
        ctx.fillRect(rect.left, rect.top, rect.w, rect.h);

        ctx.strokeStyle = "rgba(244, 114, 140, 0.55)";
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(rect.left + 1, rect.top + 1, rect.w - 2, rect.h - 2);
        ctx.setLineDash([]);
        continue;
      }

      const maxT = tile.maxTimer || UNSTABLE_COUNTDOWN;
      const progress = tile.state === "cracking" ? 1 - tile.timer / maxT : 0;
      const shake = tile.state === "cracking" ? Math.sin(state.time * 42) * progress * 2.2 : 0;

      ctx.save();
      ctx.translate(shake, 0);

      // Subtle warning stone fill
      ctx.fillStyle =
        tile.state === "cracking"
          ? `rgba(${90 + Math.round(progress * 90)}, 32, 46, 0.85)`
          : "rgba(58, 42, 62, 0.78)";
      ctx.fillRect(rect.left, rect.top, rect.w, rect.h);

      // Border highlight
      ctx.strokeStyle = tile.state === "cracking" ? "#fb7185" : "rgba(244, 210, 139, 0.55)";
      ctx.lineWidth = tile.state === "cracking" ? 2 : 1.4;
      ctx.strokeRect(rect.left, rect.top, rect.w, rect.h);

      // Progressive crack lines while counting down
      if (tile.state === "cracking") {
        ctx.strokeStyle = "rgba(10, 6, 16, 0.9)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx - rect.w * 0.25 * progress, cy - rect.h * 0.32 * progress);
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + rect.w * 0.34 * progress, cy - rect.h * 0.18 * progress);
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + rect.w * 0.18 * progress, cy + rect.h * 0.36 * progress);
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx - rect.w * 0.35 * progress, cy + rect.h * 0.24 * progress);
        ctx.stroke();

        // Countdown label
        ctx.font = "700 11px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#ffe4e6";
        ctx.fillText(tile.timer.toFixed(1), cx, cy);
      } else {
        // Subtle hazard diamond mark on intact unstable tiles
        ctx.strokeStyle = "rgba(244, 210, 139, 0.35)";
        ctx.lineWidth = 1;
        const d = Math.min(rect.w, rect.h) * 0.22;
        ctx.beginPath();
        ctx.moveTo(cx, cy - d);
        ctx.lineTo(cx + d, cy);
        ctx.lineTo(cx, cy + d);
        ctx.lineTo(cx - d, cy);
        ctx.closePath();
        ctx.stroke();
      }

      ctx.restore();
    }

    ctx.restore();
  }

  function getObstacleRect(obs) {
    const r = state.radius;
    const w = obs.w * r;
    const h = obs.h * r;
    return {
      left: obs.x * r - w / 2,
      top: obs.y * r - h / 2,
      right: obs.x * r + w / 2,
      bottom: obs.y * r + h / 2,
      w,
      h,
    };
  }

  function pushCircleOutOfRect(rect) {
    const pr = player.radius;
    const closestX = Math.max(rect.left, Math.min(player.x, rect.right));
    const closestY = Math.max(rect.top, Math.min(player.y, rect.bottom));
    const dx = player.x - closestX;
    const dy = player.y - closestY;
    const distSq = dx * dx + dy * dy;

    if (distSq < pr * pr) {
      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const push = pr - dist;
        player.x += (dx / dist) * push;
        player.y += (dy / dist) * push;
      } else {
        const overlapLeft = Math.abs(player.x - rect.left);
        const overlapRight = Math.abs(rect.right - player.x);
        const overlapTop = Math.abs(player.y - rect.top);
        const overlapBottom = Math.abs(rect.bottom - player.y);
        const minOverlap = Math.min(overlapLeft, overlapRight, overlapTop, overlapBottom);
        if (minOverlap === overlapLeft) player.x = rect.left - pr;
        else if (minOverlap === overlapRight) player.x = rect.right + pr;
        else if (minOverlap === overlapTop) player.y = rect.top - pr;
        else player.y = rect.bottom + pr;
      }
    }
  }

  function resolveObstacleCollisions() {
    for (const obs of CHAMBER.obstacles) {
      pushCircleOutOfRect(getObstacleRect(obs));
    }
    // Prevent standing on collapsed unstable tiles
    for (const tile of unstableTiles) {
      if (tile.state === "collapsed") {
        pushCircleOutOfRect(getObstacleRect(tile));
      }
    }
    // Prevent walking directly through mirror shard pivot pedestals
    const minDist = player.radius + 7;
    for (const m of mirrors) {
      const mx = m.x * state.radius;
      const my = m.y * state.radius;
      const dx = player.x - mx;
      const dy = player.y - my;
      const dist = Math.hypot(dx, dy);
      if (dist < minDist) {
        if (dist > 0.0001) {
          const push = minDist - dist;
          player.x += (dx / dist) * push;
          player.y += (dy / dist) * push;
        } else {
          player.x += minDist;
        }
      }
    }
  }

  function getActivePlatform() {
    for (const plat of CHAMBER.platforms) {
      const rect = getObstacleRect(plat);
      if (
        player.x >= rect.left &&
        player.x <= rect.right &&
        player.y >= rect.top &&
        player.y <= rect.bottom
      ) {
        return plat;
      }
    }
    return null;
  }

  const keys = {
    left: false,
    right: false,
    up: false,
    down: false,
  };

  // Chamber I (Introductory Level): 1 mirror, 1 moving collector, no hazards
  const DEFAULT_MIRRORS = [
    { id: "m1", x: 0, y: 0, angle: Math.PI / 8, targetAngle: -Math.PI / 4, halfLen: 0.095 },
  ];

  function isMirrorAligned(mirror) {
    // Flat mirrors are symmetric every 180 degrees (PI radians)
    let diff = Math.abs(mirror.angle - mirror.targetAngle) % Math.PI;
    if (diff > Math.PI / 2) diff = Math.PI - diff;
    return diff < 0.08;
  }

  function getAlignedCount() {
    let count = 0;
    for (const m of mirrors) {
      if (isMirrorAligned(m)) count += 1;
    }
    return count;
  }

  let mirrors = DEFAULT_MIRRORS.map((m) => ({ ...m, flash: 0 }));
  const INTERACT_DISTANCE_RATIO = 0.22;
  const ROTATE_STEP = Math.PI / 8; // 22.5 degrees per rotation

  // Visual ripple bursts triggered on mirror interaction
  const ripples = [];

  // Moving light collector for Chamber I (calm East gallery track)
  const DEFAULT_COLLECTORS = [
    { id: "c1", label: "East", x1: 0.62, y1: -0.14, x2: 0.62, y2: 0.14, t: 0.5, dir: 1, speed: 0.3, detectR: 0.1, color: "#2ab38a" },
  ];

  let collectors = DEFAULT_COLLECTORS.map((c) => ({
    ...c,
    x: c.x1 + (c.x2 - c.x1) * c.t,
    y: c.y1 + (c.y2 - c.y1) * c.t,
    lit: false,
    charge: 0,
    spin: 0,
    bouncePulse: 0,
  }));

  function resetCollectors() {
    collectors = DEFAULT_COLLECTORS.map((c) => ({
      ...c,
      x: c.x1 + (c.x2 - c.x1) * c.t,
      y: c.y1 + (c.y2 - c.y1) * c.t,
      lit: false,
      charge: 0,
      spin: 0,
      bouncePulse: 0,
    }));
  }

  function pointToSegmentDistSq(px, py, ax, ay, bx, by) {
    const abx = bx - ax;
    const aby = by - ay;
    const lenSq = abx * abx + aby * aby;
    if (lenSq < 1e-6) return (px - ax) * (px - ax) + (py - ay) * (py - ay);
    const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
    const cx = ax + abx * t;
    const cy = ay + aby * t;
    return (px - cx) * (px - cx) + (py - cy) * (py - cy);
  }

  function updateCollectors(dt, beamPoints) {
    const r = state.radius;
    let totalCharge = 0;

    for (const c of collectors) {
      // Move along predefined track and reverse at endpoints
      c.t += c.dir * c.speed * dt;
      if (c.t >= 1) {
        c.t = 1;
        c.dir = -1;
        c.bouncePulse = 1;
      } else if (c.t <= 0) {
        c.t = 0;
        c.dir = 1;
        c.bouncePulse = 1;
      }

      c.x = c.x1 + (c.x2 - c.x1) * c.t;
      c.y = c.y1 + (c.y2 - c.y1) * c.t;
      c.spin += dt * (c.lit ? 3.2 : 1.1) * c.dir;
      if (c.bouncePulse > 0) c.bouncePulse = Math.max(0, c.bouncePulse - dt * 3);

      const cx = c.x * r;
      const cy = c.y * r;
      const detectRadius = c.detectR * r;
      const detectRadiusSq = detectRadius * detectRadius;

      // Check if any light beam segment enters the detection area
      let isLit = false;
      for (let i = 0; i < beamPoints.length - 1; i += 2) {
        const a = beamPoints[i];
        const b = beamPoints[i + 1];
        if (pointToSegmentDistSq(cx, cy, a.x, a.y, b.x, b.y) <= detectRadiusSq) {
          isLit = true;
          break;
        }
      }

      c.lit = isLit;
      if (isLit) {
        c.charge = Math.min(1, c.charge + dt * 0.75);
      } else {
        c.charge = Math.max(0, c.charge - dt * 0.25);
      }
      totalCharge += c.charge;
    }

    const newLuminance = Math.round((totalCharge / collectors.length) * 100);
    if (newLuminance !== state.luminance) {
      state.luminance = newLuminance;
      updateHUD();
    }

    if (state.isPlaying && !state.levelComplete && !state.levelFailed) {
      if (collectors.some((c) => c.lit)) {
        state.litSeconds += dt;
      }
      state.timeRemaining = Math.max(0, state.timeRemaining - dt);
      if (state.timeRemaining <= 0) {
        state.levelFailed = true;
        failureKicker.textContent = `Chamber ${LEVELS[state.level]?.roman || state.level}`;
        failureText.textContent = `Time expired. Collectors illuminated for ${state.litSeconds.toFixed(1)}s.`;
        failureOverlay.classList.remove("is-hidden");
      }
      updateHUD();
    }

    // Level completion condition: all collectors illuminated to 100%
    if (state.isPlaying && !state.levelComplete && !state.levelFailed && collectors.every((c) => c.charge >= 0.99)) {
      state.levelComplete = true;
      const hasNext = Boolean(LEVELS[state.level + 1]);
      victoryKicker.textContent = `Chamber ${LEVELS[state.level]?.roman || state.level}`;
      victoryTitle.textContent = hasNext ? "Sunlight Restored" : "All Chambers Illuminated";
      victoryText.textContent = hasNext
        ? `Aligned in ${state.litSeconds.toFixed(1)}s of collector sunlight. Ready for the next chamber?`
        : `Completed every chamber with ${state.litSeconds.toFixed(1)}s of collector sunlight.`;
      nextLevelButton.textContent = hasNext ? `Proceed to Level ${state.level + 1}` : "Replay Level 1";
      victoryOverlay.classList.remove("is-hidden");
    }
  }

  function drawCollectors() {
    const r = state.radius;

    ctx.save();
    ctx.translate(state.centerX, state.centerY);

    // Draw predefined collector tracks and endpoint bumpers first
    for (const c of collectors) {
      const ax = c.x1 * r;
      const ay = c.y1 * r;
      const bx = c.x2 * r;
      const by = c.y2 * r;

      // Recessed dark rail
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.strokeStyle = "rgba(10, 8, 16, 0.75)";
      ctx.lineWidth = 8;
      ctx.lineCap = "round";
      ctx.stroke();

      // Inner gold guide wire
      ctx.strokeStyle = "rgba(244, 210, 139, 0.35)";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Endpoint bumper nodes
      for (const [ex, ey] of [[ax, ay], [bx, by]]) {
        ctx.beginPath();
        ctx.arc(ex, ey, 5, 0, Math.PI * 2);
        ctx.fillStyle = c.bouncePulse > 0.1 ? "#fff3c4" : "#2d233d";
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = c.color;
        ctx.stroke();
      }
    }

    for (const c of collectors) {
      const cx = c.x * r;
      const cy = c.y * r;
      const detectR = c.detectR * r;
      const coreR = Math.max(10, detectR * 0.42);
      const isCharged = c.charge >= 0.99;

      ctx.save();
      ctx.translate(cx, cy);

      // Detection area ring
      ctx.beginPath();
      ctx.arc(0, 0, detectR, 0, Math.PI * 2);
      ctx.fillStyle = c.lit
        ? "rgba(255, 224, 125, 0.22)"
        : "rgba(20, 16, 30, 0.28)";
      ctx.fill();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = c.lit
        ? "rgba(255, 236, 160, 0.95)"
        : "rgba(244, 210, 139, 0.35)";
      ctx.lineWidth = c.lit ? 2.2 : 1.4;
      ctx.stroke();
      ctx.setLineDash([]);

      // Charge progress arc around core
      if (c.charge > 0) {
        ctx.beginPath();
        ctx.arc(0, 0, coreR + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * c.charge);
        ctx.strokeStyle = isCharged ? "#fff6cc" : "#f4d28b";
        ctx.lineWidth = 3.5;
        ctx.stroke();
      }

      // Rotating mechanical vane animation
      ctx.save();
      ctx.rotate(c.spin);
      ctx.strokeStyle = c.lit ? "rgba(255, 240, 180, 0.9)" : "rgba(244, 210, 139, 0.5)";
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * (coreR - 1), Math.sin(a) * (coreR - 1));
        ctx.lineTo(Math.cos(a) * (coreR + 5), Math.sin(a) * (coreR + 5));
        ctx.stroke();
      }
      ctx.restore();

      // Collector crystal core (pulses slightly on track reversal)
      const pulseScale = 1 + c.bouncePulse * 0.16;
      const coreGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, coreR * pulseScale);
      if (c.lit || isCharged) {
        coreGrad.addColorStop(0, "#ffffff");
        coreGrad.addColorStop(0.55, "#ffd666");
        coreGrad.addColorStop(1, c.color);
      } else {
        coreGrad.addColorStop(0, "#64748b");
        coreGrad.addColorStop(0.6, "#2c243d");
        coreGrad.addColorStop(1, "#14101f");
      }
      ctx.beginPath();
      ctx.arc(0, 0, coreR * pulseScale, 0, Math.PI * 2);
      ctx.fillStyle = coreGrad;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = c.lit ? "#fff3c4" : "rgba(244, 210, 139, 0.45)";
      ctx.stroke();

      // Directional motion arrow showing travel along the track
      const moveAngle = Math.atan2((c.y2 - c.y1) * c.dir, (c.x2 - c.x1) * c.dir);
      ctx.save();
      ctx.rotate(moveAngle);
      ctx.fillStyle = c.lit ? "#fff8dc" : c.color;
      ctx.beginPath();
      ctx.moveTo(coreR + 11, 0);
      ctx.lineTo(coreR + 5, -4);
      ctx.lineTo(coreR + 5, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Illumination status label below collector
      const statusText = isCharged ? "LIT" : c.lit ? `${Math.round(c.charge * 100)}%` : "DARK";
      ctx.font = "600 10px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = isCharged ? "#fff5cc" : c.lit ? "#f4d28b" : "rgba(247, 241, 227, 0.65)";
      ctx.fillText(statusText, 0, detectR + 4);

      ctx.restore();
    }

    ctx.restore();
  }

  // Sunbeam emitter entering from the top edge of the Solar Altar
  const EMITTER = {
    x: 0,
    y: -0.92,
    dirX: 0,
    dirY: 1,
  };

  function getActiveEmitters() {
    const cfg = LEVELS[state.level];
    return (cfg && cfg.emitters) ? cfg.emitters : [EMITTER];
  }

  function resetMirrors() {
    mirrors = DEFAULT_MIRRORS.map((m) => ({ ...m, flash: 0 }));
    ripples.length = 0;
  }

  function getNearestMirror() {
    const maxDist = state.radius * INTERACT_DISTANCE_RATIO;
    let best = null;
    let bestDist = maxDist;

    for (const m of mirrors) {
      const mx = m.x * state.radius;
      const my = m.y * state.radius;
      const d = Math.hypot(player.x - mx, player.y - my);
      if (d <= bestDist) {
        bestDist = d;
        best = m;
      }
    }
    return best;
  }

  function rotateMirror(mirror, dir = 1) {
    if (!mirror) return;
    mirror.angle += ROTATE_STEP * dir;
    mirror.flash = 1;
    playMirrorSound();
    ripples.push({
      x: mirror.x,
      y: mirror.y,
      progress: 0,
    });
  }

  function updateEffects(dt) {
    for (const m of mirrors) {
      if (m.flash > 0) m.flash = Math.max(0, m.flash - dt * 3.5);
    }
    for (let i = ripples.length - 1; i >= 0; i--) {
      ripples[i].progress += dt * 2.4;
      if (ripples[i].progress >= 1) {
        ripples.splice(i, 1);
      }
    }
  }

  function resetPlayer() {
    player.x = 0;
    player.y = 0;
    player.facingAngle = -Math.PI / 2;
  }

  function updatePlayer(dt) {
    if (!state.isPlaying) return;

    let dx = 0;
    let dy = 0;
    if (keys.left) dx -= 1;
    if (keys.right) dx += 1;
    if (keys.up) dy -= 1;
    if (keys.down) dy += 1;

    if (dx === 0 && dy === 0) return;

    // Normalize diagonal movement
    const len = Math.hypot(dx, dy);
    dx /= len;
    dy /= len;

    player.x += dx * player.speed * dt;
    player.y += dy * player.speed * dt;
    player.facingAngle = Math.atan2(dy, dx);

    // Throttled soft footstep SFX
    audio.stepTimer -= dt;
    if (audio.stepTimer <= 0) {
      playStepSound();
      audio.stepTimer = 0.28;
    }

    // Collide with chamber obstacles
    resolveObstacleCollisions();

    // Keep the player inside the circular rose window boundary
    const maxDist = Math.max(0, state.radius * 0.94 - player.radius);
    const dist = Math.hypot(player.x, player.y);
    if (dist > maxDist) {
      const scale = maxDist / dist;
      player.x *= scale;
      player.y *= scale;
    }
  }

  function drawFloorTiles(x, y, w, h, tileSize) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    ctx.strokeStyle = "rgba(244, 210, 139, 0.14)";
    ctx.lineWidth = 1;
    for (let tx = x; tx <= x + w; tx += tileSize) {
      ctx.beginPath();
      ctx.moveTo(tx, y);
      ctx.lineTo(tx, y + h);
      ctx.stroke();
    }
    for (let ty = y; ty <= y + h; ty += tileSize) {
      ctx.beginPath();
      ctx.moveTo(x, ty);
      ctx.lineTo(x + w, ty);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawChamber() {
    const { centerX, centerY, radius } = state;
    const tileSize = Math.max(14, radius * 0.065);

    ctx.save();
    ctx.translate(centerX, centerY);

    // Clip interior elements to the circular rose window
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.96, 0, Math.PI * 2);
    ctx.clip();

    // 1. Connecting pathways with floor tiles (narrower in Chamber II)
    const isNarrow = Boolean(LEVELS[state.level] && LEVELS[state.level].narrowPathways);
    for (const path of CHAMBER.pathways) {
      const pw = isNarrow && path.w < path.h ? path.w * 0.68 : path.w;
      const ph = isNarrow && path.h < path.w ? path.h * 0.68 : path.h;
      const w = pw * radius;
      const h = ph * radius;
      const x = path.x * radius - w / 2;
      const y = path.y * radius - h / 2;

      ctx.fillStyle = "rgba(22, 17, 34, 0.72)";
      ctx.fillRect(x, y, w, h);
      drawFloorTiles(x, y, w, h, tileSize);

      ctx.strokeStyle = "rgba(244, 210, 139, 0.38)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, w, h);
    }

    // 2. Separate exploration platforms/sections
    for (const plat of CHAMBER.platforms) {
      const w = plat.w * radius;
      const h = plat.h * radius;
      const x = plat.x * radius - w / 2;
      const y = plat.y * radius - h / 2;

      // Subtle drop shadow for elevated platform depth
      ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
      ctx.fillRect(x + 3, y + 4, w, h);

      // Platform base
      ctx.fillStyle = plat.tint;
      ctx.fillRect(x, y, w, h);

      // Tiled floor overlay
      drawFloorTiles(x, y, w, h, tileSize);

      // Beveled gold/accent border
      ctx.strokeStyle = plat.accent;
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, w, h);

      ctx.strokeStyle = "rgba(255, 248, 225, 0.25)";
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 4, y + 4, w - 8, h - 8);
    }

    // 3. Solid obstacles / stone pillars
    for (const obs of CHAMBER.obstacles) {
      const rect = getObstacleRect(obs);

      // Pillar shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
      ctx.fillRect(rect.left + 3, rect.top + 4, rect.w, rect.h);

      // Carved stone top
      const stoneGrad = ctx.createLinearGradient(rect.left, rect.top, rect.right, rect.bottom);
      stoneGrad.addColorStop(0, "#3a314a");
      stoneGrad.addColorStop(0.5, "#221b30");
      stoneGrad.addColorStop(1, "#120e1c");
      ctx.fillStyle = stoneGrad;
      ctx.fillRect(rect.left, rect.top, rect.w, rect.h);

      // Gold rim outline for clear visibility
      ctx.strokeStyle = PALETTE.goldLine;
      ctx.lineWidth = 2;
      ctx.strokeRect(rect.left, rect.top, rect.w, rect.h);

      // Inner diamond motif on pillar
      const cx = (rect.left + rect.right) / 2;
      const cy = (rect.top + rect.bottom) / 2;
      const dr = Math.min(rect.w, rect.h) * 0.26;
      ctx.beginPath();
      ctx.moveTo(cx, cy - dr);
      ctx.lineTo(cx + dr, cy);
      ctx.lineTo(cx, cy + dr);
      ctx.lineTo(cx - dr, cy);
      ctx.closePath();
      ctx.strokeStyle = "rgba(244, 210, 139, 0.5)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    ctx.restore();

    // 4. Visible circular chamber boundary wall
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.94, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(244, 210, 139, 0.72)";
    ctx.lineWidth = Math.max(3, radius * 0.012);
    ctx.stroke();

    // 5. Symmetry axes (vertical, horizontal, and 45-degree diagonals; skewed in harder levels)
    const axisOffset = (LEVELS[state.level] && LEVELS[state.level].axisOffset) || 0;
    ctx.save();
    ctx.setLineDash([7, 7]);
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 4 + axisOffset;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      ctx.strokeStyle = axisOffset
        ? i % 2 === 0
          ? "rgba(244, 114, 140, 0.38)"
          : "rgba(244, 210, 139, 0.28)"
        : i % 2 === 0
          ? "rgba(244, 210, 139, 0.34)"
          : "rgba(125, 211, 252, 0.22)";
      ctx.beginPath();
      ctx.moveTo(-cos * radius * 0.94, -sin * radius * 0.94);
      ctx.lineTo(cos * radius * 0.94, sin * radius * 0.94);
      ctx.stroke();

      // Axis rim diamond markers
      for (const s of [-1, 1]) {
        const mx = cos * s * radius * 0.94;
        const my = sin * s * radius * 0.94;
        ctx.beginPath();
        ctx.arc(mx, my, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = axisOffset
          ? "rgba(244, 114, 140, 0.72)"
          : i % 2 === 0
            ? "rgba(244, 210, 139, 0.75)"
            : "rgba(125, 211, 252, 0.55)";
        ctx.fill();
      }
    }
    ctx.setLineDash([]);
    ctx.restore();

    ctx.restore();
  }

  function drawPlayer() {
    const px = state.centerX + player.x;
    const py = state.centerY + player.y;
    const pulse = 1 + Math.sin(state.time * 4) * 0.08;
    const r = player.radius;

    ctx.save();
    ctx.translate(px, py);

    // Soft outer glow
    const glow = ctx.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 2.2 * pulse);
    glow.addColorStop(0, "rgba(255, 244, 198, 0.7)");
    glow.addColorStop(0.45, "rgba(244, 210, 139, 0.28)");
    glow.addColorStop(1, "rgba(244, 210, 139, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, r * 2.2 * pulse, 0, Math.PI * 2);
    ctx.fill();

    // Rotate toward movement direction
    ctx.rotate(player.facingAngle);

    // Diamond heliostat crest
    ctx.beginPath();
    ctx.moveTo(r * 1.15, 0);
    ctx.lineTo(0, -r * 0.78);
    ctx.lineTo(-r * 0.95, 0);
    ctx.lineTo(0, r * 0.78);
    ctx.closePath();

    const bodyGrad = ctx.createLinearGradient(-r, 0, r, 0);
    bodyGrad.addColorStop(0, "#b57a29");
    bodyGrad.addColorStop(0.5, "#f8dfa0");
    bodyGrad.addColorStop(1, "#fff8e1");
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    ctx.lineWidth = 2;
    ctx.strokeStyle = "#1a132b";
    ctx.stroke();

    // Inner bright core
    ctx.beginPath();
    ctx.arc(r * 0.15, 0, r * 0.28, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();

    ctx.restore();
  }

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

  function formatTime(sec) {
    const whole = Math.max(0, Math.ceil(sec));
    const m = Math.floor(whole / 60);
    const s = whole % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  // Cached HUD values to avoid redundant DOM writes every frame
  const hudCache = { level: "", score: "", timer: "", section: "", collectors: "", mirrors: "" };

  function updateHUD() {
    const levelText = LEVELS[state.level]?.roman || String(state.level);
    if (hudCache.level !== levelText) {
      hudCache.level = levelText;
      levelDisplay.textContent = levelText;
    }

    const scoreText = `${state.luminance}%`;
    if (hudCache.score !== scoreText) {
      hudCache.score = scoreText;
      scoreDisplay.textContent = scoreText;
    }

    if (timerDisplay) {
      const timerText = `Time: ${formatTime(state.timeRemaining)}`;
      if (hudCache.timer !== timerText) {
        hudCache.timer = timerText;
        timerDisplay.textContent = timerText;
      }
    }

    if (statusDisplay) {
      const plat = getActivePlatform();
      const sectionText = `Section: ${plat ? plat.name : "Pathway"}`;
      if (hudCache.section !== sectionText) {
        hudCache.section = sectionText;
        statusDisplay.textContent = sectionText;
      }
    }

    if (collectorStatusDisplay) {
      const litCount = collectors.filter((c) => c.lit || c.charge >= 0.99).length;
      const colText = `Collectors: ${litCount}/${collectors.length}`;
      if (hudCache.collectors !== colText) {
        hudCache.collectors = colText;
        collectorStatusDisplay.textContent = colText;
      }
    }

    if (mirrorStatusDisplay) {
      const mirText = `Mirrors: ${getAlignedCount()}/${mirrors.length}`;
      if (hudCache.mirrors !== mirText) {
        hudCache.mirrors = mirText;
        mirrorStatusDisplay.textContent = mirText;
      }
    }
  }

  function raySegmentIntersect(ox, oy, dx, dy, x1, y1, x2, y2) {
    const sx = x2 - x1;
    const sy = y2 - y1;
    const denom = dx * sy - dy * sx;
    if (Math.abs(denom) < 1e-6) return null;

    const qpx = x1 - ox;
    const qpy = y1 - oy;
    const t = (qpx * sy - qpy * sx) / denom;
    const u = (qpx * dy - qpy * dx) / denom;

    if (t > 1e-3 && u >= 0 && u <= 1) {
      return { t, x: ox + dx * t, y: oy + dy * t };
    }
    return null;
  }

  function rayCircleIntersect(ox, oy, dx, dy, r) {
    const a = dx * dx + dy * dy;
    const b = 2 * (ox * dx + oy * dy);
    const c = ox * ox + oy * oy - r * r;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return null;
    const t = (-b + Math.sqrt(disc)) / (2 * a);
    if (t > 1e-3) {
      return { t, x: ox + dx * t, y: oy + dy * t };
    }
    return null;
  }

  function traceSingleBeam(emitter) {
    const r = state.radius;
    const maxBounces = 10;
    let ox = emitter.x * r;
    let oy = emitter.y * r;
    let dx = emitter.dirX;
    let dy = emitter.dirY;
    const points = [{ x: ox, y: oy }];

    for (let bounce = 0; bounce < maxBounces; bounce++) {
      let closest = null;
      let hitMirror = null;

      // Check mirror shards
      for (const m of mirrors) {
        const mx = m.x * r;
        const my = m.y * r;
        const hl = m.halfLen * r;
        const tx = Math.cos(m.angle);
        const ty = Math.sin(m.angle);
        const hit = raySegmentIntersect(
          ox, oy, dx, dy,
          mx - tx * hl, my - ty * hl,
          mx + tx * hl, my + ty * hl
        );
        if (hit && (!closest || hit.t < closest.t)) {
          closest = hit;
          hitMirror = m;
        }
      }

      // Check chamber obstacle edges
      for (const obs of CHAMBER.obstacles) {
        const rect = getObstacleRect(obs);
        const edges = [
          [rect.left, rect.top, rect.right, rect.top],
          [rect.right, rect.top, rect.right, rect.bottom],
          [rect.right, rect.bottom, rect.left, rect.bottom],
          [rect.left, rect.bottom, rect.left, rect.top],
        ];
        for (const [x1, y1, x2, y2] of edges) {
          const hit = raySegmentIntersect(ox, oy, dx, dy, x1, y1, x2, y2);
          if (hit && (!closest || hit.t < closest.t)) {
            closest = hit;
            hitMirror = null;
          }
        }
      }

      // Check outer circular boundary
      const wallHit = rayCircleIntersect(ox, oy, dx, dy, r * 0.94);
      if (wallHit && (!closest || wallHit.t < closest.t)) {
        closest = wallHit;
        hitMirror = null;
      }

      if (!closest) break;
      points.push({ x: closest.x, y: closest.y });

      if (hitMirror) {
        // Reflect direction across the mirror's surface normal
        let nx = -Math.sin(hitMirror.angle);
        let ny = Math.cos(hitMirror.angle);
        const dot = dx * nx + dy * ny;
        if (dot > 0) {
          nx = -nx;
          ny = -ny;
        }
        const dDotN = dx * nx + dy * ny;
        dx = dx - 2 * dDotN * nx;
        dy = dy - 2 * dDotN * ny;
        const len = Math.hypot(dx, dy) || 1;
        dx /= len;
        dy /= len;

        ox = closest.x + dx * 0.5;
        oy = closest.y + dy * 0.5;
      } else {
        break;
      }
    }

    return points;
  }

  function traceAllBeams() {
    return getActiveEmitters().map((em) => traceSingleBeam(em));
  }

  function drawLightBeam(points, emitter) {
    if (points.length < 2) return;

    ctx.save();
    ctx.translate(state.centerX, state.centerY);

    // Outer golden glow
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, points[i].y);
    }
    ctx.strokeStyle = "rgba(255, 214, 112, 0.35)";
    ctx.lineWidth = 10;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();

    // Mid warm beam
    ctx.strokeStyle = "rgba(255, 232, 163, 0.8)";
    ctx.lineWidth = 4;
    ctx.stroke();

    // Bright white core
    ctx.strokeStyle = "#fffdf5";
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Animated directional chevrons along each beam segment
    ctx.strokeStyle = "rgba(255, 252, 225, 0.92)";
    ctx.lineWidth = 2;
    const spacing = 48;
    const travel = (state.time * 90) % spacing;
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const segDx = b.x - a.x;
      const segDy = b.y - a.y;
      const segLen = Math.hypot(segDx, segDy);
      if (segLen < 24) continue;
      const ux = segDx / segLen;
      const uy = segDy / segLen;
      const angle = Math.atan2(uy, ux);

      for (let d = travel; d < segLen - 10; d += spacing) {
        if (d < 12) continue;
        const cx = a.x + ux * d;
        const cy = a.y + uy * d;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(-6, -4.5);
        ctx.lineTo(3, 0);
        ctx.lineTo(-6, 4.5);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Flare at reflection / hit points
    for (let i = 1; i < points.length; i++) {
      const p = points[i];
      const flare = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, 14);
      flare.addColorStop(0, "rgba(255, 255, 240, 0.95)");
      flare.addColorStop(0.4, "rgba(255, 210, 100, 0.45)");
      flare.addColorStop(1, "rgba(255, 210, 100, 0)");
      ctx.fillStyle = flare;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 14, 0, Math.PI * 2);
      ctx.fill();
    }

    // Radiant sunlight source crystal
    const ex = emitter.x * state.radius;
    const ey = emitter.y * state.radius;
    const sunPulse = 1 + Math.sin(state.time * 3.5) * 0.1;

    ctx.save();
    ctx.translate(ex, ey);

    const sunHalo = ctx.createRadialGradient(0, 0, 2, 0, 0, 26 * sunPulse);
    sunHalo.addColorStop(0, "rgba(255, 250, 210, 0.95)");
    sunHalo.addColorStop(0.45, "rgba(255, 196, 61, 0.45)");
    sunHalo.addColorStop(1, "rgba(255, 196, 61, 0)");
    ctx.fillStyle = sunHalo;
    ctx.beginPath();
    ctx.arc(0, 0, 26 * sunPulse, 0, Math.PI * 2);
    ctx.fill();

    // Slowly rotating sun rays
    ctx.rotate(state.time * 0.5);
    ctx.strokeStyle = "rgba(255, 232, 163, 0.85)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 9, Math.sin(a) * 9);
      ctx.lineTo(Math.cos(a) * 16, Math.sin(a) * 16);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fillStyle = "#fff8dc";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = PALETTE.goldLine;
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  function drawMirrors() {
    const r = state.radius;
    const nearest = state.isPlaying ? getNearestMirror() : null;

    ctx.save();
    ctx.translate(state.centerX, state.centerY);

    for (const m of mirrors) {
      const mx = m.x * r;
      const my = m.y * r;
      const hl = m.halfLen * r;
      const isHighlighted = nearest === m;
      const aligned = isMirrorAligned(m);

      ctx.save();
      ctx.translate(mx, my);

      // Subtle dashed target guide when misaligned
      if (!aligned) {
        ctx.save();
        ctx.rotate(m.targetAngle);
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(-hl * 0.95, 0);
        ctx.lineTo(hl * 0.95, 0);
        ctx.strokeStyle = "rgba(244, 114, 140, 0.5)";
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      } else {
        // Soft emerald-gold halo for aligned mirrors
        ctx.beginPath();
        ctx.arc(0, 0, hl * 0.95, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(42, 179, 138, 0.14)";
        ctx.fill();
      }

      // Highlight ring & [E] prompt when player is within rotation range
      if (isHighlighted) {
        ctx.beginPath();
        ctx.arc(0, 0, hl * 1.15, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(244, 210, 139, 0.72)";
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);

        // Floating [E] interaction badge
        const badgeY = -hl * 1.35;
        ctx.fillStyle = "rgba(13, 10, 22, 0.85)";
        ctx.strokeStyle = "rgba(244, 210, 139, 0.85)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(-12, badgeY - 10, 24, 20, 5);
        ctx.fill();
        ctx.stroke();

        ctx.font = "700 11px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#fff5cc";
        ctx.fillText("E", 0, badgeY + 0.5);
      }

      ctx.rotate(m.angle);

      // Mirror base backing
      ctx.beginPath();
      ctx.moveTo(-hl, 0);
      ctx.lineTo(hl, 0);
      ctx.strokeStyle = "#1d1629";
      ctx.lineWidth = 8;
      ctx.lineCap = "round";
      ctx.stroke();

      // Reflective shard blade (emerald-gold when aligned, flashes gold on rotation)
      const bladeGrad = ctx.createLinearGradient(-hl, -3, hl, 3);
      if (m.flash > 0.1) {
        bladeGrad.addColorStop(0, "#fff8dc");
        bladeGrad.addColorStop(0.5, "#ffd666");
        bladeGrad.addColorStop(1, "#ffffff");
      } else if (aligned) {
        bladeGrad.addColorStop(0, "#34d399");
        bladeGrad.addColorStop(0.5, "#f8fafc");
        bladeGrad.addColorStop(1, "#fde68a");
      } else {
        bladeGrad.addColorStop(0, "#7dd3fc");
        bladeGrad.addColorStop(0.5, "#f8fafc");
        bladeGrad.addColorStop(1, "#f4d28b");
      }
      ctx.strokeStyle = bladeGrad;
      ctx.lineWidth = m.flash > 0.1 ? 5.5 : 4;
      ctx.stroke();

      // Center brass pivot mount (green tint if aligned, rose tint if misaligned)
      ctx.beginPath();
      ctx.arc(0, 0, m.flash > 0.1 ? 7.5 : 6, 0, Math.PI * 2);
      ctx.fillStyle = m.flash > 0.1 ? "#fff3c4" : aligned ? "#34d399" : "#f4728c";
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#1a132b";
      ctx.stroke();

      ctx.restore();
    }

    // Compact symmetry alignment status pill inside the lower rim
    const alignedCount = getAlignedCount();
    const totalCount = mirrors.length;
    const statusLabel = `${alignedCount}/${totalCount} Mirrors Aligned`;
    ctx.save();
    ctx.translate(0, r * 0.82);
    ctx.fillStyle = "rgba(13, 10, 22, 0.78)";
    ctx.strokeStyle = alignedCount === totalCount
      ? "rgba(52, 211, 153, 0.85)"
      : "rgba(244, 210, 139, 0.45)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(-72, -12, 144, 24, 12);
    ctx.fill();
    ctx.stroke();

    ctx.font = "600 11px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = alignedCount === totalCount ? "#6ee7b7" : "#f7f1e3";
    ctx.fillText(statusLabel, 0, 0.5);
    ctx.restore();

    // Expanding golden ripple rings for interaction feedback
    for (const rp of ripples) {
      const rx = rp.x * r;
      const ry = rp.y * r;
      const rr = r * (0.04 + rp.progress * 0.14);
      const alpha = 1 - rp.progress;
      ctx.beginPath();
      ctx.arc(rx, ry, rr, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 232, 163, ${alpha * 0.85})`;
      ctx.lineWidth = 3 * alpha + 0.5;
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawTutorialHint() {
    if (!state.isPlaying) return;

    const aligned = getAlignedCount() === mirrors.length;
    const collector = collectors[0];
    const complete = state.luminance >= 100;
    const nearMirror = Boolean(getNearestMirror());

    let message = "Move with WASD or Arrow Keys to the mirror";
    if (complete) {
      message = "Chamber I Complete! Sunbeam aligned";
    } else if (collector && collector.lit) {
      message = "Great! Hold the beam on the East collector";
    } else if (aligned) {
      message = "Mirror aligned! Watch the East collector";
    } else if (nearMirror) {
      message = "Press E (or Click) to rotate the mirror to the guide";
    }

    ctx.save();
    ctx.translate(state.centerX, state.centerY - state.radius * 0.78);
    ctx.font = "600 12px system-ui, -apple-system, sans-serif";
    const textW = ctx.measureText(message).width;
    const boxW = textW + 28;

    ctx.fillStyle = "rgba(13, 10, 22, 0.82)";
    ctx.strokeStyle = complete
      ? "rgba(52, 211, 153, 0.9)"
      : "rgba(244, 210, 139, 0.55)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(-boxW / 2, -14, boxW, 28, 14);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = complete ? "#6ee7b7" : "#f7f1e3";
    ctx.fillText(message, 0, 0.5);
    ctx.restore();
  }

  function render(timestamp) {
    if (!state.lastFrame) state.lastFrame = timestamp;
    const dt = Math.min((timestamp - state.lastFrame) * 0.001, 0.05);
    state.lastFrame = timestamp;
    state.time = timestamp * 0.001;

    updatePlayer(dt);
    updateUnstableTiles(dt);
    updateEffects(dt);
    const beams = traceAllBeams();
    const allSegments = [];
    for (const b of beams) {
      for (let i = 0; i < b.length - 1; i++) {
        allSegments.push(b[i], b[i + 1]);
      }
    }
    updateCollectors(dt, allSegments);

    drawBackdrop();
    drawRoseWindow();
    drawChamber();
    drawUnstableTiles();
    drawCollectors();
    const emitters = getActiveEmitters();
    beams.forEach((b, idx) => drawLightBeam(b, emitters[idx]));
    drawMirrors();
    drawPlayer();
    drawTutorialHint();
    requestAnimationFrame(render);
  }

  function setKeyState(key, isPressed) {
    switch (key.toLowerCase()) {
      case "arrowleft":
      case "a":
        keys.left = isPressed;
        return true;
      case "arrowright":
      case "d":
        keys.right = isPressed;
        return true;
      case "arrowup":
      case "w":
        keys.up = isPressed;
        return true;
      case "arrowdown":
      case "s":
        keys.down = isPressed;
        return true;
      default:
        return false;
    }
  }

  window.addEventListener("keydown", (event) => {
    if (setKeyState(event.key, true)) {
      event.preventDefault();
      return;
    }

    if (!state.isPlaying) return;
    const key = event.key.toLowerCase();
    if (key === "e" || key === " ") {
      event.preventDefault();
      rotateMirror(getNearestMirror(), 1);
    } else if (key === "q") {
      event.preventDefault();
      rotateMirror(getNearestMirror(), -1);
    }
  });

  canvas.addEventListener("click", (event) => {
    if (!state.isPlaying) return;
    const rect = canvas.getBoundingClientRect();
    const clickX = event.clientX - rect.left - state.centerX;
    const clickY = event.clientY - rect.top - state.centerY;

    for (const m of mirrors) {
      const mx = m.x * state.radius;
      const my = m.y * state.radius;
      const hitRadius = Math.max(24, m.halfLen * state.radius * 1.1);
      if (Math.hypot(clickX - mx, clickY - my) <= hitRadius) {
        rotateMirror(m, 1);
        break;
      }
    }
  });

  window.addEventListener("keyup", (event) => {
    setKeyState(event.key, false);
  });

  window.addEventListener("blur", () => {
    keys.left = false;
    keys.right = false;
    keys.up = false;
    keys.down = false;
  });

  // Basic UI interactions
  startButton.addEventListener("click", () => {
    ensureAudio();
    state.isPlaying = true;
    startOverlay.classList.add("is-hidden");
  });

  soundButton.addEventListener("click", () => {
    audio.muted = !audio.muted;
    soundButton.textContent = audio.muted ? "Sound: Off" : "Sound: On";
    if (audio.masterGain && audio.ctx) {
      audio.masterGain.gain.value = audio.muted ? 0 : 0.28;
    } else if (!audio.muted) {
      ensureAudio();
    }
  });

  nextLevelButton.addEventListener("click", () => {
    const next = LEVELS[state.level + 1] ? state.level + 1 : 1;
    loadLevel(next);
    state.isPlaying = true;
  });

  retryButton.addEventListener("click", () => {
    loadLevel(state.level);
    state.isPlaying = true;
  });

  resetButton.addEventListener("click", () => {
    state.isPlaying = false;
    loadLevel(state.level);
    startOverlay.classList.remove("is-hidden");
  });

  window.addEventListener("resize", resize);

  // Initialize
  resize();
  updateHUD();
  requestAnimationFrame(render);
})();

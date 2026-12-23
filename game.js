(() => {
  "use strict";

  const CONFIG = {
    logicalWidth: 1280,
    logicalHeight: 720,
    aspectRatio: 1280 / 720,
    symmetry: 12,
    moteCount: 34,
    radii: {
      windowOuter: 332,
      windowInnerRim: 308,
      outerPetalInner: 244,
      mosaicOuter: 238,
      mosaicInner: 176,
      socketRing: 207,
      rosetteOuter: 170,
      rosetteInner: 108,
      heliostatBezel: 96,
      heliostatCore: 44
    },
    palette: {
      bgCenter: "#11162a",
      bgMid: "#080b16",
      bgEdge: "#04050a",
      leadDark: "#090b12",
      leadMid: "#1e2438",
      brassDark: "#5e4620",
      brassMid: "#b58b3d",
      brassLight: "#e3c072",
      glowGold: "rgba(227, 192, 114, 0.35)",
      glowCyan: "rgba(104, 178, 232, 0.28)",
      glass: [
        ["rgba(38, 86, 168, 0.42)", "rgba(14, 28, 66, 0.68)"],   // Sapphire
        ["rgba(108, 52, 152, 0.38)", "rgba(38, 16, 62, 0.68)"],  // Amethyst
        ["rgba(24, 118, 108, 0.36)", "rgba(10, 42, 46, 0.68)"],  // Emerald
        ["rgba(154, 46, 74, 0.36)", "rgba(54, 14, 28, 0.68)"],   // Ruby
        ["rgba(176, 124, 38, 0.34)", "rgba(58, 38, 12, 0.68)"]   // Amber
      ]
    }
  };

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const bgCanvas = document.createElement("canvas");
  const bgCtx = bgCanvas.getContext("2d");
  const PLAYER_CONTACT_OFFSETS = [
    [0, 0],
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [Math.SQRT1_2, Math.SQRT1_2],
    [Math.SQRT1_2, -Math.SQRT1_2],
    [-Math.SQRT1_2, Math.SQRT1_2],
    [-Math.SQRT1_2, -Math.SQRT1_2]
  ];
  const RAY_EPSILON = 0.01;

  let audioContext = null;
  let audioMaster = null;
  const pendingAudioSounds = [];
  const PROGRESS_STORAGE_KEY = "kaleidoHeliostat.unlockedLevel";

  function readUnlockedLevel() {
    try {
      return window.localStorage.getItem(PROGRESS_STORAGE_KEY) === "2" ? 2 : 1;
    } catch (error) {
      console.warn("Unable to read saved level progress", error);
      return 1;
    }
  }

  function saveUnlockedLevel(level) {
    try {
      window.localStorage.setItem(PROGRESS_STORAGE_KEY, String(level));
    } catch (error) {
      console.warn("Unable to save level progress", error);
    }
  }

  const state = {
    time: 0,
    lastTimestamp: 0,
    motes: [],
    keys: new Set(),
    pointer: {
      x: 0,
      y: 0,
      inside: false,
      hoveredNode: -1,
      hoveredShard: -1,
      hoveredCenter: false,
      draggingShard: -1,
      dragOffsetX: 0,
      dragOffsetY: 0,
      dragMoved: false
    },
    heliostat: {
      angle: -Math.PI / 2,
      targetAngle: -Math.PI / 2
    },
    level: {
      number: 1,
      name: "GUIDED STARTER",
      goalHint: "Rotate or drag shards to illuminate the moving collector",
      safeFloor: true
    },
    unlockedLevel: readUnlockedLevel(),
    levelSelectOpen: false,
    selectedLevel: 1,
    selectionMessage: "",
    tutorial: {
      step: 0, // 0: move, 1: rotate shard, 2: bounce beam, 3: hit collector, 4: complete
      done: false,
      startX: 640,
      startY: 545,
      rotatedShard: false
    },
    shards: [
      { x: 640, y: 170, angle: Math.PI / 4, targetAngle: Math.PI / 4, halfLen: 28, hit: false },
      { x: 810, y: 360, angle: Math.PI / 2, targetAngle: Math.PI / 2, halfLen: 28, hit: false },
      { x: 470, y: 360, angle: Math.PI / 2, targetAngle: Math.PI / 2, halfLen: 28, hit: false }
    ],
    collectors: [
      { id: "A", angle: -Math.PI / 2, speed: 0.07, trackRadius: 290, radius: 18, charge: 0, illuminationTime: 0, goalTime: 8, hit: false, state: "unlit", color: "#8ee2ff" }
    ],
    dayProgress: 0,
    dayComplete: false,
    dayFailed: false,
    losingLight: false,
    levelElapsed: 0,
    screenShake: 0,
    screenFlash: 0,
    screenFlashColor: "#fff2c2",
    tiles: Array.from({ length: 12 }, (_, i) => {
      const step = (Math.PI * 2) / 12;
      return {
        index: i,
        a0: i * step - Math.PI / 2,
        a1: (i + 1) * step - Math.PI / 2,
        rInner: 112,
        rOuter: 174,
        state: "intact", // "intact" | "crumbling" | "destroyed"
        crumbleTimer: 0,
        crumbleDuration: 2.2
      };
    }),
    beamSegments: [],
    beamHits: [],
    beamParticles: [],
    particleEmissionTimer: 0,
    lanePaths: [[], []],
    symmetryAxes: [
      { angle: -Math.PI / 2, misalign: 0, label: "ALIGNED", color: "rgba(227, 192, 114, 0.34)" },
      { angle: 0, misalign: 0, label: "ALIGNED", color: "rgba(142, 226, 255, 0.24)" }
    ],
    nodes: Array.from({ length: CONFIG.symmetry }, (_, i) => ({
      index: i,
      angle: i * ((Math.PI * 2) / CONFIG.symmetry) - Math.PI / 2,
      active: i % 4 === 0,
      mirrorAngle: i * ((Math.PI * 2) / CONFIG.symmetry),
      targetMirrorAngle: i * ((Math.PI * 2) / CONFIG.symmetry)
    })),
    ripples: [],
    player: {
      x: 640,
      y: 360 + 185,
      vx: 0,
      vy: 0,
      radius: 15,
      speed: 250,
      accel: 1800,
      friction: 10.5,
      facing: -Math.PI / 2,
      walkPhase: 0
    }
  };

  function getCanvasCoords(e) {
    const rect = canvas.getBoundingClientRect();
    const contentWidth = Math.max(1, canvas.clientWidth);
    const contentHeight = Math.max(1, canvas.clientHeight);
    const scaleX = CONFIG.logicalWidth / contentWidth;
    const scaleY = CONFIG.logicalHeight / contentHeight;
    return {
      x: (e.clientX - rect.left - canvas.clientLeft) * scaleX,
      y: (e.clientY - rect.top - canvas.clientTop) * scaleY
    };
  }

  function interpolationFactor(dt, speed) {
    return 1 - Math.exp(-speed * dt);
  }

  function unlockAudio() {
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor) return;

    if (!audioContext) {
      audioContext = new AudioContextConstructor();
      audioMaster = audioContext.createGain();
      audioMaster.gain.value = 0.18;
      audioMaster.connect(audioContext.destination);
    }

    if (audioContext.state === "suspended") {
      audioContext.resume().then(() => {
        for (const sound of pendingAudioSounds.splice(0)) playGameSound(sound);
      }).catch((error) => {
        console.error("Unable to resume game audio", error);
      });
    }
  }

  function playTone(frequency, endFrequency, duration, volume, type = "sine", delay = 0) {
    if (!audioContext || audioContext.state !== "running") return;

    const start = audioContext.currentTime + delay;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endFrequency), start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(0.015, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain);
    gain.connect(audioMaster);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.01);
  }

  function playNoise(duration, volume, cutoff) {
    if (!audioContext || audioContext.state !== "running") return;

    const length = Math.ceil(audioContext.sampleRate * duration);
    const buffer = audioContext.createBuffer(1, length, audioContext.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      samples[i] = (Math.random() * 2 - 1) * (1 - i / length);
    }

    const source = audioContext.createBufferSource();
    const filter = audioContext.createBiquadFilter();
    const gain = audioContext.createGain();
    source.buffer = buffer;
    filter.type = "lowpass";
    filter.frequency.value = cutoff;
    gain.gain.setValueAtTime(volume, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(audioMaster);
    source.start();
    source.stop(audioContext.currentTime + duration);
  }

  function playGameSound(name) {
    if (!audioContext) return;
    if (audioContext.state !== "running") {
      if (pendingAudioSounds.length < 8) pendingAudioSounds.push(name);
      return;
    }

    if (name === "rotate") {
      playTone(440, 680, 0.09, 0.12, "triangle");
    } else if (name === "beam") {
      playTone(620, 920, 0.18, 0.1);
    } else if (name === "collector") {
      playTone(660, 880, 0.38, 0.11);
      playTone(990, 1320, 0.32, 0.055, "sine", 0.1);
    } else if (name === "crack") {
      playNoise(0.13, 0.12, 1500);
      playTone(190, 95, 0.17, 0.08, "triangle");
    } else if (name === "collapse") {
      playNoise(0.28, 0.18, 620);
      playTone(105, 42, 0.34, 0.12, "triangle");
    } else if (name === "victory") {
      playTone(523, 659, 0.42, 0.1, "sine");
      playTone(659, 784, 0.44, 0.1, "sine", 0.14);
      playTone(784, 1047, 0.62, 0.12, "sine", 0.28);
    } else if (name === "defeat") {
      playNoise(0.42, 0.15, 380);
      playTone(260, 72, 0.72, 0.14, "triangle");
    }
  }

  function getNodePosition(index) {
    const cx = CONFIG.logicalWidth * 0.5;
    const cy = CONFIG.logicalHeight * 0.5;
    const a = state.nodes[index].angle;
    return {
      x: cx + Math.cos(a) * CONFIG.radii.socketRing,
      y: cy + Math.sin(a) * CONFIG.radii.socketRing
    };
  }

  function updateHoverState() {
    if (!state.pointer.inside) {
      state.pointer.hoveredNode = -1;
      state.pointer.hoveredShard = -1;
      state.pointer.hoveredCenter = false;
      canvas.style.cursor = state.pointer.draggingShard === -1 ? "default" : "grabbing";
      return;
    }

    if (state.levelSelectOpen) {
      state.pointer.hoveredNode = -1;
      state.pointer.hoveredShard = -1;
      state.pointer.hoveredCenter = false;
      canvas.style.cursor = "pointer";
      return;
    }

    const cx = CONFIG.logicalWidth * 0.5;
    const cy = CONFIG.logicalHeight * 0.5;
    const px = state.pointer.x;
    const py = state.pointer.y;

    // Check central heliostat
    const distCenter = Math.hypot(px - cx, py - cy);
    state.pointer.hoveredCenter = distCenter <= CONFIG.radii.heliostatBezel;

    // Check reflective shards (top priority outside center)
    let hitShard = -1;
    if (!state.pointer.hoveredCenter) {
      for (let i = state.shards.length - 1; i >= 0; i--) {
        const s = state.shards[i];
        if (Math.hypot(px - s.x, py - s.y) <= s.halfLen + 8) {
          hitShard = i;
          break;
        }
      }
    }
    state.pointer.hoveredShard = hitShard;

    // Check 12 perimeter sockets
    let hitNode = -1;
    if (!state.pointer.hoveredCenter && hitShard === -1) {
      for (let i = 0; i < state.nodes.length; i++) {
        const pos = getNodePosition(i);
        if (Math.hypot(px - pos.x, py - pos.y) <= 22) {
          hitNode = i;
          break;
        }
      }
    }
    state.pointer.hoveredNode = hitNode;

    if (state.pointer.draggingShard !== -1) {
      canvas.style.cursor = "grabbing";
    } else if (hitShard !== -1) {
      canvas.style.cursor = "grab";
    } else if (state.pointer.hoveredCenter || hitNode !== -1) {
      canvas.style.cursor = "pointer";
    } else {
      canvas.style.cursor = "default";
    }
  }

  function spawnRipple(x, y, color) {
    state.ripples.push({ x, y, radius: 10, maxRadius: 48, alpha: 0.9, color });
  }

  function getTileCenter(tile) {
    const midA = (tile.a0 + tile.a1) * 0.5;
    const midR = (tile.rInner + tile.rOuter) * 0.5;
    return {
      x: CONFIG.logicalWidth * 0.5 + Math.cos(midA) * midR,
      y: CONFIG.logicalHeight * 0.5 + Math.sin(midA) * midR
    };
  }

  function triggerDefeat(x, y) {
    if (state.dayFailed || state.dayComplete) return;

    state.dayFailed = true;
    state.player.vx = 0;
    state.player.vy = 0;
    state.keys.clear();
    state.beamSegments = [];
    state.beamHits = [];
    state.screenShake = 8;
    state.screenFlash = 1;
    state.screenFlashColor = "#ff625c";
    spawnRipple(x, y, "rgba(255, 98, 92, 0.92)");
    spawnBeamParticles(x, y, "defeat", 18);
    playGameSound("defeat");
  }

  function updateRipples(dt) {
    for (let i = state.ripples.length - 1; i >= 0; i--) {
      const ripple = state.ripples[i];
      ripple.radius += 110 * dt;
      ripple.alpha -= 2.1 * dt;
      if (ripple.alpha <= 0) state.ripples.splice(i, 1);
    }
  }

  function getLevelCardBounds(level) {
    const cx = CONFIG.logicalWidth * 0.5;
    return {
      x: cx + (level === 1 ? -280 : 20),
      y: 284,
      width: 260,
      height: 174
    };
  }

  function pointInBounds(point, bounds) {
    return point.x >= bounds.x && point.x <= bounds.x + bounds.width &&
      point.y >= bounds.y && point.y <= bounds.y + bounds.height;
  }

  function handleCanvasClick(button = 0) {
    const cx = CONFIG.logicalWidth * 0.5;
    const cy = CONFIG.logicalHeight * 0.5;
    const dir = button === 2 ? -1 : 1;

    if (state.pointer.hoveredCenter) {
      state.heliostat.targetAngle += dir * (Math.PI / 6); // 30 deg step
      spawnRipple(cx, cy, CONFIG.palette.brassLight);
      playGameSound("rotate");
      return;
    }

    if (state.pointer.hoveredShard !== -1) {
      const shard = state.shards[state.pointer.hoveredShard];
      shard.targetAngle += dir * (Math.PI / 12); // 15 deg step
      state.tutorial.rotatedShard = true;
      spawnRipple(shard.x, shard.y, "#ffd27a");
      playGameSound("rotate");
      return;
    }

    if (state.pointer.hoveredNode !== -1) {
      const node = state.nodes[state.pointer.hoveredNode];
      const pos = getNodePosition(node.index);
      if (!node.active) {
        node.active = true;
      } else {
        node.targetMirrorAngle += dir * (Math.PI / 6); // 30 deg rotation
      }
      spawnRipple(pos.x, pos.y, "#8ee2ff");
    }
  }

  function setupInput() {
    const moveKeys = new Set([
      "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
      "KeyW", "KeyA", "KeyS", "KeyD"
    ]);
    const oneShotKeys = new Set(["KeyL", "KeyR", "Digit1", "Digit2", "Enter", "KeyN", "Escape"]);

    function openLevelSelection(level = state.level.number) {
      state.levelSelectOpen = true;
      state.selectedLevel = level;
      state.selectionMessage = "";
      state.keys.clear();
    }

    function selectLevel(level) {
      state.selectedLevel = level;
      if (level > state.unlockedLevel) {
        state.selectionMessage = "Complete Level 1 to unlock this level.";
        return;
      }
      loadLevel(level);
    }

    function loadLevel(num) {
      if (num === 2 && state.unlockedLevel < 2) {
        openLevelSelection(2);
        state.selectionMessage = "Complete Level 1 to unlock this level.";
        return;
      }

      state.dayProgress = 0;
      state.dayComplete = false;
      state.dayFailed = false;
      state.losingLight = false;
      state.levelElapsed = 0;
      state.screenShake = 0;
      state.screenFlash = 0;
      state.levelSelectOpen = false;
      state.selectedLevel = num;
      state.selectionMessage = "";
      state.beamSegments = [];
      state.beamHits = [];
      state.beamParticles = [];
      state.particleEmissionTimer = 0;
      state.lanePaths = [[], []];
      state.ripples = [];
      state.player.x = 640;
      state.player.y = 360 + (num === 2 ? 198 : 185);
      state.player.vx = 0;
      state.player.vy = 0;
      state.heliostat.angle = -Math.PI / 2;
      state.heliostat.targetAngle = -Math.PI / 2;

      for (const t of state.tiles) {
        t.state = "intact";
        t.crumbleTimer = 0;
        t.crumbleDuration = num === 2 ? 2.0 : 2.2;
      }

      if (num === 2) {
        state.level = {
          number: 2,
          name: "SHATTERED PRISM",
          goalHint: "Fast orbits · axes drift ±2° · vacate cracked tiles in 2s or fall",
          safeFloor: false
        };
        state.tutorial.done = true;
        state.shards = [
          { x: 640, y: 153, angle: Math.PI / 4, targetAngle: Math.PI / 4, halfLen: 26, hit: false },
          { x: 820, y: 256, angle: -Math.PI / 6, targetAngle: -Math.PI / 6, halfLen: 26, hit: false },
          { x: 820, y: 464, angle: Math.PI / 3, targetAngle: Math.PI / 3, halfLen: 26, hit: false },
          { x: 640, y: 567, angle: -Math.PI / 4, targetAngle: -Math.PI / 4, halfLen: 26, hit: false },
          { x: 460, y: 464, angle: Math.PI / 6, targetAngle: Math.PI / 6, halfLen: 26, hit: false },
          { x: 460, y: 256, angle: -Math.PI / 3, targetAngle: -Math.PI / 3, halfLen: 26, hit: false }
        ];
        state.collectors = [
          { id: "A", angle: -1.42, speed: 0.23, trackRadius: 290, radius: 17, charge: 0, illuminationTime: 0, goalTime: 10, hit: false, state: "unlit", color: "#8ee2ff" },
          { id: "B", angle: 1.78, speed: -0.2, trackRadius: 248, radius: 17, charge: 0, illuminationTime: 0, goalTime: 10, hit: false, state: "unlit", color: "#ffd27a" }
        ];
        state.symmetryAxes = [
          { angle: -Math.PI / 2, misalign: 0, label: "ALIGNED", color: "rgba(227, 192, 114, 0.34)" },
          { angle: -Math.PI / 2 + Math.PI / 3, misalign: 0.21, label: "+12°", color: "rgba(255, 116, 108, 0.52)" },
          { angle: -Math.PI / 2 + (2 * Math.PI) / 3, misalign: -0.26, label: "-15°", color: "rgba(198, 128, 255, 0.52)" }
        ];
      } else {
        state.level = {
          number: 1,
          name: "GUIDED STARTER",
          goalHint: "Rotate or drag shards to illuminate the moving collector",
          safeFloor: true
        };
        state.tutorial.step = 0;
        state.tutorial.done = false;
        state.tutorial.rotatedShard = false;
        state.tutorial.startX = state.player.x;
        state.tutorial.startY = state.player.y;
        state.shards = [
          { x: 640, y: 170, angle: Math.PI / 4, targetAngle: Math.PI / 4, halfLen: 28, hit: false },
          { x: 810, y: 360, angle: Math.PI / 2, targetAngle: Math.PI / 2, halfLen: 28, hit: false },
          { x: 470, y: 360, angle: Math.PI / 2, targetAngle: Math.PI / 2, halfLen: 28, hit: false }
        ];
        state.collectors = [
          { id: "A", angle: -Math.PI / 2, speed: 0.07, trackRadius: 290, radius: 18, charge: 0, illuminationTime: 0, goalTime: 8, hit: false, state: "unlit", color: "#8ee2ff" }
        ];
        state.symmetryAxes = [
          { angle: -Math.PI / 2, misalign: 0, label: "ALIGNED", color: "rgba(227, 192, 114, 0.34)" },
          { angle: 0, misalign: 0, label: "ALIGNED", color: "rgba(142, 226, 255, 0.24)" }
        ];
      }

      spawnRipple(CONFIG.logicalWidth * 0.5, CONFIG.logicalHeight * 0.5, CONFIG.palette.brassLight);
    }

    window.addEventListener("keydown", (e) => {
      if (e.repeat && oneShotKeys.has(e.code)) return;
      unlockAudio();
      if (state.levelSelectOpen) {
        if (e.code === "Escape" || e.code === "KeyL") {
          state.levelSelectOpen = false;
          state.selectionMessage = "";
        } else if (e.code === "ArrowLeft" || e.code === "ArrowRight") {
          state.selectedLevel = state.selectedLevel === 1 ? 2 : 1;
          state.selectionMessage = "";
        } else if (e.code === "Digit1") {
          selectLevel(1);
        } else if (e.code === "Digit2") {
          selectLevel(2);
        } else if (e.code === "Enter") {
          selectLevel(state.selectedLevel);
        }
        return;
      }

      if (e.code === "KeyL") {
        openLevelSelection();
        return;
      }
      if (moveKeys.has(e.code)) {
        e.preventDefault();
        state.keys.add(e.code);
      }
      if (e.code === "KeyR") {
        loadLevel(state.level.number);
      } else if (e.code === "Digit1") {
        loadLevel(1);
      } else if (e.code === "Digit2") {
        if (state.unlockedLevel >= 2) loadLevel(2);
        else {
          openLevelSelection(2);
          state.selectionMessage = "Complete Level 1 to unlock this level.";
        }
      } else if ((e.code === "Enter" || e.code === "KeyN") && state.dayComplete && state.level.number === 1) {
        loadLevel(2);
      }
    });

    window.addEventListener("keyup", (e) => {
      state.keys.delete(e.code);
    });

    window.addEventListener("blur", () => {
      state.keys.clear();
      state.pointer.inside = false;
      state.pointer.draggingShard = -1;
      updateHoverState();
    });

    canvas.addEventListener("contextmenu", (e) => {
      e.preventDefault();
    });

    window.addEventListener("mousemove", (e) => {
      const pos = getCanvasCoords(e);
      state.pointer.x = pos.x;
      state.pointer.y = pos.y;
      const rect = canvas.getBoundingClientRect();
      const left = rect.left + canvas.clientLeft;
      const top = rect.top + canvas.clientTop;
      state.pointer.inside = e.clientX >= left && e.clientX <= left + canvas.clientWidth &&
        e.clientY >= top && e.clientY <= top + canvas.clientHeight;

      if (state.pointer.draggingShard !== -1) {
        const s = state.shards[state.pointer.draggingShard];
        const cx = CONFIG.logicalWidth * 0.5;
        const cy = CONFIG.logicalHeight * 0.5;
        let nx = pos.x + state.pointer.dragOffsetX;
        let ny = pos.y + state.pointer.dragOffsetY;

        const dx = nx - cx;
        const dy = ny - cy;
        const dist = Math.hypot(dx, dy) || 0.0001;
        const minR = CONFIG.radii.heliostatBezel + 32;
        const maxR = CONFIG.radii.windowInnerRim - 34;

        if (dist < minR) {
          nx = cx + (dx / dist) * minR;
          ny = cy + (dy / dist) * minR;
        } else if (dist > maxR) {
          nx = cx + (dx / dist) * maxR;
          ny = cy + (dy / dist) * maxR;
        }

        if (Math.hypot(nx - s.x, ny - s.y) > 3) {
          state.pointer.dragMoved = true;
        }
        s.x = nx;
        s.y = ny;
      }

      updateHoverState();
    });

    canvas.addEventListener("mouseleave", () => {
      state.pointer.inside = false;
      updateHoverState();
    });

    canvas.addEventListener("mousedown", (e) => {
      unlockAudio();
      const pos = getCanvasCoords(e);
      state.pointer.x = pos.x;
      state.pointer.y = pos.y;
      state.pointer.inside = true;
      if (state.levelSelectOpen) {
        const leftCard = getLevelCardBounds(1);
        const rightCard = getLevelCardBounds(2);
        if (pointInBounds(pos, leftCard)) {
          selectLevel(1);
        } else if (pointInBounds(pos, rightCard)) {
          selectLevel(2);
        } else {
          state.levelSelectOpen = false;
          state.selectionMessage = "";
        }
        return;
      }
      updateHoverState();

      if (e.button === 0 && state.pointer.hoveredShard !== -1) {
        const s = state.shards[state.pointer.hoveredShard];
        state.pointer.draggingShard = state.pointer.hoveredShard;
        state.pointer.dragOffsetX = s.x - pos.x;
        state.pointer.dragOffsetY = s.y - pos.y;
        state.pointer.dragMoved = false;
        canvas.style.cursor = "grabbing";
        return;
      }

      if (e.button === 0 || e.button === 2) {
        handleCanvasClick(e.button);
      }
    });

    window.addEventListener("mouseup", (e) => {
      if (state.pointer.draggingShard !== -1) {
        const idx = state.pointer.draggingShard;
        const moved = state.pointer.dragMoved;
        state.pointer.draggingShard = -1;
        if (!moved && e.button === 0) {
          const s = state.shards[idx];
          s.targetAngle += Math.PI / 12; // 15 deg click-to-rotate
          state.tutorial.rotatedShard = true;
          spawnRipple(s.x, s.y, "#ffd27a");
          playGameSound("rotate");
        }
        updateHoverState();
      }
    });

    canvas.addEventListener("wheel", (e) => {
      unlockAudio();
      const pos = getCanvasCoords(e);
      state.pointer.x = pos.x;
      state.pointer.y = pos.y;
      state.pointer.inside = true;
      updateHoverState();
      if (state.pointer.hoveredShard !== -1) {
        e.preventDefault();
        const s = state.shards[state.pointer.hoveredShard];
        s.targetAngle += (e.deltaY > 0 ? 1 : -1) * (Math.PI / 12);
        state.tutorial.rotatedShard = true;
        playGameSound("rotate");
      } else if (state.pointer.hoveredCenter) {
        e.preventDefault();
        state.heliostat.targetAngle += (e.deltaY > 0 ? 1 : -1) * (Math.PI / 12);
        playGameSound("rotate");
      }
    }, { passive: false });
  }

  function initMotes() {
    state.motes = Array.from({ length: CONFIG.moteCount }, () => ({
      x: Math.random() * CONFIG.logicalWidth,
      y: Math.random() * CONFIG.logicalHeight,
      radius: 0.8 + Math.random() * 1.5,
      speedY: -5 - Math.random() * 10,
      driftAmp: 6 + Math.random() * 14,
      driftFreq: 0.35 + Math.random() * 0.75,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.12 + Math.random() * 0.24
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
    const cssWidth = `${Math.floor(cssW)}px`;
    const cssHeight = `${Math.floor(cssH)}px`;
    const pixelWidth = Math.floor(CONFIG.logicalWidth * dpr);
    const pixelHeight = Math.floor(CONFIG.logicalHeight * dpr);
    if (canvas.style.width !== cssWidth) canvas.style.width = cssWidth;
    if (canvas.style.height !== cssHeight) canvas.style.height = cssHeight;
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function fillGlassFacet(target, path, colorPair, cx, cy, r, highlightAlpha = 0.18) {
    const grad = target.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
    grad.addColorStop(0, colorPair[0]);
    grad.addColorStop(1, colorPair[1]);
    target.fillStyle = grad;
    target.fill(path);

    // Dark lead caming
    target.lineWidth = 3.2;
    target.strokeStyle = CONFIG.palette.leadDark;
    target.stroke(path);

    // Subtle inner luminous edge
    target.lineWidth = 1;
    target.strokeStyle = `rgba(170, 196, 240, ${highlightAlpha})`;
    target.stroke(path);
  }

  function drawGlowingRing(target, cx, cy, radius, color, coreWidth, glowWidth, alpha) {
    target.save();
    target.globalAlpha = alpha;
    target.strokeStyle = color;
    target.lineWidth = glowWidth;
    target.beginPath();
    target.arc(cx, cy, radius, 0, Math.PI * 2);
    target.stroke();

    target.globalAlpha = Math.min(1, alpha * 2.1);
    target.lineWidth = coreWidth;
    target.beginPath();
    target.arc(cx, cy, radius, 0, Math.PI * 2);
    target.stroke();
    target.restore();
  }

  function drawHudPanel(x, y, width, height, accent) {
    const gradient = ctx.createLinearGradient(x, y, x + width, y + height);
    gradient.addColorStop(0, "rgba(17, 25, 43, 0.94)");
    gradient.addColorStop(1, "rgba(6, 10, 20, 0.9)");

    ctx.fillStyle = gradient;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, 8);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "rgba(196, 220, 245, 0.12)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 10, y + 3);
    ctx.lineTo(x + width - 10, y + 3);
    ctx.stroke();
  }

  function drawWrappedHudText(text, x, y, maxWidth, lineHeight) {
    const lines = [];
    let line = "";
    for (const word of text.split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(candidate).width > maxWidth) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) lines.push(line);

    lines.forEach((textLine, index) => {
      ctx.fillText(textLine, x, y + index * lineHeight);
    });
    return lines.length;
  }

  function drawLevelSelection() {
    const cx = CONFIG.logicalWidth * 0.5;
    const cy = CONFIG.logicalHeight * 0.5;
    ctx.save();
    ctx.fillStyle = "rgba(2, 4, 11, 0.78)";
    ctx.fillRect(0, 0, CONFIG.logicalWidth, CONFIG.logicalHeight);

    const panelX = cx - 308;
    const panelY = cy - 162;
    drawHudPanel(panelX, panelY, 616, 324, "rgba(227, 192, 114, 0.78)");
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#ffe6a8";
    ctx.font = "700 16px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText("CHOOSE YOUR DESTINATION", cx, panelY + 18);
    ctx.fillStyle = "rgba(190, 216, 242, 0.8)";
    ctx.font = "500 10px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText("Choose a level to begin, replay, or advance.", cx, panelY + 43);

    const cards = [
      {
        level: 1,
        name: "GUIDED STARTER",
        objective: "Illuminate the moving collector.",
        difficulty: "DIFFICULTY · GUIDED",
        detail: "One lane · stable floor"
      },
      {
        level: 2,
        name: "SHATTERED PRISM",
        objective: "Light both collectors via split beams.",
        difficulty: "DIFFICULTY · ADVANCED",
        detail: "Fast orbits · axis drift · 2s tiles"
      }
    ];

    for (const card of cards) {
      const bounds = getLevelCardBounds(card.level);
      const locked = card.level > state.unlockedLevel;
      const hovered = state.pointer.inside && pointInBounds(state.pointer, bounds);
      ctx.fillStyle = locked ? "rgba(10, 13, 22, 0.94)" : "rgba(13, 22, 38, 0.94)";
      ctx.strokeStyle = locked
        ? hovered || state.selectedLevel === card.level
          ? "rgba(255, 150, 138, 0.82)"
          : "rgba(132, 145, 166, 0.42)"
        : hovered || state.selectedLevel === card.level
          ? card.level === 1 ? "rgba(142, 226, 255, 0.92)" : "rgba(255, 210, 122, 0.92)"
          : "rgba(181, 139, 61, 0.48)";
      ctx.lineWidth = hovered || state.selectedLevel === card.level ? 2 : 1;
      ctx.beginPath();
      ctx.roundRect(bounds.x, bounds.y, bounds.width, bounds.height, 9);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.fillStyle = locked ? "rgba(165, 177, 194, 0.7)" : card.level === 1 ? "#8ee2ff" : "#ffd27a";
      ctx.font = "700 9px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText(`LEVEL 0${card.level}`, bounds.x + 14, bounds.y + 13);
      ctx.fillStyle = locked ? "rgba(210, 218, 230, 0.65)" : "#f2f5fb";
      ctx.font = "700 13px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText(card.name, bounds.x + 14, bounds.y + 31);
      ctx.fillStyle = locked ? "rgba(180, 192, 209, 0.56)" : "rgba(190, 216, 242, 0.74)";
      ctx.font = "600 8px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText("OBJECTIVE", bounds.x + 14, bounds.y + 59);
      ctx.fillStyle = locked ? "rgba(205, 213, 225, 0.62)" : "#e8f0fc";
      ctx.font = "500 10px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText(card.objective, bounds.x + 14, bounds.y + 73);
      ctx.fillStyle = locked ? "rgba(180, 192, 209, 0.56)" : "rgba(227, 192, 114, 0.88)";
      ctx.font = "600 9px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText(card.difficulty, bounds.x + 14, bounds.y + 105);
      ctx.fillStyle = locked ? "rgba(180, 192, 209, 0.56)" : "rgba(205, 219, 239, 0.8)";
      ctx.font = "500 9px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText(card.detail, bounds.x + 14, bounds.y + 121);

      ctx.fillStyle = locked ? "rgba(255, 150, 138, 0.8)" : "rgba(158, 245, 194, 0.88)";
      ctx.font = "700 8px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText(
        locked ? "LOCKED · COMPLETE LEVEL 1" : card.level === 1 ? "AVAILABLE · CLICK OR PRESS 1" : "UNLOCKED · CLICK OR PRESS 2",
        bounds.x + 14,
        bounds.y + 151
      );
    }

    ctx.textAlign = "center";
    ctx.fillStyle = state.selectionMessage ? "#ffb5a8" : "rgba(190, 216, 242, 0.78)";
    ctx.font = "500 10px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText(state.selectionMessage || "← / → select  ·  Enter play  ·  Esc close", cx, panelY + 286);
    ctx.restore();
  }

  function drawCornerTracery(target, w, h) {
    const size = 165;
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

      const outer = new Path2D();
      outer.moveTo(0, 0);
      outer.lineTo(size, 0);
      outer.quadraticCurveTo(size * 0.36, size * 0.36, 0, size);
      outer.closePath();
      fillGlassFacet(
        target,
        outer,
        CONFIG.palette.glass[idx % CONFIG.palette.glass.length],
        size * 0.22,
        size * 0.22,
        size,
        0.12
      );

      const inner = new Path2D();
      inner.moveTo(14, 14);
      inner.lineTo(68, 14);
      inner.lineTo(42, 42);
      inner.lineTo(14, 68);
      inner.closePath();
      fillGlassFacet(
        target,
        inner,
        CONFIG.palette.glass[(idx + 2) % CONFIG.palette.glass.length],
        28,
        28,
        64,
        0.16
      );

      target.restore();
    });
  }

  function buildBackground() {
    const w = CONFIG.logicalWidth;
    const h = CONFIG.logicalHeight;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const n = CONFIG.symmetry;
    const step = (Math.PI * 2) / n;
    const R = CONFIG.radii;

    bgCanvas.width = w;
    bgCanvas.height = h;

    // 1. Deep obsidian-indigo backdrop
    const baseGrad = bgCtx.createRadialGradient(cx, cy, 40, cx, cy, w * 0.68);
    baseGrad.addColorStop(0, CONFIG.palette.bgCenter);
    baseGrad.addColorStop(0.58, CONFIG.palette.bgMid);
    baseGrad.addColorStop(1, CONFIG.palette.bgEdge);
    bgCtx.fillStyle = baseGrad;
    bgCtx.fillRect(0, 0, w, h);

    // 2. Subtle gothic lancet grid behind the rose window
    const panelCount = 12;
    const panelW = w / panelCount;
    for (let i = 0; i < panelCount; i++) {
      const x = i * panelW;
      const dist = Math.abs(i + 0.5 - panelCount / 2) / (panelCount / 2);
      bgCtx.fillStyle = i % 2 === 0
        ? `rgba(18, 28, 56, ${0.14 - dist * 0.06})`
        : `rgba(28, 18, 48, ${0.12 - dist * 0.05})`;
      bgCtx.fillRect(x, 0, panelW, h);

      bgCtx.strokeStyle = "rgba(8, 10, 18, 0.78)";
      bgCtx.lineWidth = 2;
      bgCtx.strokeRect(x, 0, panelW, h);

      // Subtle diamond leaded lattice
      bgCtx.strokeStyle = "rgba(128, 152, 210, 0.05)";
      bgCtx.lineWidth = 1;
      bgCtx.beginPath();
      bgCtx.moveTo(x, 0);
      bgCtx.lineTo(x + panelW, h * 0.5);
      bgCtx.lineTo(x, h);
      bgCtx.moveTo(x + panelW, 0);
      bgCtx.lineTo(x, h * 0.5);
      bgCtx.lineTo(x + panelW, h);
      bgCtx.stroke();
    }

    // 3. Outer dark halo behind the rose window for crisp separation
    const halo = bgCtx.createRadialGradient(cx, cy, R.windowOuter - 20, cx, cy, R.windowOuter + 110);
    halo.addColorStop(0, "rgba(70, 118, 200, 0.14)");
    halo.addColorStop(0.45, "rgba(40, 26, 80, 0.08)");
    halo.addColorStop(1, "rgba(0, 0, 0, 0)");
    bgCtx.fillStyle = halo;
    bgCtx.beginPath();
    bgCtx.arc(cx, cy, R.windowOuter + 110, 0, Math.PI * 2);
    bgCtx.fill();

    // 4. Outer pointed lancet petals
    for (let i = 0; i < n; i++) {
      const a0 = i * step - Math.PI / 2;
      const aMid = a0 + step * 0.5;
      const a1 = a0 + step;

      const petal = new Path2D();
      petal.moveTo(cx + Math.cos(a0) * R.outerPetalInner, cy + Math.sin(a0) * R.outerPetalInner);
      petal.quadraticCurveTo(
        cx + Math.cos(a0 + step * 0.18) * (R.windowInnerRim + 4),
        cy + Math.sin(a0 + step * 0.18) * (R.windowInnerRim + 4),
        cx + Math.cos(aMid) * (R.windowOuter - 4),
        cy + Math.sin(aMid) * (R.windowOuter - 4)
      );
      petal.quadraticCurveTo(
        cx + Math.cos(a1 - step * 0.18) * (R.windowInnerRim + 4),
        cy + Math.sin(a1 - step * 0.18) * (R.windowInnerRim + 4),
        cx + Math.cos(a1) * R.outerPetalInner,
        cy + Math.sin(a1) * R.outerPetalInner
      );
      petal.arc(cx, cy, R.outerPetalInner, a1, a0, true);
      petal.closePath();

      fillGlassFacet(
        bgCtx,
        petal,
        CONFIG.palette.glass[i % CONFIG.palette.glass.length],
        cx + Math.cos(aMid) * 282,
        cy + Math.sin(aMid) * 282,
        66,
        0.2
      );

      // Decorative inner trefoil wedge between petals
      const wedge = new Path2D();
      wedge.moveTo(cx + Math.cos(a0 - 0.1) * R.windowInnerRim, cy + Math.sin(a0 - 0.1) * R.windowInnerRim);
      wedge.lineTo(cx + Math.cos(a0) * (R.outerPetalInner + 38), cy + Math.sin(a0) * (R.outerPetalInner + 38));
      wedge.lineTo(cx + Math.cos(a0 + 0.1) * R.windowInnerRim, cy + Math.sin(a0 + 0.1) * R.windowInnerRim);
      wedge.closePath();
      fillGlassFacet(
        bgCtx,
        wedge,
        CONFIG.palette.glass[(i + 3) % CONFIG.palette.glass.length],
        cx + Math.cos(a0) * 290,
        cy + Math.sin(a0) * 290,
        36,
        0.16
      );
    }

    // 5. Geometric diamond/chevron mosaic ring
    for (let i = 0; i < n; i++) {
      const a0 = i * step - Math.PI / 2;
      const aMid = a0 + step * 0.5;
      const a1 = a0 + step;

      // Primary diamond facet
      const diamond = new Path2D();
      diamond.moveTo(cx + Math.cos(a0) * R.mosaicInner, cy + Math.sin(a0) * R.mosaicInner);
      diamond.lineTo(cx + Math.cos(aMid) * R.mosaicOuter, cy + Math.sin(aMid) * R.mosaicOuter);
      diamond.lineTo(cx + Math.cos(a1) * R.mosaicInner, cy + Math.sin(a1) * R.mosaicInner);
      diamond.lineTo(cx + Math.cos(aMid) * (R.mosaicInner - 12), cy + Math.sin(aMid) * (R.mosaicInner - 12));
      diamond.closePath();

      fillGlassFacet(
        bgCtx,
        diamond,
        CONFIG.palette.glass[(i + 1) % CONFIG.palette.glass.length],
        cx + Math.cos(aMid) * R.socketRing,
        cy + Math.sin(aMid) * R.socketRing,
        54,
        0.2
      );

      // Flanking triangular panes
      const triA = new Path2D();
      triA.moveTo(cx + Math.cos(a0) * R.mosaicInner, cy + Math.sin(a0) * R.mosaicInner);
      triA.lineTo(cx + Math.cos(a0) * R.mosaicOuter, cy + Math.sin(a0) * R.mosaicOuter);
      triA.lineTo(cx + Math.cos(aMid) * R.mosaicOuter, cy + Math.sin(aMid) * R.mosaicOuter);
      triA.closePath();
      fillGlassFacet(
        bgCtx,
        triA,
        CONFIG.palette.glass[(i + 4) % CONFIG.palette.glass.length],
        cx + Math.cos(a0 + step * 0.16) * 218,
        cy + Math.sin(a0 + step * 0.16) * 218,
        42,
        0.14
      );

      const triB = new Path2D();
      triB.moveTo(cx + Math.cos(a1) * R.mosaicInner, cy + Math.sin(a1) * R.mosaicInner);
      triB.lineTo(cx + Math.cos(a1) * R.mosaicOuter, cy + Math.sin(a1) * R.mosaicOuter);
      triB.lineTo(cx + Math.cos(aMid) * R.mosaicOuter, cy + Math.sin(aMid) * R.mosaicOuter);
      triB.closePath();
      fillGlassFacet(
        bgCtx,
        triB,
        CONFIG.palette.glass[(i + 2) % CONFIG.palette.glass.length],
        cx + Math.cos(a1 - step * 0.16) * 218,
        cy + Math.sin(a1 - step * 0.16) * 218,
        42,
        0.14
      );
    }

    // 6. Inner star rosette ring
    for (let i = 0; i < n; i++) {
      const a0 = i * step - Math.PI / 2;
      const aMid = a0 + step * 0.5;
      const a1 = a0 + step;

      const segment = new Path2D();
      segment.moveTo(cx + Math.cos(a0) * R.rosetteInner, cy + Math.sin(a0) * R.rosetteInner);
      segment.lineTo(cx + Math.cos(a0) * R.rosetteOuter, cy + Math.sin(a0) * R.rosetteOuter);
      segment.arc(cx, cy, R.rosetteOuter, a0, a1);
      segment.lineTo(cx + Math.cos(a1) * R.rosetteInner, cy + Math.sin(a1) * R.rosetteInner);
      segment.arc(cx, cy, R.rosetteInner, a1, a0, true);
      segment.closePath();

      fillGlassFacet(
        bgCtx,
        segment,
        CONFIG.palette.glass[(i + 3) % CONFIG.palette.glass.length],
        cx + Math.cos(aMid) * 140,
        cy + Math.sin(aMid) * 140,
        48,
        0.2
      );
    }

    // 7. Crisp radial symmetry lines (12 primary + 12 secondary)
    for (let i = 0; i < n * 2; i++) {
      const angle = i * (step * 0.5) - Math.PI / 2;
      const isPrimary = i % 2 === 0;
      const rStart = isPrimary ? R.heliostatBezel : R.rosetteInner;
      const rEnd = isPrimary ? R.windowOuter : R.windowInnerRim;

      bgCtx.beginPath();
      bgCtx.moveTo(cx + Math.cos(angle) * rStart, cy + Math.sin(angle) * rStart);
      bgCtx.lineTo(cx + Math.cos(angle) * rEnd, cy + Math.sin(angle) * rEnd);
      bgCtx.strokeStyle = isPrimary ? CONFIG.palette.leadDark : "rgba(10, 12, 20, 0.72)";
      bgCtx.lineWidth = isPrimary ? 3.5 : 1.6;
      bgCtx.stroke();

      bgCtx.beginPath();
      bgCtx.moveTo(cx + Math.cos(angle) * rStart, cy + Math.sin(angle) * rStart);
      bgCtx.lineTo(cx + Math.cos(angle) * rEnd, cy + Math.sin(angle) * rEnd);
      bgCtx.strokeStyle = isPrimary
        ? "rgba(227, 192, 114, 0.2)"
        : "rgba(130, 178, 232, 0.12)";
      bgCtx.lineWidth = 1;
      bgCtx.stroke();
    }

    // 8. Concentric structural lead rings + subtle glowing borders
    const rings = [
      { r: R.windowOuter, color: CONFIG.palette.brassLight, glow: 9, core: 2, alpha: 0.26 },
      { r: R.windowInnerRim, color: "rgba(120, 186, 240, 0.9)", glow: 6, core: 1.2, alpha: 0.16 },
      { r: R.outerPetalInner, color: CONFIG.palette.brassMid, glow: 5, core: 1.2, alpha: 0.18 },
      { r: R.mosaicOuter, color: CONFIG.palette.leadMid, glow: 4, core: 1.2, alpha: 0.24 },
      { r: R.mosaicInner, color: "rgba(120, 186, 240, 0.9)", glow: 6, core: 1.2, alpha: 0.15 },
      { r: R.rosetteOuter, color: CONFIG.palette.brassMid, glow: 5, core: 1.2, alpha: 0.18 },
      { r: R.rosetteInner, color: CONFIG.palette.brassLight, glow: 6, core: 1.4, alpha: 0.22 }
    ];

    rings.forEach(({ r, color, glow, core, alpha }) => {
      // Heavy lead caming bed
      bgCtx.beginPath();
      bgCtx.arc(cx, cy, r, 0, Math.PI * 2);
      bgCtx.lineWidth = r === R.windowOuter ? 7 : 4;
      bgCtx.strokeStyle = CONFIG.palette.leadDark;
      bgCtx.stroke();

      drawGlowingRing(bgCtx, cx, cy, r, color, core, glow, alpha);
    });

    // 9. Twelve perimeter puzzle-node sockets (clean anchors for future mechanics)
    for (let i = 0; i < n; i++) {
      const a = i * step - Math.PI / 2;
      const sx = cx + Math.cos(a) * R.socketRing;
      const sy = cy + Math.sin(a) * R.socketRing;

      bgCtx.beginPath();
      bgCtx.arc(sx, sy, 10, 0, Math.PI * 2);
      bgCtx.fillStyle = "#0a0d18";
      bgCtx.fill();
      bgCtx.lineWidth = 2;
      bgCtx.strokeStyle = CONFIG.palette.brassMid;
      bgCtx.stroke();

      bgCtx.beginPath();
      bgCtx.arc(sx, sy, 4, 0, Math.PI * 2);
      bgCtx.fillStyle = "rgba(126, 188, 240, 0.35)";
      bgCtx.fill();
    }

    // 10. Corner stained-glass tracery
    drawCornerTracery(bgCtx, w, h);

    // 11. Subtle vignette & outer brass-lead border
    const vignette = bgCtx.createRadialGradient(cx, cy, h * 0.3, cx, cy, w * 0.64);
    vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
    vignette.addColorStop(1, "rgba(2, 3, 8, 0.72)");
    bgCtx.fillStyle = vignette;
    bgCtx.fillRect(0, 0, w, h);

    bgCtx.strokeStyle = "rgba(181, 139, 61, 0.32)";
    bgCtx.lineWidth = 2;
    bgCtx.strokeRect(10, 10, w - 20, h - 20);
    bgCtx.strokeStyle = "rgba(10, 12, 20, 0.9)";
    bgCtx.lineWidth = 4;
    bgCtx.strokeRect(6, 6, w - 12, h - 12);
  }

  function drawHeliostat(cx, cy, time) {
    const R = CONFIG.radii;
    const pulse = 0.5 + 0.5 * Math.sin(time * 1.45);

    ctx.save();
    ctx.translate(cx, cy);

    // Soft ambient core glow behind the mechanism
    const glow = ctx.createRadialGradient(0, 0, 18, 0, 0, R.heliostatBezel + 42);
    glow.addColorStop(0, `rgba(227, 192, 114, ${0.24 + pulse * 0.1})`);
    glow.addColorStop(0.55, `rgba(104, 178, 232, ${0.09 + pulse * 0.05})`);
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, R.heliostatBezel + 42, 0, Math.PI * 2);
    ctx.fill();

    // Outer brass bezel housing
    const bezelGrad = ctx.createRadialGradient(0, 0, R.heliostatBezel - 18, 0, 0, R.heliostatBezel);
    bezelGrad.addColorStop(0, "#1c1f2e");
    bezelGrad.addColorStop(0.65, "#3a2e1a");
    bezelGrad.addColorStop(1, CONFIG.palette.brassMid);
    ctx.fillStyle = bezelGrad;
    ctx.beginPath();
    ctx.arc(0, 0, R.heliostatBezel, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = CONFIG.palette.leadDark;
    ctx.stroke();

    // Graduated astronomical degree ticks
    const tickCount = 48;
    for (let i = 0; i < tickCount; i++) {
      const a = (i / tickCount) * Math.PI * 2;
      const major = i % 4 === 0;
      const r0 = major ? R.heliostatBezel - 14 : R.heliostatBezel - 8;
      const r1 = R.heliostatBezel - 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.strokeStyle = major ? "rgba(227, 192, 114, 0.85)" : "rgba(227, 192, 114, 0.32)";
      ctx.lineWidth = major ? 2 : 1;
      ctx.stroke();
    }

    // Slowly rotating inner astrolabe ring
    ctx.save();
    ctx.rotate(time * 0.14);

    ctx.fillStyle = "#0b0e1a";
    ctx.beginPath();
    ctx.arc(0, 0, R.heliostatBezel - 18, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = CONFIG.palette.brassMid;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, R.heliostatBezel - 22, 0, Math.PI * 2);
    ctx.stroke();

    // Four cardinal brass struts
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * R.heliostatCore, Math.sin(a) * R.heliostatCore);
      ctx.lineTo(Math.cos(a) * (R.heliostatBezel - 22), Math.sin(a) * (R.heliostatBezel - 22));
      ctx.strokeStyle = CONFIG.palette.brassLight;
      ctx.lineWidth = 3;
      ctx.stroke();

      // Strut rivet
      const rx = Math.cos(a) * (R.heliostatBezel - 28);
      const ry = Math.sin(a) * (R.heliostatBezel - 28);
      ctx.beginPath();
      ctx.arc(rx, ry, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = CONFIG.palette.brassLight;
      ctx.fill();
    }

    ctx.restore();

    // Counter-rotating inner aperture frame
    ctx.save();
    ctx.rotate(-time * 0.22);
    ctx.strokeStyle = "rgba(130, 194, 244, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const x = Math.cos(a) * (R.heliostatCore + 12);
      const y = Math.sin(a) * (R.heliostatCore + 12);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    // Central heliostat mirror crystal
    const mirrorGrad = ctx.createRadialGradient(-10, -10, 4, 0, 0, R.heliostatCore);
    mirrorGrad.addColorStop(0, `rgba(255, 244, 206, ${0.88 + pulse * 0.1})`);
    mirrorGrad.addColorStop(0.28, "rgba(227, 192, 114, 0.72)");
    mirrorGrad.addColorStop(0.65, "rgba(74, 134, 196, 0.55)");
    mirrorGrad.addColorStop(1, "rgba(14, 22, 42, 0.96)");
    ctx.fillStyle = mirrorGrad;
    ctx.beginPath();
    ctx.arc(0, 0, R.heliostatCore, 0, Math.PI * 2);
    ctx.fill();

    // Mirror rim
    ctx.lineWidth = 3;
    ctx.strokeStyle = CONFIG.palette.brassLight;
    ctx.stroke();

    // Specular diagonal glass reflection
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, R.heliostatCore - 4, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
    ctx.beginPath();
    ctx.moveTo(-48, -10);
    ctx.lineTo(18, -50);
    ctx.lineTo(36, -32);
    ctx.lineTo(-30, 12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  function getTileAt(x, y) {
    const cx = CONFIG.logicalWidth * 0.5;
    const cy = CONFIG.logicalHeight * 0.5;
    const dx = x - cx;
    const dy = y - cy;
    const r = Math.hypot(dx, dy);
    if (state.tiles.length === 0 || r < state.tiles[0].rInner || r > state.tiles[0].rOuter) return null;

    const turn = Math.PI * 2;
    let angle = (Math.atan2(dy, dx) + Math.PI / 2) % turn;
    if (angle < 0) angle += turn;
    const idx = Math.floor((angle / turn) * state.tiles.length) % state.tiles.length;
    return state.tiles[idx];
  }

  function getPlayerTileContacts(x, y, radius) {
    const contacts = [];
    for (const [offsetX, offsetY] of PLAYER_CONTACT_OFFSETS) {
      const tile = getTileAt(x + offsetX * radius, y + offsetY * radius);
      if (tile && !contacts.includes(tile)) contacts.push(tile);
    }
    return contacts;
  }

  function updateTiles(dt) {
    for (const tile of state.tiles) {
      if (tile.state === "crumbling") {
        tile.crumbleTimer = Math.min(tile.crumbleDuration, tile.crumbleTimer + dt);
        if (tile.crumbleTimer >= tile.crumbleDuration) {
          tile.state = "destroyed";
          tile.crumbleTimer = tile.crumbleDuration;
          const { x: tx, y: ty } = getTileCenter(tile);
          spawnRipple(tx, ty, "rgba(255, 116, 108, 0.85)");
          spawnBeamParticles(tx, ty, "fracture", 12);
          state.screenShake = Math.max(state.screenShake, 2.5);
          playGameSound("collapse");
          if (getPlayerTileContacts(state.player.x, state.player.y, state.player.radius).includes(tile)) {
            triggerDefeat(tx, ty);
          }
        }
      }
    }
  }

  function drawFloorTiles() {
    const cx = CONFIG.logicalWidth * 0.5;
    const cy = CONFIG.logicalHeight * 0.5;

    ctx.save();
    for (const tile of state.tiles) {
      const progress = Math.min(1, tile.crumbleTimer / tile.crumbleDuration);
      const shake = tile.state === "crumbling"
        ? (Math.sin(state.time * 42 + tile.index) * 1.6 * progress)
        : 0;

      ctx.save();
      ctx.translate(cx + shake, cy + shake * 0.6);

      ctx.beginPath();
      ctx.arc(0, 0, tile.rOuter, tile.a0, tile.a1);
      ctx.arc(0, 0, tile.rInner, tile.a1, tile.a0, true);
      ctx.closePath();

      if (tile.state === "destroyed") {
        ctx.fillStyle = "rgba(4, 5, 10, 0.86)";
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 100, 96, 0.36)";
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else if (tile.state === "crumbling") {
        const r = Math.round(110 + 135 * progress);
        const g = Math.round(78 - 28 * progress);
        const b = Math.round(52 - 18 * progress);
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.52)`;
        ctx.fill();
        ctx.strokeStyle = `rgba(255, 138, 102, ${0.45 + progress * 0.45})`;
        ctx.lineWidth = 2;
        ctx.stroke();

        // Simple fracture lines growing with crumble progress
        const midA = (tile.a0 + tile.a1) * 0.5;
        const midR = (tile.rInner + tile.rOuter) * 0.5;
        ctx.strokeStyle = `rgba(255, 224, 178, ${0.35 + progress * 0.5})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(midA) * tile.rInner, Math.sin(midA) * tile.rInner);
        ctx.lineTo(Math.cos(midA + 0.06) * midR, Math.sin(midA + 0.06) * midR);
        ctx.lineTo(Math.cos(midA - 0.04) * tile.rOuter, Math.sin(midA - 0.04) * tile.rOuter);
        ctx.stroke();
      } else {
        ctx.fillStyle = "rgba(38, 56, 98, 0.14)";
        ctx.fill();
        ctx.strokeStyle = "rgba(181, 139, 61, 0.22)";
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }

      ctx.restore();
    }
    ctx.restore();
  }

  function updatePlayer(dt) {
    const p = state.player;
    const cx = CONFIG.logicalWidth * 0.5;
    const cy = CONFIG.logicalHeight * 0.5;
    const prevX = p.x;
    const prevY = p.y;

    let ix = 0;
    let iy = 0;
    if (state.keys.has("KeyA") || state.keys.has("ArrowLeft")) ix -= 1;
    if (state.keys.has("KeyD") || state.keys.has("ArrowRight")) ix += 1;
    if (state.keys.has("KeyW") || state.keys.has("ArrowUp")) iy -= 1;
    if (state.keys.has("KeyS") || state.keys.has("ArrowDown")) iy += 1;

    // Normalize diagonal input
    if (ix !== 0 || iy !== 0) {
      const len = Math.hypot(ix, iy);
      ix /= len;
      iy /= len;

      p.vx += ix * p.accel * dt;
      p.vy += iy * p.accel * dt;

      const curSpeed = Math.hypot(p.vx, p.vy);
      if (curSpeed > p.speed) {
        p.vx = (p.vx / curSpeed) * p.speed;
        p.vy = (p.vy / curSpeed) * p.speed;
      }

      // Smoothly turn facing direction toward movement
      const targetAngle = Math.atan2(iy, ix);
      let diff = targetAngle - p.facing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      p.facing += diff * interpolationFactor(dt, 14);
    } else {
      const damp = Math.exp(-p.friction * dt);
      p.vx *= damp;
      p.vy *= damp;
      if (Math.hypot(p.vx, p.vy) < 2) {
        p.vx = 0;
        p.vy = 0;
      }
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    // Circular collision boundaries: keep inside rose window & outside central heliostat
    const dx = p.x - cx;
    const dy = p.y - cy;
    const dist = Math.hypot(dx, dy) || 0.0001;
    const nx = dx / dist;
    const ny = dy / dist;

    const minR = CONFIG.radii.heliostatBezel + p.radius + 4;
    const maxR = CONFIG.radii.windowInnerRim - p.radius - 2;

    if (dist < minR) {
      p.x = cx + nx * minR;
      p.y = cy + ny * minR;
      const radialVel = p.vx * nx + p.vy * ny;
      if (radialVel < 0) {
        p.vx -= radialVel * nx;
        p.vy -= radialVel * ny;
      }
    } else if (dist > maxR) {
      p.x = cx + nx * maxR;
      p.y = cy + ny * maxR;
      const radialVel = p.vx * nx + p.vy * ny;
      if (radialVel > 0) {
        p.vx -= radialVel * nx;
        p.vy -= radialVel * ny;
      }
    }

    const speedMag = Math.hypot(p.vx, p.vy);
    if (speedMag > 8) {
      p.walkPhase += dt * (7 + (speedMag / p.speed) * 6);
    } else {
      p.walkPhase = 0;
    }

    // The explorer's circular footprint should contact every tile it overlaps.
    const touchedTiles = getPlayerTileContacts(p.x, p.y, p.radius);
    if (touchedTiles.some((tile) => tile.state === "destroyed")) {
      p.x = prevX;
      p.y = prevY;
      p.vx *= 0.25;
      p.vy *= 0.25;
      return;
    }

    for (const tile of touchedTiles) {
      if (tile.state === "intact" && !state.level.safeFloor) {
        tile.state = "crumbling";
        tile.crumbleTimer = 0;
        const { x: tx, y: ty } = getTileCenter(tile);
        spawnRipple(tx, ty, "rgba(255, 178, 122, 0.58)");
        spawnBeamParticles(tx, ty, "fracture", 6);
        state.screenShake = Math.max(state.screenShake, 0.8);
        playGameSound("crack");
      }
    }
  }

  function drawPlayer(time) {
    const p = state.player;
    const speedMag = Math.hypot(p.vx, p.vy);
    const moving = speedMag > 8;
    const bob = moving ? Math.sin(p.walkPhase) * 2.1 : Math.sin(time * 2.8) * 0.9;
    const sway = moving ? Math.cos(p.walkPhase) * 1.8 : 0;

    ctx.save();
    ctx.translate(p.x, p.y);

    // Subtle ground contact shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.beginPath();
    ctx.ellipse(0, 8, p.radius * 0.95, p.radius * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle lantern aura around the explorer for readability
    const aura = ctx.createRadialGradient(0, 0, 6, 0, 0, 42);
    aura.addColorStop(0, "rgba(130, 210, 255, 0.24)");
    aura.addColorStop(0.55, "rgba(227, 192, 114, 0.08)");
    aura.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 42, 0, Math.PI * 2);
    ctx.fill();

    // Rotate sprite to face movement direction
    ctx.save();
    ctx.translate(0, bob);
    ctx.rotate(p.facing);

    // Trailing explorer cloak
    ctx.fillStyle = "#264e6b";
    ctx.strokeStyle = "#0b0f1c";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(2, -10);
    ctx.quadraticCurveTo(-16, -9 + sway, -20, sway * 1.2);
    ctx.quadraticCurveTo(-16, 9 + sway, 2, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Explorer satchel/pack
    ctx.fillStyle = "#5c3f24";
    ctx.fillRect(-13, -7, 8, 14);
    ctx.strokeStyle = "#16100a";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-13, -7, 8, 14);

    // Torso & brass shoulder trim
    ctx.fillStyle = "#36739c";
    ctx.beginPath();
    ctx.ellipse(0, 0, 10, 11.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#0b0f1c";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Brass shoulder pauldrons
    ctx.fillStyle = CONFIG.palette.brassMid;
    ctx.beginPath();
    ctx.arc(1, -9, 3.6, 0, Math.PI * 2);
    ctx.arc(1, 9, 3.6, 0, Math.PI * 2);
    ctx.fill();

    // Small glowing lantern held forward-right
    ctx.fillStyle = "#e8f6ff";
    ctx.beginPath();
    ctx.arc(11, 7, 3.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = CONFIG.palette.brassLight;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Explorer hood / helmet
    ctx.fillStyle = "#e6eef8";
    ctx.beginPath();
    ctx.arc(2, 0, 7.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#182436";
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Brass visor band & glowing cyan eye slit
    ctx.fillStyle = "#16304c";
    ctx.beginPath();
    ctx.arc(4.8, 0, 4.2, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#8ee2ff";
    ctx.beginPath();
    ctx.arc(6.6, 0, 1.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    ctx.restore();
  }

  function drawInteractiveNodes() {
    for (let i = 0; i < state.nodes.length; i++) {
      const node = state.nodes[i];
      const pos = getNodePosition(i);
      const hovered = state.pointer.hoveredNode === i;

      ctx.save();
      ctx.translate(pos.x, pos.y);

      if (hovered) {
        ctx.strokeStyle = "rgba(142, 226, 255, 0.85)";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, 17, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (node.active) {
        // Active brass mirror / reflector bar
        ctx.save();
        ctx.rotate(node.mirrorAngle);
        ctx.fillStyle = "rgba(142, 226, 255, 0.22)";
        ctx.beginPath();
        ctx.arc(0, 0, 13, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = CONFIG.palette.brassLight;
        ctx.lineWidth = 4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-11, 0);
        ctx.lineTo(11, 0);
        ctx.stroke();

        ctx.strokeStyle = "#d9f4ff";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-9, -1.2);
        ctx.lineTo(9, -1.2);
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    }
  }

  function drawRipples() {
    for (const r of state.ripples) {
      ctx.save();
      ctx.globalAlpha = r.alpha;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function raySegmentIntersect(ox, oy, dx, dy, x1, y1, x2, y2) {
    const sx = x2 - x1;
    const sy = y2 - y1;
    const denom = dx * sy - dy * sx;
    if (Math.abs(denom) < 1e-8) return null;
    const qpx = x1 - ox;
    const qpy = y1 - oy;
    const t = (qpx * sy - qpy * sx) / denom;
    const u = (qpx * dy - qpy * dx) / denom;
    if (t > RAY_EPSILON && u >= -RAY_EPSILON && u <= 1 + RAY_EPSILON) {
      return { t, x: ox + dx * t, y: oy + dy * t };
    }
    return null;
  }

  function rayCircleIntersect(ox, oy, dx, dy, cx, cy, r) {
    const fx = ox - cx;
    const fy = oy - cy;
    const a = dx * dx + dy * dy;
    if (a < 1e-12) return null;
    const halfB = fx * dx + fy * dy;
    const c = fx * fx + fy * fy - r * r;
    const disc = halfB * halfB - a * c;
    if (disc < -1e-9) return null;
    const sqrtDisc = Math.sqrt(Math.max(0, disc));
    const t1 = (-halfB - sqrtDisc) / a;
    const t2 = (-halfB + sqrtDisc) / a;
    if (t1 > RAY_EPSILON) return { t: t1, x: ox + dx * t1, y: oy + dy * t1 };
    if (t2 > RAY_EPSILON) return { t: t2, x: ox + dx * t2, y: oy + dy * t2 };
    return null;
  }

  function getCollectorPos(col) {
    const cx = CONFIG.logicalWidth * 0.5;
    const cy = CONFIG.logicalHeight * 0.5;
    const r = col.trackRadius || (CONFIG.radii.windowInnerRim - 18);
    return {
      x: cx + Math.cos(col.angle) * r,
      y: cy + Math.sin(col.angle) * r
    };
  }

  function drawSplitLanes() {
    if (state.level.number !== 2) return;
    const cx = CONFIG.logicalWidth * 0.5;
    const cy = CONFIG.logicalHeight * 0.5;
    const r = CONFIG.radii.windowInnerRim - 4;

    ctx.save();
    // Subtle split-lane shading separating Lane I (right/upper) and Lane II (left/lower)
    ctx.strokeStyle = "rgba(255, 210, 122, 0.24)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 6, -Math.PI / 2 + 0.08, Math.PI / 2 - 0.08);
    ctx.stroke();

    ctx.strokeStyle = "rgba(142, 226, 255, 0.24)";
    ctx.beginPath();
    ctx.arc(cx, cy, r - 6, Math.PI / 2 + 0.08, (3 * Math.PI) / 2 - 0.08);
    ctx.stroke();

    // Subtle lane labels at the outer rim
    ctx.font = "600 10px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(255, 210, 122, 0.55)";
    ctx.fillText("LANE I", cx + r - 38, cy);
    ctx.fillStyle = "rgba(142, 226, 255, 0.55)";
    ctx.fillText("LANE II", cx - r + 38, cy);
    ctx.restore();
  }

  function drawCollectorTracks() {
    const cx = CONFIG.logicalWidth * 0.5;
    const cy = CONFIG.logicalHeight * 0.5;

    ctx.save();
    for (const col of state.collectors) {
      const r = col.trackRadius || (CONFIG.radii.windowInnerRim - 18);
      ctx.strokeStyle = "rgba(180, 204, 236, 0.16)";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  function traceLightBeam() {
    const cx = CONFIG.logicalWidth * 0.5;
    const cy = CONFIG.logicalHeight * 0.5;
    const maxBounces = 10;
    const shardSegments = state.shards.map((shard) => {
      const ux = Math.cos(shard.angle);
      const uy = Math.sin(shard.angle);
      return {
        x1: shard.x - ux * shard.halfLen,
        y1: shard.y - uy * shard.halfLen,
        x2: shard.x + ux * shard.halfLen,
        y2: shard.y + uy * shard.halfLen,
        nx: -uy,
        ny: ux
      };
    });
    const collectorPositions = state.collectors.map((collector) => getCollectorPos(collector));

    state.beamSegments = [];
    state.beamHits = [];
    for (const s of state.shards) s.hit = false;
    for (const c of state.collectors) c.hit = false;

    // Level 2 emits two opposing beams so both independent collectors can be lit simultaneously
    const emitAngles = state.level.number === 2
      ? [state.heliostat.angle, state.heliostat.angle + Math.PI]
      : [state.heliostat.angle];

    state.lanePaths = emitAngles.map(() => []);
    for (let laneIndex = 0; laneIndex < emitAngles.length; laneIndex++) {
      const startAngle = emitAngles[laneIndex];
      const lanePath = state.lanePaths[laneIndex];
      let dx = Math.cos(startAngle);
      let dy = Math.sin(startAngle);
      let ox = cx + dx * (CONFIG.radii.heliostatCore + 2);
      let oy = cy + dy * (CONFIG.radii.heliostatCore + 2);
      let lastShard = -1;

      for (let b = 0; b < maxBounces; b++) {
        let bestT = Infinity;
        let hitPoint = null;
        let hitType = "rim";
        let hitIndex = -1;
        let normal = { x: 0, y: 0 };

        // Intersect outer rose window rim
        const rimHit = rayCircleIntersect(ox, oy, dx, dy, cx, cy, CONFIG.radii.windowInnerRim);
        if (rimHit && rimHit.t < bestT) {
          bestT = rimHit.t;
          hitPoint = rimHit;
          hitType = "rim";
        }

        // Intersect reflective shards
        for (let i = 0; i < shardSegments.length; i++) {
          if (i === lastShard) continue;
          const segment = shardSegments[i];
          const hit = raySegmentIntersect(
            ox, oy, dx, dy, segment.x1, segment.y1, segment.x2, segment.y2
          );
          if (hit && hit.t < bestT) {
            bestT = hit.t;
            hitPoint = hit;
            hitType = "shard";
            hitIndex = i;
            let nx = segment.nx;
            let ny = segment.ny;
            if (dx * nx + dy * ny > 0) {
              nx = -nx;
              ny = -ny;
            }
            normal = { x: nx, y: ny };
          }
        }

        // Intersect moving collectors
        for (let i = 0; i < state.collectors.length; i++) {
          const col = state.collectors[i];
          const pos = collectorPositions[i];
          const hit = rayCircleIntersect(ox, oy, dx, dy, pos.x, pos.y, col.radius + 4);
          if (hit && hit.t < bestT) {
            bestT = hit.t;
            hitPoint = hit;
            hitType = "collector";
            hitIndex = i;
          }
        }

        if (!hitPoint) break;

        state.beamSegments.push({ x1: ox, y1: oy, x2: hitPoint.x, y2: hitPoint.y, lane: laneIndex });
        state.beamHits.push({ x: hitPoint.x, y: hitPoint.y, type: hitType, lane: laneIndex });

        if (hitType === "shard") {
          const shard = state.shards[hitIndex];
          shard.hit = true;
          lanePath.push(hitIndex);
          const dot = dx * normal.x + dy * normal.y;
          let rdx = dx - 2 * dot * normal.x;
          let rdy = dy - 2 * dot * normal.y;

          // Check if the shard lies on a misaligned symmetry axis
          const shardAngle = Math.atan2(shard.y - cy, shard.x - cx);
          for (let axisIndex = 0; axisIndex < state.symmetryAxes.length; axisIndex++) {
            const axis = state.symmetryAxes[axisIndex];
            if (Math.abs(axis.misalign) < 0.001) continue;
            const dA = Math.abs(Math.sin(shardAngle - axis.angle));
            if (dA < Math.sin(0.32)) {
              const drift = state.level.number === 2
                ? Math.sin(state.time * 1.1 + axisIndex * 1.4) * (2 * Math.PI / 180)
                : 0;
              const misalignment = axis.misalign + drift;
              const cosM = Math.cos(misalignment);
              const sinM = Math.sin(misalignment);
              const nx = rdx * cosM - rdy * sinM;
              const ny = rdx * sinM + rdy * cosM;
              rdx = nx;
              rdy = ny;
              break;
            }
          }

          const reflectedLength = Math.hypot(rdx, rdy) || 1;
          dx = rdx / reflectedLength;
          dy = rdy / reflectedLength;
          ox = hitPoint.x;
          oy = hitPoint.y;
          lastShard = hitIndex;
        } else if (hitType === "collector") {
          const requiredBounces = laneIndex === 0 ? 1 : 2;
          if (hitIndex === laneIndex && lanePath.length >= requiredBounces) {
            state.collectors[hitIndex].hit = true;
          }
          break;
        } else {
          break;
        }
      }
    }
  }

  function spawnBeamParticles(x, y, type, count = 2) {
    count = Math.min(count, 140 - state.beamParticles.length);
    if (count <= 0) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (type === "collector" ? 55 : 32) + Math.random() * 55;
      const life = type === "defeat" ? 0.6 + Math.random() * 0.5 : 0.35 + Math.random() * 0.45;
      state.beamParticles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        radius: 1.2 + Math.random() * 2,
        life,
        maxLife: life,
        color: type === "collector"
          ? "#9ef5ff"
          : type === "defeat"
            ? "#ff8178"
            : type === "fracture"
              ? "#ffb17f"
              : "#ffd884"
      });
    }
  }

  function updateBeamParticles(dt) {
    state.particleEmissionTimer += dt;
    if (state.particleEmissionTimer >= 0.08) {
      state.particleEmissionTimer %= 0.08;
      for (const hit of state.beamHits) {
        if (hit.type === "shard") {
          spawnBeamParticles(hit.x, hit.y, "shard", 1);
        } else if (hit.type === "collector") {
          spawnBeamParticles(hit.x, hit.y, "collector", 2);
        }
      }
    }

    let remaining = 0;
    for (let i = 0; i < state.beamParticles.length; i++) {
      const p = state.beamParticles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
      p.life -= dt;
      if (p.life > 0) state.beamParticles[remaining++] = p;
    }
    state.beamParticles.length = remaining;
  }

  function drawSymmetryAxes() {
    const cx = CONFIG.logicalWidth * 0.5;
    const cy = CONFIG.logicalHeight * 0.5;
    const r = CONFIG.radii.windowOuter;
    const pulse = 0.78 + 0.22 * Math.sin(state.time * 2.4);

    ctx.save();
    for (const axis of state.symmetryAxes) {
      const misaligned = Math.abs(axis.misalign) > 0.001;
      const ux = Math.cos(axis.angle);
      const uy = Math.sin(axis.angle);

      ctx.save();
      ctx.strokeStyle = axis.color;
      ctx.lineWidth = misaligned ? 2.2 : 1.4;
      ctx.globalAlpha = misaligned ? pulse : 0.7;
      ctx.setLineDash(misaligned ? [8, 6] : [14, 10]);

      ctx.beginPath();
      ctx.moveTo(cx - ux * r, cy - uy * r);
      ctx.lineTo(cx + ux * r, cy + uy * r);
      ctx.stroke();
      ctx.setLineDash([]);

      // Degree offset badge on the outer edge for misaligned axes
      if (misaligned) {
        const bx = cx + ux * (r + 22);
        const by = cy + uy * (r + 22);
        ctx.fillStyle = "rgba(10, 12, 22, 0.85)";
        ctx.strokeStyle = axis.color;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(bx - 22, by - 10, 44, 20, 6);
        ctx.fill();
        ctx.stroke();

        ctx.globalAlpha = 0.95;
        ctx.fillStyle = axis.color;
        ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(axis.label, bx, by);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  function drawBeams() {
    if (state.beamSegments.length === 0 && state.beamParticles.length === 0) return;

    const flicker = 0.92 + 0.08 * Math.sin(state.time * 11.5);

    ctx.save();
    ctx.lineCap = "round";
    ctx.globalCompositeOperation = "lighter";

    // Outer chromatic/golden aura
    ctx.strokeStyle = `rgba(255, 196, 94, ${0.18 * flicker})`;
    ctx.lineWidth = 18;
    ctx.beginPath();
    for (const seg of state.beamSegments) {
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
    }
    ctx.stroke();

    // Subtle cool prism halo
    ctx.strokeStyle = `rgba(120, 206, 255, ${0.11 * flicker})`;
    ctx.lineWidth = 10;
    ctx.beginPath();
    for (const seg of state.beamSegments) {
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
    }
    ctx.stroke();

    // Mid warm glow
    ctx.strokeStyle = `rgba(255, 224, 148, ${0.58 * flicker})`;
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    for (const seg of state.beamSegments) {
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
    }
    ctx.stroke();

    // Crisp bright core
    ctx.strokeStyle = "rgba(255, 253, 240, 0.95)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const seg of state.beamSegments) {
      ctx.moveTo(seg.x1, seg.y1);
      ctx.lineTo(seg.x2, seg.y2);
    }
    ctx.stroke();

    // Keep the two split routes visually distinct while they share the same glass.
    for (let lane = 0; lane < 2; lane++) {
      ctx.strokeStyle = lane === 0
        ? "rgba(142, 226, 255, 0.78)"
        : "rgba(255, 210, 122, 0.78)";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      for (const seg of state.beamSegments) {
        if (seg.lane !== lane) continue;
        ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(seg.x2, seg.y2);
      }
      ctx.stroke();
    }

    // Traveling photon pulses along each segment
    for (let sIdx = 0; sIdx < state.beamSegments.length; sIdx++) {
      const seg = state.beamSegments[sIdx];
      const len = Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1);
      const pulseCount = Math.max(1, Math.floor(len / 95));
      for (let i = 0; i < pulseCount; i++) {
        const t = ((state.time * 1.45 + i / pulseCount + sIdx * 0.23) % 1 + 1) % 1;
        const px = seg.x1 + (seg.x2 - seg.x1) * t;
        const py = seg.y1 + (seg.y2 - seg.y1) * t;
        ctx.globalAlpha = 0.38;
        ctx.fillStyle = seg.lane === 0 ? "#8ee2ff" : "#ffd27a";
        ctx.beginPath();
        ctx.arc(px, py, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.92;
        ctx.fillStyle = "#fffef4";
        ctx.beginPath();
        ctx.arc(px, py, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // Bounce / impact flares
    for (const hit of state.beamHits) {
      const r = hit.type === "collector" ? 24 : 13;
      const g = ctx.createRadialGradient(hit.x, hit.y, 1, hit.x, hit.y, r);
      g.addColorStop(0, "rgba(255, 253, 236, 0.95)");
      g.addColorStop(0.38, hit.type === "collector" ? "rgba(130, 228, 255, 0.65)" : "rgba(255, 206, 108, 0.6)");
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(hit.x, hit.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Spark particles emitted from shard bounces and collector hits
    for (const p of state.beamParticles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha * 0.22;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawShards() {
    for (let i = 0; i < state.shards.length; i++) {
      const s = state.shards[i];
      const hovered = state.pointer.hoveredShard === i || state.pointer.draggingShard === i;

      ctx.save();
      ctx.translate(s.x, s.y);

      if (hovered) {
        ctx.strokeStyle = "rgba(255, 210, 122, 0.72)";
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, s.halfLen + 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (s.hit) {
        const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, s.halfLen + 10);
        glow.addColorStop(0, "rgba(255, 232, 168, 0.45)");
        glow.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, s.halfLen + 10, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.rotate(s.angle);

      // Brass backing bar
      ctx.fillStyle = CONFIG.palette.brassDark;
      ctx.strokeStyle = CONFIG.palette.leadDark;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-s.halfLen, -5, s.halfLen * 2, 10, 4);
      ctx.fill();
      ctx.stroke();

      // Reflective crystal glass blade
      ctx.fillStyle = s.hit ? "#fff4d0" : "#9ad6ff";
      ctx.beginPath();
      ctx.roundRect(-s.halfLen + 3, -2.5, (s.halfLen - 3) * 2, 5, 2);
      ctx.fill();

      // Center pivot gem
      ctx.fillStyle = CONFIG.palette.brassLight;
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = CONFIG.palette.leadDark;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.restore();
    }
  }

  function drawCollectors(time) {
    for (const col of state.collectors) {
      const pos = getCollectorPos(col);
      const pulse = 0.5 + 0.5 * Math.sin(time * 3.2);
      const isIlluminated = col.state === "illuminated";
      const isCharging = col.state === "charging";

      ctx.save();
      ctx.translate(pos.x, pos.y);

      // Outer halo when charging or illuminated
      if (isIlluminated || isCharging || col.charge > 0.05) {
        const haloR = isIlluminated ? col.radius + 24 : col.radius + 16;
        const g = ctx.createRadialGradient(0, 0, 5, 0, 0, haloR);
        g.addColorStop(
          0,
          isIlluminated
            ? "rgba(255, 248, 208, 0.85)"
            : isCharging
              ? "rgba(142, 226, 255, 0.55)"
              : "rgba(142, 226, 255, 0.25)"
        );
        g.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, haloR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Brass socket housing
      ctx.fillStyle = isIlluminated ? "#1d2438" : "#0e1322";
      ctx.strokeStyle = isIlluminated
        ? "#fff2c2"
        : isCharging
          ? col.color
          : CONFIG.palette.brassMid;
      ctx.lineWidth = isIlluminated ? 3 : 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, col.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner crystal rune
      ctx.fillStyle = isIlluminated ? "#fff8d8" : col.color;
      ctx.globalAlpha = isIlluminated ? 1 : isCharging ? 0.85 : 0.28 + pulse * 0.14;
      ctx.beginPath();
      ctx.moveTo(0, -col.radius * 0.58);
      ctx.lineTo(col.radius * 0.58, 0);
      ctx.lineTo(0, col.radius * 0.58);
      ctx.lineTo(-col.radius * 0.58, 0);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;

      // Radial charge progress arc
      if (col.charge > 0.01) {
        ctx.strokeStyle = isIlluminated ? "#fff2c2" : col.color;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(0, 0, col.radius + 5, -Math.PI / 2, -Math.PI / 2 + col.charge * Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  function updateTutorial() {
    if (state.level.number !== 1 || state.tutorial.done) return;
    const tut = state.tutorial;
    if (tut.step === 0) {
      const movedDist = Math.hypot(state.player.x - tut.startX, state.player.y - tut.startY);
      if (movedDist > 36) tut.step = 1;
    } else if (tut.step === 1) {
      if (tut.rotatedShard) tut.step = 2;
    } else if (tut.step === 2) {
      if (state.beamSegments.length >= 2) tut.step = 3;
    } else if (tut.step === 3) {
      if (state.collectors.some((c) => c.hit)) tut.step = 4;
    } else if (tut.step === 4) {
      if (state.dayComplete) tut.done = true;
    }
  }

  function drawTutorialOverlay(time) {
    if (state.level.number !== 1 || state.tutorial.done) return;
    const tut = state.tutorial;
    const cx = CONFIG.logicalWidth * 0.5;
    const cy = CONFIG.logicalHeight * 0.5;
    const pulse = 0.5 + 0.5 * Math.sin(time * 4.5);

    const messages = [
      "Step 1/5: Move the explorer with WASD or Arrow Keys",
      "Step 2/5: Click or scroll a reflective shard to rotate it",
      "Step 3/5: Drag a shard or click the heliostat to reflect light",
      "Step 4/5: Guide the reflected beam onto the moving collector",
      "Step 5/5: Hold illumination to complete the All-Day goal"
    ];

    // Visual target highlight ring
    let hx = null;
    let hy = null;
    let hr = 32;
    let hc = "rgba(142, 226, 255, 0.78)";

    if (tut.step === 0) {
      hx = state.player.x;
      hy = state.player.y;
      hr = 28 + pulse * 6;
    } else if (tut.step === 1 && state.shards.length > 0) {
      hx = state.shards[0].x;
      hy = state.shards[0].y;
      hr = 38 + pulse * 6;
      hc = "rgba(255, 210, 122, 0.82)";
    } else if (tut.step === 2) {
      hx = cx;
      hy = cy;
      hr = CONFIG.radii.heliostatBezel + 10 + pulse * 5;
      hc = "rgba(255, 210, 122, 0.72)";
    } else if (tut.step === 3 && state.collectors.length > 0) {
      const cpos = getCollectorPos(state.collectors[0]);
      hx = cpos.x;
      hy = cpos.y;
      hr = state.collectors[0].radius + 14 + pulse * 6;
    }

    if (hx !== null) {
      ctx.save();
      ctx.strokeStyle = hc;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(hx, hy, hr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Compact contextual instruction pill above the bottom hint
    const msg = messages[tut.step] || "";
    const pillW = Math.min(540, Math.max(320, msg.length * 7.2 + 32));
    const pillX = cx - pillW * 0.5;
    const pillY = CONFIG.logicalHeight - 68;

    ctx.save();
    ctx.fillStyle = "rgba(8, 12, 22, 0.86)";
    ctx.strokeStyle = "rgba(142, 226, 255, 0.52)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, 30, 8);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#eaf4ff";
    ctx.font = "600 12px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText(msg, cx, pillY + 15);
    ctx.restore();
  }

  function update(dt) {
    state.time += dt;
    state.screenShake = Math.max(0, state.screenShake - dt * 18);
    state.screenFlash = Math.max(0, state.screenFlash - dt * 1.8);
    if (state.levelSelectOpen) return;
    if (state.dayFailed) {
      updateBeamParticles(dt);
      updateRipples(dt);
      return;
    }

    updatePlayer(dt);
    updateTiles(dt);
    if (state.dayFailed) {
      updateBeamParticles(dt);
      updateRipples(dt);
      return;
    }
    updateTutorial();

    // Smoothly interpolate heliostat, nodes, and shard rotations
    state.heliostat.angle += (state.heliostat.targetAngle - state.heliostat.angle) * interpolationFactor(dt, 10);
    for (const node of state.nodes) {
      node.mirrorAngle += (node.targetMirrorAngle - node.mirrorAngle) * interpolationFactor(dt, 12);
    }
    for (const shard of state.shards) {
      shard.angle += (shard.targetAngle - shard.angle) * interpolationFactor(dt, 14);
    }

    // Move orbiting collectors
    for (const col of state.collectors) {
      col.angle = (col.angle + col.speed * dt) % (Math.PI * 2);
      if (col.angle < 0) col.angle += Math.PI * 2;
    }

    // Trace real-time light beam reflections
    const previousShardHits = state.shards.map((shard) => shard.hit);
    traceLightBeam();
    let beamActivated = false;
    for (let i = 0; i < state.shards.length; i++) {
      if (state.shards[i].hit && !previousShardHits[i]) {
        const shard = state.shards[i];
        spawnBeamParticles(shard.x, shard.y, "shard", 4);
        beamActivated = true;
      }
    }
    if (beamActivated) playGameSound("beam");
    updateBeamParticles(dt);

    if (!state.dayComplete) {
      state.levelElapsed += dt;
    }

    // Update collector charges, illumination timers & shared all-day progress
    const allLit = state.collectors.every((c) => c.hit);
    let totalProgress = 0;
    let anyLosing = false;
    for (const col of state.collectors) {
      const prevState = col.state;
      if (col.hit) {
        col.charge = Math.min(1, col.charge + dt * 0.9);
        if (!state.dayComplete && (state.level.number === 1 || allLit)) {
          col.illuminationTime = Math.min(col.goalTime, col.illuminationTime + dt);
        }
      } else {
        col.charge = Math.max(0, col.charge - dt * 0.12);
        if (!state.dayComplete && col.illuminationTime > 0) {
          // Penalty: tighter decay rate in Level 2
          const decayRate = state.level.number === 2 ? 0.65 : 0.22;
          col.illuminationTime = Math.max(0, col.illuminationTime - dt * decayRate);
          anyLosing = true;
        }
      }

      if (col.charge >= 0.99) {
        col.state = "illuminated";
      } else if (col.hit) {
        col.state = "charging";
      } else {
        col.state = "unlit";
      }

      if (prevState !== "illuminated" && col.state === "illuminated") {
        const pos = getCollectorPos(col);
        spawnRipple(pos.x, pos.y, "#fff2c2");
        spawnBeamParticles(pos.x, pos.y, "collector", 14);
        state.screenFlash = Math.max(state.screenFlash, 0.42);
        state.screenFlashColor = "#b8f5ff";
        playGameSound("collector");
      }

      totalProgress += col.illuminationTime / col.goalTime;
    }

    state.dayProgress = Math.min(1, totalProgress / state.collectors.length);
    state.losingLight = anyLosing && !state.dayComplete;
    if (state.dayProgress >= 1 && !state.dayComplete) {
      state.dayComplete = true;
      if (state.level.number === 1 && state.unlockedLevel < 2) {
        state.unlockedLevel = 2;
        saveUnlockedLevel(state.unlockedLevel);
      }
      spawnRipple(CONFIG.logicalWidth * 0.5, CONFIG.logicalHeight * 0.5, "#fff2c2");
      spawnBeamParticles(CONFIG.logicalWidth * 0.5, CONFIG.logicalHeight * 0.5, "collector", 24);
      state.screenShake = Math.max(state.screenShake, 1.5);
      state.screenFlash = 1;
      state.screenFlashColor = "#ffe6a8";
      playGameSound("victory");
    }

    updateRipples(dt);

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
    ctx.save();
    if (state.screenShake > 0) {
      ctx.translate(
        (Math.random() - 0.5) * state.screenShake,
        (Math.random() - 0.5) * state.screenShake
      );
    }

    // Subtle pulsing highlight on outer rose window border
    const borderPulse = 0.08 + 0.06 * Math.sin(state.time * 1.1);
    drawGlowingRing(ctx, cx, cy, CONFIG.radii.windowOuter, CONFIG.palette.brassLight, 1.5, 10, borderPulse);

    // Interactive heliostat perimeter nodes
    drawInteractiveNodes();

    // Symmetry axes & misaligned deflection guides
    drawSymmetryAxes();

    // Level 2 split-lane guides
    drawSplitLanes();

    // Crumbling stained-glass floor tiles
    drawFloorTiles();

    // Predefined collector orbital tracks
    drawCollectorTracks();

    // Real-time reflected light beam
    drawBeams();

    // Orbiting stained-glass collectors
    drawCollectors(state.time);

    // Adjustable reflective symmetry shards
    drawShards();

    // Central heliostat mechanism
    drawHeliostat(cx, cy, state.time);

    // Hover ring and pointer cue on central heliostat
    if (state.pointer.hoveredCenter) {
      ctx.save();
      ctx.strokeStyle = "rgba(227, 192, 114, 0.85)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, CONFIG.radii.heliostatBezel + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Heliostat directional pointer arrow
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(state.heliostat.angle);
    ctx.fillStyle = "rgba(255, 240, 190, 0.92)";
    ctx.beginPath();
    ctx.moveTo(CONFIG.radii.heliostatCore + 18, 0);
    ctx.lineTo(CONFIG.radii.heliostatCore + 4, -7);
    ctx.lineTo(CONFIG.radii.heliostatCore + 4, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Click feedback ripples
    drawRipples();

    // Playable explorer character
    drawPlayer(state.time);

    // Interactive Level 1 tutorial highlights & contextual prompt
    drawTutorialOverlay(state.time);

    // Ambient floating dust motes
    for (const mote of state.motes) {
      const mx = mote.x + Math.sin(state.time * mote.driftFreq + mote.phase) * mote.driftAmp;
      const flicker = 0.65 + 0.35 * Math.sin(state.time * 1.7 + mote.phase);
      ctx.fillStyle = `rgba(232, 210, 158, ${mote.alpha * flicker})`;
      ctx.beginPath();
      ctx.arc(mx, mote.y, mote.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
    if (state.screenFlash > 0) {
      ctx.save();
      ctx.globalAlpha = state.screenFlash * 0.16;
      ctx.fillStyle = state.screenFlashColor;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // Stained-glass HUD panels sit in the outer margins around the playfield.
    ctx.save();
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    const levelPanelX = 18;
    const levelPanelY = 18;
    const levelPanelWidth = 272;
    const levelPanelHeight = state.level.number === 2 ? 124 : 88;
    drawHudPanel(levelPanelX, levelPanelY, levelPanelWidth, levelPanelHeight, "rgba(181, 139, 61, 0.62)");

    ctx.fillStyle = "rgba(227, 192, 114, 0.94)";
    ctx.font = "700 10px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText(`LEVEL ${state.level.number}  ·  ${state.level.name}`, levelPanelX + 12, levelPanelY + 10);
    ctx.fillStyle = "rgba(205, 219, 239, 0.78)";
    ctx.font = "400 10px 'Segoe UI', system-ui, sans-serif";
    const hintLines = drawWrappedHudText(state.level.goalHint, levelPanelX + 12, levelPanelY + 30, levelPanelWidth - 24, 12);

    if (state.level.number === 2) {
      const routeText = (laneIndex, collectorId, requiredBounces) => {
        const path = state.lanePaths[laneIndex];
        const sequence = path.length
          ? `${path.length > 3 ? "… " : ""}${path.slice(-3).map((shardIndex) => `S${shardIndex + 1}`).join(" → ")}`
          : "aim at a shard";
        const ready = state.collectors[laneIndex].hit && path.length >= requiredBounces;
        return `LANE ${laneIndex + 1}  ${sequence} → ${collectorId}  ${Math.min(path.length, requiredBounces)}/${requiredBounces}${ready ? " · READY" : ""}`;
      };
      const routeY = levelPanelY + 30 + hintLines * 12 + 3;
      ctx.font = "500 9px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = "rgba(142, 226, 255, 0.82)";
      ctx.fillText(routeText(0, "A", 1), levelPanelX + 12, routeY);
      ctx.fillStyle = "rgba(255, 210, 122, 0.82)";
      ctx.fillText(routeText(1, "B", 2), levelPanelX + 12, routeY + 12);
    }

    const shardPanelX = levelPanelX;
    const shardPanelY = levelPanelY + levelPanelHeight + 8;
    const shardColumns = 2;
    const shardRows = Math.ceil(state.shards.length / shardColumns);
    const shardPanelHeight = 34 + shardRows * 17;
    drawHudPanel(shardPanelX, shardPanelY, levelPanelWidth, shardPanelHeight, "rgba(104, 178, 232, 0.48)");
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "rgba(142, 226, 255, 0.9)";
    ctx.font = "600 9px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText("SHARD ORIENTATIONS", shardPanelX + 12, shardPanelY + 9);
    ctx.font = "500 10px 'Segoe UI', system-ui, sans-serif";
    state.shards.forEach((shard, index) => {
      const column = Math.floor(index / shardRows);
      const row = index % shardRows;
      const angle = ((shard.angle % Math.PI) + Math.PI) % Math.PI;
      const degrees = Math.round((angle * 180) / Math.PI);
      const textX = shardPanelX + 14 + column * 124;
      const textY = shardPanelY + 25 + row * 17;
      ctx.fillStyle = shard.hit
        ? "#fff0b8"
        : index % 2 === 0
          ? "rgba(142, 226, 255, 0.76)"
          : "rgba(255, 210, 122, 0.76)";
      ctx.fillText(`S${index + 1}   ${degrees.toString().padStart(3, "0")}°`, textX, textY);
    });

    const statusPanelWidth = 250;
    const statusPanelX = w - statusPanelWidth - 18;
    const statusPanelY = 18;
    const statusPanelHeight = 72 + state.collectors.length * 38;
    const statusAccent = state.dayComplete
      ? "rgba(255, 240, 178, 0.72)"
      : state.losingLight
        ? "rgba(255, 116, 108, 0.62)"
        : "rgba(181, 139, 61, 0.58)";
    drawHudPanel(statusPanelX, statusPanelY, statusPanelWidth, statusPanelHeight, statusAccent);

    const remainingDaylight = state.collectors.reduce(
      (remaining, collector) => Math.max(remaining, collector.goalTime - collector.illuminationTime),
      0
    );
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "rgba(227, 192, 114, 0.92)";
    ctx.font = "600 9px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText("DAYLIGHT REMAINING", statusPanelX + 12, statusPanelY + 10);
    ctx.textAlign = "right";
    ctx.fillStyle = state.dayComplete ? "#fff4c8" : "#eaf4ff";
    ctx.font = "700 16px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText(`${remainingDaylight.toFixed(1)}s`, statusPanelX + statusPanelWidth - 12, statusPanelY + 7);

    const progressX = statusPanelX + 12;
    const progressY = statusPanelY + 34;
    const progressWidth = statusPanelWidth - 24;
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(190, 206, 232, 0.78)";
    ctx.font = "500 9px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText("ILLUMINATION", progressX, progressY);
    ctx.textAlign = "right";
    ctx.fillStyle = state.losingLight ? "#ff9b94" : "#d8e6f8";
    ctx.fillText(`${Math.round(state.dayProgress * 100)}%`, progressX + progressWidth, progressY);
    ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
    ctx.beginPath();
    ctx.roundRect(progressX, progressY + 14, progressWidth, 6, 3);
    ctx.fill();
    if (state.dayProgress > 0.002) {
      const progressGradient = ctx.createLinearGradient(progressX, 0, progressX + progressWidth, 0);
      progressGradient.addColorStop(0, "#8ee2ff");
      progressGradient.addColorStop(0.5, "#ffd27a");
      progressGradient.addColorStop(1, "#9ef5c2");
      ctx.fillStyle = progressGradient;
      ctx.beginPath();
      ctx.roundRect(progressX, progressY + 14, Math.max(6, progressWidth * state.dayProgress), 6, 3);
      ctx.fill();
    }

    state.collectors.forEach((collector, index) => {
      const rowX = statusPanelX + 10;
      const rowY = statusPanelY + 62 + index * 38;
      const rowWidth = statusPanelWidth - 20;
      const rowProgress = Math.min(1, collector.illuminationTime / collector.goalTime);
      const collectorStatus = collector.hit
        ? collector.state === "illuminated" ? "STABLE" : "ON BEAM"
        : collector.illuminationTime > 0 ? "FADING" : "SEEKING";

      ctx.fillStyle = "rgba(4, 8, 16, 0.54)";
      ctx.strokeStyle = collector.color;
      ctx.globalAlpha = collector.hit || collector.illuminationTime > 0 ? 0.9 : 0.52;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(rowX, rowY, rowWidth, 32, 5);
      ctx.fill();
      ctx.stroke();
      ctx.globalAlpha = 1;

      ctx.textAlign = "left";
      ctx.fillStyle = collector.color;
      ctx.font = "700 9px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText(collector.id, rowX + 8, rowY + 6);
      ctx.fillStyle = "#e8f0fc";
      ctx.font = "500 9px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText(collectorStatus, rowX + 24, rowY + 6);
      ctx.textAlign = "right";
      ctx.fillStyle = "rgba(216, 230, 248, 0.82)";
      ctx.fillText(`${Math.round(rowProgress * 100)}%`, rowX + rowWidth - 8, rowY + 6);

      ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
      ctx.beginPath();
      ctx.roundRect(rowX + 8, rowY + 21, rowWidth - 16, 4, 2);
      ctx.fill();
      if (rowProgress > 0) {
        ctx.fillStyle = collector.color;
        ctx.beginPath();
        ctx.roundRect(rowX + 8, rowY + 21, Math.max(4, (rowWidth - 16) * rowProgress), 4, 2);
        ctx.fill();
      }
    });

    // Completion victory card
    if (state.dayComplete) {
      const cardW = 340;
      const cardH = 128;
      const cardX = cx - cardW * 0.5;
      const cardY = cy - cardH * 0.5;

      ctx.fillStyle = "rgba(7, 10, 20, 0.88)";
      ctx.strokeStyle = "rgba(255, 224, 148, 0.88)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 12);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(255, 224, 148, 0.9)";
      ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText(`LEVEL ${state.level.number}  ·  ${state.level.name}`, cx, cardY + 26);

      ctx.fillStyle = "#fff6da";
      ctx.font = "700 22px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText("VICTORY", cx, cardY + 56);

      ctx.fillStyle = "rgba(182, 226, 255, 0.88)";
      ctx.font = "500 12px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText(`Daylight Cycle Completed in ${state.levelElapsed.toFixed(1)}s`, cx, cardY + 84);

      ctx.fillStyle = "rgba(227, 192, 114, 0.82)";
      ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
      const nextPrompt = state.level.number === 1
        ? "Press Enter / N for Level 2  ·  L for Levels  ·  R to Replay"
        : "Press L for Levels  ·  R to Replay  ·  1 for Level 1";
      ctx.fillText(nextPrompt, cx, cardY + 108);
    } else if (state.dayFailed) {
      const cardW = 340;
      const cardH = 128;
      const cardX = cx - cardW * 0.5;
      const cardY = cy - cardH * 0.5;

      ctx.fillStyle = "rgba(18, 7, 14, 0.92)";
      ctx.strokeStyle = "rgba(255, 116, 108, 0.9)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 12);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(255, 178, 154, 0.94)";
      ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText(`LEVEL ${state.level.number}  ·  ${state.level.name}`, cx, cardY + 26);

      ctx.fillStyle = "#fff0e8";
      ctx.font = "700 22px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText("THE GLASS HAS FALLEN", cx, cardY + 56);

      ctx.fillStyle = "rgba(255, 198, 188, 0.86)";
      ctx.font = "500 12px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText("A floor tile collapsed beneath you", cx, cardY + 84);

      ctx.fillStyle = "rgba(255, 178, 154, 0.82)";
      ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText("Press R to replay  ·  L for levels", cx, cardY + 108);
    }

    if (state.levelSelectOpen) drawLevelSelection();

    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = "rgba(182, 198, 228, 0.56)";
    ctx.font = "500 12px 'Segoe UI', system-ui, sans-serif";
    ctx.fillText("WASD/Arrows: move  ·  Drag shards: reposition  ·  Click shard: rotate  ·  Wheel: adjust shard/source  ·  1/2: level  ·  L: levels  ·  R: replay", cx, h - 18);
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
    setupInput();
    buildBackground();
    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);
    requestAnimationFrame(loop);
  }

  init();
})();

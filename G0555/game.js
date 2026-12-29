/*
 * ============================================================================
 *  FUEL RUSH
 *  Project Code : G0555
 *  Theme        : Fuel Routing (optional dangerous side routes for fuel)
 *  Phase        : Phase 01 of 20 — Project Setup & Working Start
 * ============================================================================
 *
 *  20-PHASE ROADMAP (G0555 / fuel routing):
 *   01 [DONE] Project setup (index.html, style.css, game.js), Canvas, 2 levels, Start flow
 *   02 [NEXT] Track spline smoothing & shoulder curb refinement
 *   03 [ ]    Car steering & drift physics tuning
 *   04 [ ]    Side-route fork signage & entry speed zones
 *   05 [ ]    Fuel consumption model (throttle / idle / boost)
 *   06 [ ]    Fuel can spawn pacing & respawn feedback
 *   07 [ ]    Oil slick traction loss & skid particle polish
 *   08 [ ]    Moving hazard barriers & telegraphing warnings
 *   09 [ ]    Checkpoints, lap validation & split timer
 *   10 [ ]    Level 1 environmental storytelling (Canyon Bypass props)
 *   11 [ ]    Level 2 environmental storytelling (Night Refinery lights)
 *   12 [ ]    Headlight cones & twilight contrast pass
 *   13 [ ]    Risk-reward scoring combos & side-route bonuses
 *   14 [ ]    Low-fuel guidance indicator & critical warning cues
 *   15 [ ]    Audio engine (motor hum, boost, pickup, hazard SFX)
 *   16 [ ]    Pause / Restart / Menu state hardening
 *   17 [ ]    LocalStorage best time & high score persistence
 *   18 [ ]    Camera micro-shake, hit-stop & particle bursts
 *   19 [ ]    HUD responsiveness & accessibility polish
 *   20 [ ]    Final balancing, QA pass & release prep
 * ============================================================================
 */

(() => {
  'use strict';

  // --------------------------------------------------------------------------
  // PHASE 01: Core Constants & Canvas Setup
  // --------------------------------------------------------------------------
  const LOGICAL_WIDTH = 1100;
  const LOGICAL_HEIGHT = 680;
  const MAX_DT = 0.05;
  const FIXED_STORAGE_PREFIX = 'fuelrush_g0555_best_';

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  // Offscreen cache for static terrain/track layer (keeps rendering crisp & fast)
  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = LOGICAL_WIDTH;
  bgCanvas.height = LOGICAL_HEIGHT;
  const bgCtx = bgCanvas.getContext('2d');

  // Persistent skid mark layer cleared per race
  const skidCanvas = document.createElement('canvas');
  skidCanvas.width = LOGICAL_WIDTH;
  skidCanvas.height = LOGICAL_HEIGHT;
  const skidCtx = skidCanvas.getContext('2d');

  // DOM References
  const ui = {
    levelBadge: document.getElementById('levelBadge'),
    fuelText: document.getElementById('fuelText'),
    fuelFill: document.getElementById('fuelFill'),
    lapText: document.getElementById('lapText'),
    timeText: document.getElementById('timeText'),
    scoreText: document.getElementById('scoreText'),
    speedText: document.getElementById('speedText'),
    muteBtn: document.getElementById('muteBtn'),
    pauseBtn: document.getElementById('pauseBtn'),
    restartBtn: document.getElementById('restartBtn'),
    routeAlert: document.getElementById('routeAlert'),
    routeAlertText: document.getElementById('routeAlertText'),
    startOverlay: document.getElementById('startOverlay'),
    pauseOverlay: document.getElementById('pauseOverlay'),
    resultOverlay: document.getElementById('resultOverlay'),
    startBtn: document.getElementById('startBtn'),
    resumeBtn: document.getElementById('resumeBtn'),
    pauseRestartBtn: document.getElementById('pauseRestartBtn'),
    pauseMenuBtn: document.getElementById('pauseMenuBtn'),
    retryBtn: document.getElementById('retryBtn'),
    nextLevelBtn: document.getElementById('nextLevelBtn'),
    resultMenuBtn: document.getElementById('resultMenuBtn'),
    resultEyebrow: document.getElementById('resultEyebrow'),
    resultTitle: document.getElementById('resultTitle'),
    resultSub: document.getElementById('resultSub'),
    resTime: document.getElementById('resTime'),
    resScore: document.getElementById('resScore'),
    resFuelCount: document.getElementById('resFuelCount'),
    resBest: document.getElementById('resBest'),
    levelPills: Array.from(document.querySelectorAll('.level-pill')),
  };

  // --------------------------------------------------------------------------
  // Geometry Helpers (Polyline Signed Distance)
  // --------------------------------------------------------------------------
  function clamp(value, min, max) {
    return value < min ? min : value > max ? max : value;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function distToSegmentSq(px, py, ax, ay, bx, by) {
    const abx = bx - ax;
    const aby = by - ay;
    const lenSq = abx * abx + aby * aby;
    let t = 0;
    if (lenSq > 0.0001) {
      t = clamp(((px - ax) * abx + (py - ay) * aby) / lenSq, 0, 1);
    }
    const cx = ax + abx * t;
    const cy = ay + aby * t;
    const dx = px - cx;
    const dy = py - cy;
    return { distSq: dx * dx + dy * dy, cx, cy, t };
  }

  function closestPointOnPolyline(px, py, points, closed) {
    let bestDistSq = Infinity;
    let bestCx = points[0][0];
    let bestCy = points[0][1];
    let bestSeg = 0;
    const count = closed ? points.length : points.length - 1;

    for (let i = 0; i < count; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      const res = distToSegmentSq(px, py, a[0], a[1], b[0], b[1]);
      if (res.distSq < bestDistSq) {
        bestDistSq = res.distSq;
        bestCx = res.cx;
        bestCy = res.cy;
        bestSeg = i;
      }
    }
    return { dist: Math.sqrt(bestDistSq), cx: bestCx, cy: bestCy, seg: bestSeg };
  }

  function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const tenths = Math.floor((seconds - Math.floor(seconds)) * 10);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
  }

  // --------------------------------------------------------------------------
  // Audio Engine (Lightweight Vanilla Web Audio API)
  // --------------------------------------------------------------------------
  const audio = {
    ctx: null,
    muted: false,
    engineOsc: null,
    engineGain: null,

    ensureContext() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    },

    startEngine() {
      const c = this.ensureContext();
      if (!c || this.engineOsc) return;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = 58;
      gain.gain.value = 0.0;

      const filter = c.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 260;

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(c.destination);
      osc.start();

      this.engineOsc = osc;
      this.engineGain = gain;
    },

    updateEngine(speedRatio, boosting, active) {
      if (!this.engineOsc || !this.engineGain || !this.ctx) return;
      const now = this.ctx.currentTime;
      if (!active || this.muted) {
        this.engineGain.gain.setTargetAtTime(0, now, 0.08);
        return;
      }
      const targetFreq = 52 + speedRatio * 108 + (boosting ? 34 : 0);
      const targetGain = 0.024 + speedRatio * 0.025 + (boosting ? 0.015 : 0);
      this.engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.05);
      this.engineGain.gain.setTargetAtTime(targetGain, now, 0.06);
    },

    playTone(freqStart, freqEnd, duration, type = 'triangle', volume = 0.08) {
      const c = this.ensureContext();
      if (!c) return;
      const now = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    },

    fuelPickup() {
      this.playTone(520, 880, 0.14, 'triangle', 0.1);
      setTimeout(() => this.playTone(780, 1180, 0.16, 'sine', 0.08), 55);
    },

    hit() {
      this.playTone(150, 42, 0.18, 'sawtooth', 0.12);
    },

    lap() {
      this.playTone(440, 660, 0.13, 'triangle', 0.09);
      setTimeout(() => this.playTone(660, 880, 0.22, 'triangle', 0.09), 110);
    },

    win() {
      [523, 659, 784, 1046].forEach((f, idx) => {
        setTimeout(() => this.playTone(f, f * 1.03, 0.22, 'triangle', 0.09), idx * 95);
      });
    },

    outOfFuel() {
      this.playTone(220, 52, 0.55, 'sawtooth', 0.1);
    },

    lowFuelTick() {
      this.playTone(680, 520, 0.08, 'square', 0.032);
    },
  };

  // --------------------------------------------------------------------------
  // Level Definitions (2 Original Tracks with Optional Dangerous Side Routes)
  // --------------------------------------------------------------------------
  const LEVELS = [
    {
      id: 0,
      code: 'L1',
      name: 'Canyon Bypass',
      targetLaps: 3,
      fuelDrainBase: 3.7,
      fuelDrainIdle: 1.0,
      fuelDrainBoost: 6.4,
      maxSpeed: 315,
      nightMode: false,
      palette: {
        groundA: '#c98b5b',
        groundB: '#b47141',
        mesa: '#8f4f2b',
        mesaTop: '#d79b6c',
        scrub: '#637044',
        asphalt: '#333842',
        sideAsphalt: '#42362d',
        shoulder: '#e7d5b8',
        curbA: '#e15f2d',
        curbB: '#f4efe6',
        dash: '#f5b942',
        sideBorder: '#f59e0b',
        centerLabel: 'CANYON BYPASS',
      },
      startPos: { x: 525, y: 140, angle: 0 },
      finishLine: { x: 550, y: 140, halfLen: 64, vertical: true },
      mainHalfWidth: 54,
      mainLoop: [
        [265, 140],
        [550, 140],
        [835, 142],
        [948, 215],
        [960, 345],
        [925, 482],
        [812, 558],
        [550, 565],
        [288, 558],
        [176, 482],
        [140, 345],
        [152, 215],
      ],
      checkpoints: [
        { x: 900, y: 345, radius: 135 },
        { x: 550, y: 505, radius: 135 },
        { x: 205, y: 345, radius: 135 },
      ],
      sideRoutes: [
        {
          id: 'east-chute',
          name: 'East Fuel Chute',
          halfWidth: 31,
          points: [
            [892, 178],
            [812, 275],
            [822, 412],
            [882, 514],
          ],
          fuelNodes: [
            { x: 816, y: 298, amount: 24, bonus: 150 },
            { x: 830, y: 422, amount: 24, bonus: 150 },
          ],
          oilPatches: [{ x: 822, y: 360, rx: 28, ry: 18, angle: 1.4 }],
          hazards: [
            {
              type: 'sweeper',
              ax: 778,
              ay: 350,
              bx: 866,
              by: 350,
              radius: 15,
              speed: 1.9,
              phase: 0.4,
            },
          ],
        },
        {
          id: 'south-trench',
          name: 'South Mesa Trench',
          halfWidth: 31,
          points: [
            [745, 560],
            [648, 444],
            [452, 444],
            [355, 560],
          ],
          fuelNodes: [
            { x: 615, y: 446, amount: 25, bonus: 180 },
            { x: 482, y: 446, amount: 25, bonus: 180 },
          ],
          oilPatches: [{ x: 550, y: 446, rx: 34, ry: 17, angle: 0 }],
          hazards: [
            {
              type: 'sweeper',
              ax: 550,
              ay: 414,
              bx: 550,
              by: 480,
              radius: 15,
              speed: 2.3,
              phase: 1.1,
            },
          ],
        },
        {
          id: 'west-rim',
          name: 'West Canyon Rim',
          halfWidth: 30,
          points: [
            [212, 508],
            [282, 405],
            [274, 274],
            [214, 178],
          ],
          fuelNodes: [
            { x: 278, y: 392, amount: 24, bonus: 150 },
            { x: 272, y: 282, amount: 24, bonus: 150 },
          ],
          oilPatches: [{ x: 278, y: 336, rx: 24, ry: 16, angle: 1.5 }],
          hazards: [
            {
              type: 'sweeper',
              ax: 238,
              ay: 336,
              bx: 318,
              by: 336,
              radius: 14,
              speed: 2.0,
              phase: 2.5,
            },
          ],
        },
      ],
      props: [
        { type: 'mesa', x: 550, y: 302, rx: 145, ry: 68 },
        { type: 'mesa', x: 64, y: 66, rx: 46, ry: 28 },
        { type: 'mesa', x: 1034, y: 62, rx: 52, ry: 30 },
        { type: 'mesa', x: 1030, y: 620, rx: 56, ry: 32 },
        { type: 'mesa', x: 66, y: 618, rx: 48, ry: 30 },
        { type: 'scrub', x: 430, y: 272, r: 10 },
        { type: 'scrub', x: 668, y: 335, r: 12 },
        { type: 'scrub', x: 520, y: 650, r: 9 },
        { type: 'scrub', x: 96, y: 285, r: 11 },
        { type: 'scrub', x: 1035, y: 295, r: 10 },
        { type: 'scrub', x: 1038, y: 468, r: 9 },
      ],
    },

    // --- LEVEL 2: Night Shift Refinery ---
    {
      id: 1,
      code: 'L2',
      name: 'Night Refinery',
      targetLaps: 3,
      fuelDrainBase: 4.35,
      fuelDrainIdle: 1.25,
      fuelDrainBoost: 7.4,
      maxSpeed: 332,
      nightMode: true,
      palette: {
        groundA: '#1d2430',
        groundB: '#161b24',
        mesa: '#273142',
        mesaTop: '#334155',
        scrub: '#0ea5e9',
        asphalt: '#2a303b',
        sideAsphalt: '#34262b',
        shoulder: '#64748b',
        curbA: '#38bdf8',
        curbB: '#e2e8f0',
        dash: '#fbbf24',
        sideBorder: '#fb7185',
        centerLabel: 'NIGHT REFINERY',
      },
      startPos: { x: 525, y: 140, angle: 0 },
      finishLine: { x: 550, y: 140, halfLen: 58, vertical: true },
      mainHalfWidth: 48,
      mainLoop: [
        [258, 140],
        [550, 140],
        [848, 144],
        [960, 218],
        [925, 344],
        [964, 472],
        [846, 560],
        [550, 565],
        [256, 560],
        [140, 468],
        [182, 342],
        [142, 222],
      ],
      checkpoints: [
        { x: 880, y: 344, radius: 138 },
        { x: 550, y: 500, radius: 138 },
        { x: 222, y: 342, radius: 138 },
      ],
      sideRoutes: [
        {
          id: 'pipe-alley',
          name: 'Pipe Alley Cut',
          halfWidth: 28,
          points: [
            [898, 174],
            [808, 258],
            [828, 344],
            [806, 434],
            [890, 520],
          ],
          fuelNodes: [
            { x: 814, y: 274, amount: 26, bonus: 220 },
            { x: 812, y: 424, amount: 26, bonus: 220 },
          ],
          oilPatches: [{ x: 826, y: 344, rx: 27, ry: 18, angle: 1.5 }],
          hazards: [
            {
              type: 'sweeper',
              ax: 778,
              ay: 318,
              bx: 862,
              by: 318,
              radius: 14,
              speed: 2.55,
              phase: 0.2,
            },
            {
              type: 'sweeper',
              ax: 858,
              ay: 382,
              bx: 778,
              by: 382,
              radius: 14,
              speed: 2.4,
              phase: 1.7,
            },
          ],
        },
        {
          id: 'boiler-trench',
          name: 'Boiler Trench',
          halfWidth: 28,
          points: [
            [746, 560],
            [652, 438],
            [550, 456],
            [448, 438],
            [354, 560],
          ],
          fuelNodes: [
            { x: 628, y: 442, amount: 26, bonus: 240 },
            { x: 472, y: 442, amount: 26, bonus: 240 },
          ],
          oilPatches: [
            { x: 590, y: 448, rx: 25, ry: 15, angle: 0.2 },
            { x: 510, y: 448, rx: 25, ry: 15, angle: -0.2 },
          ],
          hazards: [
            {
              type: 'sweeper',
              ax: 550,
              ay: 416,
              bx: 550,
              by: 486,
              radius: 15,
              speed: 2.85,
              phase: 0.8,
            },
          ],
        },
        {
          id: 'tanker-cut',
          name: 'Tanker Cut',
          halfWidth: 28,
          points: [
            [208, 516],
            [292, 424],
            [272, 340],
            [290, 260],
            [212, 178],
          ],
          fuelNodes: [
            { x: 286, y: 408, amount: 26, bonus: 220 },
            { x: 286, y: 278, amount: 26, bonus: 220 },
          ],
          oilPatches: [{ x: 276, y: 342, rx: 25, ry: 16, angle: 1.5 }],
          hazards: [
            {
              type: 'sweeper',
              ax: 238,
              ay: 342,
              bx: 318,
              by: 342,
              radius: 14,
              speed: 2.65,
              phase: 2.1,
            },
          ],
        },
      ],
      props: [
        { type: 'tank', x: 485, y: 292, r: 42 },
        { type: 'tank', x: 610, y: 296, r: 36 },
        { type: 'tank', x: 552, y: 245, r: 22 },
        { type: 'tank', x: 64, y: 66, r: 28 },
        { type: 'tank', x: 1034, y: 66, r: 30 },
        { type: 'tank', x: 1032, y: 618, r: 32 },
        { type: 'tank', x: 68, y: 616, r: 30 },
      ],
    },
  ];

  // --------------------------------------------------------------------------
  // Input State
  // --------------------------------------------------------------------------
  const keys = Object.create(null);

  window.addEventListener('keydown', (e) => {
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (e.repeat) return;
    keys[code] = true;

    if (code === 'KeyM') {
      toggleMute();
    } else if (code === 'KeyP' || code === 'Escape') {
      if (state.mode === 'playing') setPaused(true);
      else if (state.mode === 'paused') setPaused(false);
    } else if (code === 'KeyR') {
      if (state.mode === 'playing' || state.mode === 'paused' || state.mode === 'gameover' || state.mode === 'win') {
        startRace(state.levelIndex);
      }
    } else if (code === 'Enter' || code === 'Space') {
      if (state.mode === 'menu') {
        startRace(state.levelIndex);
      } else if (state.mode === 'paused') {
        setPaused(false);
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });

  window.addEventListener('blur', () => {
    for (const k in keys) keys[k] = false;
  });

  // --------------------------------------------------------------------------
  // Game State
  // --------------------------------------------------------------------------
  const state = {
    mode: 'menu', // 'menu' | 'playing' | 'paused' | 'win' | 'gameover'
    levelIndex: 0,
    level: LEVELS[0],
    elapsed: 0,
    worldTime: 0,
    lap: 1,
    score: 0,
    fuel: 100,
    fuelPickups: 0,
    sideRouteTime: 0,
    inSideRoute: false,
    currentSideRouteName: '',
    onOil: false,
    offRoad: false,
    checkpointMask: 0,
    shakeTime: 0,
    shakeMag: 0,
    hitCooldown: 0,
    lowFuelTimer: 0,
    goBannerTimer: 0,
    lastFrameTime: 0,
    car: {
      x: 525,
      y: 140,
      vx: 0,
      vy: 0,
      angle: 0,
      speed: 0,
      boosting: false,
      prevX: 525,
      prevY: 140,
    },
    fuelCans: [],
    hazards: [],
    particles: [],
    popups: [],
  };

  // --------------------------------------------------------------------------
  // Best Time Storage Helpers
  // --------------------------------------------------------------------------
  function getBestTime(levelIdx) {
    try {
      const raw = localStorage.getItem(FIXED_STORAGE_PREFIX + levelIdx);
      const val = raw ? parseFloat(raw) : NaN;
      return Number.isFinite(val) ? val : null;
    } catch {
      return null;
    }
  }

  function saveBestTime(levelIdx, timeSec) {
    const prev = getBestTime(levelIdx);
    if (prev === null || timeSec < prev) {
      try {
        localStorage.setItem(FIXED_STORAGE_PREFIX + levelIdx, timeSec.toFixed(2));
      } catch {
        // Ignore storage errors in restricted environments
      }
      return true;
    }
    return false;
  }

  // --------------------------------------------------------------------------
  // Static Track & Environment Pre-Rendering
  // --------------------------------------------------------------------------
  function tracePolyline(targetCtx, points, closed) {
    if (!points.length) return;
    targetCtx.beginPath();
    targetCtx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) {
      targetCtx.lineTo(points[i][0], points[i][1]);
    }
    if (closed) targetCtx.closePath();
  }

  function buildStaticBackground(level) {
    const p = level.palette;
    bgCtx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // 1. Base terrain gradient
    const grad = bgCtx.createRadialGradient(
      LOGICAL_WIDTH * 0.5,
      LOGICAL_HEIGHT * 0.5,
      90,
      LOGICAL_WIDTH * 0.5,
      LOGICAL_HEIGHT * 0.5,
      720
    );
    grad.addColorStop(0, p.groundA);
    grad.addColorStop(1, p.groundB);
    bgCtx.fillStyle = grad;
    bgCtx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Subtle ground texture bands / grid
    bgCtx.save();
    if (level.nightMode) {
      bgCtx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
      bgCtx.lineWidth = 1;
      for (let x = 0; x < LOGICAL_WIDTH; x += 40) {
        bgCtx.beginPath();
        bgCtx.moveTo(x, 0);
        bgCtx.lineTo(x, LOGICAL_HEIGHT);
        bgCtx.stroke();
      }
      for (let y = 0; y < LOGICAL_HEIGHT; y += 40) {
        bgCtx.beginPath();
        bgCtx.moveTo(0, y);
        bgCtx.lineTo(LOGICAL_WIDTH, y);
        bgCtx.stroke();
      }
    } else {
      for (let i = 0; i < 65; i++) {
        const px = ((i * 193) % LOGICAL_WIDTH);
        const py = ((i * 97) % LOGICAL_HEIGHT);
        bgCtx.fillStyle = i % 2 === 0 ? 'rgba(92, 46, 22, 0.1)' : 'rgba(255, 225, 190, 0.08)';
        bgCtx.beginPath();
        bgCtx.ellipse(px, py, 24 + (i % 20), 6 + (i % 8), -0.15, 0, Math.PI * 2);
        bgCtx.fill();
      }
    }
    bgCtx.restore();

    // 2. Side routes under-layer (drawn beneath main road curbs so forks blend smoothly)
    bgCtx.lineCap = 'round';
    bgCtx.lineJoin = 'round';

    for (const sr of level.sideRoutes) {
      // Glowing hazard rim
      tracePolyline(bgCtx, sr.points, false);
      bgCtx.strokeStyle = p.sideBorder;
      bgCtx.lineWidth = sr.halfWidth * 2 + 12;
      bgCtx.stroke();

      // Inner dark asphalt lane
      tracePolyline(bgCtx, sr.points, false);
      bgCtx.strokeStyle = p.sideAsphalt;
      bgCtx.lineWidth = sr.halfWidth * 2;
      bgCtx.stroke();

      // Dashed hazard stripe down center
      bgCtx.save();
      bgCtx.setLineDash([12, 12]);
      tracePolyline(bgCtx, sr.points, false);
      bgCtx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
      bgCtx.lineWidth = 3;
      bgCtx.stroke();
      bgCtx.restore();
    }

    // 3. Main loop shoulder & curbs
    tracePolyline(bgCtx, level.mainLoop, true);
    bgCtx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
    bgCtx.lineWidth = level.mainHalfWidth * 2 + 24;
    bgCtx.stroke();

    tracePolyline(bgCtx, level.mainLoop, true);
    bgCtx.strokeStyle = p.curbA;
    bgCtx.lineWidth = level.mainHalfWidth * 2 + 12;
    bgCtx.stroke();

    bgCtx.save();
    bgCtx.setLineDash([22, 22]);
    tracePolyline(bgCtx, level.mainLoop, true);
    bgCtx.strokeStyle = p.curbB;
    bgCtx.lineWidth = level.mainHalfWidth * 2 + 12;
    bgCtx.stroke();
    bgCtx.restore();

    // 4. Main highway asphalt
    tracePolyline(bgCtx, level.mainLoop, true);
    bgCtx.strokeStyle = p.asphalt;
    bgCtx.lineWidth = level.mainHalfWidth * 2;
    bgCtx.stroke();

    // Side route surface pass right over fork seam so openings look inviting
    for (const sr of level.sideRoutes) {
      tracePolyline(bgCtx, sr.points, false);
      bgCtx.strokeStyle = p.sideAsphalt;
      bgCtx.lineWidth = sr.halfWidth * 2 - 4;
      bgCtx.stroke();

      bgCtx.save();
      bgCtx.setLineDash([10, 12]);
      tracePolyline(bgCtx, sr.points, false);
      bgCtx.strokeStyle = level.nightMode
        ? 'rgba(251, 113, 133, 0.5)'
        : 'rgba(245, 158, 11, 0.55)';
      bgCtx.lineWidth = 2.5;
      bgCtx.stroke();
      bgCtx.restore();
    }

    // Main highway painted dashed centerline
    bgCtx.save();
    bgCtx.setLineDash([20, 20]);
    tracePolyline(bgCtx, level.mainLoop, true);
    bgCtx.strokeStyle = p.dash;
    bgCtx.lineWidth = 3.5;
    bgCtx.stroke();
    bgCtx.restore();

    // 5. Fork "FUEL ->" stencil hints near side route entrances
    bgCtx.save();
    bgCtx.font = '800 10px Consolas, monospace';
    bgCtx.textAlign = 'center';
    bgCtx.textBaseline = 'middle';
    for (const sr of level.sideRoutes) {
      const p0 = sr.points[0];
      const p1 = sr.points[1];
      const mx = lerp(p0[0], p1[0], 0.42);
      const my = lerp(p0[1], p1[1], 0.42);
      bgCtx.fillStyle = 'rgba(20, 16, 12, 0.72)';
      bgCtx.fillRect(mx - 24, my - 9, 48, 18);
      bgCtx.strokeStyle = p.sideBorder;
      bgCtx.lineWidth = 1.2;
      bgCtx.strokeRect(mx - 24, my - 9, 48, 18);
      bgCtx.fillStyle = '#fde68a';
      bgCtx.fillText('FUEL!', mx, my + 0.5);
    }
    bgCtx.restore();

    // 6. Oil slicks inside side routes
    for (const sr of level.sideRoutes) {
      for (const oil of sr.oilPatches) {
        bgCtx.save();
        bgCtx.translate(oil.x, oil.y);
        bgCtx.rotate(oil.angle);
        const og = bgCtx.createRadialGradient(0, 0, 2, 0, 0, oil.rx);
        og.addColorStop(0, '#090b10');
        og.addColorStop(0.65, '#16202e');
        og.addColorStop(1, 'rgba(56, 189, 248, 0.45)');
        bgCtx.fillStyle = og;
        bgCtx.beginPath();
        bgCtx.ellipse(0, 0, oil.rx, oil.ry, 0, 0, Math.PI * 2);
        bgCtx.fill();
        bgCtx.strokeStyle = 'rgba(125, 211, 252, 0.35)';
        bgCtx.lineWidth = 1.5;
        bgCtx.stroke();
        bgCtx.restore();
      }
    }

    // 7. Start / Finish Checkered Line
    const fl = level.finishLine;
    const rows = 2;
    const cols = 10;
    const cellW = 10;
    const cellH = (fl.halfLen * 2) / cols;
    const xStart = fl.x - (rows * cellW) / 2;
    const yStart = fl.y - fl.halfLen;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        bgCtx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#111827';
        bgCtx.fillRect(xStart + r * cellW, yStart + c * cellH, cellW, cellH);
      }
    }
    bgCtx.strokeStyle = '#f59e0b';
    bgCtx.lineWidth = 2;
    bgCtx.strokeRect(xStart, yStart, rows * cellW, fl.halfLen * 2);

    // 8. Scenery Props (Mesas / Refinery Tanks)
    for (const prop of level.props) {
      if (prop.type === 'mesa') {
        bgCtx.save();
        bgCtx.fillStyle = 'rgba(0,0,0,0.22)';
        bgCtx.beginPath();
        bgCtx.ellipse(prop.x + 8, prop.y + 10, prop.rx, prop.ry, 0, 0, Math.PI * 2);
        bgCtx.fill();

        bgCtx.fillStyle = p.mesa;
        bgCtx.beginPath();
        bgCtx.ellipse(prop.x, prop.y, prop.rx, prop.ry, 0, 0, Math.PI * 2);
        bgCtx.fill();

        bgCtx.fillStyle = p.mesaTop;
        bgCtx.beginPath();
        bgCtx.ellipse(prop.x - 4, prop.y - 5, prop.rx * 0.78, prop.ry * 0.72, 0, 0, Math.PI * 2);
        bgCtx.fill();
        bgCtx.restore();
      } else if (prop.type === 'scrub') {
        bgCtx.fillStyle = p.scrub;
        bgCtx.beginPath();
        bgCtx.arc(prop.x, prop.y, prop.r, 0, Math.PI * 2);
        bgCtx.fill();
        bgCtx.fillStyle = 'rgba(255,255,255,0.12)';
        bgCtx.beginPath();
        bgCtx.arc(prop.x - 2, prop.y - 2, prop.r * 0.45, 0, Math.PI * 2);
        bgCtx.fill();
      } else if (prop.type === 'tank') {
        bgCtx.save();
        bgCtx.fillStyle = 'rgba(0,0,0,0.4)';
        bgCtx.beginPath();
        bgCtx.arc(prop.x + 6, prop.y + 7, prop.r, 0, Math.PI * 2);
        bgCtx.fill();

        bgCtx.fillStyle = p.mesa;
        bgCtx.beginPath();
        bgCtx.arc(prop.x, prop.y, prop.r, 0, Math.PI * 2);
        bgCtx.fill();

        bgCtx.fillStyle = p.mesaTop;
        bgCtx.beginPath();
        bgCtx.arc(prop.x - 2, prop.y - 2, prop.r * 0.82, 0, Math.PI * 2);
        bgCtx.fill();

        bgCtx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        bgCtx.lineWidth = 2;
        bgCtx.beginPath();
        bgCtx.arc(prop.x, prop.y, prop.r * 0.62, 0, Math.PI * 2);
        bgCtx.stroke();
        bgCtx.restore();
      }
    }

    // Center watermark label (positioned safely clear of side routes)
    bgCtx.save();
    bgCtx.textAlign = 'center';
    const labelY = level.nightMode ? 372 : 300;
    bgCtx.fillStyle = level.nightMode ? 'rgba(226, 232, 240, 0.45)' : 'rgba(58, 30, 14, 0.62)';
    bgCtx.font = '800 18px Impact, "Arial Narrow", sans-serif';
    bgCtx.fillText(p.centerLabel, 550, labelY);
    bgCtx.font = '700 11px Consolas, monospace';
    bgCtx.fillText('G0555 • TAKE SIDE ROUTES FOR FUEL', 550, labelY + 18);
    bgCtx.restore();

    // Subtle track border vignette
    bgCtx.strokeStyle = level.nightMode ? 'rgba(56, 189, 248, 0.25)' : 'rgba(245, 158, 11, 0.25)';
    bgCtx.lineWidth = 4;
    bgCtx.strokeRect(2, 2, LOGICAL_WIDTH - 4, LOGICAL_HEIGHT - 4);
  }

  // --------------------------------------------------------------------------
  // Reset / Initialize Level Entities
  // --------------------------------------------------------------------------
  function loadLevel(levelIndex) {
    state.levelIndex = clamp(levelIndex, 0, LEVELS.length - 1);
    state.level = LEVELS[state.levelIndex];
    buildStaticBackground(state.level);
    skidCtx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Build fuel pickups from level side routes
    state.fuelCans = [];
    for (const sr of state.level.sideRoutes) {
      for (const node of sr.fuelNodes) {
        state.fuelCans.push({
          x: node.x,
          y: node.y,
          amount: node.amount,
          bonus: node.bonus,
          routeName: sr.name,
          active: true,
          respawnTimer: 0,
        });
      }
    }

    // Build animated hazard barriers
    state.hazards = [];
    for (const sr of state.level.sideRoutes) {
      for (const hz of sr.hazards) {
        state.hazards.push({
          ...hz,
          x: (hz.ax + hz.bx) * 0.5,
          y: (hz.ay + hz.by) * 0.5,
        });
      }
    }

    // Reset car to start line
    const sp = state.level.startPos;
    state.car = {
      x: sp.x,
      y: sp.y,
      prevX: sp.x,
      prevY: sp.y,
      vx: 0,
      vy: 0,
      angle: sp.angle,
      speed: 0,
      boosting: false,
    };

    state.elapsed = 0;
    state.lap = 1;
    state.score = 0;
    state.fuel = 100;
    state.fuelPickups = 0;
    state.sideRouteTime = 0;
    state.inSideRoute = false;
    state.currentSideRouteName = '';
    state.onOil = false;
    state.offRoad = false;
    state.checkpointMask = 0;
    state.shakeTime = 0;
    state.shakeMag = 0;
    state.hitCooldown = 0;
    state.lowFuelTimer = 0;
    state.goBannerTimer = 0;
    state.particles = [];
    state.popups = [];

    // Update level pill visuals
    ui.levelPills.forEach((pill, i) => {
      pill.classList.toggle('active', i === state.levelIndex);
    });
    ui.levelBadge.textContent = `${state.level.code} • ${state.level.name}`;
    updateHUD();
  }

  // --------------------------------------------------------------------------
  // State Transitions (Working Start, Pause, Restart, Menu, End)
  // --------------------------------------------------------------------------
  function showOverlay(activeOverlay) {
    [ui.startOverlay, ui.pauseOverlay, ui.resultOverlay].forEach((el) => {
      el.classList.toggle('visible', el === activeOverlay);
    });
  }

  function startRace(levelIndex) {
    loadLevel(levelIndex);
    state.mode = 'playing';
    state.goBannerTimer = 1.05;
    showOverlay(null);
    ui.pauseBtn.disabled = false;
    ui.restartBtn.disabled = false;
    audio.ensureContext();
    audio.startEngine();
    audio.playTone(440, 660, 0.14, 'triangle', 0.08);
    spawnPopup(state.car.x, state.car.y - 26, 'GO!', '#fde68a');
  }

  function setPaused(paused) {
    if (paused && state.mode === 'playing') {
      state.mode = 'paused';
      ui.pauseBtn.textContent = 'RESUME';
      showOverlay(ui.pauseOverlay);
      audio.updateEngine(0, false, false);
    } else if (!paused && state.mode === 'paused') {
      state.mode = 'playing';
      ui.pauseBtn.textContent = 'PAUSE';
      showOverlay(null);
      state.lastFrameTime = performance.now();
    }
  }

  function returnToMenu() {
    state.mode = 'menu';
    ui.pauseBtn.textContent = 'PAUSE';
    ui.pauseBtn.disabled = true;
    ui.restartBtn.disabled = true;
    ui.routeAlert.classList.add('hidden');
    loadLevel(state.levelIndex);
    showOverlay(ui.startOverlay);
    audio.updateEngine(0, false, false);
  }

  function finishRace(won) {
    state.mode = won ? 'win' : 'gameover';
    ui.pauseBtn.disabled = true;
    ui.routeAlert.classList.add('hidden');
    audio.updateEngine(0, false, false);

    if (won) {
      const fuelBonus = Math.round(state.fuel * 10);
      state.score += fuelBonus;
      const isBest = saveBestTime(state.levelIndex, state.elapsed);
      ui.resultEyebrow.textContent = isBest ? 'NEW RECORD!' : `${state.level.code} • ${state.level.name.toUpperCase()}`;
      ui.resultTitle.textContent = 'FINISH LINE!';
      ui.resultSub.textContent = `Completed ${state.level.targetLaps} laps with ${Math.round(state.fuel)}% fuel left (+${fuelBonus} bonus).`;
      audio.win();

      const hasNext = state.levelIndex < LEVELS.length - 1;
      ui.nextLevelBtn.classList.toggle('hidden', !hasNext);
    } else {
      ui.resultEyebrow.textContent = 'TANK EMPTY';
      ui.resultTitle.textContent = 'OUT OF FUEL';
      ui.resultSub.textContent = 'Dive into the amber side routes to keep your engine alive.';
      ui.nextLevelBtn.classList.add('hidden');
      audio.outOfFuel();
    }

    const best = getBestTime(state.levelIndex);
    ui.resTime.textContent = formatTime(state.elapsed);
    ui.resScore.textContent = String(state.score);
    ui.resFuelCount.textContent = String(state.fuelPickups);
    ui.resBest.textContent = best !== null ? formatTime(best) : '--';
    showOverlay(ui.resultOverlay);
  }

  function toggleMute() {
    audio.muted = !audio.muted;
    ui.muteBtn.textContent = audio.muted ? 'SFX OFF' : 'SFX ON';
    if (audio.muted) {
      audio.updateEngine(0, false, false);
    }
  }

  // --------------------------------------------------------------------------
  // Particle & Floating Popup Helpers
  // --------------------------------------------------------------------------
  function spawnBurst(x, y, color, count = 12, speed = 130) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const mag = speed * (0.45 + Math.random() * 0.65);
      state.particles.push({
        x,
        y,
        vx: Math.cos(ang) * mag,
        vy: Math.sin(ang) * mag,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        size: 3 + Math.random() * 3,
        color,
      });
    }
  }

  function spawnPopup(x, y, text, color = '#fde68a') {
    state.popups.push({
      x,
      y,
      text,
      color,
      life: 1.0,
      maxLife: 1.0,
    });
  }

  function triggerShake(magnitude, duration) {
    state.shakeMag = Math.max(state.shakeMag, magnitude);
    state.shakeTime = Math.max(state.shakeTime, duration);
  }

  // --------------------------------------------------------------------------
  // Simulation Update
  // --------------------------------------------------------------------------
  function updateHazards(dt) {
    state.worldTime += dt;
    for (const hz of state.hazards) {
      const t = 0.5 + 0.5 * Math.sin(state.worldTime * hz.speed + hz.phase);
      hz.x = lerp(hz.ax, hz.bx, t);
      hz.y = lerp(hz.ay, hz.by, t);
    }
  }

  function updatePlaying(dt) {
    const level = state.level;
    const car = state.car;
    state.elapsed += dt;
    if (state.goBannerTimer > 0) state.goBannerTimer = Math.max(0, state.goBannerTimer - dt);
    if (state.hitCooldown > 0) state.hitCooldown = Math.max(0, state.hitCooldown - dt);
    if (state.shakeTime > 0) state.shakeTime = Math.max(0, state.shakeTime - dt);

    // 1. Gather controls
    const accelInput = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    const steerInput = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    const boostPressed = !!(keys.ShiftLeft || keys.ShiftRight);
    car.boosting = boostPressed && accelInput > 0 && state.fuel > 4;

    // 2. Road surface check (Main loop vs Dangerous Side Routes vs Off-road)
    const mainHit = closestPointOnPolyline(car.x, car.y, level.mainLoop, true);
    let onMain = mainHit.dist <= level.mainHalfWidth;

    let onSide = false;
    let sideName = '';
    let bestSide = null;
    for (const sr of level.sideRoutes) {
      const sh = closestPointOnPolyline(car.x, car.y, sr.points, false);
      if (!bestSide || sh.dist - sr.halfWidth < bestSide.dist - bestSide.halfWidth) {
        bestSide = { dist: sh.dist, cx: sh.cx, cy: sh.cy, halfWidth: sr.halfWidth, name: sr.name };
      }
      if (sh.dist <= sr.halfWidth) {
        onSide = true;
        sideName = sr.name;
      }
    }

    state.inSideRoute = onSide && !onMain;
    state.currentSideRouteName = state.inSideRoute ? sideName : '';
    state.offRoad = !onMain && !onSide;

    // Oil slick check (rotate car offset into oil ellipse local space)
    let onOil = false;
    if (onSide) {
      for (const sr of level.sideRoutes) {
        for (const oil of sr.oilPatches) {
          const dx = car.x - oil.x;
          const dy = car.y - oil.y;
          const cos = Math.cos(-oil.angle);
          const sin = Math.sin(-oil.angle);
          const lx = dx * cos - dy * sin;
          const ly = dx * sin + dy * cos;
          if ((lx * lx) / (oil.rx * oil.rx) + (ly * ly) / (oil.ry * oil.ry) <= 1.0) {
            onOil = true;
          }
        }
      }
    }
    state.onOil = onOil;

    // 3. Arcade driving physics with lateral grip & drift
    const fx = Math.cos(car.angle);
    const fy = Math.sin(car.angle);
    const rx = -fy;
    const ry = fx;

    const fwdVel = car.vx * fx + car.vy * fy;
    const latVel = car.vx * rx + car.vy * ry;

    const speedCap = level.maxSpeed * (car.boosting ? 1.28 : 1.0) * (state.offRoad ? 0.62 : 1.0);
    const accelPower = (accelInput > 0 ? (car.boosting ? 560 : 390) : 290) * (state.offRoad ? 0.72 : 1.0);

    // Steering scales smoothly with velocity and flips in reverse
    const steerAuthority = clamp(Math.abs(fwdVel) / 110, 0.25, 1.0);
    const dirSign = fwdVel >= -12 ? 1 : -1;
    const turnRate = (onOil ? 3.55 : 2.95) * steerInput * steerAuthority * dirSign;
    if (Math.abs(fwdVel) > 6 || accelInput !== 0) {
      car.angle += turnRate * dt;
    }

    const nfx = Math.cos(car.angle);
    const nfy = Math.sin(car.angle);
    const nrx = -nfy;
    const nry = nfx;

    let newFwd = fwdVel + accelInput * accelPower * dt;
    newFwd = clamp(newFwd, -speedCap * 0.42, speedCap);

    // Rolling drag
    const drag = accelInput === 0 ? (state.offRoad ? 3.2 : 1.65) : (state.offRoad ? 1.15 : 0.35);
    newFwd *= Math.max(0, 1 - drag * dt);

    // Lateral friction (lower on oil slick for dramatic slide)
    const grip = onOil ? 1.55 : state.offRoad ? 4.2 : 7.8;
    const newLat = latVel * Math.max(0, 1 - grip * dt);

    car.vx = nfx * newFwd + nrx * newLat;
    car.vy = nfy * newFwd + nry * newLat;

    car.prevX = car.x;
    car.prevY = car.y;
    car.x += car.vx * dt;
    car.y += car.vy * dt;

    // Keep car inside canvas & smoothly bounce off outer barriers
    const pad = 22;
    if (car.x < pad) { car.x = pad; car.vx = Math.abs(car.vx) * 0.45; }
    if (car.x > LOGICAL_WIDTH - pad) { car.x = LOGICAL_WIDTH - pad; car.vx = -Math.abs(car.vx) * 0.45; }
    if (car.y < pad) { car.y = pad; car.vy = Math.abs(car.vy) * 0.45; }
    if (car.y > LOGICAL_HEIGHT - pad) { car.y = LOGICAL_HEIGHT - pad; car.vy = -Math.abs(car.vy) * 0.45; }

    // Soft containment bumper so you never drift across empty desert/refinery
    const mainOverflow = mainHit.dist - level.mainHalfWidth;
    const sideOverflow = bestSide ? bestSide.dist - bestSide.halfWidth : Infinity;
    const worstAllowed = 26;
    if (Math.min(mainOverflow, sideOverflow) > worstAllowed) {
      const target = mainOverflow <= sideOverflow ? mainHit : bestSide;
      const dx = car.x - target.cx;
      const dy = car.y - target.cy;
      const len = Math.hypot(dx, dy) || 1;
      const nx = dx / len;
      const ny = dy / len;
      const pullTo = (mainOverflow <= sideOverflow ? level.mainHalfWidth : bestSide.halfWidth) + worstAllowed;
      car.x = target.cx + nx * pullTo;
      car.y = target.cy + ny * pullTo;
      car.vx *= 0.72;
      car.vy *= 0.72;
      if (state.hitCooldown <= 0 && car.speed > 95) {
        state.hitCooldown = 0.25;
        triggerShake(4, 0.14);
        audio.hit();
      }
    }

    car.speed = Math.hypot(car.vx, car.vy);

    // 4. Skid marks & exhaust particles
    if (car.speed > 90 && (Math.abs(newLat) > 48 || onOil || car.boosting)) {
      skidCtx.fillStyle = onOil
        ? 'rgba(14, 165, 233, 0.25)'
        : car.boosting
          ? 'rgba(245, 158, 11, 0.28)'
          : 'rgba(20, 20, 20, 0.28)';
      const backX = car.x - nfx * 14;
      const backY = car.y - nfy * 14;
      skidCtx.fillRect(backX + nrx * 7 - 2, backY + nry * 7 - 2, 4, 4);
      skidCtx.fillRect(backX - nrx * 7 - 2, backY - nry * 7 - 2, 4, 4);
    }

    if (car.boosting && Math.random() < 0.85) {
      state.particles.push({
        x: car.x - nfx * 18 + (Math.random() - 0.5) * 6,
        y: car.y - nfy * 18 + (Math.random() - 0.5) * 6,
        vx: -nfx * 90 + (Math.random() - 0.5) * 35,
        vy: -nfy * 90 + (Math.random() - 0.5) * 35,
        life: 0.22,
        maxLife: 0.22,
        size: 5 + Math.random() * 3,
        color: Math.random() < 0.5 ? '#fbbf24' : '#f97316',
      });
    } else if (car.speed > 60 && Math.random() < 0.35) {
      state.particles.push({
        x: car.x - nfx * 18,
        y: car.y - nfy * 18,
        vx: (Math.random() - 0.5) * 18,
        vy: (Math.random() - 0.5) * 18,
        life: 0.35,
        maxLife: 0.35,
        size: 3.5,
        color: 'rgba(220, 220, 220, 0.4)',
      });
    }

    // 5. Fuel consumption (forces strategic side-route detours)
    let drain = level.fuelDrainIdle;
    if (car.boosting) drain = level.fuelDrainBoost;
    else if (accelInput !== 0 || car.speed > 40) drain = level.fuelDrainBase;
    state.fuel = Math.max(0, state.fuel - drain * dt);

    if (state.inSideRoute) {
      state.sideRouteTime += dt;
      state.score += Math.round(dt * 30);
    }

    // Low fuel audio alert
    if (state.fuel > 0 && state.fuel < 25) {
      state.lowFuelTimer -= dt;
      if (state.lowFuelTimer <= 0) {
        state.lowFuelTimer = 0.72;
        audio.lowFuelTick();
      }
    }

    if (state.fuel <= 0) {
      finishRace(false);
      return;
    }

    // 6. Fuel can pickups & respawns
    for (const can of state.fuelCans) {
      if (!can.active) {
        can.respawnTimer -= dt;
        if (can.respawnTimer <= 0) {
          can.active = true;
        }
        continue;
      }
      const d = Math.hypot(car.x - can.x, car.y - can.y);
      if (d <= 28) {
        can.active = false;
        can.respawnTimer = 8.5;
        state.fuel = Math.min(100, state.fuel + can.amount);
        state.score += can.bonus;
        state.fuelPickups += 1;
        audio.fuelPickup();
        spawnBurst(can.x, can.y, '#22c55e', 14, 150);
        spawnPopup(can.x, can.y - 16, `+${can.amount} FUEL`, '#4ade80');
      }
    }

    // 7. Moving hazard barrier collisions
    for (const hz of state.hazards) {
      const dx = car.x - hz.x;
      const dy = car.y - hz.y;
      const minDist = hz.radius + 14;
      const dist = Math.hypot(dx, dy);
      if (dist < minDist && dist > 0.001) {
        const nx = dx / dist;
        const ny = dy / dist;
        car.x = hz.x + nx * (minDist + 2);
        car.y = hz.y + ny * (minDist + 2);
        car.vx = nx * 175;
        car.vy = ny * 175;
        if (state.hitCooldown <= 0) {
          state.hitCooldown = 0.35;
          state.fuel = Math.max(1, state.fuel - 5);
          state.score = Math.max(0, state.score - 40);
          triggerShake(8, 0.22);
          spawnBurst((car.x + hz.x) * 0.5, (car.y + hz.y) * 0.5, '#fb7185', 14, 165);
          spawnPopup(car.x, car.y - 20, 'HIT! -5 FUEL', '#fb7185');
          audio.hit();
        }
      }
    }

    // 8. Checkpoints & lap crossing
    level.checkpoints.forEach((cp, idx) => {
      if (Math.hypot(car.x - cp.x, car.y - cp.y) <= cp.radius) {
        state.checkpointMask |= 1 << idx;
      }
    });

    const fl = level.finishLine;
    const crossedLine =
      car.prevX < fl.x &&
      car.x >= fl.x &&
      car.y >= fl.y - fl.halfLen &&
      car.y <= fl.y + fl.halfLen;

    const allCheckpoints = (1 << level.checkpoints.length) - 1;
    if (crossedLine && state.checkpointMask === allCheckpoints) {
      state.checkpointMask = 0;
      if (state.lap >= level.targetLaps) {
        state.score += 500;
        finishRace(true);
        return;
      } else {
        state.lap += 1;
        state.score += 250;
        audio.lap();
        spawnBurst(car.x, car.y, '#fbbf24', 18, 175);
        spawnPopup(car.x, car.y - 24, `LAP ${state.lap}/${level.targetLaps}`, '#fde68a');
      }
    }

    // 9. Update engine audio
    audio.updateEngine(clamp(car.speed / level.maxSpeed, 0, 1.3), car.boosting, true);
  }

  function updateParticles(dt) {
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }

    for (let i = state.popups.length - 1; i >= 0; i--) {
      const pop = state.popups[i];
      pop.life -= dt;
      pop.y -= 34 * dt;
      if (pop.life <= 0) state.popups.splice(i, 1);
    }
  }

  function updateHUD() {
    const fuelPct = Math.round(state.fuel);
    ui.fuelText.textContent = `${fuelPct}%`;
    ui.fuelFill.style.width = `${clamp(state.fuel, 0, 100)}%`;
    ui.fuelFill.classList.toggle('low', state.fuel < 25);

    ui.lapText.textContent = `${state.lap}/${state.level.targetLaps}`;
    ui.timeText.textContent = formatTime(state.elapsed);
    ui.scoreText.textContent = String(state.score);
    ui.speedText.textContent = `${Math.round(state.car.speed * 0.42)} km/h`;

    if (state.mode === 'playing') {
      if (state.fuel < 25) {
        ui.routeAlert.classList.remove('hidden');
        ui.routeAlert.classList.add('danger');
        ui.routeAlertText.textContent = 'LOW FUEL — TAKE A SIDE ROUTE!';
      } else if (state.inSideRoute) {
        ui.routeAlert.classList.remove('hidden', 'danger');
        ui.routeAlertText.textContent = `SIDE ROUTE: ${state.currentSideRouteName.toUpperCase()} • +BONUS`;
      } else if (state.onOil) {
        ui.routeAlert.classList.remove('hidden');
        ui.routeAlert.classList.add('danger');
        ui.routeAlertText.textContent = 'OIL SLICK — LOW GRIP';
      } else {
        ui.routeAlert.classList.add('hidden');
      }
    }
  }

  // --------------------------------------------------------------------------
  // Rendering
  // --------------------------------------------------------------------------
  function drawFuelCan(can) {
    const pulse = 0.88 + 0.16 * Math.sin(state.worldTime * 5.2 + can.x * 0.03);
    ctx.save();
    ctx.translate(can.x, can.y);

    if (!can.active) {
      // Ghost outline while respawning
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.35)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Soft glowing beacon
    const g = ctx.createRadialGradient(0, 0, 3, 0, 0, 24 * pulse);
    g.addColorStop(0, 'rgba(34, 197, 94, 0.72)');
    g.addColorStop(1, 'rgba(34, 197, 94, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 24 * pulse, 0, Math.PI * 2);
    ctx.fill();

    // Jerrycan body
    ctx.scale(pulse, pulse);
    ctx.fillStyle = '#dc2626';
    ctx.strokeStyle = '#fef2f2';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-9, -11, 18, 22, 4);
    ctx.fill();
    ctx.stroke();

    // Spout handle
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(-5, -14, 10, 4);

    // Fuel drop mark
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.quadraticCurveTo(5, 2, 0, 6);
    ctx.quadraticCurveTo(-5, 2, 0, -5);
    ctx.fill();

    ctx.restore();
  }

  function drawHazard(hz) {
    ctx.save();

    // Sweeper rail track line
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 3;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(hz.ax, hz.ay);
    ctx.lineTo(hz.bx, hz.by);
    ctx.stroke();
    ctx.setLineDash([]);

    // Anchor posts
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.arc(hz.ax, hz.ay, 4, 0, Math.PI * 2);
    ctx.arc(hz.bx, hz.by, 4, 0, Math.PI * 2);
    ctx.fill();

    // Moving hazard drum/bumper
    ctx.translate(hz.x, hz.y);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.arc(3, 4, hz.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fb7185';
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, hz.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Hazard X stripes
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-6, -6);
    ctx.lineTo(6, 6);
    ctx.moveTo(6, -6);
    ctx.lineTo(-6, 6);
    ctx.stroke();

    ctx.restore();
  }

  function drawLowFuelGuide() {
    if (state.mode !== 'playing' || state.fuel > 42) return;
    let nearest = null;
    let bestDist = Infinity;
    for (const can of state.fuelCans) {
      if (!can.active) continue;
      const d = Math.hypot(can.x - state.car.x, can.y - state.car.y);
      if (d < bestDist) {
        bestDist = d;
        nearest = can;
      }
    }
    if (!nearest) return;

    const ang = Math.atan2(nearest.y - state.car.y, nearest.x - state.car.x);
    ctx.save();
    ctx.translate(state.car.x + Math.cos(ang) * 34, state.car.y + Math.sin(ang) * 34);
    ctx.rotate(ang);
    ctx.fillStyle = '#4ade80';
    ctx.strokeStyle = '#052e16';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(-5, -6);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawCar() {
    const car = state.car;
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);

    // Headlight beam on night refinery level
    if (state.level.nightMode) {
      const beam = ctx.createRadialGradient(20, 0, 4, 120, 0, 145);
      beam.addColorStop(0, 'rgba(254, 243, 199, 0.34)');
      beam.addColorStop(1, 'rgba(254, 243, 199, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(14, -8);
      ctx.lineTo(155, -52);
      ctx.lineTo(155, 52);
      ctx.lineTo(14, 8);
      ctx.closePath();
      ctx.fill();
    }

    // Drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath();
    ctx.roundRect(-16, -9, 36, 22, 5);
    ctx.fill();

    // Tires
    ctx.fillStyle = '#111827';
    ctx.fillRect(-13, -12, 9, 4);
    ctx.fillRect(5, -12, 9, 4);
    ctx.fillRect(-13, 8, 9, 4);
    ctx.fillRect(5, 8, 9, 4);

    // Main chassis
    ctx.fillStyle = state.level.nightMode ? '#38bdf8' : '#f59e0b';
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-17, -10, 34, 20, 6);
    ctx.fill();
    ctx.stroke();

    // Racing stripe
    ctx.fillStyle = '#fefce8';
    ctx.fillRect(-15, -2, 30, 4);

    // Cockpit windshield
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(-6, -7, 13, 14, 3);
    ctx.fill();

    // Headlights
    ctx.fillStyle = '#fef9c3';
    ctx.fillRect(14, -7, 3, 4);
    ctx.fillRect(14, 3, 3, 4);

    // Tail brake/boost glow
    ctx.fillStyle = car.boosting ? '#f97316' : '#ef4444';
    ctx.fillRect(-18, -7, 2.5, 4);
    ctx.fillRect(-18, 3, 2.5, 4);

    ctx.restore();
  }

  function render() {
    ctx.save();

    // Apply micro screen shake on impact
    if (state.shakeTime > 0) {
      const sx = (Math.random() - 0.5) * 2 * state.shakeMag;
      const sy = (Math.random() - 0.5) * 2 * state.shakeMag;
      ctx.translate(sx, sy);
    }

    // 1. Static terrain & track layer
    ctx.drawImage(bgCanvas, 0, 0);

    // 2. Persistent tire skid marks
    ctx.drawImage(skidCanvas, 0, 0);

    // 3. Fuel cans inside side routes
    for (const can of state.fuelCans) {
      drawFuelCan(can);
    }

    // 4. Moving hazards
    for (const hz of state.hazards) {
      drawHazard(hz);
    }

    // 5. Particles
    for (const p of state.particles) {
      ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 6. Low-fuel arrow pointing toward nearest fuel can
    drawLowFuelGuide();

    // 7. Player race car
    drawCar();

    // 8. Floating popups (+FUEL / LAP / HIT)
    ctx.save();
    ctx.font = '800 14px Consolas, monospace';
    ctx.textAlign = 'center';
    for (const pop of state.popups) {
      ctx.globalAlpha = clamp(pop.life / pop.maxLife, 0, 1);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
      ctx.lineWidth = 3.5;
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.restore();

    // 9. Low-fuel warning edge vignette
    if (state.mode === 'playing' && state.fuel < 25) {
      const alpha = (0.14 + 0.1 * Math.sin(state.worldTime * 8)) * (1 - state.fuel / 25);
      const vg = ctx.createRadialGradient(
        LOGICAL_WIDTH / 2,
        LOGICAL_HEIGHT / 2,
        240,
        LOGICAL_WIDTH / 2,
        LOGICAL_HEIGHT / 2,
        660
      );
      vg.addColorStop(0, 'rgba(220, 38, 38, 0)');
      vg.addColorStop(1, `rgba(220, 38, 38, ${alpha.toFixed(3)})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    }

    ctx.restore();
  }

  // --------------------------------------------------------------------------
  // Main Loop
  // --------------------------------------------------------------------------
  function tick(now) {
    if (!state.lastFrameTime) state.lastFrameTime = now;
    const dt = Math.min(MAX_DT, (now - state.lastFrameTime) / 1000);
    state.lastFrameTime = now;

    if (state.mode === 'playing') {
      updateHazards(dt);
      updatePlaying(dt);
      updateParticles(dt);
      updateHUD();
    } else if (state.mode === 'menu') {
      // Keep world gently animated behind the Start screen
      updateHazards(dt);
    }

    render();
    requestAnimationFrame(tick);
  }

  // --------------------------------------------------------------------------
  // Wire UI Events
  // --------------------------------------------------------------------------
  ui.levelPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      const idx = parseInt(pill.dataset.level, 10) || 0;
      loadLevel(idx);
    });
  });

  ui.startBtn.addEventListener('click', () => startRace(state.levelIndex));
  ui.pauseBtn.addEventListener('click', () => setPaused(state.mode === 'playing'));
  ui.resumeBtn.addEventListener('click', () => setPaused(false));
  ui.restartBtn.addEventListener('click', () => startRace(state.levelIndex));
  ui.pauseRestartBtn.addEventListener('click', () => startRace(state.levelIndex));
  ui.retryBtn.addEventListener('click', () => startRace(state.levelIndex));
  ui.nextLevelBtn.addEventListener('click', () => startRace(state.levelIndex + 1));
  ui.pauseMenuBtn.addEventListener('click', returnToMenu);
  ui.resultMenuBtn.addEventListener('click', returnToMenu);
  ui.muteBtn.addEventListener('click', toggleMute);

  // Boot Phase 01 setup into live menu preview
  loadLevel(0);
  showOverlay(ui.startOverlay);
  requestAnimationFrame(tick);
})();

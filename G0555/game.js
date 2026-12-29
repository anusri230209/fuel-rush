/*
 * ============================================================================
 *  FUEL RUSH
 *  Project Code : G0555
 *  Theme        : Fuel Routing (optional dangerous side routes for fuel)
 *  Phase        : Phase 19 of 20 — Regression Tests (L1 & L2 End-to-End Verification)
 * ============================================================================
 *
 *  20-PHASE ROADMAP (G0555 / fuel routing):
 *   01 [DONE] Project setup (index.html, style.css, game.js), Canvas, 2 levels, Start flow
 *   02 [DONE] Canvas layout: 960x540 logical fit, reserved instruction/retry bar, pointer mapping
 *   03 [DONE] Scene art: Fuel Routing depot/pipelines, tutorial challenge, separated layers, inactive later hazards
 *   04 [DONE] Interactive objects: position, shape, state (idle/selected/completed), deterministic reset
 *   05 [DONE] Controls: unified keyboard & pointer action mapping, fuel units/cost tracking, blur clear
 *   06 [DONE] Core rules: Level 1 fuel routing in updatePlaying(), preview balance, single-debit guard, tutorial demo
 *   07 [DONE] Interaction tests: exact sprite-bound SAT pickup, near-miss, held input & double-credit guard
 *   08 [DONE] HUD: compact Level 1 HUD, live goal progress bar, elapsed time (no countdown), freeze on completion
 *   09 [DONE] Results & retry: winnable L1 check, explicit result reason, voluntary retry & clean R reset
 *   10 [DONE] Level 1 test: fresh-load playthrough, first-hint/incorrect-action checks, scan-bay fix & README.md
 *   11 [DONE] Level 2 layout: separate config, NEXT button, competing arena hazard pattern & transient clear
 *   12 [DONE] Advanced rules: separate Level 2 constraints (reserve floor, +4u threat surcharge, camp surge drain)
 *   13 [DONE] Hazard behaviour: warning / active / recovery windows for competing hazards & reset restore
 *   14 [DONE] Difficulty tuning: clean vs delayed run tuning in L2 limits; repeatable win route; L1 unchanged
 *   15 [DONE] Level 2 goal: mandatory victory conditions, near-win exact reason, single-result lock & retry test
 *   16 [DONE] Motion feedback: success outline, invalid-action cue, aligned bounds & reduced-motion support
 *   17 [DONE] Sound cues: distinguishable Web Audio cues, user-gesture unlock, mute & visual equivalents
 *   18 [DONE] Level flow: full Start -> L1 -> Next -> L2 -> Win/Loss -> Retry/Play Again + single-loop lock
 *   19 [DONE] Regression tests: sequential L1+L2 suite (inputs, bounds, failure, 3 restarts, mute, reduced motion)
 *   20 [NEXT] Final balancing, QA pass & release prep
 *   19 [ ]    HUD responsiveness & accessibility polish
 *   20 [ ]    Final balancing, QA pass & release prep
 * ============================================================================
 */

(() => {
  'use strict';

  // --------------------------------------------------------------------------
  // PHASE 02: Core Constants & 960x540 Logical Canvas Setup
  // --------------------------------------------------------------------------
  const LOGICAL_WIDTH = 960;
  const LOGICAL_HEIGHT = 540;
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
    hudBar: document.getElementById('hudBar'),
    hudFrozenBadge: document.getElementById('hudFrozenBadge'),
    levelBadge: document.getElementById('levelBadge'),
    fuelText: document.getElementById('fuelText'),
    fuelTrack: document.getElementById('fuelTrack'),
    fuelFill: document.getElementById('fuelFill'),
    fuelPreviewMarker: document.getElementById('fuelPreviewMarker'),
    goalText: document.getElementById('goalText'),
    goalFill: document.getElementById('goalFill'),
    lapText: document.getElementById('lapText'),
    timeText: document.getElementById('timeText'),
    scoreText: document.getElementById('scoreText'),
    speedText: document.getElementById('speedText'),
    sfxCueBadge: document.getElementById('sfxCueBadge'),
    muteBtn: document.getElementById('muteBtn'),
    pauseBtn: document.getElementById('pauseBtn'),
    restartBtn: document.getElementById('restartBtn'),
    barRetryBtn: document.getElementById('barRetryBtn'),
    actBayABtn: document.getElementById('actBayABtn'),
    actBayBBtn: document.getElementById('actBayBBtn'),
    actBayCBtn: document.getElementById('actBayCBtn'),
    actPulseBtn: document.getElementById('actPulseBtn'),
    actScanBtn: document.getElementById('actScanBtn'),
    unitsCostReadout: document.getElementById('unitsCostReadout'),
    objectsStatus: document.getElementById('objectsStatus'),
    pointerCoords: document.getElementById('pointerCoords'),
    tutorialBar: document.getElementById('tutorialBar'),
    tutTag: document.getElementById('tutTag'),
    tutStep1: document.getElementById('tutStep1'),
    tutStep2: document.getElementById('tutStep2'),
    tutStep3: document.getElementById('tutStep3'),
    tutHint: document.getElementById('tutHint'),
    tutDemoBtn: document.getElementById('tutDemoBtn'),
    tutSkipBtn: document.getElementById('tutSkipBtn'),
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
    playAgainBtn: document.getElementById('playAgainBtn'),
    resultMenuBtn: document.getElementById('resultMenuBtn'),
    resultEyebrow: document.getElementById('resultEyebrow'),
    resultTitle: document.getElementById('resultTitle'),
    resultSub: document.getElementById('resultSub'),
    resultReason: document.getElementById('resultReason'),
    resTime: document.getElementById('resTime'),
    resScore: document.getElementById('resScore'),
    resFuelCount: document.getElementById('resFuelCount'),
    resBest: document.getElementById('resBest'),
    levelPills: Array.from(document.querySelectorAll('.level-pill')),
  };

  // --------------------------------------------------------------------------
  // PHASE 02: Pointer Coordinate Mapping (via Bounding Client Rect)
  // --------------------------------------------------------------------------
  function clientToCanvas(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return { x: 0, y: 0, inside: false };
    }
    const x = ((clientX - rect.left) / rect.width) * LOGICAL_WIDTH;
    const y = ((clientY - rect.top) / rect.height) * LOGICAL_HEIGHT;
    const inside = x >= 0 && x <= LOGICAL_WIDTH && y >= 0 && y <= LOGICAL_HEIGHT;
    return {
      x: clamp(x, 0, LOGICAL_WIDTH),
      y: clamp(y, 0, LOGICAL_HEIGHT),
      rawX: x,
      rawY: y,
      inside,
    };
  }

  function updatePointerReadout(pt) {
    if (!ui.pointerCoords) return;
    if (!pt || !pt.inside) {
      ui.pointerCoords.textContent = 'PTR: ---, ---';
      return;
    }
    ui.pointerCoords.textContent = `PTR: ${Math.round(pt.x)}, ${Math.round(pt.y)}`;
  }

  // Expose read-only mapper helper for layout / corner verification tests
  window.__FUEL_RUSH_MAP_POINTER__ = clientToCanvas;

  // --------------------------------------------------------------------------
  // PHASE 07: Exact Sprite Bounds & Double-Credit Guard
  // Matches drawCar() chassis/tires (-14..+14, -10..+10) & drawFuelCan() (-9..+9, -11..+11)
  // --------------------------------------------------------------------------
  const CAR_BOUNDS = Object.freeze({ halfLength: 14, halfWidth: 10 });
  const FUEL_CAN_BOUNDS = Object.freeze({ halfW: 9, halfH: 11 });

  function getCarCorners(car) {
    const cos = Math.cos(car.angle || 0);
    const sin = Math.sin(car.angle || 0);
    const hl = CAR_BOUNDS.halfLength;
    const hw = CAR_BOUNDS.halfWidth;
    const local = [
      [hl, hw],
      [hl, -hw],
      [-hl, -hw],
      [-hl, hw],
    ];
    return local.map(([lx, ly]) => ({
      x: car.x + lx * cos - ly * sin,
      y: car.y + lx * sin + ly * cos,
    }));
  }

  function getFuelCanCorners(can) {
    const hw = FUEL_CAN_BOUNDS.halfW;
    const hh = FUEL_CAN_BOUNDS.halfH;
    return [
      { x: can.x - hw, y: can.y - hh },
      { x: can.x + hw, y: can.y - hh },
      { x: can.x + hw, y: can.y + hh },
      { x: can.x - hw, y: can.y + hh },
    ];
  }

  function projectOntoAxis(points, ax, ay) {
    let min = Infinity;
    let max = -Infinity;
    for (const p of points) {
      const v = p.x * ax + p.y * ay;
      if (v < min) min = v;
      if (v > max) max = v;
    }
    return { min, max };
  }

  // Exact SAT overlap between rotated car sprite OBB and fuel can sprite AABB
  function carOverlapsFuelCan(car, can) {
    const carPts = getCarCorners(car);
    const canPts = getFuelCanCorners(can);
    const cos = Math.cos(car.angle || 0);
    const sin = Math.sin(car.angle || 0);
    const axes = [
      [1, 0],
      [0, 1],
      [cos, sin],
      [-sin, cos],
    ];
    for (const [ax, ay] of axes) {
      const p1 = projectOntoAxis(carPts, ax, ay);
      const p2 = projectOntoAxis(canPts, ax, ay);
      if (p1.max < p2.min || p2.max < p1.min) return false;
    }
    return true;
  }

  // Exact closest-point test between rotated car sprite OBB and circular hazard sprite
  function carOverlapsCircle(car, cx, cy, r) {
    const dx = cx - car.x;
    const dy = cy - car.y;
    const cos = Math.cos(-(car.angle || 0));
    const sin = Math.sin(-(car.angle || 0));
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    const clampedX = clamp(lx, -CAR_BOUNDS.halfLength, CAR_BOUNDS.halfLength);
    const clampedY = clamp(ly, -CAR_BOUNDS.halfWidth, CAR_BOUNDS.halfWidth);
    const ddx = lx - clampedX;
    const ddy = ly - clampedY;
    return ddx * ddx + ddy * ddy <= r * r;
  }

  // --------------------------------------------------------------------------
  // PHASE 16: Reduced-Motion Preference & Success / Invalid Feedback Cues
  // --------------------------------------------------------------------------
  const reducedMotionMQ =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;

  let reducedMotionOverride = null; // null = follow OS media query

  function isReducedMotion() {
    if (reducedMotionOverride !== null) return !!reducedMotionOverride;
    if (reducedMotionMQ && reducedMotionMQ.matches) return true;
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return !!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return false;
  }

  function triggerFeedbackCue({ kind, x, y, shape = 'rect', hw = 14, hh = 10, angle = 0, label = '', duration = 0.55 } = {}) {
    const reduced = isReducedMotion();
    const cue = {
      id: ++state.feedbackSeq,
      kind: kind === 'invalid' ? 'invalid' : 'success',
      x: typeof x === 'number' ? x : state.car.x,
      y: typeof y === 'number' ? y : state.car.y,
      shape,
      hw,
      hh,
      angle,
      label,
      life: reduced ? Math.min(duration, 0.45) : duration,
      maxLife: reduced ? Math.min(duration, 0.45) : duration,
      reduced,
    };
    state.feedbackCues.push(cue);
    state.lastFeedbackCue = { ...cue };

    // Mirror cue onto fuel gauge & cost readout briefly
    const cls = cue.kind === 'invalid' ? 'cue-invalid' : 'cue-success';
    state.hudCueKind = cue.kind;
    state.hudCueTimer = reduced ? 0.35 : 0.42;
    if (ui.fuelTrack) {
      ui.fuelTrack.classList.remove('cue-success', 'cue-invalid');
      ui.fuelTrack.classList.add(cls);
    }
    if (ui.unitsCostReadout) {
      ui.unitsCostReadout.classList.remove('cue-success', 'cue-invalid');
      ui.unitsCostReadout.classList.add(cls);
    }

    if (cue.kind === 'invalid') {
      // Distinct crisp micro-shake for invalid actions (suppressed under reduced motion)
      triggerShake(5, 0.16);
    } else if (!reduced) {
      // Gentle positive fuel-pickup pulse on car silhouette (visual only — hitbox unchanged)
      state.carPulseTimer = 0.32;
    }
    return cue;
  }

  function tryCollectFuelCan(car, can) {
    // STRICT DOUBLE-CREDIT GUARD: each spawn cycle may credit AT MOST ONCE
    if (can.lastCreditedCycleId === can.cycleId) {
      return { credited: false, reason: 'already_credited' };
    }
    if (!can.active) {
      return { credited: false, reason: 'inactive' };
    }
    if (!carOverlapsFuelCan(car, can)) {
      return { credited: false, reason: 'near_miss' };
    }

    can.lastCreditedCycleId = can.cycleId;
    can.active = false;
    can.state = 'completed';
    can.respawnTimer = can.respawnDuration || 8.5;

    const fuelBefore = state.fuel;
    const scoreBefore = state.score;
    state.fuel = Math.min(100, state.fuel + can.amount);
    state.score += can.bonus;
    state.fuelPickups += 1;
    state.totalCredits += 1;
    audio.fuelPickup();
    spawnBurst(can.x, can.y, '#22c55e', 14, 150);
    spawnPopup(can.x, can.y - 16, `+${can.amount} FUEL`, '#4ade80');
    // PHASE 16: Clear emerald success outline aligned EXACTLY to FUEL_CAN_BOUNDS
    triggerFeedbackCue({
      kind: 'success',
      x: can.x,
      y: can.y,
      shape: 'rect',
      hw: FUEL_CAN_BOUNDS.halfW,
      hh: FUEL_CAN_BOUNDS.halfH,
      angle: 0,
      label: `+${can.amount}u`,
      duration: 0.6,
    });

    // Advance Tutorial Challenge Step 2 when grabbing fuel inside a side route
    if (state.tutorial.active && !state.tutorial.collectedFuel) {
      state.tutorial.enteredSideRoute = true;
      state.tutorial.collectedFuel = true;
      state.score += 150;
      spawnPopup(can.x, can.y - 34, 'TUTORIAL FUEL +150', '#fde68a');
    }

    return {
      credited: true,
      canId: can.id,
      cycleId: can.cycleId,
      fuelDelta: state.fuel - fuelBefore,
      scoreDelta: state.score - scoreBefore,
    };
  }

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
  // PHASE 17: Web Audio Cue Engine (User-Gesture Unlock, Mute & Visual Equivalents)
  // --------------------------------------------------------------------------
  const SOUND_SIGNATURES = Object.freeze({
    fuelPickup:    { category: 'valid',      label: '+FUEL',    cssClass: 'cue-valid', wave: 'triangle', freqA: 520, freqB: 1180, dur: 0.22 },
    actionPulse:   { category: 'valid',      label: 'PULSE',    cssClass: 'cue-valid', wave: 'triangle', freqA: 260, freqB: 540,  dur: 0.14 },
    actionScan:    { category: 'valid',      label: 'SCAN',     cssClass: 'cue-valid', wave: 'sine',     freqA: 620, freqB: 980,  dur: 0.12 },
    routeSelect:   { category: 'valid',      label: 'BAY SET',  cssClass: 'cue-valid', wave: 'sine',     freqA: 494, freqB: 659,  dur: 0.08 },
    raceStart:     { category: 'valid',      label: 'GO!',      cssClass: 'cue-valid', wave: 'triangle', freqA: 440, freqB: 660,  dur: 0.14 },
    invalidAction: { category: 'warning',    label: 'BLOCKED',  cssClass: 'cue-warn',  wave: 'sawtooth', freqA: 180, freqB: 110,  dur: 0.12 },
    lowFuelTick:   { category: 'warning',    label: 'LOW FUEL', cssClass: 'cue-warn',  wave: 'square',   freqA: 720, freqB: 540,  dur: 0.08 },
    hazardWarning: { category: 'warning',    label: 'HAZARDS',  cssClass: 'cue-warn',  wave: 'sawtooth', freqA: 330, freqB: 520,  dur: 0.18 },
    hit:           { category: 'warning',    label: 'HIT',      cssClass: 'cue-warn',  wave: 'sawtooth', freqA: 150, freqB: 42,   dur: 0.18 },
    lap:           { category: 'completion', label: 'LAP',      cssClass: 'cue-done',  wave: 'triangle', freqA: 440, freqB: 880,  dur: 0.24 },
    win:           { category: 'completion', label: 'CLEAR!',   cssClass: 'cue-done',  wave: 'triangle', freqA: 523, freqB: 1046, dur: 0.42 },
    outOfFuel:     { category: 'completion', label: 'EMPTY',    cssClass: 'cue-warn',  wave: 'sawtooth', freqA: 220, freqB: 52,   dur: 0.55 },
  });

  function showVisualSoundCue(cueName, isMutedNow) {
    const sig = SOUND_SIGNATURES[cueName];
    if (!sig || !ui.sfxCueBadge) return;
    ui.sfxCueBadge.textContent = isMutedNow ? `MUTE • ${sig.label}` : `♪ ${sig.label}`;
    ui.sfxCueBadge.classList.remove('hidden', 'cue-valid', 'cue-warn', 'cue-done');
    ui.sfxCueBadge.classList.add(sig.cssClass);
    state.sfxCueTimer = 1.1;
  }

  const audio = {
    ctx: null,
    unlocked: false,
    muted: false,
    engineOsc: null,
    engineGain: null,
    tonePlayCount: 0,
    history: [],

    unlock() {
      this.unlocked = true;
      if (this.muted) return null;
      return this.ensureContext();
    },

    ensureContext() {
      // Strictly wait for user gesture before creating AudioContext
      if (this.muted || !this.unlocked) return null;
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
      if (!active || this.muted || !this.unlocked) {
        this.engineGain.gain.setTargetAtTime(0, now, 0.08);
        return;
      }
      const targetFreq = 52 + speedRatio * 108 + (boosting ? 34 : 0);
      const targetGain = 0.024 + speedRatio * 0.025 + (boosting ? 0.015 : 0);
      this.engineOsc.frequency.setTargetAtTime(targetFreq, now, 0.05);
      this.engineGain.gain.setTargetAtTime(targetGain, now, 0.06);
    },

    recordCue(cueName, playedAudio) {
      const sig = SOUND_SIGNATURES[cueName] || { category: 'valid', label: cueName.toUpperCase() };
      showVisualSoundCue(cueName, this.muted);
      this.history.push({
        cue: cueName,
        category: sig.category,
        label: sig.label,
        playedAudio,
        muted: this.muted,
        unlocked: this.unlocked,
      });
      if (this.history.length > 50) this.history.shift();
    },

    playTone(freqStart, freqEnd, duration, type = 'triangle', volume = 0.08) {
      if (this.muted || !this.unlocked) return false;
      const c = this.ensureContext();
      if (!c) return false;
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
      this.tonePlayCount += 1;
      return true;
    },

    fuelPickup() {
      const p = this.playTone(520, 880, 0.14, 'triangle', 0.1);
      if (p) setTimeout(() => this.playTone(780, 1180, 0.16, 'sine', 0.08), 55);
      this.recordCue('fuelPickup', p);
    },

    actionPulse() {
      const p = this.playTone(260, 540, 0.14, 'triangle', 0.08);
      this.recordCue('actionPulse', p);
    },

    actionScan() {
      const p = this.playTone(620, 980, 0.12, 'sine', 0.06);
      this.recordCue('actionScan', p);
    },

    routeSelect() {
      const p = this.playTone(494, 659, 0.08, 'sine', 0.06);
      this.recordCue('routeSelect', p);
    },

    raceStart() {
      const p = this.playTone(440, 660, 0.14, 'triangle', 0.08);
      this.recordCue('raceStart', p);
    },

    invalidAction() {
      const p = this.playTone(180, 110, 0.12, 'sawtooth', 0.055);
      this.recordCue('invalidAction', p);
    },

    hazardWarning() {
      const p = this.playTone(330, 520, 0.18, 'sawtooth', 0.06);
      this.recordCue('hazardWarning', p);
    },

    hit() {
      const p = this.playTone(150, 42, 0.18, 'sawtooth', 0.12);
      this.recordCue('hit', p);
    },

    lap() {
      const p = this.playTone(440, 660, 0.13, 'triangle', 0.09);
      if (p) setTimeout(() => this.playTone(660, 880, 0.22, 'triangle', 0.09), 110);
      this.recordCue('lap', p);
    },

    win() {
      let played = false;
      [523, 659, 784, 1046].forEach((f, idx) => {
        if (!this.muted && this.unlocked) {
          played = true;
          setTimeout(() => this.playTone(f, f * 1.03, 0.22, 'triangle', 0.09), idx * 95);
        }
      });
      this.recordCue('win', played);
    },

    outOfFuel() {
      const p = this.playTone(220, 52, 0.55, 'sawtooth', 0.1);
      this.recordCue('outOfFuel', p);
    },

    lowFuelTick() {
      const p = this.playTone(720, 540, 0.08, 'square', 0.032);
      this.recordCue('lowFuelTick', p);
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
      maxSpeed: 285,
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
      startPos: { x: 455, y: 92, angle: 0 },
      finishLine: { x: 480, y: 92, halfLen: 52, vertical: true },
      mainHalfWidth: 44,
      mainLoop: [
        [230, 92],
        [480, 92],
        [730, 94],
        [832, 152],
        [848, 270],
        [820, 392],
        [718, 444],
        [480, 448],
        [242, 444],
        [140, 392],
        [112, 270],
        [128, 152],
      ],
      checkpoints: [
        { x: 785, y: 270, radius: 125 },
        { x: 480, y: 402, radius: 120 },
        { x: 176, y: 270, radius: 125 },
      ],
      sideRoutes: [
        {
          id: 'east-chute',
          name: 'East Fuel Chute',
          bayLabel: 'BAY A',
          halfWidth: 26,
          points: [
            [786, 126],
            [712, 212],
            [722, 326],
            [776, 408],
          ],
          fuelNodes: [
            { x: 716, y: 232, amount: 24, bonus: 150 },
            { x: 728, y: 334, amount: 24, bonus: 150 },
          ],
          oilPatches: [{ x: 720, y: 282, rx: 23, ry: 15, angle: 1.4 }],
          hazards: [
            {
              type: 'sweeper',
              tier: 1,
              ax: 682,
              ay: 274,
              bx: 758,
              by: 274,
              radius: 13,
              speed: 1.9,
              phase: 0.4,
            },
          ],
        },
        {
          id: 'south-trench',
          name: 'South Mesa Trench',
          bayLabel: 'BAY B',
          halfWidth: 26,
          points: [
            [666, 445],
            [576, 356],
            [384, 356],
            [294, 445],
          ],
          fuelNodes: [
            { x: 544, y: 358, amount: 25, bonus: 180 },
            { x: 416, y: 358, amount: 25, bonus: 180 },
          ],
          oilPatches: [{ x: 480, y: 358, rx: 28, ry: 14, angle: 0 }],
          hazards: [
            {
              type: 'sweeper',
              tier: 2,
              ax: 480,
              ay: 330,
              bx: 480,
              by: 386,
              radius: 13,
              speed: 2.3,
              phase: 1.1,
            },
          ],
        },
        {
          id: 'west-rim',
          name: 'West Canyon Rim',
          bayLabel: 'BAY C',
          halfWidth: 25,
          points: [
            [184, 408],
            [244, 324],
            [238, 214],
            [182, 128],
          ],
          fuelNodes: [
            { x: 242, y: 312, amount: 24, bonus: 150 },
            { x: 238, y: 222, amount: 24, bonus: 150 },
          ],
          oilPatches: [{ x: 241, y: 268, rx: 21, ry: 14, angle: 1.5 }],
          hazards: [
            {
              type: 'sweeper',
              tier: 2,
              ax: 204,
              ay: 268,
              bx: 278,
              by: 268,
              radius: 12,
              speed: 2.0,
              phase: 2.5,
            },
          ],
        },
      ],
      props: [
        { type: 'mesa', x: 480, y: 240, rx: 132, ry: 56 },
        { type: 'mesa', x: 52, y: 48, rx: 38, ry: 22 },
        { type: 'mesa', x: 908, y: 48, rx: 40, ry: 22 },
        { type: 'mesa', x: 908, y: 492, rx: 42, ry: 24 },
        { type: 'mesa', x: 52, y: 492, rx: 38, ry: 22 },
        { type: 'scrub', x: 374, y: 216, r: 9 },
        { type: 'scrub', x: 584, y: 264, r: 10 },
        { type: 'scrub', x: 465, y: 516, r: 8 },
        { type: 'scrub', x: 46, y: 256, r: 9 },
        { type: 'scrub', x: 916, y: 238, r: 9 },
        { type: 'scrub', x: 918, y: 368, r: 8 },
      ],
    },

    // --- LEVEL 2: Separate Night Refinery Config with Competing Arena Hazard Layer ---
    {
      id: 1,
      code: 'L2',
      name: 'Night Refinery',
      targetLaps: 3,
      fuelDrainBase: 4.65,             // Phase 14 tune #1: 4.35 -> 4.65 (forces side-route detours)
      fuelDrainIdle: 1.25,
      fuelDrainBoost: 7.4,
      maxSpeed: 300,
      nightMode: true,
      hasCompetingHazards: true,
      // Phase 14: Tuned difficulty limits stored directly in Level 2 config (Level 1 stays untouched)
      limits: {
        fuelRespawnDuration: 10.5,     // slower respawn rotates players across Bays A -> B -> C
        hitFuelPenalty: 7,             // Phase 14 tune #2: 5 -> 7 fuel loss on competing hazard hit
        hitScorePenalty: 60,           // higher score penalty on Level 2
        reserveFloor: 20,              // paid actions cannot spend below 20u
        threatRadius: 135,             // proximity to active cross-lane drone triggering surcharge
        competingActionSurcharge: 4,   // +4u action surcharge in threat zone
        maxConsecutiveMainSeconds: 5.0,// camping main highway past 5s triggers surge
        campSurgeExtraDrain: 2.1,      // Phase 14 tune #3: 1.8 -> 2.1 extra u/s drain
        sideRouteBonusMultiplier: 1.5, // rewards adapting into optional dangerous side routes
        minFuelPickups: 2,             // Phase 15 mandatory goal: collect at least 2 side-route fuel cans
      },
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
      startPos: { x: 455, y: 92, angle: 0 },
      finishLine: { x: 480, y: 92, halfLen: 48, vertical: true },
      mainHalfWidth: 40,
      mainLoop: [
        [228, 92],
        [480, 92],
        [734, 94],
        [842, 152],
        [812, 270],
        [846, 388],
        [734, 446],
        [480, 450],
        [226, 446],
        [114, 388],
        [148, 270],
        [116, 152],
      ],
      checkpoints: [
        { x: 770, y: 270, radius: 122 },
        { x: 480, y: 408, radius: 122 },
        { x: 192, y: 270, radius: 122 },
      ],
      // Competing hazard layer sweeping ACROSS main highway chicanes (warning -> active -> recovery)
      arenaHazards: [
        {
          id: 'arena_east_cross',
          type: 'sweeper',
          pattern: 'cross-lane',
          tier: 1,
          ax: 776,
          ay: 270,
          bx: 848,
          by: 270,
          radius: 12,
          speed: 2.15,
          phase: 0.6,
          cycleOffset: 0.0,
        },
        {
          id: 'arena_south_cross',
          type: 'sweeper',
          pattern: 'cross-lane',
          tier: 1,
          ax: 480,
          ay: 416,
          bx: 480,
          by: 484,
          radius: 12,
          speed: 2.35,
          phase: 1.9,
          cycleOffset: 1.8,
        },
        {
          id: 'arena_west_cross',
          type: 'sweeper',
          pattern: 'cross-lane',
          tier: 2,
          ax: 112,
          ay: 270,
          bx: 184,
          by: 270,
          radius: 12,
          speed: 2.5,
          phase: 0.9,
          cycleOffset: 0.9,
        },
      ],
      sideRoutes: [
        {
          id: 'pipe-alley',
          name: 'Pipe Alley Cut',
          bayLabel: 'BAY A',
          halfWidth: 24,
          points: [
            [786, 124],
            [708, 198],
            [728, 270],
            [706, 344],
            [782, 412],
          ],
          fuelNodes: [
            { x: 712, y: 214, amount: 26, bonus: 220 },
            { x: 712, y: 334, amount: 26, bonus: 220 },
          ],
          oilPatches: [{ x: 726, y: 270, rx: 22, ry: 14, angle: 1.5 }],
          hazards: [
            {
              type: 'sweeper',
              tier: 1,
              ax: 682,
              ay: 244,
              bx: 756,
              by: 244,
              radius: 12,
              speed: 2.55,
              phase: 0.2,
            },
            {
              type: 'sweeper',
              tier: 2,
              ax: 754,
              ay: 298,
              bx: 682,
              by: 298,
              radius: 12,
              speed: 2.4,
              phase: 1.7,
            },
          ],
        },
        {
          id: 'boiler-trench',
          name: 'Boiler Trench',
          bayLabel: 'BAY B',
          halfWidth: 24,
          points: [
            [664, 444],
            [576, 352],
            [480, 366],
            [384, 352],
            [296, 444],
          ],
          fuelNodes: [
            { x: 552, y: 356, amount: 26, bonus: 240 },
            { x: 408, y: 356, amount: 26, bonus: 240 },
          ],
          oilPatches: [
            { x: 516, y: 360, rx: 21, ry: 13, angle: 0.2 },
            { x: 444, y: 360, rx: 21, ry: 13, angle: -0.2 },
          ],
          hazards: [
            {
              type: 'sweeper',
              tier: 2,
              ax: 480,
              ay: 334,
              bx: 480,
              by: 392,
              radius: 13,
              speed: 2.85,
              phase: 0.8,
            },
          ],
        },
        {
          id: 'tanker-cut',
          name: 'Tanker Cut',
          bayLabel: 'BAY C',
          halfWidth: 24,
          points: [
            [176, 412],
            [254, 336],
            [234, 270],
            [252, 204],
            [176, 128],
          ],
          fuelNodes: [
            { x: 248, y: 324, amount: 26, bonus: 220 },
            { x: 248, y: 214, amount: 26, bonus: 220 },
          ],
          oilPatches: [{ x: 238, y: 270, rx: 21, ry: 14, angle: 1.5 }],
          hazards: [
            {
              type: 'sweeper',
              tier: 2,
              ax: 204,
              ay: 270,
              bx: 274,
              by: 270,
              radius: 12,
              speed: 2.65,
              phase: 2.1,
            },
          ],
        },
      ],
      props: [
        { type: 'tank', x: 424, y: 234, r: 34 },
        { type: 'tank', x: 532, y: 238, r: 30 },
        { type: 'tank', x: 482, y: 198, r: 18 },
        { type: 'tank', x: 52, y: 48, r: 24 },
        { type: 'tank', x: 908, y: 48, r: 24 },
        { type: 'tank', x: 908, y: 492, r: 24 },
        { type: 'tank', x: 52, y: 492, r: 24 },
      ],
    },
  ];

  // --------------------------------------------------------------------------
  // PHASE 05: Unified Controls, Bindings, Fuel Unit/Cost Tracking & Blur Reset
  // --------------------------------------------------------------------------
  const ACTIONS = {
    select_route_a: { label: 'BAY A', key: '1', code: 'Digit1', cost: 0, routeIndex: 0 },
    select_route_b: { label: 'BAY B', key: '2', code: 'Digit2', cost: 0, routeIndex: 1 },
    select_route_c: { label: 'BAY C', key: '3', code: 'Digit3', cost: 0, routeIndex: 2 },
    turbo_pulse: { label: 'PULSE', key: 'Space', code: 'Space', cost: 8, impulse: 115 },
    fuel_scan: { label: 'SCAN', key: 'F', code: 'KeyF', cost: 2 },
  };

  const KEY_TO_ACTION = Object.freeze({
    Digit1: 'select_route_a',
    Digit2: 'select_route_b',
    Digit3: 'select_route_c',
    Space: 'turbo_pulse',
    KeyF: 'fuel_scan',
  });

  const keys = Object.create(null);

  function syncHeldActionsFromKeys() {
    state.controls.heldActions.forward = !!(keys.KeyW || keys.ArrowUp);
    state.controls.heldActions.reverse = !!(keys.KeyS || keys.ArrowDown);
    state.controls.heldActions.left = !!(keys.KeyA || keys.ArrowLeft);
    state.controls.heldActions.right = !!(keys.KeyD || keys.ArrowRight);
    state.controls.heldActions.boost = !!(keys.ShiftLeft || keys.ShiftRight);
  }

  function clearHeldInputs() {
    for (const k in keys) keys[k] = false;
    state.controls.heldActions.forward = false;
    state.controls.heldActions.reverse = false;
    state.controls.heldActions.left = false;
    state.controls.heldActions.right = false;
    state.controls.heldActions.boost = false;
    state.pointer.down = false;
    state.car.boosting = false;
    document.querySelectorAll('.bind-btn.held').forEach((el) => el.classList.remove('held'));
  }

  function selectRouteByIndex(routeIndex) {
    const valve = state.routeValves[routeIndex];
    if (!valve) return { ok: false, reason: 'missing_route' };

    for (const obj of state.interactiveObjects) {
      if (obj.state === 'selected') obj.state = 'idle';
    }
    if (valve.state !== 'completed') {
      valve.state = 'selected';
    }
    state.selectedObjectId = valve.id;
    state.selectedRouteId = valve.routeId;

    for (const can of state.fuelCans) {
      if (can.routeId === valve.routeId && can.active && can.state !== 'completed') {
        can.state = 'selected';
      }
    }
    spawnPopup(valve.x, valve.y - 20, `${valve.bayLabel} SELECTED`, '#38bdf8');
    return { ok: true, routeId: valve.routeId, valveId: valve.id };
  }

  // --------------------------------------------------------------------------
  // PHASE 12 + 14: Separate Level 2 Advanced Constraints (reads LEVELS[1].limits!)
  // --------------------------------------------------------------------------
  const LEVEL_2_CONSTRAINTS = Object.freeze({
    id: 'L2_COMPETING_PRESSURE',
    appliesToLevelId: 1,
    ...LEVELS[1].limits,
  });

  function getActiveConstraint() {
    return state.levelIndex === LEVEL_2_CONSTRAINTS.appliesToLevelId ? LEVEL_2_CONSTRAINTS : null;
  }

  // --------------------------------------------------------------------------
  // PHASE 13: Competing Hazard Behaviour Cycle (Warning -> Active -> Recovery)
  // --------------------------------------------------------------------------
  const HAZARD_CYCLE = Object.freeze({
    warnDuration: 1.4,
    activeDuration: 2.8,
    recoveryDuration: 1.8,
    totalDuration: 6.0,
  });

  function computeHazardPhase(cycleTime) {
    const t = ((cycleTime % HAZARD_CYCLE.totalDuration) + HAZARD_CYCLE.totalDuration) % HAZARD_CYCLE.totalDuration;
    if (t < HAZARD_CYCLE.warnDuration) {
      return {
        phase: 'warning',
        isLethal: false,
        progress: t / HAZARD_CYCLE.warnDuration,
        localTime: t,
      };
    }
    const activeEnd = HAZARD_CYCLE.warnDuration + HAZARD_CYCLE.activeDuration;
    if (t < activeEnd) {
      const local = t - HAZARD_CYCLE.warnDuration;
      return {
        phase: 'active',
        isLethal: true,
        progress: local / HAZARD_CYCLE.activeDuration,
        localTime: local,
      };
    }
    const local = t - activeEnd;
    return {
      phase: 'recovery',
      isLethal: false,
      progress: local / HAZARD_CYCLE.recoveryDuration,
      localTime: local,
    };
  }

  function isCompetingThreatNear() {
    const c = getActiveConstraint();
    if (!c) return false;
    for (const hz of state.hazards) {
      if (!hz.active || hz.pattern !== 'cross-lane' || !hz.isLethal) continue;
      if (Math.hypot(state.car.x - hz.x, state.car.y - hz.y) <= c.threatRadius) {
        return true;
      }
    }
    return false;
  }

  // --------------------------------------------------------------------------
  // PHASE 06 + 12: Balance Preview & Strict Single-Debit Transaction Rule
  // --------------------------------------------------------------------------
  function computeBalancePreview(actionId = state.controls.selectedAction) {
    const def = ACTIONS[actionId] || ACTIONS.turbo_pulse;
    const c = getActiveConstraint();
    const available = Math.floor(state.fuel);
    const baseCost = def.cost;
    const threatNear = c ? isCompetingThreatNear() : false;
    const surcharge = c && threatNear && baseCost > 0 ? c.competingActionSurcharge : 0;
    const cost = baseCost + surcharge;
    const reserveFloor = c ? c.reserveFloor : 0;
    const remaining = available - cost;
    const legal = baseCost === 0 ? true : remaining >= reserveFloor;
    const blockReason = legal ? null : remaining < 0 ? 'insufficient_fuel' : 'reserve_floor';

    return {
      actionId,
      label: def.label,
      available,
      baseCost,
      surcharge,
      cost,
      reserveFloor,
      threatNear,
      remaining,
      legal,
      blockReason,
    };
  }

  function processPendingActionTx() {
    const tx = state.controls.pendingAction;
    if (!tx) return null;

    // STRICT SINGLE-DEBIT GUARD: never debit the same transaction ID twice
    if (tx.debited || state.controls.lastDebitedTxId === tx.txId) {
      state.controls.pendingAction = null;
      return { ok: false, reason: 'already_debited', txId: tx.txId };
    }

    const def = ACTIONS[tx.actionId];
    if (!def) {
      state.controls.pendingAction = null;
      return { ok: false, reason: 'unknown_action', txId: tx.txId };
    }

    const preview = computeBalancePreview(tx.actionId);
    const before = preview.available;
    const effectiveCost = preview.cost;
    const remaining = preview.remaining;
    tx.debited = true;
    state.controls.pendingAction = null;

    if (!preview.legal) {
      state.controls.lastDebit = {
        txId: tx.txId,
        actionId: tx.actionId,
        cost: effectiveCost,
        surcharge: preview.surcharge,
        reserveFloor: preview.reserveFloor,
        before,
        after: before,
        remaining,
        source: tx.source,
        reason: preview.blockReason,
        legal: false,
      };
      state.controls.lastActionDelta = 0;
      state.controls.lastActionSpeedDelta = 0;
      const errLabel = preview.blockReason === 'reserve_floor'
        ? `RESERVE ${preview.reserveFloor}u FLOOR!`
        : `NEED ${effectiveCost}u FUEL`;
      spawnPopup(state.car.x, state.car.y - 22, errLabel, '#fb7185');
      triggerFeedbackCue({
        kind: 'invalid',
        x: state.car.x,
        y: state.car.y,
        shape: 'rect',
        hw: CAR_BOUNDS.halfLength,
        hh: CAR_BOUNDS.halfWidth,
        angle: state.car.angle,
        label: errLabel,
        duration: 0.55,
      });
      audio.invalidAction();
      return state.controls.lastDebit;
    }

    // Debit ONCE (includes any active Level 2 competing-hazard surcharge)
    state.fuel = Math.max(0, state.fuel - effectiveCost);
    state.controls.lastDebitedTxId = tx.txId;
    state.controls.debitCount += 1;
    let speedDelta = 0;
    let targetId = null;

    if (tx.actionId === 'turbo_pulse') {
      const fx = Math.cos(state.car.angle);
      const fy = Math.sin(state.car.angle);
      state.car.vx += fx * def.impulse;
      state.car.vy += fy * def.impulse;
      state.car.speed = Math.hypot(state.car.vx, state.car.vy);
      speedDelta = def.impulse;
      spawnBurst(state.car.x - fx * 14, state.car.y - fy * 14, '#fbbf24', 10, 120);
      const tag = preview.surcharge > 0 ? ` (+${preview.surcharge}u THREAT)` : '';
      spawnPopup(state.car.x, state.car.y - 22, `PULSE -${effectiveCost}u${tag} → ${Math.floor(state.fuel)}u`, '#fde68a');
      triggerFeedbackCue({
        kind: 'success',
        x: state.car.x,
        y: state.car.y,
        shape: 'rect',
        hw: CAR_BOUNDS.halfLength,
        hh: CAR_BOUNDS.halfWidth,
        angle: state.car.angle,
        label: `-${effectiveCost}u`,
        duration: 0.45,
      });
      audio.actionPulse();
    } else if (tx.actionId === 'fuel_scan') {
      // Prefer active fuel cans inside the currently selected side-route bay; fall back to globally nearest
      const activePool = state.fuelCans.filter((c) => c.active);
      const bayPool = state.selectedRouteId
        ? activePool.filter((c) => c.routeId === state.selectedRouteId)
        : [];
      const searchPool = bayPool.length > 0 ? bayPool : activePool;

      let nearest = null;
      let bestDist = Infinity;
      for (const can of searchPool) {
        const d = Math.hypot(can.x - state.car.x, can.y - state.car.y);
        if (d < bestDist) {
          bestDist = d;
          nearest = can;
        }
      }
      if (nearest) {
        for (const obj of state.interactiveObjects) {
          if (obj.state === 'selected') obj.state = 'idle';
        }
        nearest.state = 'selected';
        state.selectedObjectId = nearest.id;
        state.selectedRouteId = nearest.routeId;
        targetId = nearest.id;
        spawnBurst(nearest.x, nearest.y, '#38bdf8', 12, 125);
        spawnPopup(nearest.x, nearest.y - 18, `SCAN -${effectiveCost}u → ${Math.floor(state.fuel)}u`, '#7dd3fc');
        triggerFeedbackCue({
          kind: 'success',
          x: nearest.x,
          y: nearest.y,
          shape: 'rect',
          hw: FUEL_CAN_BOUNDS.halfW,
          hh: FUEL_CAN_BOUNDS.halfH,
          angle: 0,
          label: `SCAN`,
          duration: 0.5,
        });
      } else {
        spawnPopup(state.car.x, state.car.y - 22, 'NO ACTIVE FUEL', '#cbd5e1');
      }
      audio.actionScan();
    }

    const after = Math.floor(state.fuel);
    state.controls.availableFuelUnits = after;
    state.controls.previewRemaining = after - effectiveCost;
    state.controls.lastActionDelta = effectiveCost;
    state.controls.lastActionSpeedDelta = speedDelta;
    state.controls.lastDebit = {
      txId: tx.txId,
      actionId: tx.actionId,
      cost: effectiveCost,
      surcharge: preview.surcharge,
      reserveFloor: preview.reserveFloor,
      before,
      after,
      remaining: after,
      speedDelta,
      targetId,
      source: tx.source,
      legal: true,
    };
    return state.controls.lastDebit;
  }

  function dispatchAction(actionId, source = 'unknown', immediate = true) {
    const def = ACTIONS[actionId];
    if (!def) return { ok: false, reason: 'unknown_action' };

    const preview = computeBalancePreview(actionId);
    state.controls.availableFuelUnits = preview.available;
    state.controls.selectedAction = actionId;
    state.controls.selectedActionLabel = def.label;
    state.controls.selectedActionCost = preview.cost;
    state.controls.previewRemaining = preview.remaining;
    state.controls.lastInputSource = source;

    if (!preview.legal) {
      state.controls.lastActionDelta = 0;
      state.controls.lastActionSpeedDelta = 0;
      const errLabel = preview.blockReason === 'reserve_floor'
        ? `RESERVE ${preview.reserveFloor}u FLOOR!`
        : `NEED ${preview.cost}u FUEL`;
      spawnPopup(state.car.x, state.car.y - 22, errLabel, '#fb7185');
      triggerFeedbackCue({
        kind: 'invalid',
        x: state.car.x,
        y: state.car.y,
        shape: 'rect',
        hw: CAR_BOUNDS.halfLength,
        hh: CAR_BOUNDS.halfWidth,
        angle: state.car.angle,
        label: errLabel,
        duration: 0.55,
      });
      audio.invalidAction();
      updateHUD();
      return {
        ok: false,
        reason: preview.blockReason,
        actionId,
        cost: preview.cost,
        surcharge: preview.surcharge,
        reserveFloor: preview.reserveFloor,
        available: preview.available,
        previewRemaining: preview.remaining,
      };
    }

    let result = { ok: true };
    let speedDelta = 0;

    if (actionId === 'select_route_a' || actionId === 'select_route_b' || actionId === 'select_route_c') {
      result = selectRouteByIndex(def.routeIndex);
      state.controls.lastActionDelta = 0;
      state.controls.lastActionSpeedDelta = 0;
      state.controls.availableFuelUnits = Math.floor(state.fuel);
      state.controls.previewRemaining = state.controls.availableFuelUnits;
      updateHUD();
      return {
        ...result,
        actionId,
        source,
        cost: 0,
        availableBefore: preview.available,
        availableAfter: state.controls.availableFuelUnits,
        previewRemaining: state.controls.previewRemaining,
        speedDelta: 0,
        selectedRouteId: state.selectedRouteId,
        selectedObjectId: state.selectedObjectId,
      };
    }

    if (state.mode !== 'playing') {
      updateHUD();
      return { ok: false, reason: 'not_playing', actionId, cost: def.cost, available: preview.available, previewRemaining: preview.remaining };
    }

    // Queue single-debit transaction for updatePlaying()
    const txId = ++state.controls.nextTxId;
    state.controls.pendingAction = { txId, actionId, source, debited: false };

    let txResult = null;
    if (immediate) {
      txResult = processPendingActionTx();
      speedDelta = txResult ? txResult.speedDelta || 0 : 0;
      if (txResult && txResult.targetId) result.targetId = txResult.targetId;
    }

    updateHUD();
    return {
      ...result,
      ok: txResult ? txResult.legal : true,
      txId,
      actionId,
      source,
      cost: def.cost,
      availableBefore: preview.available,
      availableAfter: Math.floor(state.fuel),
      previewRemaining: Math.floor(state.fuel) - def.cost,
      speedDelta,
      debitCount: state.controls.debitCount,
      selectedRouteId: state.selectedRouteId,
      selectedObjectId: state.selectedObjectId,
    };
  }

  function demonstrateLegalMove() {
    if (state.mode !== 'playing') {
      startRace(0);
    }
    const routeRes = dispatchAction('select_route_a', 'demo');
    const beforeFuel = Math.floor(state.fuel);
    const preview = computeBalancePreview('fuel_scan');
    const scanRes = dispatchAction('fuel_scan', 'demo', false);
    // Process queued transaction inside the existing updatePlaying() rule step
    processPendingActionTx();
    const afterFuel = Math.floor(state.fuel);
    const msg = `DEMO: BAY A + SCAN (-2u) ${beforeFuel}u→${afterFuel}u ✓`;
    state.tutorial.lastDemoResult = msg;
    spawnPopup(state.car.x, state.car.y - 36, msg, '#4ade80');
    updateHUD();
    return {
      routeId: routeRes.routeId,
      previewRemaining: preview.remaining,
      beforeFuel,
      afterFuel,
      txId: scanRes.txId,
      debitCount: state.controls.debitCount,
      targetId: state.controls.lastDebit ? state.controls.lastDebit.targetId : null,
      message: msg,
    };
  }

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
    audio.unlock();
    keys[code] = true;
    syncHeldActionsFromKeys();

    if (code === 'KeyM') {
      toggleMute();
    } else if (code === 'KeyP' || code === 'Escape') {
      if (state.mode === 'playing') setPaused(true);
      else if (state.mode === 'paused') setPaused(false);
    } else if (code === 'KeyR') {
      cleanResetAndRestart('keyboard_R');
    } else if (code === 'Enter') {
      if (state.mode === 'menu') {
        startRace(state.levelIndex);
      } else if (state.mode === 'paused') {
        setPaused(false);
      }
    } else if (state.mode === 'menu' && code === 'Space') {
      startRace(state.levelIndex);
    } else if (state.mode === 'paused' && code === 'Space') {
      setPaused(false);
    } else if (KEY_TO_ACTION[code]) {
      dispatchAction(KEY_TO_ACTION[code], 'keyboard');
    }
  });

  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
    syncHeldActionsFromKeys();
  });

  window.addEventListener('blur', clearHeldInputs);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearHeldInputs();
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
    totalCredits: 0,
    sideRouteTime: 0,
    inSideRoute: false,
    currentSideRouteName: '',
    onOil: false,
    offRoad: false,
    consecutiveMainTime: 0,
    campSurgeActive: false,
    arenaThreatNear: false,
    checkpointMask: 0,
    shakeTime: 0,
    shakeMag: 0,
    hitCooldown: 0,
    lowFuelTimer: 0,
    goBannerTimer: 0,
    lastFrameTime: 0,
    hudFrozen: false,
    hudSnapshot: null,
    resultOutcome: null,
    resultReason: '',
    resultLocked: false,
    resultCount: 0,
    lastResetSource: 'none',
    resetCount: 0,
    car: {
      x: 455,
      y: 92,
      vx: 0,
      vy: 0,
      angle: 0,
      speed: 0,
      boosting: false,
      prevX: 455,
      prevY: 92,
    },
    pointer: {
      x: 0,
      y: 0,
      inside: false,
      down: false,
    },
    pointerRipples: [],
    controls: {
      availableFuelUnits: 100,
      selectedAction: 'turbo_pulse',
      selectedActionLabel: 'PULSE',
      selectedActionCost: 8,
      previewRemaining: 92,
      nextTxId: 0,
      lastDebitedTxId: -1,
      debitCount: 0,
      pendingAction: null,
      lastDebit: null,
      lastInputSource: 'none',
      lastActionDelta: 0,
      lastActionSpeedDelta: 0,
      heldActions: {
        forward: false,
        reverse: false,
        left: false,
        right: false,
        boost: false,
      },
    },
    selectedObjectId: null,
    selectedRouteId: null,
    laterHazardsActive: false,
    tutorial: {
      active: false,
      enteredSideRoute: false,
      collectedFuel: false,
      completed: false,
    },
    routeValves: [],
    fuelCans: [],
    oilPatches: [],
    hazards: [],
    interactiveObjects: [],
    particles: [],
    popups: [],
    feedbackCues: [],
    feedbackSeq: 0,
    lastFeedbackCue: null,
    carPulseTimer: 0,
    hudCueKind: null,
    hudCueTimer: 0,
    sfxCueTimer: 0,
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

    // 1b. Layered canyon contour strata / industrial deck floor plates
    bgCtx.save();
    if (level.nightMode) {
      bgCtx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      bgCtx.lineWidth = 1;
      for (let x = 0; x < LOGICAL_WIDTH; x += 48) {
        bgCtx.beginPath();
        bgCtx.moveTo(x, 0);
        bgCtx.lineTo(x, LOGICAL_HEIGHT);
        bgCtx.stroke();
      }
      for (let y = 0; y < LOGICAL_HEIGHT; y += 48) {
        bgCtx.beginPath();
        bgCtx.moveTo(0, y);
        bgCtx.lineTo(LOGICAL_WIDTH, y);
        bgCtx.stroke();
      }
      // Warm depot floodlight pools
      const lightCenters = [
        [480, 236, 175],
        [720, 270, 95],
        [480, 360, 100],
        [242, 270, 95],
      ];
      for (const [lx, ly, lr] of lightCenters) {
        const lg = bgCtx.createRadialGradient(lx, ly, 8, lx, ly, lr);
        lg.addColorStop(0, 'rgba(251, 191, 36, 0.14)');
        lg.addColorStop(1, 'rgba(251, 191, 36, 0)');
        bgCtx.fillStyle = lg;
        bgCtx.beginPath();
        bgCtx.arc(lx, ly, lr, 0, Math.PI * 2);
        bgCtx.fill();
      }
    } else {
      // Sculpted canyon contour rings radiating from central fuel depot
      const strataColors = [
        'rgba(128, 66, 32, 0.14)',
        'rgba(164, 96, 52, 0.11)',
        'rgba(255, 224, 184, 0.09)',
      ];
      for (let s = 0; s < 3; s++) {
        bgCtx.strokeStyle = strataColors[s];
        bgCtx.lineWidth = 2;
        bgCtx.beginPath();
        bgCtx.ellipse(480, 244, 178 + s * 28, 86 + s * 18, 0, 0, Math.PI * 2);
        bgCtx.stroke();
      }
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

    // 1c. Fuel Routing Steel Pipeline Network (connects central depot to each side-route bay!)
    bgCtx.save();
    bgCtx.lineCap = 'round';
    bgCtx.lineJoin = 'round';
    const depotX = 480;
    const depotY = 238;
    const pipeTargets = level.sideRoutes.map((sr) => {
      const mid = sr.points[Math.floor(sr.points.length / 2)];
      return [mid[0], mid[1]];
    });
    for (const [tx, ty] of pipeTargets) {
      // Pipe ground shadow
      bgCtx.strokeStyle = 'rgba(0, 0, 0, 0.34)';
      bgCtx.lineWidth = 10;
      bgCtx.beginPath();
      bgCtx.moveTo(depotX + 3, depotY + 4);
      bgCtx.lineTo(tx + 3, ty + 4);
      bgCtx.stroke();

      // Outer steel pipe jacket
      bgCtx.strokeStyle = level.nightMode ? '#475569' : '#6b5344';
      bgCtx.lineWidth = 8;
      bgCtx.beginPath();
      bgCtx.moveTo(depotX, depotY);
      bgCtx.lineTo(tx, ty);
      bgCtx.stroke();

      // Highlight stripe along pipe
      bgCtx.strokeStyle = level.nightMode ? '#38bdf8' : '#f59e0b';
      bgCtx.lineWidth = 2.2;
      bgCtx.beginPath();
      bgCtx.moveTo(depotX, depotY);
      bgCtx.lineTo(tx, ty);
      bgCtx.stroke();

      // Pipe joint flanges & red valve wheel halfway to bay
      for (const f of [0.35, 0.55, 0.72]) {
        const fx = lerp(depotX, tx, f);
        const fy = lerp(depotY, ty, f);
        bgCtx.fillStyle = '#1e293b';
        bgCtx.beginPath();
        bgCtx.arc(fx, fy, f === 0.55 ? 6 : 4, 0, Math.PI * 2);
        bgCtx.fill();
        if (f === 0.55) {
          bgCtx.strokeStyle = level.nightMode ? '#fb7185' : '#ef4444';
          bgCtx.lineWidth = 2;
          bgCtx.beginPath();
          bgCtx.arc(fx, fy, 4.5, 0, Math.PI * 2);
          bgCtx.stroke();
        }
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

    // Main highway painted dashed centerline + subtle worn racing groove
    bgCtx.save();
    tracePolyline(bgCtx, level.mainLoop, true);
    bgCtx.strokeStyle = 'rgba(10, 12, 16, 0.22)';
    bgCtx.lineWidth = level.mainHalfWidth * 0.9;
    bgCtx.stroke();

    bgCtx.setLineDash([20, 20]);
    tracePolyline(bgCtx, level.mainLoop, true);
    bgCtx.strokeStyle = p.dash;
    bgCtx.lineWidth = 3;
    bgCtx.stroke();
    bgCtx.restore();

    // 5. Static painted fork bay stencils & directional chevron arrows on asphalt
    bgCtx.save();
    bgCtx.font = '800 9px Consolas, monospace';
    bgCtx.textAlign = 'center';
    bgCtx.textBaseline = 'middle';
    for (const sr of level.sideRoutes) {
      const p0 = sr.points[0];
      const p1 = sr.points[1];
      const ang = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
      // Painted arrow chevron at fork entry
      const ax = lerp(p0[0], p1[0], 0.2);
      const ay = lerp(p0[1], p1[1], 0.2);
      bgCtx.save();
      bgCtx.translate(ax, ay);
      bgCtx.rotate(ang);
      bgCtx.strokeStyle = level.nightMode ? 'rgba(251, 113, 133, 0.7)' : 'rgba(253, 224, 71, 0.78)';
      bgCtx.lineWidth = 2.5;
      bgCtx.beginPath();
      bgCtx.moveTo(-6, -8); bgCtx.lineTo(4, 0); bgCtx.lineTo(-6, 8);
      bgCtx.stroke();
      bgCtx.restore();

      const mx = lerp(p0[0], p1[0], 0.45);
      const my = lerp(p0[1], p1[1], 0.45);
      bgCtx.fillStyle = 'rgba(16, 18, 24, 0.78)';
      bgCtx.fillRect(mx - 24, my - 8, 48, 16);
      bgCtx.strokeStyle = p.sideBorder;
      bgCtx.lineWidth = 1.2;
      bgCtx.strokeRect(mx - 24, my - 8, 48, 16);
      bgCtx.fillStyle = '#fde68a';
      bgCtx.fillText(sr.bayLabel || 'FUEL', mx, my + 0.5);
    }
    bgCtx.restore();

    // NOTE (Phase 03): Interactive oil slicks moved OFF bgCanvas into drawOilPatches()
    // so the background layer contains ZERO usable/interactive objects.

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

    // 8b. Central Fuel Routing Depot Architecture (rich non-interactive diorama art)
    bgCtx.save();
    if (!level.nightMode) {
      // Corrugated pump station roof
      bgCtx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      bgCtx.fillRect(422, 200, 56, 36);
      bgCtx.fillStyle = '#5c4b40';
      bgCtx.strokeStyle = '#d6c5b3';
      bgCtx.lineWidth = 1.5;
      bgCtx.fillRect(418, 196, 56, 36);
      bgCtx.strokeRect(418, 196, 56, 36);
      bgCtx.strokeStyle = 'rgba(255,255,255,0.16)';
      bgCtx.lineWidth = 1;
      for (let rx = 426; rx < 474; rx += 8) {
        bgCtx.beginPath(); bgCtx.moveTo(rx, 196); bgCtx.lineTo(rx, 232); bgCtx.stroke();
      }

      // Twin cylindrical fuel silos
      for (const [sx, sy] of [[506, 210], [546, 210]]) {
        bgCtx.fillStyle = 'rgba(0,0,0,0.28)';
        bgCtx.beginPath(); bgCtx.arc(sx + 4, sy + 5, 16, 0, Math.PI * 2); bgCtx.fill();
        bgCtx.fillStyle = '#cbd5e1';
        bgCtx.strokeStyle = '#475569';
        bgCtx.lineWidth = 1.5;
        bgCtx.beginPath(); bgCtx.arc(sx, sy, 16, 0, Math.PI * 2); bgCtx.fill(); bgCtx.stroke();
        bgCtx.strokeStyle = '#ea580c';
        bgCtx.lineWidth = 2.5;
        bgCtx.beginPath(); bgCtx.arc(sx, sy, 10, 0, Math.PI * 2); bgCtx.stroke();
      }

      // Small solar panel rack
      bgCtx.fillStyle = '#1e3a8a';
      bgCtx.strokeStyle = '#93c5fd';
      bgCtx.lineWidth = 1.2;
      bgCtx.fillRect(380, 224, 28, 16);
      bgCtx.strokeRect(380, 224, 28, 16);
      bgCtx.beginPath();
      bgCtx.moveTo(394, 224); bgCtx.lineTo(394, 240);
      bgCtx.moveTo(380, 232); bgCtx.lineTo(408, 232);
      bgCtx.stroke();
    } else {
      // Glowing refinery control room strip & manifold rings
      bgCtx.fillStyle = '#0f172a';
      bgCtx.strokeStyle = '#38bdf8';
      bgCtx.lineWidth = 1.5;
      bgCtx.fillRect(452, 260, 56, 20);
      bgCtx.strokeRect(452, 260, 56, 20);
      for (let wx = 458; wx <= 496; wx += 12) {
        bgCtx.fillStyle = '#fbbf24';
        bgCtx.fillRect(wx, 266, 7, 6);
      }

      // Level 2 competing hazard warning bands along main-highway drone corridors
      if (Array.isArray(level.arenaHazards) && level.arenaHazards.length > 0) {
        for (const ah of level.arenaHazards) {
          bgCtx.save();
          bgCtx.strokeStyle = 'rgba(251, 113, 133, 0.24)';
          bgCtx.lineWidth = ah.radius * 2 + 8;
          bgCtx.lineCap = 'round';
          bgCtx.beginPath();
          bgCtx.moveTo(ah.ax, ah.ay);
          bgCtx.lineTo(ah.bx, ah.by);
          bgCtx.stroke();

          bgCtx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
          bgCtx.lineWidth = 1.5;
          bgCtx.setLineDash([6, 6]);
          bgCtx.beginPath();
          bgCtx.moveTo(ah.ax, ah.ay);
          bgCtx.lineTo(ah.bx, ah.by);
          bgCtx.stroke();
          bgCtx.restore();
        }
      }
    }
    bgCtx.restore();

    // Center watermark label (positioned safely clear of side routes)
    bgCtx.save();
    bgCtx.textAlign = 'center';
    const labelY = level.nightMode ? 304 : 254;
    bgCtx.fillStyle = level.nightMode ? 'rgba(226, 232, 240, 0.62)' : 'rgba(58, 30, 14, 0.72)';
    bgCtx.font = '800 17px Impact, "Arial Narrow", sans-serif';
    bgCtx.fillText(p.centerLabel, LOGICAL_WIDTH / 2, labelY);
    bgCtx.font = '700 10px Consolas, monospace';
    bgCtx.fillText('G0555 • FUEL ROUTING DEPOT', LOGICAL_WIDTH / 2, labelY + 15);
    bgCtx.restore();

    // Subtle track border + corner calibration ticks (verify 960x540 bounds)
    const borderCol = level.nightMode ? 'rgba(56, 189, 248, 0.35)' : 'rgba(245, 158, 11, 0.38)';
    bgCtx.strokeStyle = borderCol;
    bgCtx.lineWidth = 3;
    bgCtx.strokeRect(1.5, 1.5, LOGICAL_WIDTH - 3, LOGICAL_HEIGHT - 3);

    const tickLen = 18;
    const inset = 6;
    bgCtx.strokeStyle = level.nightMode ? 'rgba(125, 211, 252, 0.7)' : 'rgba(253, 230, 138, 0.75)';
    bgCtx.lineWidth = 2;
    bgCtx.beginPath();
    // Top-left
    bgCtx.moveTo(inset, inset + tickLen); bgCtx.lineTo(inset, inset); bgCtx.lineTo(inset + tickLen, inset);
    // Top-right
    bgCtx.moveTo(LOGICAL_WIDTH - inset - tickLen, inset); bgCtx.lineTo(LOGICAL_WIDTH - inset, inset); bgCtx.lineTo(LOGICAL_WIDTH - inset, inset + tickLen);
    // Bottom-left
    bgCtx.moveTo(inset, LOGICAL_HEIGHT - inset - tickLen); bgCtx.lineTo(inset, LOGICAL_HEIGHT - inset); bgCtx.lineTo(inset + tickLen, LOGICAL_HEIGHT - inset);
    // Bottom-right
    bgCtx.moveTo(LOGICAL_WIDTH - inset - tickLen, LOGICAL_HEIGHT - inset); bgCtx.lineTo(LOGICAL_WIDTH - inset, LOGICAL_HEIGHT - inset); bgCtx.lineTo(LOGICAL_WIDTH - inset, LOGICAL_HEIGHT - inset - tickLen);
    bgCtx.stroke();
  }

  // --------------------------------------------------------------------------
  // PHASE 04: Interactive Object Helpers (Position, Shape, State, Reset)
  // --------------------------------------------------------------------------
  function cloneShape(shape) {
    return { ...shape };
  }

  function hitTestInteractive(obj, px, py) {
    const s = obj.shape;
    const dx = px - obj.x;
    const dy = py - obj.y;
    if (s.type === 'circle') {
      return dx * dx + dy * dy <= s.r * s.r;
    }
    if (s.type === 'ellipse') {
      const cos = Math.cos(-(s.angle || 0));
      const sin = Math.sin(-(s.angle || 0));
      const lx = dx * cos - dy * sin;
      const ly = dx * sin + dy * cos;
      return (lx * lx) / (s.rx * s.rx) + (ly * ly) / (s.ry * s.ry) <= 1.0;
    }
    if (s.type === 'rect') {
      return Math.abs(dx) <= s.w * 0.5 && Math.abs(dy) <= s.h * 0.5;
    }
    return false;
  }

  function snapshotObjectReset(obj) {
    return {
      x: obj.x,
      y: obj.y,
      shape: cloneShape(obj.shape),
      state: obj.state,
      active: obj.active,
      respawnTimer: obj.respawnTimer || 0,
      cycleId: obj.cycleId || 1,
      lastCreditedCycleId: obj.lastCreditedCycleId || 0,
      cycleTime: obj.cycleTime || 0,
      behaviorPhase: obj.behaviorPhase || 'standby',
      isLethal: !!obj.isLethal,
      phaseProgress: obj.phaseProgress || 0,
    };
  }

  function resetInteractiveObjects() {
    state.selectedObjectId = null;
    state.selectedRouteId = null;
    for (const obj of state.interactiveObjects) {
      const r = obj.reset;
      obj.x = r.x;
      obj.y = r.y;
      obj.shape = cloneShape(r.shape);
      obj.state = r.state; // restores 'idle' | 'selected' | 'completed'
      obj.active = r.active;
      if (typeof r.respawnTimer === 'number') {
        obj.respawnTimer = r.respawnTimer;
      }
      if (typeof r.cycleId === 'number') {
        obj.cycleId = r.cycleId;
      }
      if (typeof r.lastCreditedCycleId === 'number') {
        obj.lastCreditedCycleId = r.lastCreditedCycleId;
      }
      if (typeof r.cycleTime === 'number') {
        obj.cycleTime = r.cycleTime;
      }
      if (typeof r.behaviorPhase === 'string') {
        obj.behaviorPhase = r.behaviorPhase;
      }
      if (typeof r.isLethal === 'boolean') {
        obj.isLethal = r.isLethal;
      }
      if (typeof r.phaseProgress === 'number') {
        obj.phaseProgress = r.phaseProgress;
      }
    }
  }

  function selectInteractiveAt(px, py) {
    // Priority order: fuel cans -> route valves -> hazard gates -> oil patches
    const ordered = [
      ...state.fuelCans,
      ...state.routeValves,
      ...state.hazards,
      ...state.oilPatches,
    ];
    const hit = ordered.find((obj) => hitTestInteractive(obj, px, py));

    if (!hit) {
      // Clicking empty track clears selection back to idle (unless completed)
      if (state.selectedObjectId) {
        for (const obj of state.interactiveObjects) {
          if (obj.state === 'selected') obj.state = 'idle';
        }
        state.selectedObjectId = null;
        state.selectedRouteId = null;
      }
      return null;
    }

    for (const obj of state.interactiveObjects) {
      if (obj.state === 'selected') obj.state = 'idle';
    }

    if (hit.state !== 'completed') {
      hit.state = 'selected';
    }
    state.selectedObjectId = hit.id;
    state.selectedRouteId = hit.routeId || null;

    // Selecting a route valve delegates to the exact same action as keyboard keys 1/2/3!
    if (hit.kind === 'route_valve') {
      const idx = state.routeValves.findIndex((v) => v.id === hit.id);
      if (idx >= 0) {
        const actionId = idx === 0 ? 'select_route_a' : idx === 1 ? 'select_route_b' : 'select_route_c';
        dispatchAction(actionId, 'pointer');
      }
    } else if (hit.kind === 'fuel_can') {
      spawnPopup(hit.x, hit.y - 20, `+${hit.amount} FUEL TARGET`, '#fde68a');
    } else if (hit.kind === 'hazard_gate') {
      spawnPopup(hit.x, hit.y - 20, hit.active ? 'HAZARD: ACTIVE' : 'HAZARD: OFF', '#cbd5e1');
    }
    return hit;
  }

  function exportInteractiveSummary() {
    return state.interactiveObjects.map((o) => ({
      id: o.id,
      kind: o.kind,
      routeId: o.routeId,
      x: o.x,
      y: o.y,
      shape: cloneShape(o.shape),
      state: o.state,
      active: o.active,
      respawnTimer: o.respawnTimer || 0,
      reset: {
        x: o.reset.x,
        y: o.reset.y,
        shape: cloneShape(o.reset.shape),
        state: o.reset.state,
        active: o.reset.active,
        respawnTimer: o.reset.respawnTimer || 0,
      },
    }));
  }

  // Expose verification helpers for interactive objects, reset, unified controls & sprite-bound tests
  window.__FUEL_RUSH_GET_OBJECTS__ = exportInteractiveSummary;
  window.__FUEL_RUSH_RESET_OBJECTS__ = () => {
    resetInteractiveObjects();
    return exportInteractiveSummary();
  };
  window.__FUEL_RUSH_DISPATCH_ACTION__ = dispatchAction;
  window.__FUEL_RUSH_DEMO_LEGAL_MOVE__ = demonstrateLegalMove;
  window.__FUEL_RUSH_CLEAR_HELD__ = clearHeldInputs;
  window.__FUEL_RUSH_SPRITE_BOUNDS__ = {
    CAR_BOUNDS,
    FUEL_CAN_BOUNDS,
    carOverlapsFuelCan,
    carOverlapsCircle,
    tryCollectFuelCan,
  };
  window.__FUEL_RUSH_GET_CONTROLS__ = () => ({
    ...state.controls,
    heldActions: { ...state.controls.heldActions },
    preview: computeBalancePreview(),
    fuel: state.fuel,
    totalCredits: state.totalCredits,
  });
  window.__FUEL_RUSH_HUD__ = {
    computeGoalProgress,
    captureHudSnapshot,
    freezeHudOnCompletion,
    isFrozen: () => state.hudFrozen,
    getSnapshot: () => (state.hudSnapshot ? { ...state.hudSnapshot } : null),
  };
  window.__FUEL_RUSH_RESULTS__ = {
    cleanResetAndRestart,
    goToNextLevel,
    getResult: () => ({
      mode: state.mode,
      outcome: state.resultOutcome,
      reason: state.resultReason,
      resetCount: state.resetCount,
      lastResetSource: state.lastResetSource,
    }),
  };
  window.__FUEL_RUSH_CONSTRAINTS__ = {
    LEVEL_2_CONSTRAINTS,
    getActiveConstraint,
    isCompetingThreatNear,
    computeBalancePreview,
    getState: () => ({
      levelIndex: state.levelIndex,
      consecutiveMainTime: state.consecutiveMainTime,
      campSurgeActive: state.campSurgeActive,
      arenaThreatNear: state.arenaThreatNear,
      fuel: state.fuel,
    }),
  };
  window.__FUEL_RUSH_HAZARDS__ = {
    HAZARD_CYCLE,
    computeHazardPhase,
    updateHazards,
    getHazards: () =>
      state.hazards.map((h) => ({
        id: h.id,
        pattern: h.pattern || 'sweeper',
        routeId: h.routeId,
        active: h.active,
        cycleTime: h.cycleTime || 0,
        behaviorPhase: h.behaviorPhase,
        isLethal: !!h.isLethal,
        phaseProgress: h.phaseProgress || 0,
        x: h.x,
        y: h.y,
      })),
  };
  window.__FUEL_RUSH_GOAL__ = {
    evaluateVictoryConditions,
    finishRace,
    getResultLockState: () => ({
      mode: state.mode,
      resultLocked: state.resultLocked,
      resultCount: state.resultCount,
      resultOutcome: state.resultOutcome,
      resultReason: state.resultReason,
    }),
  };
  window.__FUEL_RUSH_FEEDBACK__ = {
    isReducedMotion,
    setReducedMotionOverride: (val) => {
      reducedMotionOverride = val === null || val === undefined ? null : !!val;
      return isReducedMotion();
    },
    triggerFeedbackCue,
    getCues: () => state.feedbackCues.map((c) => ({ ...c })),
    getLastCue: () => (state.lastFeedbackCue ? { ...state.lastFeedbackCue } : null),
    setFuelForTest: (val) => {
      state.fuel = clamp(Number(val) || 0, 0, 100);
      updateHUD();
      return state.fuel;
    },
    collectCanForTest: (index = 0) => {
      const can = state.fuelCans[index];
      if (!can) return { credited: false, reason: 'missing_can' };
      return tryCollectFuelCan({ x: can.x, y: can.y, angle: 0 }, can);
    },
  };
  window.__FUEL_RUSH_AUDIO__ = {
    SOUND_SIGNATURES,
    isUnlocked: () => audio.unlocked,
    isMuted: () => audio.muted,
    setMuted: (val) => {
      if (audio.muted !== !!val) toggleMute();
      return audio.muted;
    },
    getTonePlayCount: () => audio.tonePlayCount,
    getHistory: () => audio.history.slice(),
    clearHistory: () => { audio.history = []; audio.tonePlayCount = 0; },
    playCue: (name) => {
      if (typeof audio[name] === 'function') audio[name]();
    },
  };

  // --------------------------------------------------------------------------
  // Reset / Initialize Level Entities
  // --------------------------------------------------------------------------
  function loadLevel(levelIndex) {
    state.levelIndex = clamp(levelIndex, 0, LEVELS.length - 1);
    state.level = LEVELS[state.levelIndex];
    buildStaticBackground(state.level);
    skidCtx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Build structured interactive objects: position, shape, state ('idle'|'selected'|'completed'), reset value
    state.routeValves = [];
    state.fuelCans = [];
    state.oilPatches = [];
    state.hazards = [];
    state.interactiveObjects = [];
    state.selectedObjectId = null;
    state.selectedRouteId = null;

    const isTutorialLevel = state.levelIndex === 0;
    state.laterHazardsActive = false;
    state.tutorial = {
      active: isTutorialLevel,
      enteredSideRoute: false,
      collectedFuel: false,
      completed: !isTutorialLevel,
    };

    for (const sr of state.level.sideRoutes) {
      // 1. Side-Route Entry Valve (idle / selected / completed)
      const entry = sr.points[0];
      const nextPt = sr.points[1];
      const valve = {
        id: `valve_${state.level.code}_${sr.id}`,
        kind: 'route_valve',
        routeId: sr.id,
        routeName: sr.name,
        bayLabel: sr.bayLabel || 'BAY',
        x: entry[0],
        y: entry[1],
        angle: Math.atan2(nextPt[1] - entry[1], nextPt[0] - entry[0]),
        shape: { type: 'circle', r: 18 },
        state: 'idle',
        active: true,
        respawnTimer: 0,
      };
      valve.reset = snapshotObjectReset(valve);
      state.routeValves.push(valve);
      state.interactiveObjects.push(valve);

      // 2. Fuel Cans (interactive pickups matching drawFuelCan sprite bounds)
      sr.fuelNodes.forEach((node, idx) => {
        const can = {
          id: `can_${state.level.code}_${sr.id}_${idx}`,
          kind: 'fuel_can',
          routeId: sr.id,
          routeName: sr.name,
          x: node.x,
          y: node.y,
          shape: { type: 'rect', w: FUEL_CAN_BOUNDS.halfW * 2, h: FUEL_CAN_BOUNDS.halfH * 2 },
          amount: node.amount,
          bonus: node.bonus,
          state: 'idle',
          active: true,
          respawnTimer: 0,
          respawnDuration: (state.level.limits && state.level.limits.fuelRespawnDuration) || 8.5,
          cycleId: 1,
          lastCreditedCycleId: 0,
        };
        can.reset = snapshotObjectReset(can);
        state.fuelCans.push(can);
        state.interactiveObjects.push(can);
      });

      // 3. Oil Patches (interactive traction hazards)
      sr.oilPatches.forEach((oil, idx) => {
        const patch = {
          id: `oil_${state.level.code}_${sr.id}_${idx}`,
          kind: 'oil_patch',
          routeId: sr.id,
          x: oil.x,
          y: oil.y,
          rx: oil.rx,
          ry: oil.ry,
          angle: oil.angle,
          shape: { type: 'ellipse', rx: oil.rx, ry: oil.ry, angle: oil.angle },
          state: 'idle',
          active: true,
          respawnTimer: 0,
        };
        patch.reset = snapshotObjectReset(patch);
        state.oilPatches.push(patch);
        state.interactiveObjects.push(patch);
      });

      // 4. Hazard Gates (later hazards kept INACTIVE initially)
      sr.hazards.forEach((hz, idx) => {
        const tier = hz.tier || 2;
        const startActive = isTutorialLevel ? false : tier === 1;
        const gate = {
          ...hz,
          id: `hz_${state.level.code}_${sr.id}_${idx}`,
          kind: 'hazard_gate',
          tier,
          pattern: 'sweeper',
          routeId: sr.id,
          shape: { type: 'circle', r: hz.radius },
          state: 'idle',
          active: startActive,
          respawnTimer: 0,
          cycleTime: 0,
          behaviorPhase: startActive ? 'active' : 'standby',
          isLethal: startActive,
          phaseProgress: 0,
          x: startActive ? (hz.ax + hz.bx) * 0.5 : hz.ax,
          y: startActive ? (hz.ay + hz.by) * 0.5 : hz.ay,
        };
        gate.reset = snapshotObjectReset(gate);
        state.hazards.push(gate);
        state.interactiveObjects.push(gate);
      });
    }

    // Layer competing main-highway arena hazards (Level 2 only — Level 1 stays unchanged!)
    if (Array.isArray(state.level.arenaHazards)) {
      state.level.arenaHazards.forEach((hz, idx) => {
        const tier = hz.tier || 2;
        const startActive = tier === 1;
        const openingCycleTime = hz.cycleOffset || 0;
        const initPhase = startActive
          ? computeHazardPhase(openingCycleTime)
          : { phase: 'standby', isLethal: false, progress: 0 };
        const gate = {
          ...hz,
          id: hz.id || `arena_${state.level.code}_${idx}`,
          kind: 'hazard_gate',
          tier,
          pattern: hz.pattern || 'cross-lane',
          routeId: 'main_highway',
          shape: { type: 'circle', r: hz.radius },
          state: 'idle',
          active: startActive,
          respawnTimer: 0,
          cycleTime: openingCycleTime,
          behaviorPhase: initPhase.phase,
          isLethal: initPhase.isLethal,
          phaseProgress: initPhase.progress,
          x: hz.ax,
          y: hz.ay,
        };
        gate.reset = snapshotObjectReset(gate);
        state.hazards.push(gate);
        state.interactiveObjects.push(gate);
      });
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
    state.controls.availableFuelUnits = 100;
    state.controls.previewRemaining = 100 - state.controls.selectedActionCost;
    state.controls.nextTxId = 0;
    state.controls.lastDebitedTxId = -1;
    state.controls.debitCount = 0;
    state.controls.pendingAction = null;
    state.controls.lastDebit = null;
    state.controls.lastActionDelta = 0;
    state.controls.lastActionSpeedDelta = 0;
    state.lap = 1;
    state.score = 0;
    state.fuel = 100;
    state.fuelPickups = 0;
    state.totalCredits = 0;
    state.sideRouteTime = 0;
    state.inSideRoute = false;
    state.currentSideRouteName = '';
    state.onOil = false;
    state.offRoad = false;
    state.consecutiveMainTime = 0;
    state.campSurgeActive = false;
    state.arenaThreatNear = false;
    state.checkpointMask = 0;
    state.shakeTime = 0;
    state.shakeMag = 0;
    state.hitCooldown = 0;
    state.lowFuelTimer = 0;
    state.goBannerTimer = 0;
    state.hudFrozen = false;
    state.hudSnapshot = null;
    state.resultOutcome = null;
    state.resultReason = '';
    state.resultLocked = false;
    state.resultCount = 0;
    if (ui.hudBar) ui.hudBar.classList.remove('frozen');
    if (ui.hudFrozenBadge) ui.hudFrozenBadge.classList.add('hidden');
    if (ui.resultReason) {
      ui.resultReason.classList.remove('win', 'fail');
      ui.resultReason.textContent = '';
    }
    state.particles = [];
    state.popups = [];
    state.pointerRipples = [];
    state.feedbackCues = [];
    state.lastFeedbackCue = null;
    state.carPulseTimer = 0;
    state.hudCueKind = null;
    state.hudCueTimer = 0;
    if (ui.fuelTrack) ui.fuelTrack.classList.remove('cue-success', 'cue-invalid');
    if (ui.unitsCostReadout) ui.unitsCostReadout.classList.remove('cue-success', 'cue-invalid');
    state.pointer.down = false;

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
    clearHeldInputs();
    loadLevel(levelIndex);
    state.mode = 'playing';
    state.goBannerTimer = 1.05;
    showOverlay(null);
    ui.pauseBtn.textContent = 'PAUSE';
    ui.pauseBtn.disabled = false;
    ui.restartBtn.disabled = false;
    ui.barRetryBtn.disabled = false;
    audio.unlock();
    audio.startEngine();
    audio.raceStart();
    spawnPopup(state.car.x, state.car.y - 26, 'GO!', '#fde68a');
  }

  // PHASE 09: Single clean reset path wired to all Retry buttons and the R key
  function cleanResetAndRestart(source = 'retry_button') {
    clearHeldInputs();
    resetInteractiveObjects();
    state.resetCount += 1;
    state.lastResetSource = source;
    startRace(state.levelIndex);
    return {
      ok: true,
      source,
      resetCount: state.resetCount,
      mode: state.mode,
      levelIndex: state.levelIndex,
      fuel: state.fuel,
      lap: state.lap,
      elapsed: state.elapsed,
      score: state.score,
      hudFrozen: state.hudFrozen,
    };
  }

  // PHASE 11: Clean transition to next level (clears all transient state)
  function goToNextLevel() {
    const nextIdx = Math.min(LEVELS.length - 1, state.levelIndex + 1);
    clearHeldInputs();
    state.particles = [];
    state.popups = [];
    state.pointerRipples = [];
    state.selectedObjectId = null;
    state.selectedRouteId = null;
    state.hudFrozen = false;
    state.hudSnapshot = null;
    state.resultOutcome = null;
    state.resultReason = '';
    state.resultLocked = false;
    state.resultCount = 0;
    startRace(nextIdx);
    return {
      ok: true,
      levelIndex: state.levelIndex,
      levelCode: state.level.code,
      hasCompetingHazards: !!state.level.hasCompetingHazards,
      arenaHazardCount: Array.isArray(state.level.arenaHazards) ? state.level.arenaHazards.length : 0,
    };
  }

  // PHASE 18: Play Again restores Level 1 + structured Tutorial Challenge cleanly
  function playAgainFromTutorial() {
    clearHeldInputs();
    state.particles = [];
    state.popups = [];
    state.pointerRipples = [];
    state.feedbackCues = [];
    state.selectedObjectId = null;
    state.selectedRouteId = null;
    state.hudFrozen = false;
    state.hudSnapshot = null;
    state.resultOutcome = null;
    state.resultReason = '';
    state.resultLocked = false;
    state.resultCount = 0;
    startRace(0); // restores Level 1 with tutorial.active = true and all hazards parked OFF
    return {
      ok: true,
      levelIndex: state.levelIndex,
      levelCode: state.level.code,
      tutorialActive: state.tutorial.active,
      tutorialCompleted: state.tutorial.completed,
      laterHazardsActive: state.laterHazardsActive,
      hudFrozen: state.hudFrozen,
      mode: state.mode,
    };
  }

  function setPaused(paused) {
    if (paused && state.mode === 'playing') {
      state.mode = 'paused';
      clearHeldInputs();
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
    clearHeldInputs();
    ui.pauseBtn.textContent = 'PAUSE';
    ui.pauseBtn.disabled = true;
    ui.restartBtn.disabled = true;
    ui.barRetryBtn.disabled = true;
    ui.tutorialBar.classList.add('hidden');
    ui.routeAlert.classList.add('hidden');
    loadLevel(state.levelIndex);
    showOverlay(ui.startOverlay);
    audio.updateEngine(0, false, false);
  }

  function activateLaterHazards(reasonText = 'LATER HAZARDS ACTIVE!') {
    if (state.laterHazardsActive) return;
    state.laterHazardsActive = true;
    let woken = 0;
    for (const hz of state.hazards) {
      if (!hz.active) {
        hz.active = true;
        if (hz.pattern === 'cross-lane') {
          const p = computeHazardPhase(hz.cycleTime || 0);
          hz.behaviorPhase = p.phase;
          hz.isLethal = p.isLethal;
          hz.phaseProgress = p.progress;
        } else {
          hz.behaviorPhase = 'active';
          hz.isLethal = true;
          hz.phaseProgress = 0;
        }
        woken += 1;
        spawnBurst(hz.x, hz.y, '#fb7185', 10, 110);
      }
    }
    if (woken > 0) {
      audio.hazardWarning();
      spawnPopup(LOGICAL_WIDTH / 2, 120, reasonText, '#fb7185');
    }
  }

  function skipTutorial() {
    if (!state.tutorial.active) return;
    state.tutorial.active = false;
    state.tutorial.completed = true;
    activateLaterHazards('TUTORIAL SKIPPED • HAZARDS LIVE');
    updateHUD();
  }

  // --------------------------------------------------------------------------
  // PHASE 15: Mandatory Final Victory Check (Level 2 requires ALL conditions)
  // --------------------------------------------------------------------------
  function evaluateVictoryConditions(allCheckpointsCleared = true) {
    const level = state.level;
    const limits = level.limits || null;
    const missing = [];

    const lapsComplete = state.lap >= level.targetLaps && allCheckpointsCleared;
    if (!lapsComplete) {
      missing.push(`completed ${state.lap}/${level.targetLaps} laps`);
    }

    if (state.fuel <= 0) {
      missing.push('fuel tank hit 0%');
    }

    if (limits) {
      const reqFuel = limits.minFuelPickups || 0;
      if (state.fuelPickups < reqFuel) {
        missing.push(`collected ${state.fuelPickups}/${reqFuel} required side-route fuel cans`);
      }
      if (state.sideRouteTime <= 0) {
        missing.push('did not enter any dangerous side route');
      }
      if (state.fuel < (limits.reserveFloor || 0)) {
        missing.push(`finished with ${Math.round(state.fuel)}% fuel (need ≥${limits.reserveFloor}% reserve)`);
      }
    }

    const won = missing.length === 0;
    const isNearWin = !won && lapsComplete && state.fuel > 0;
    const reason = won
      ? limits
        ? `REASON: Cleared ${level.code} — ${level.targetLaps} laps, ${state.fuelPickups}/${limits.minFuelPickups} side-route cans, ${Math.round(state.fuel)}% fuel (≥${limits.reserveFloor}% reserve).`
        : `REASON: Finished all ${level.targetLaps} laps through every checkpoint with ${Math.round(state.fuel)}% fuel left.`
      : isNearWin
        ? `REASON: Near win missed — ${missing.join('; ')}.`
        : `REASON: ${missing.join('; ')}.`;

    return {
      won,
      isNearWin,
      missing,
      reason,
      conditions: {
        lapsComplete,
        fuelAboveZero: state.fuel > 0,
        fuelPickupsMet: limits ? state.fuelPickups >= (limits.minFuelPickups || 0) : true,
        sideRouteVisited: limits ? state.sideRouteTime > 0 : true,
        reserveMet: limits ? state.fuel >= (limits.reserveFloor || 0) : true,
      },
    };
  }

  function finishRace(won, customReason = '') {
    // STRICT SINGLE-RESULT GUARD: guarantee only ONE result ever appears per run
    if (state.resultLocked) {
      return {
        ok: false,
        reason: 'result_already_shown',
        resultCount: state.resultCount,
        outcome: state.resultOutcome,
      };
    }
    state.resultLocked = true;
    state.resultCount += 1;

    state.mode = won ? 'win' : 'gameover';
    state.resultOutcome = won ? 'win' : 'fail';
    ui.pauseBtn.disabled = true;
    ui.tutorialBar.classList.add('hidden');
    ui.routeAlert.classList.add('hidden');
    audio.updateEngine(0, false, false);

    if (won) {
      const fuelBonus = Math.round(state.fuel * 10);
      state.score += fuelBonus;
      const isBest = saveBestTime(state.levelIndex, state.elapsed);
      const reason =
        customReason ||
        `REASON: Finished all ${state.level.targetLaps} laps through every checkpoint with ${Math.round(state.fuel)}% fuel left.`;
      state.resultReason = reason;
      ui.resultEyebrow.textContent = isBest ? 'NEW RECORD!' : `${state.level.code} • ${state.level.name.toUpperCase()}`;
      ui.resultTitle.textContent = 'FINISH LINE!';
      ui.resultSub.textContent = `Completed ${state.level.targetLaps} laps with ${Math.round(state.fuel)}% fuel left (+${fuelBonus} bonus).`;
      if (ui.resultReason) {
        ui.resultReason.textContent = reason;
        ui.resultReason.classList.remove('fail');
        ui.resultReason.classList.add('win');
      }
      audio.win();

      const hasNext = state.levelIndex < LEVELS.length - 1;
      ui.nextLevelBtn.classList.toggle('hidden', !hasNext);
      if (ui.playAgainBtn) ui.playAgainBtn.classList.toggle('hidden', hasNext);
      if (ui.retryBtn) {
        ui.retryBtn.className = hasNext ? 'secondary-btn' : 'secondary-btn';
        ui.retryBtn.textContent = 'RETRY STAGE (R)';
      }
    } else {
      const reason =
        customReason ||
        `REASON: Fuel tank reached 0% on Lap ${state.lap}/${state.level.targetLaps} before crossing the finish line.`;
      const isNearWin = reason.startsWith('REASON: Near win missed');
      state.resultReason = reason;
      ui.resultEyebrow.textContent = isNearWin ? 'SO CLOSE — OBJECTIVE MISSED' : 'TANK EMPTY';
      ui.resultTitle.textContent = isNearWin ? 'NEAR WIN — INCOMPLETE' : 'OUT OF FUEL';
      ui.resultSub.textContent = isNearWin
        ? 'Adapt into the side routes to hit every mandatory Level 2 target.'
        : 'Dive into the amber side routes to keep your engine alive.';
      if (ui.resultReason) {
        ui.resultReason.textContent = reason;
        ui.resultReason.classList.remove('win');
        ui.resultReason.classList.add('fail');
      }
      ui.nextLevelBtn.classList.add('hidden');
      if (ui.playAgainBtn) ui.playAgainBtn.classList.toggle('hidden', state.levelIndex === 0);
      if (ui.retryBtn) {
        ui.retryBtn.className = 'primary-btn';
        ui.retryBtn.textContent = 'RETRY STAGE (R)';
      }
      audio.outOfFuel();
    }

    const best = getBestTime(state.levelIndex);
    ui.resTime.textContent = formatTime(state.elapsed);
    ui.resScore.textContent = String(state.score);
    ui.resFuelCount.textContent = String(state.fuelPickups);
    ui.resBest.textContent = best !== null ? formatTime(best) : '--';
    freezeHudOnCompletion(won ? 'win' : 'gameover');
    showOverlay(ui.resultOverlay);
    return {
      ok: true,
      outcome: state.resultOutcome,
      reason: state.resultReason,
      resultCount: state.resultCount,
    };
  }

  function toggleMute() {
    audio.muted = !audio.muted;
    ui.muteBtn.textContent = audio.muted ? 'SFX OFF' : 'SFX ON';
    if (typeof ui.muteBtn.setAttribute === 'function') {
      ui.muteBtn.setAttribute('aria-pressed', String(audio.muted));
    }
    if (audio.muted) {
      audio.updateEngine(0, false, false);
      if (ui.sfxCueBadge) {
        ui.sfxCueBadge.textContent = 'MUTE • VISUAL ON';
        ui.sfxCueBadge.classList.remove('hidden', 'cue-valid', 'cue-done');
        ui.sfxCueBadge.classList.add('cue-warn');
        state.sfxCueTimer = 1.4;
      }
    }
  }

  // --------------------------------------------------------------------------
  // Particle & Floating Popup Helpers
  // --------------------------------------------------------------------------
  function spawnBurst(x, y, color, count = 12, speed = 130) {
    if (isReducedMotion()) return;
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
    if (isReducedMotion()) {
      state.shakeMag = 0;
      state.shakeTime = 0;
      return;
    }
    state.shakeMag = Math.max(state.shakeMag, magnitude);
    state.shakeTime = Math.max(state.shakeTime, duration);
  }

  // --------------------------------------------------------------------------
  // Simulation Update
  // --------------------------------------------------------------------------
  function updateHazards(dt) {
    state.worldTime += dt;
    for (const hz of state.hazards) {
      // Keep inactive / later hazards parked in their standby safety bay
      if (!hz.active) {
        hz.x = hz.ax;
        hz.y = hz.ay;
        hz.behaviorPhase = 'standby';
        hz.isLethal = false;
        hz.phaseProgress = 0;
        continue;
      }

      if (hz.pattern === 'cross-lane') {
        // PHASE 13: Deterministic Warning -> Active -> Recovery cycle
        hz.cycleTime = ((hz.cycleTime || 0) + dt) % HAZARD_CYCLE.totalDuration;
        const p = computeHazardPhase(hz.cycleTime);
        hz.behaviorPhase = p.phase;
        hz.isLethal = p.isLethal;
        hz.phaseProgress = p.progress;

        if (p.phase === 'warning') {
          // Telegraphing at anchor bay — safe just before active interval
          hz.x = hz.ax;
          hz.y = hz.ay;
        } else if (p.phase === 'active') {
          // Smooth sweep across lane during lethal active window
          const t = 0.5 - 0.5 * Math.cos(p.progress * Math.PI * 2);
          hz.x = lerp(hz.ax, hz.bx, t);
          hz.y = lerp(hz.ay, hz.by, t);
        } else {
          // Recovery window: parked back at anchor bay while cooling down
          hz.x = hz.ax;
          hz.y = hz.ay;
        }
        continue;
      }

      hz.behaviorPhase = 'active';
      hz.isLethal = true;
      hz.phaseProgress = 0;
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

    // 0. Process any queued fuel-routing action inside existing updatePlaying() (debit ONCE)
    if (state.controls.pendingAction) {
      processPendingActionTx();
    }

    // 1. Gather unified held controls (cleared on blur/pause/menu)
    const ha = state.controls.heldActions;
    const accelInput = (ha.forward ? 1 : 0) - (ha.reverse ? 1 : 0);
    const steerInput = (ha.right ? 1 : 0) - (ha.left ? 1 : 0);
    const boostPressed = !!ha.boost;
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

    // Advance Tutorial Challenge Step 1 & mark route valve completed when player enters a side route
    if (state.inSideRoute) {
      for (const valve of state.routeValves) {
        if (valve.routeName === state.currentSideRouteName && valve.state !== 'completed') {
          valve.state = 'completed';
        }
      }
    } else {
      // Auto-highlight nearby valve as 'selected' when approaching its fork
      for (const valve of state.routeValves) {
        if (valve.state === 'completed' || state.selectedObjectId === valve.id) continue;
        const near = Math.hypot(car.x - valve.x, car.y - valve.y) < 72;
        valve.state = near ? 'selected' : 'idle';
      }
    }

    if (state.tutorial.active && !state.tutorial.enteredSideRoute && state.inSideRoute) {
      state.tutorial.enteredSideRoute = true;
      state.score += 100;
      spawnPopup(car.x, car.y - 22, 'STEP 1 DONE +100', '#4ade80');
      audio.routeSelect();
    }

    // Oil slick check (uses separated interactive state.oilPatches layer + shape hit test)
    let onOil = false;
    if (onSide) {
      for (const oil of state.oilPatches) {
        if (hitTestInteractive(oil, car.x, car.y)) {
          onOil = true;
          if (oil.state !== 'completed') oil.state = 'completed';
        } else if (oil.state === 'idle' && Math.hypot(car.x - oil.x, car.y - oil.y) < 62) {
          oil.state = 'selected';
        } else if (oil.state === 'selected' && state.selectedObjectId !== oil.id && Math.hypot(car.x - oil.x, car.y - oil.y) >= 62) {
          oil.state = 'idle';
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
    const pad = 18;
    if (car.x < pad) { car.x = pad; car.vx = Math.abs(car.vx) * 0.45; }
    if (car.x > LOGICAL_WIDTH - pad) { car.x = LOGICAL_WIDTH - pad; car.vx = -Math.abs(car.vx) * 0.45; }
    if (car.y < pad) { car.y = pad; car.vy = Math.abs(car.vy) * 0.45; }
    if (car.y > LOGICAL_HEIGHT - pad) { car.y = LOGICAL_HEIGHT - pad; car.vy = -Math.abs(car.vy) * 0.45; }

    // Soft containment bumper so you never drift across empty desert/refinery
    const mainOverflow = mainHit.dist - level.mainHalfWidth;
    const sideOverflow = bestSide ? bestSide.dist - bestSide.halfWidth : Infinity;
    const worstAllowed = 22;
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
      const backX = car.x - nfx * 11;
      const backY = car.y - nfy * 11;
      skidCtx.fillRect(backX + nrx * 5.5 - 1.5, backY + nry * 5.5 - 1.5, 3, 3);
      skidCtx.fillRect(backX - nrx * 5.5 - 1.5, backY - nry * 5.5 - 1.5, 3, 3);
    }

    if (car.boosting && Math.random() < 0.85) {
      state.particles.push({
        x: car.x - nfx * 14 + (Math.random() - 0.5) * 5,
        y: car.y - nfy * 14 + (Math.random() - 0.5) * 5,
        vx: -nfx * 80 + (Math.random() - 0.5) * 30,
        vy: -nfy * 80 + (Math.random() - 0.5) * 30,
        life: 0.22,
        maxLife: 0.22,
        size: 4 + Math.random() * 2.5,
        color: Math.random() < 0.5 ? '#fbbf24' : '#f97316',
      });
    } else if (car.speed > 60 && Math.random() < 0.35) {
      state.particles.push({
        x: car.x - nfx * 14,
        y: car.y - nfy * 14,
        vx: (Math.random() - 0.5) * 16,
        vy: (Math.random() - 0.5) * 16,
        life: 0.35,
        maxLife: 0.35,
        size: 3,
        color: 'rgba(220, 220, 220, 0.4)',
      });
    }

    // 5. Fuel consumption + PHASE 12 Level 2 competing pressure rules (Level 1 untouched!)
    const l2c = getActiveConstraint();
    state.arenaThreatNear = l2c ? isCompetingThreatNear() : false;

    let drain = level.fuelDrainIdle;
    if (car.boosting) drain = level.fuelDrainBoost;
    else if (accelInput !== 0 || car.speed > 40) drain = level.fuelDrainBase;

    if (l2c) {
      if (state.inSideRoute) {
        state.consecutiveMainTime = 0;
        state.campSurgeActive = false;
      } else {
        state.consecutiveMainTime += dt;
        state.campSurgeActive = state.consecutiveMainTime >= l2c.maxConsecutiveMainSeconds;
      }
      if (state.campSurgeActive) {
        drain += l2c.campSurgeExtraDrain;
      }
    } else {
      state.consecutiveMainTime = 0;
      state.campSurgeActive = false;
    }

    state.fuel = Math.max(0, state.fuel - drain * dt);

    if (state.inSideRoute) {
      state.sideRouteTime += dt;
      const mult = l2c ? l2c.sideRouteBonusMultiplier : 1.0;
      state.score += Math.round(dt * 30 * mult);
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

    // 6. Fuel can pickups via EXACT sprite bounds (OBB vs AABB SAT) + double-credit guard
    for (const can of state.fuelCans) {
      if (!can.active) {
        can.respawnTimer -= dt;
        if (can.respawnTimer <= 0) {
          can.active = true;
          can.state = 'idle';
          can.respawnTimer = 0;
          can.cycleId += 1;
        }
        continue;
      }

      const d = Math.hypot(car.x - can.x, car.y - can.y);
      if (d <= 78 && can.state === 'idle') {
        can.state = 'selected';
      } else if (d > 78 && can.state === 'selected' && state.selectedObjectId !== can.id && state.selectedRouteId !== can.routeId) {
        can.state = 'idle';
      }

      tryCollectFuelCan(car, can);
    }

    // 7. Moving hazard barrier collisions via EXACT sprite bounds
    // Inactive / warning / recovery hazards do NOT collide!
    for (const hz of state.hazards) {
      if (!hz.active || !hz.isLethal) continue;
      const dx = car.x - hz.x;
      const dy = car.y - hz.y;
      const minDist = hz.radius + CAR_BOUNDS.halfWidth;
      const dist = Math.hypot(dx, dy);

      // Update idle/selected visual cue when approaching an active hazard gate
      if (dist < 64 && hz.state === 'idle') hz.state = 'selected';
      else if (dist >= 64 && hz.state === 'selected' && state.selectedObjectId !== hz.id) hz.state = 'idle';

      if (carOverlapsCircle(car, hz.x, hz.y, hz.radius) && dist > 0.001) {
        const nx = dx / dist;
        const ny = dy / dist;
        car.x = hz.x + nx * (minDist + 2);
        car.y = hz.y + ny * (minDist + 2);
        car.vx = nx * 175;
        car.vy = ny * 175;
        if (state.hitCooldown <= 0) {
          const hitFuelLoss = (level.limits && level.limits.hitFuelPenalty) || 5;
          const hitScoreLoss = (level.limits && level.limits.hitScorePenalty) || 40;
          state.hitCooldown = 0.35;
          state.fuel = Math.max(1, state.fuel - hitFuelLoss);
          state.score = Math.max(0, state.score - hitScoreLoss);
          triggerShake(8, 0.22);
          spawnBurst((car.x + hz.x) * 0.5, (car.y + hz.y) * 0.5, '#fb7185', 14, 165);
          spawnPopup(car.x, car.y - 20, `HIT! -${hitFuelLoss} FUEL`, '#fb7185');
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
        const verdict = evaluateVictoryConditions(true);
        if (verdict.won) {
          state.score += 500;
          finishRace(true, verdict.reason);
        } else {
          finishRace(false, verdict.reason);
        }
        return;
      } else {
        state.lap += 1;
        state.score += 250;
        audio.lap();
        spawnBurst(car.x, car.y, '#fbbf24', 18, 175);
        spawnPopup(car.x, car.y - 24, `LAP ${state.lap}/${level.targetLaps}`, '#fde68a');

        // Unlock later hazards after Lap 1 / completing the Tutorial Challenge
        if (state.tutorial.active) {
          state.tutorial.active = false;
          state.tutorial.completed = true;
          state.score += 300;
          spawnPopup(car.x, car.y - 44, 'ROUTING MASTERED +300', '#4ade80');
        }
        if (state.lap >= 2 && !state.laterHazardsActive) {
          activateLaterHazards('LAP 2 • LATER HAZARDS ACTIVE!');
        }
      }
    }

    // 9. Update engine audio
    audio.updateEngine(clamp(car.speed / level.maxSpeed, 0, 1.3), car.boosting, true);
  }

  function updateParticles(dt) {
    const reduced = isReducedMotion();
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life -= dt;
      if (!reduced) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      if (p.life <= 0) state.particles.splice(i, 1);
    }

    for (let i = state.popups.length - 1; i >= 0; i--) {
      const pop = state.popups[i];
      pop.life -= dt;
      if (!reduced) pop.y -= 34 * dt;
      if (pop.life <= 0) state.popups.splice(i, 1);
    }

    // Decay Phase 16 success / invalid feedback cues & HUD highlight
    for (let i = state.feedbackCues.length - 1; i >= 0; i--) {
      state.feedbackCues[i].life -= dt;
      if (state.feedbackCues[i].life <= 0) state.feedbackCues.splice(i, 1);
    }
    if (state.carPulseTimer > 0) state.carPulseTimer = Math.max(0, state.carPulseTimer - dt);
    if (state.hudCueTimer > 0) {
      state.hudCueTimer -= dt;
      if (state.hudCueTimer <= 0) {
        state.hudCueKind = null;
        if (ui.fuelTrack) ui.fuelTrack.classList.remove('cue-success', 'cue-invalid');
        if (ui.unitsCostReadout) ui.unitsCostReadout.classList.remove('cue-success', 'cue-invalid');
      }
    }
    if (state.sfxCueTimer > 0) {
      state.sfxCueTimer -= dt;
      if (state.sfxCueTimer <= 0 && ui.sfxCueBadge) {
        ui.sfxCueBadge.classList.add('hidden');
      }
    }
  }

  // --------------------------------------------------------------------------
  // PHASE 08: State-Driven Compact HUD & Freeze-on-Completion
  // --------------------------------------------------------------------------
  function computeGoalProgress() {
    const targetLaps = state.level.targetLaps;
    const cpsPerLap = state.level.checkpoints.length || 1;
    let currentLapCps = 0;
    for (let i = 0; i < cpsPerLap; i++) {
      if ((state.checkpointMask & (1 << i)) !== 0) currentLapCps += 1;
    }
    const completedLaps = state.mode === 'win' ? targetLaps : Math.max(0, state.lap - 1);
    const totalCheckpoints = targetLaps * cpsPerLap;
    const completedUnits = state.mode === 'win'
      ? totalCheckpoints
      : Math.min(totalCheckpoints, completedLaps * cpsPerLap + currentLapCps);
    const percent = Math.round((completedUnits / totalCheckpoints) * 100);

    const tutDone =
      (state.tutorial.enteredSideRoute ? 1 : 0) +
      (state.tutorial.collectedFuel ? 1 : 0) +
      (state.tutorial.completed ? 1 : 0);

    return {
      completedLaps,
      targetLaps,
      currentLapCps,
      cpsPerLap,
      completedUnits,
      totalCheckpoints,
      percent: clamp(percent, 0, 100),
      tutDone,
      tutTotal: 3,
    };
  }

  function captureHudSnapshot() {
    const goal = computeGoalProgress();
    const preview = computeBalancePreview();
    return {
      mode: state.mode,
      frozen: state.hudFrozen,
      fuelPct: Math.round(state.fuel),
      fuelRaw: state.fuel,
      goalPercent: goal.percent,
      goalLabel: `${goal.percent}%`,
      lap: state.lap,
      targetLaps: state.level.targetLaps,
      lapLabel: `${state.lap}/${state.level.targetLaps}`,
      elapsed: state.elapsed,
      timeLabel: formatTime(state.elapsed),
      score: state.score,
      speedKmh: Math.round(state.car.speed * 0.42),
      tutDone: goal.tutDone,
      tutTotal: goal.tutTotal,
      preview,
    };
  }

  function applyHudSnapshot(snap) {
    ui.fuelText.textContent = `${snap.fuelPct}%`;
    ui.fuelFill.style.width = `${clamp(snap.fuelRaw, 0, 100)}%`;
    ui.fuelFill.classList.toggle('low', snap.fuelRaw < 25);

    if (ui.goalText) ui.goalText.textContent = snap.goalLabel;
    if (ui.goalFill) ui.goalFill.style.width = `${snap.goalPercent}%`;

    ui.lapText.textContent = snap.lapLabel;
    ui.timeText.textContent = snap.timeLabel;
    ui.scoreText.textContent = String(snap.score);
    ui.speedText.textContent = `${snap.speedKmh} km/h`;

    if (ui.fuelPreviewMarker) {
      ui.fuelPreviewMarker.style.left = `${clamp(snap.preview.remaining, 0, 100)}%`;
      ui.fuelPreviewMarker.classList.toggle('short', !snap.preview.legal);
    }

    if (ui.unitsCostReadout) {
      const surTag = snap.preview.surcharge > 0 ? `+${snap.preview.surcharge}u` : '';
      const rsvTag = snap.preview.reserveFloor > 0 ? ` RSV${snap.preview.reserveFloor}` : '';
      if (snap.preview.legal) {
        ui.unitsCostReadout.classList.remove('short');
        ui.unitsCostReadout.textContent = `AVAIL: ${snap.preview.available}u | ${snap.preview.label}: -${snap.preview.cost}u${surTag} → ${snap.preview.remaining}u${rsvTag}`;
      } else {
        ui.unitsCostReadout.classList.add('short');
        const why = snap.preview.blockReason === 'reserve_floor' ? `RSV ${snap.preview.reserveFloor}u` : 'SHORT';
        ui.unitsCostReadout.textContent = `AVAIL: ${snap.preview.available}u | ${snap.preview.label}: -${snap.preview.cost}u${surTag} (${why})`;
      }
    }
  }

  function freezeHudOnCompletion() {
    state.hudFrozen = true;
    const snap = captureHudSnapshot();
    snap.frozen = true;
    state.hudSnapshot = snap;
    applyHudSnapshot(snap);
    if (ui.hudBar) ui.hudBar.classList.add('frozen');
    if (ui.hudFrozenBadge) ui.hudFrozenBadge.classList.remove('hidden');
    return snap;
  }

  function updateHUD() {
    // STRICT FREEZE-ON-COMPLETION: once frozen, readout never mutates until next load/start
    if (state.hudFrozen) {
      return;
    }

    const snap = captureHudSnapshot();
    state.controls.availableFuelUnits = snap.preview.available;
    state.controls.previewRemaining = snap.preview.remaining;
    state.hudSnapshot = snap;
    applyHudSnapshot(snap);

    if (ui.objectsStatus) {
      const doneCount = state.interactiveObjects.filter((o) => o.state === 'completed').length;
      const totalCount = state.interactiveObjects.length;
      const selTag = state.selectedObjectId ? ' ★' : '';
      ui.objectsStatus.textContent = `OBJ: ${doneCount}/${totalCount}${selTag}`;
    }

    // Highlight active bound action button
    [
      [ui.actBayABtn, 'select_route_a'],
      [ui.actBayBBtn, 'select_route_b'],
      [ui.actBayCBtn, 'select_route_c'],
      [ui.actPulseBtn, 'turbo_pulse'],
      [ui.actScanBtn, 'fuel_scan'],
    ].forEach(([btn, actionId]) => {
      if (btn) btn.classList.toggle('selected', state.controls.selectedAction === actionId);
    });

    if (state.mode === 'playing') {
      // Compact Tutorial Challenge strip
      const showTut = state.tutorial.active;
      ui.tutorialBar.classList.toggle('hidden', !showTut);
      if (showTut) {
        if (ui.tutTag) ui.tutTag.textContent = `TUTORIAL ${snap.tutDone}/${snap.tutTotal}`;
        ui.tutStep1.className = 'tut-step ' + (state.tutorial.enteredSideRoute ? 'done' : 'active');
        ui.tutStep2.className = 'tut-step ' + (state.tutorial.collectedFuel ? 'done' : state.tutorial.enteredSideRoute ? 'active' : '');
        ui.tutStep3.className = 'tut-step ' + (state.tutorial.collectedFuel ? 'active' : '');
        ui.tutHint.textContent = state.laterHazardsActive ? 'Hazards live' : 'Later hazards INACTIVE';
      }

      if (state.fuel < 25) {
        ui.routeAlert.classList.remove('hidden');
        ui.routeAlert.classList.add('danger');
        ui.routeAlertText.textContent = 'LOW FUEL — TAKE A SIDE ROUTE!';
      } else if (state.campSurgeActive) {
        ui.routeAlert.classList.remove('hidden');
        ui.routeAlert.classList.add('danger');
        ui.routeAlertText.textContent = `PRESSURE SURGE (+${LEVEL_2_CONSTRAINTS.campSurgeExtraDrain}u/s) — ADAPT TO SIDE ROUTE!`;
      } else if (state.arenaThreatNear) {
        ui.routeAlert.classList.remove('hidden');
        ui.routeAlert.classList.add('danger');
        ui.routeAlertText.textContent = `THREAT ZONE: +${LEVEL_2_CONSTRAINTS.competingActionSurcharge}u ACTION SURCHARGE`;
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
  // Rendering — Separated Layers (Background / Surface FX / Usable Objects / Foreground)
  // --------------------------------------------------------------------------
  function drawOilPatches() {
    for (const oil of state.oilPatches) {
      ctx.save();
      ctx.translate(oil.x, oil.y);
      ctx.rotate(oil.angle);
      const isSelected = oil.state === 'selected';
      const isDone = oil.state === 'completed';
      const shimmer = 0.32 + 0.14 * Math.sin(state.worldTime * 3.1 + oil.x * 0.05);
      const og = ctx.createRadialGradient(0, 0, 2, 0, 0, oil.rx);
      og.addColorStop(0, isDone ? '#141a22' : '#090b10');
      og.addColorStop(0.65, '#16202e');
      og.addColorStop(
        1,
        isSelected
          ? 'rgba(251, 191, 36, 0.72)'
          : isDone
            ? 'rgba(74, 222, 128, 0.5)'
            : `rgba(56, 189, 248, ${shimmer.toFixed(2)})`
      );
      ctx.fillStyle = og;
      ctx.beginPath();
      ctx.ellipse(0, 0, oil.rx, oil.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isSelected ? '#fde047' : isDone ? '#4ade80' : 'rgba(125, 211, 252, 0.42)';
      ctx.lineWidth = isSelected ? 2.4 : 1.4;
      if (isSelected) ctx.setLineDash([5, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  function drawRouteValves() {
    for (const valve of state.routeValves) {
      const pulse = 0.5 + 0.5 * Math.sin(state.worldTime * 6);
      ctx.save();
      ctx.translate(valve.x, valve.y);

      if (valve.state === 'selected') {
        // Distinct SELECTED state: bright pulsing cyan/gold target ring + rotating corner ticks
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, valve.shape.r + 3 + pulse * 3, 0, Math.PI * 2);
        ctx.stroke();

        ctx.rotate(state.worldTime * 1.4);
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, valve.shape.r - 1, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (valve.state === 'completed') {
        // Distinct COMPLETED state: emerald locked seal with crisp checkmark
        ctx.fillStyle = 'rgba(22, 101, 52, 0.55)';
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, valve.shape.r - 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#dcfce7';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-5, 0.5);
        ctx.lineTo(-1, 4.5);
        ctx.lineTo(6, -4);
        ctx.stroke();
      } else {
        // Distinct IDLE state: subtle muted amber octagonal gate marker
        ctx.fillStyle = 'rgba(18, 20, 26, 0.58)';
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.65)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, valve.shape.r - 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.restore();
    }
  }

  function drawForkBeacons() {
    for (let i = 0; i < state.level.sideRoutes.length; i++) {
      const sr = state.level.sideRoutes[i];
      const p0 = sr.points[0];
      const p1 = sr.points[1];
      const ang = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
      const isTutTarget = state.tutorial.active && !state.tutorial.enteredSideRoute && i === 0;
      const pulse = 0.5 + 0.5 * Math.sin(state.worldTime * (isTutTarget ? 8 : 4) + i);

      ctx.save();
      ctx.translate(p0[0], p0[1]);
      ctx.rotate(ang);
      ctx.strokeStyle = isTutTarget
        ? `rgba(74, 222, 128, ${0.45 + pulse * 0.55})`
        : `rgba(253, 224, 71, ${0.22 + pulse * 0.35})`;
      ctx.lineWidth = isTutTarget ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(4, -7); ctx.lineTo(12, 0); ctx.lineTo(4, 7);
      if (isTutTarget) {
        ctx.moveTo(14, -7); ctx.lineTo(22, 0); ctx.lineTo(14, 7);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawFuelCan(can) {
    // Visual pulse stays strictly decoupled from exact FUEL_CAN_BOUNDS collision shape!
    const reduced = isReducedMotion();
    const pulse = reduced ? 1.0 : 0.92 + 0.1 * Math.sin(state.worldTime * 5.2 + can.x * 0.03);
    ctx.save();
    ctx.translate(can.x, can.y);

    if (can.state === 'completed' || !can.active) {
      // Distinct COMPLETED state: emerald cradle + checkmark + respawn progress arc
      const frac = clamp(1 - can.respawnTimer / (can.respawnDuration || 8.5), 0, 1);
      ctx.fillStyle = 'rgba(20, 83, 45, 0.38)';
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.32)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, 13, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#bbf7d0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-4, 0.5);
      ctx.lineTo(-1, 3.8);
      ctx.lineTo(4.5, -3.5);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Distinct SELECTED state: bright gold dashed halo spinning around target can
    if (can.state === 'selected') {
      ctx.save();
      ctx.rotate(state.worldTime * 2.2);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Soft glowing beacon
    const isSel = can.state === 'selected';
    const g = ctx.createRadialGradient(0, 0, 3, 0, 0, (isSel ? 28 : 24) * pulse);
    g.addColorStop(0, isSel ? 'rgba(253, 224, 71, 0.85)' : 'rgba(34, 197, 94, 0.72)');
    g.addColorStop(1, 'rgba(34, 197, 94, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, (isSel ? 28 : 24) * pulse, 0, Math.PI * 2);
    ctx.fill();

    // Jerrycan body (IDLE vs SELECTED scale/rim)
    const scale = pulse * (isSel ? 1.12 : 1.0);
    ctx.scale(scale, scale);
    ctx.fillStyle = isSel ? '#ea580c' : '#dc2626';
    ctx.strokeStyle = isSel ? '#fde047' : '#fef2f2';
    ctx.lineWidth = isSel ? 2.4 : 2;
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

    // Sweeper rail track line (dimmed & dashed when later hazard is INACTIVE)
    ctx.strokeStyle = hz.active ? 'rgba(255, 255, 255, 0.28)' : 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = 3;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(hz.ax, hz.ay);
    ctx.lineTo(hz.bx, hz.by);
    ctx.stroke();
    ctx.setLineDash([]);

    // Anchor posts
    ctx.fillStyle = hz.active ? '#64748b' : '#334155';
    ctx.beginPath();
    ctx.arc(hz.ax, hz.ay, 4, 0, Math.PI * 2);
    ctx.arc(hz.bx, hz.by, 4, 0, Math.PI * 2);
    ctx.fill();

    // Hazard drum/bumper
    ctx.translate(hz.x, hz.y);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.arc(2.5, 3.5, hz.radius, 0, Math.PI * 2);
    ctx.fill();

    // Distinct SELECTED ring on hazard gate (when inspected or car is near)
    if (hz.state === 'selected') {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, hz.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (hz.state === 'completed') {
      ctx.fillStyle = 'rgba(20, 83, 45, 0.72)';
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, hz.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#dcfce7';
      ctx.font = '800 6.5px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('OK', 0, 0.5);
      ctx.restore();
      return;
    }

    if (!hz.active) {
      // Clearly parked / STANDBY visual for inactive later hazards
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = hz.state === 'selected' ? '#fde047' : '#94a3b8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, hz.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '800 7px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('OFF', 0, 0.5);
      ctx.restore();
      return;
    }

    // PHASE 13: Distinct WARNING telegraph & RECOVERY cooldown visuals for competing arena hazards
    if (hz.pattern === 'cross-lane' && hz.behaviorPhase === 'warning') {
      const blink = 0.5 + 0.5 * Math.sin(state.worldTime * 18);
      ctx.strokeStyle = `rgba(251, 191, 36, ${0.45 + blink * 0.55})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, hz.radius + 5 + blink * 4, 0, Math.PI * 2);
      ctx.stroke();

      // Shrinking telegraph countdown arc
      const rem = 1 - (hz.phaseProgress || 0);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, hz.radius + 2, -Math.PI / 2, -Math.PI / 2 + rem * Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#451a03';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, hz.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.font = '800 6px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('WARN', 0, 0.5);
      ctx.restore();
      return;
    }

    if (hz.pattern === 'cross-lane' && hz.behaviorPhase === 'recovery') {
      // Refilling cyan cooldown ring
      const prog = hz.phaseProgress || 0;
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, hz.radius + 3, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, hz.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#bae6fd';
      ctx.font = '800 6px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('COOL', 0, 0.5);
      ctx.restore();
      return;
    }

    ctx.fillStyle = hz.state === 'selected' ? '#f43f5e' : hz.pattern === 'cross-lane' ? '#f97316' : '#fb7185';
    ctx.strokeStyle = hz.state === 'selected' ? '#fde047' : '#111827';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, hz.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (hz.pattern === 'cross-lane') {
      // Competing cross-lane arena drone: distinct amber diamond marker
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(6, 0);
      ctx.lineTo(0, 6);
      ctx.lineTo(-6, 0);
      ctx.closePath();
      ctx.fill();
    } else {
      // Side-route sweeper: X stripes
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(-5.5, -5.5);
      ctx.lineTo(5.5, 5.5);
      ctx.moveTo(5.5, -5.5);
      ctx.lineTo(-5.5, 5.5);
      ctx.stroke();
    }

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
    ctx.roundRect(-13, -7, 29, 17, 4);
    ctx.fill();

    // Tires
    ctx.fillStyle = '#111827';
    ctx.fillRect(-11, -10, 7, 3.5);
    ctx.fillRect(4, -10, 7, 3.5);
    ctx.fillRect(-11, 6.5, 7, 3.5);
    ctx.fillRect(4, 6.5, 7, 3.5);

    // Main chassis
    ctx.fillStyle = state.level.nightMode ? '#38bdf8' : '#f59e0b';
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(-14, -8, 28, 16, 5);
    ctx.fill();
    ctx.stroke();

    // Racing stripe
    ctx.fillStyle = '#fefce8';
    ctx.fillRect(-12, -1.6, 24, 3.2);

    // Cockpit windshield
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(-5, -5.5, 11, 11, 2.5);
    ctx.fill();

    // Headlights
    ctx.fillStyle = '#fef9c3';
    ctx.fillRect(11, -5.5, 2.6, 3.2);
    ctx.fillRect(11, 2.3, 2.6, 3.2);

    // Tail brake/boost glow
    ctx.fillStyle = car.boosting ? '#f97316' : '#ef4444';
    ctx.fillRect(-15, -5.5, 2.2, 3.2);
    ctx.fillRect(-15, 2.3, 2.2, 3.2);

    ctx.restore();
  }

  function drawForegroundLayer() {
    // Overhead Start/Finish Steel Gantry Truss (gives 2.5D depth over car)
    const fl = state.level.finishLine;
    const gx = fl.x;
    const topY = fl.y - fl.halfLen - 8;
    const botY = fl.y + fl.halfLen + 8;

    ctx.save();
    // Cast shadow slightly right
    ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
    ctx.fillRect(gx + 5, topY + 3, 12, botY - topY);

    // Pillars
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.5;
    ctx.fillRect(gx - 6, topY - 4, 12, 10);
    ctx.strokeRect(gx - 6, topY - 4, 12, 10);
    ctx.fillRect(gx - 6, botY - 6, 12, 10);
    ctx.strokeRect(gx - 6, botY - 6, 12, 10);

    // Semi-translucent truss beam spanning the highway
    ctx.fillStyle = state.level.nightMode ? 'rgba(30, 41, 59, 0.72)' : 'rgba(51, 65, 85, 0.65)';
    ctx.fillRect(gx - 5, topY + 4, 10, botY - topY - 8);
    ctx.strokeStyle = state.level.nightMode ? 'rgba(56, 189, 248, 0.65)' : 'rgba(251, 191, 36, 0.7)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let y = topY + 6; y < botY - 12; y += 14) {
      ctx.moveTo(gx - 5, y);
      ctx.lineTo(gx + 5, y + 7);
      ctx.lineTo(gx - 5, y + 14);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawFeedbackCues() {
    if (!state.feedbackCues.length) return;
    const reduced = isReducedMotion();
    for (const cue of state.feedbackCues) {
      const progress = clamp(1 - cue.life / cue.maxLife, 0, 1);
      const alpha = reduced ? 0.92 : clamp(cue.life / cue.maxLife, 0, 1);
      const expand = reduced ? 2 : 1 + progress * 14;

      ctx.save();
      ctx.translate(cue.x, cue.y);
      ctx.rotate(cue.angle || 0);
      ctx.globalAlpha = alpha;

      if (cue.kind === 'success') {
        // Clear emerald success outline aligned to exact sprite bounds (hw, hh)
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(-cue.hw - 1, -cue.hh - 1, cue.hw * 2 + 2, cue.hh * 2 + 2, 4);
        ctx.stroke();

        // Outer animated halo ring (static under reduced motion)
        ctx.strokeStyle = '#bbf7d0';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(
          -cue.hw - expand,
          -cue.hh - expand,
          (cue.hw + expand) * 2,
          (cue.hh + expand) * 2,
          6
        );
        ctx.stroke();
      } else {
        // Distinct crimson dashed invalid-action outline + X cue
        ctx.strokeStyle = '#fb7185';
        ctx.lineWidth = 3;
        ctx.setLineDash([5, 3]);
        ctx.beginPath();
        ctx.roundRect(
          -cue.hw - 3 - (reduced ? 0 : Math.sin(progress * Math.PI * 6) * 2),
          -cue.hh - 3,
          (cue.hw + 3) * 2,
          (cue.hh + 3) * 2,
          4
        );
        ctx.stroke();
        ctx.setLineDash([]);

        // Bold X cross indicator
        ctx.strokeStyle = '#fecdd3';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-7, -7); ctx.lineTo(7, 7);
        ctx.moveTo(7, -7); ctx.lineTo(-7, 7);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  function render() {
    ctx.save();

    // Apply micro screen shake on impact (disabled automatically under reduced motion)
    if (state.shakeTime > 0 && !isReducedMotion()) {
      const sx = (Math.random() - 0.5) * 2 * state.shakeMag;
      const sy = (Math.random() - 0.5) * 2 * state.shakeMag;
      ctx.translate(sx, sy);
    }

    // LAYER 1: Static Background Scene (non-interactive diorama & road geometry)
    ctx.drawImage(bgCanvas, 0, 0);

    // LAYER 2: Persistent Surface FX (tire skids & drift marks)
    ctx.drawImage(skidCanvas, 0, 0);

    // LAYER 3: Usable / Interactive Objects (oil slicks, route valves, beacons, fuel cans, hazards, car)
    drawOilPatches();
    drawRouteValves();
    drawForkBeacons();

    for (const can of state.fuelCans) {
      drawFuelCan(can);
    }

    for (const hz of state.hazards) {
      drawHazard(hz);
    }

    for (const p of state.particles) {
      ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    drawLowFuelGuide();
    drawCar();
    drawFeedbackCues();

    // LAYER 4: Foreground Gantry Overpass
    drawForegroundLayer();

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
        200,
        LOGICAL_WIDTH / 2,
        LOGICAL_HEIGHT / 2,
        560
      );
      vg.addColorStop(0, 'rgba(220, 38, 38, 0)');
      vg.addColorStop(1, `rgba(220, 38, 38, ${alpha.toFixed(3)})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    }

    // 10. Pointer click ripples (visual confirmation of rect-mapped coords)
    if (state.pointerRipples.length > 0) {
      ctx.save();
      for (const rip of state.pointerRipples) {
        const t = 1 - rip.life / rip.maxLife;
        ctx.globalAlpha = clamp(rip.life / rip.maxLife, 0, 1);
        ctx.strokeStyle = '#fde68a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(rip.x, rip.y, 4 + t * 20, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Subtle reticle at mapped pointer when hovering canvas
    if (state.pointer.inside) {
      const px = state.pointer.x;
      const py = state.pointer.y;
      ctx.save();
      ctx.strokeStyle = 'rgba(253, 230, 138, 0.55)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(px - 6, py); ctx.lineTo(px + 6, py);
      ctx.moveTo(px, py - 6); ctx.lineTo(px, py + 6);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  // --------------------------------------------------------------------------
  // Main Loop — STRICT SINGLE-LOOP GUARD (transitions never add another loop)
  // --------------------------------------------------------------------------
  let rafStarted = false;
  let activeLoopCount = 0;
  let frameCount = 0;

  function tick(now) {
    frameCount += 1;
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

    // Decay pointer click ripples in every active mode
    for (let i = state.pointerRipples.length - 1; i >= 0; i--) {
      state.pointerRipples[i].life -= dt;
      if (state.pointerRipples[i].life <= 0) state.pointerRipples.splice(i, 1);
    }

    render();
    requestAnimationFrame(tick);
  }

  function bootMainLoop() {
    if (rafStarted) return false;
    rafStarted = true;
    activeLoopCount += 1;
    requestAnimationFrame(tick);
    return true;
  }

  window.__FUEL_RUSH_FLOW__ = {
    startLevel1: () => startRace(0),
    goToNextLevel,
    retryCurrentStage: cleanResetAndRestart,
    playAgainFromTutorial,
    bootMainLoop,
    getLoopStats: () => ({ rafStarted, activeLoopCount, frameCount }),
    getFlowState: () => ({
      mode: state.mode,
      levelIndex: state.levelIndex,
      levelCode: state.level.code,
      tutorial: { ...state.tutorial },
      laterHazardsActive: state.laterHazardsActive,
      resultOutcome: state.resultOutcome,
      resultLocked: state.resultLocked,
      hudFrozen: state.hudFrozen,
    }),
  };

  // --------------------------------------------------------------------------
  // Wire UI & Pointer Mapping Events
  // --------------------------------------------------------------------------
  canvas.addEventListener('pointermove', (e) => {
    const pt = clientToCanvas(e.clientX, e.clientY);
    state.pointer.x = pt.x;
    state.pointer.y = pt.y;
    state.pointer.inside = pt.inside;
    updatePointerReadout(pt);
  });

  canvas.addEventListener('pointerdown', (e) => {
    audio.unlock();
    const pt = clientToCanvas(e.clientX, e.clientY);
    state.pointer.x = pt.x;
    state.pointer.y = pt.y;
    state.pointer.inside = pt.inside;
    state.pointer.down = true;
    updatePointerReadout(pt);
    state.pointerRipples.push({ x: pt.x, y: pt.y, life: 0.45, maxLife: 0.45 });
    selectInteractiveAt(pt.x, pt.y);
    updateHUD();
  });

  window.addEventListener('pointerup', () => {
    state.pointer.down = false;
  });

  canvas.addEventListener('pointerleave', () => {
    state.pointer.inside = false;
    updatePointerReadout(state.pointer);
  });

  window.addEventListener('resize', () => {
    updatePointerReadout(state.pointer);
  });

  ui.levelPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      const idx = parseInt(pill.dataset.level, 10) || 0;
      loadLevel(idx);
    });
  });

  ui.startBtn.addEventListener('click', () => startRace(state.levelIndex));
  ui.pauseBtn.addEventListener('click', () => setPaused(state.mode === 'playing'));
  ui.resumeBtn.addEventListener('click', () => setPaused(false));
  ui.restartBtn.addEventListener('click', () => cleanResetAndRestart('hud_restart'));
  ui.barRetryBtn.addEventListener('click', () => cleanResetAndRestart('footer_retry'));
  ui.pauseRestartBtn.addEventListener('click', () => cleanResetAndRestart('pause_restart'));
  ui.retryBtn.addEventListener('click', () => cleanResetAndRestart('result_retry'));
  ui.nextLevelBtn.addEventListener('click', goToNextLevel);
  if (ui.playAgainBtn) ui.playAgainBtn.addEventListener('click', playAgainFromTutorial);
  ui.pauseMenuBtn.addEventListener('click', returnToMenu);
  ui.resultMenuBtn.addEventListener('click', returnToMenu);
  ui.muteBtn.addEventListener('click', toggleMute);
  ui.tutDemoBtn.addEventListener('click', demonstrateLegalMove);
  ui.tutSkipBtn.addEventListener('click', skipTutorial);

  // Unified pointer bindings (map straight to the exact same dispatchAction() as keyboard)
  [
    [ui.actBayABtn, 'select_route_a'],
    [ui.actBayBBtn, 'select_route_b'],
    [ui.actBayCBtn, 'select_route_c'],
    [ui.actPulseBtn, 'turbo_pulse'],
    [ui.actScanBtn, 'fuel_scan'],
  ].forEach(([btn, actionId]) => {
    if (!btn) return;
    btn.addEventListener('click', () => {
      dispatchAction(actionId, 'pointer');
    });
  });

  // Boot Phase 19 (regression-verified L1 & L2) into live menu preview
  loadLevel(0);
  showOverlay(ui.startOverlay);
  bootMainLoop();
})();

import * as THREE from 'three';

/**
 * Kimi Orb (K-01) — Horror-Toned Tactile Frosted-Matte Orb (Little Nightmares × Sci-Fi Horror)
 * - Real PBR MeshPhysicalMaterial matching the muted dusty-blue satin sphere aesthetic
 * - Deep 3D shading & real light/shadow response with subtle internal micro-luminescence ("微微发光")
 * - Clean seamless surface (no bright Tron meridian lines), subtle organic patina roughness so rolling reads naturally
 * - Timed expressions with a muted palette and glowing eyes
 */

const MOOD_PRESETS = {
  normal: {
    // True official Kimi azure-blue (frosted-matte & softly glowing, no greenish-teal drift!)
    topColor: new THREE.Color('#5ca4fa'),
    bottomColor: new THREE.Color('#2572eb'),
    emissiveColor: new THREE.Color('#1d63db'),
    emissiveIntensity: 0.44,
    lightColor: new THREE.Color('#3f8eff'),
    lightIntensity: 1.05,
    dotColor: '#3f8eff',
  },
  angry: {
    // Official angry Kimi gradient: berry-plum rose top blending cleanly into Kimi azure-blue bottom!
    topColor: new THREE.Color('#a64b78'),
    bottomColor: new THREE.Color('#2e7ef2'),
    emissiveColor: new THREE.Color('#5a3d8c'),
    emissiveIntensity: 0.46,
    lightColor: new THREE.Color('#7a64d1'),
    lightIntensity: 0.85,
    dotColor: '#b04e7e',
  },
  scared: {
    topColor: new THREE.Color('#8cb6eb'),
    bottomColor: new THREE.Color('#4272c4'),
    emissiveColor: new THREE.Color('#3260b8'),
    emissiveIntensity: 0.36,
    lightColor: new THREE.Color('#74a4e8'),
    lightIntensity: 0.62,
    dotColor: '#8cb6eb',
  },
  thinking: {
    topColor: new THREE.Color('#66b0ff'),
    bottomColor: new THREE.Color('#2674e8'),
    emissiveColor: new THREE.Color('#1e64db'),
    emissiveIntensity: 0.46,
    lightColor: new THREE.Color('#4a98ff'),
    lightIntensity: 0.82,
    dotColor: '#56a2ff',
  },
  curious: {
    topColor: new THREE.Color('#7dbced'),
    bottomColor: new THREE.Color('#2d79df'),
    emissiveColor: new THREE.Color('#3375cd'),
    emissiveIntensity: 0.46,
    lightColor: new THREE.Color('#71b5ed'),
    lightIntensity: 0.86,
    dotColor: '#7dbced',
  },
  relieved: {
    topColor: new THREE.Color('#85b9dd'),
    bottomColor: new THREE.Color('#447dcc'),
    emissiveColor: new THREE.Color('#376ec1'),
    emissiveIntensity: 0.39,
    lightColor: new THREE.Color('#83badf'),
    lightIntensity: 0.74,
    dotColor: '#85b9dd',
  },
  smug: {
    topColor: new THREE.Color('#6cb4ff'),
    bottomColor: new THREE.Color('#2c7af0'),
    emissiveColor: new THREE.Color('#246de0'),
    emissiveIntensity: 0.48,
    lightColor: new THREE.Color('#529eff'),
    lightIntensity: 0.88,
    dotColor: '#5ea6ff',
  },
  alert: {
    topColor: new THREE.Color('#b83c54'),
    bottomColor: new THREE.Color('#2864c8'),
    emissiveColor: new THREE.Color('#8c2a42'),
    emissiveIntensity: 0.56,
    lightColor: new THREE.Color('#cc445e'),
    lightIntensity: 0.96,
    dotColor: '#c94058',
  },
  off: {
    topColor: new THREE.Color('#273548'),
    bottomColor: new THREE.Color('#162030'),
    emissiveColor: new THREE.Color('#000000'),
    emissiveIntensity: 0.0,
    lightColor: new THREE.Color('#1a2438'),
    lightIntensity: 0.0,
    dotColor: '#485468',
  },
};

const EXPRESSION_SECONDS = {
  smug: 1.55, angry: 1.4, scared: 1.25, thinking: 1.1, alert: 1.7,
  curious: 1.35, relieved: 1.6,
};

function makeFrostedPatinaMaps() {
  const size = 256;
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  // True powdery frosted-matte base (high values ~0.86-0.96 so roughness * roughnessMap stays genuinely matte!)
  rCtx.fillStyle = '#e0e0e0';
  rCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Subtle organic dust smudges & micro-wear so physical rolling feels tactile without any glossy spots!
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 60; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 12 + rand() * 38;
    const matte = rand() > 0.45;
    const g = rCtx.createRadialGradient(x, y, 1, x, y, rad);
    g.addColorStop(0, matte ? 'rgba(250,250,250,0.32)' : 'rgba(196,196,196,0.22)');
    g.addColorStop(1, 'rgba(224,224,224,0)');
    rCtx.fillStyle = g;
    rCtx.fillRect(0, 0, size, size);

    const bg = bCtx.createRadialGradient(x, y, 1, x, y, rad * 0.7);
    bg.addColorStop(0, matte ? 'rgba(148,148,148,0.22)' : 'rgba(108,108,108,0.22)');
    bg.addColorStop(1, 'rgba(128,128,128,0)');
    bCtx.fillStyle = bg;
    bCtx.fillRect(0, 0, size, size);
  }

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { roughnessMap, bumpMap };
}

export class KimiOrb {
  constructor() {
    // Matches the existing 0.22–0.24m collision and separation radius.
    this.radius = 0.22;
    this.root = new THREE.Group();
    this.root.name = 'KimiOrb';

    this.bodyPivot = new THREE.Group();
    this.bodyPivot.position.y = this.radius;
    this.root.add(this.bodyPivot);

    // State
    this.mood = 'normal';
    this.expressionUntil = null;
    this.expressionReadyAt = 0;
    this.power = 1.0;
    this.targetPower = 1.0;
    this.bootTimer = 0;
    this.isBooting = false;
    this.isCarried = false;

    // Rolling kinematics & vertical layer ('floor' | 'vent')
    this.level = 'floor';
    this.ventBranch = 'trunk'; // 'trunk' | 'up' | 'down'
    this.baseY = 0;
    this.arcAnim = null;
    this.curveAnim = null;
    this.pathQueue = [];
    this.onPathComplete = null;
    this.floorBounds = { minX: -13.4, maxX: 13.4, minZ: -8.4, maxZ: 8.4 };
    this.ventBounds = { minX: -7.6, maxX: 11.75, minZ: -3.2, maxZ: 5.55 };
    this.bounds = { ...this.floorBounds };
    this.velocity = new THREE.Vector3();
    this.targetPos = null;
    this.wanderEnabled = false;
    // Reusable scratch objects to eliminate per-frame GC allocations in update()
    this._tmpToTarget = new THREE.Vector3();
    this._tmpAway = new THREE.Vector3();
    this._alertRingColor = new THREE.Color('#d6455d');
    this._scanRingColor = new THREE.Color('#74b8ff');
    this.wanderPause = 1.6;
    this.facingYaw = 0;
    this.attentionYaw = 0;
    this.attentionPlayer = false;
    this.attentionRemaining = 0;
    this.time = 0;
    this.blinkTimer = 2.4;
    this.blinkProgress = 0;
    this.gazeOffset = { x: 0, y: 0 };

    const initial = MOOD_PRESETS.normal;
    this.curTop = initial.topColor.clone();
    this.curBottom = initial.bottomColor.clone();
    this.curEmissive = initial.emissiveColor.clone();
    this.curLight = initial.lightColor.clone();
    this.curEmissiveIntensity = initial.emissiveIntensity;
    this._colorDirtyCounter = 0;

    this._buildGeometry();
    this._drawShellGradient();
    this._drawFace();
  }

  _buildGeometry() {
    // 1. Dynamic vertical gradient texture for the tactile PBR frosted orb shell
    this.shellCanvas = document.createElement('canvas');
    this.shellCanvas.width = 64;
    this.shellCanvas.height = 256;
    this.shellCtx = this.shellCanvas.getContext('2d');
    this.shellTex = new THREE.CanvasTexture(this.shellCanvas);
    this.shellTex.colorSpace = THREE.SRGBColorSpace;

    const { roughnessMap, bumpMap } = makeFrostedPatinaMaps();

    // Real PBR MeshPhysicalMaterial tuned for true powdery frosted-matte ("雾面磨砂"):
    // zero clearcoat, low specularIntensity & envMapIntensity so scene lights wrap softly without glossy hotspots!
    const coreGeo = new THREE.SphereGeometry(this.radius, 48, 48);
    this.coreMat = new THREE.MeshPhysicalMaterial({
      map: this.shellTex,
      roughnessMap,
      roughness: 0.94,
      metalness: 0.0,
      specularIntensity: 0.18,
      envMapIntensity: 0.2,
      bumpMap,
      bumpScale: 0.0024,
      clearcoat: 0.0,
      sheen: 0.24,
      sheenRoughness: 0.88,
      sheenColor: new THREE.Color('#8ac0ff'),
      emissive: this.curEmissive.clone(),
      emissiveMap: this.shellTex,
      emissiveIntensity: this.curEmissiveIntensity,
    });

    // Separate rollMesh inside bodyPivot so subtle patina rotates physically while gradient stays upright
    this.coreMesh = new THREE.Mesh(coreGeo, this.coreMat);
    this.coreMesh.castShadow = true;
    this.coreMesh.receiveShadow = true;
    this.bodyPivot.add(this.coreMesh);

    // 2. Curved facial expression overlay (clean glowing eyes softly recessed in front of the frosted shell)
    this.faceCanvas = document.createElement('canvas');
    this.faceCanvas.width = 512;
    this.faceCanvas.height = 512;
    this.faceCtx = this.faceCanvas.getContext('2d');
    this.faceTex = new THREE.CanvasTexture(this.faceCanvas);
    this.faceTex.colorSpace = THREE.SRGBColorSpace;

    const faceGeo = new THREE.SphereGeometry(
      this.radius * 1.006,
      36,
      28,
      Math.PI * 0.25,
      Math.PI * 0.5,
      Math.PI * 0.22,
      Math.PI * 0.56
    );
    const faceMat = new THREE.MeshBasicMaterial({
      map: this.faceTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.faceMesh = new THREE.Mesh(faceGeo, faceMat);
    this.bodyPivot.add(this.faceMesh);

    // 3. Thinking / Alert subtle dim holographic ring (only appears while thinking or alert, hidden normally!)
    const scanGeo = new THREE.RingGeometry(this.radius * 1.24, this.radius * 1.29, 48);
    this.scanMat = new THREE.MeshBasicMaterial({
      color: 0x6ab8c9,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.scanRing = new THREE.Mesh(scanGeo, this.scanMat);
    this.scanRing.rotation.x = Math.PI * 0.45;
    this.bodyPivot.add(this.scanRing);

    // 4. Restrained moody PointLight (soft subtle glow onto floor & player's gloved hands)
    this.pointLight = new THREE.PointLight(0x5a92b0, 0.68, 3.6, 1.9);
    this.pointLight.position.set(0, 0.03, 0);
    this.bodyPivot.add(this.pointLight);
  }

  _drawShellGradient() {
    const ctx = this.shellCtx;
    const w = this.shellCanvas.width;
    const h = this.shellCanvas.height;

    const topHex = '#' + this.curTop.getHexString();
    const botHex = '#' + this.curBottom.getHexString();

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, topHex);
    grad.addColorStop(0.24, topHex);
    grad.addColorStop(0.58, botHex);
    grad.addColorStop(1.0, botHex);

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    this.shellTex.needsUpdate = true;
  }

  _drawFace() {
    const ctx = this.faceCtx;
    const w = this.faceCanvas.width;
    const h = this.faceCanvas.height;
    ctx.clearRect(0, 0, w, h);

    if (this.power < 0.08) {
      this.faceTex.needsUpdate = true;
      return;
    }

    ctx.save();
    ctx.globalAlpha = Math.min(0.95, this.power * 1.05);

    const cx = w * 0.5 + this.gazeOffset.x * 26;
    const cy = h * 0.46 + this.gazeOffset.y * 18;
    const eyeSpacing = 64;
    const blinkScale = Math.max(0.08, 1 - this.blinkProgress);

    // Soft cool-ivory frosted glow (horror-friendly, never blinding white)
    ctx.shadowColor = 'rgba(215, 238, 255, 0.45)';
    ctx.shadowBlur = 6;
    ctx.fillStyle = '#edf5fc';

    const drawPill = (x, y, rx, ry) => {
      const r = Math.min(rx, ry);
      ctx.beginPath();
      ctx.roundRect(x - rx, y - ry, rx * 2, ry * 2, r);
      ctx.fill();
    };

    if (this.mood === 'normal') {
      const ry = 35 * blinkScale;
      drawPill(cx - eyeSpacing, cy, 19, ry);
      drawPill(cx + eyeSpacing, cy, 19, ry);
    } else if (this.mood === 'angry') {
      const drawAngryEye = (x, dir) => {
        ctx.save();
        ctx.translate(x, cy + 4);
        ctx.beginPath();
        const topInner = -8;
        const topOuter = -35;
        const bot = 33;
        ctx.moveTo(-25, dir === -1 ? topOuter : topInner);
        ctx.lineTo(25, dir === -1 ? topInner : topOuter);
        ctx.lineTo(25, bot);
        ctx.lineTo(-25, bot);
        ctx.closePath();
        ctx.clip();

        ctx.beginPath();
        ctx.roundRect(-21, -33, 42, 66 * Math.max(0.2, blinkScale), 19);
        ctx.fill();
        ctx.restore();
      };
      drawAngryEye(cx - eyeSpacing, -1);
      drawAngryEye(cx + eyeSpacing, 1);
    } else if (this.mood === 'scared') {
      const jitterX = Math.sin(this.time * 42) * 3.5;
      const jitterY = Math.cos(this.time * 37) * 3.0;
      drawPill(cx - eyeSpacing + jitterX, cy + jitterY, 12, 17 * blinkScale);
      drawPill(cx + eyeSpacing - jitterX, cy - jitterY, 12, 17 * blinkScale);
    } else if (this.mood === 'thinking') {
      const leftH = 17 * blinkScale;
      const rightH = 25 * blinkScale;
      drawPill(cx - eyeSpacing, cy - 2, 21, leftH);
      drawPill(cx + eyeSpacing, cy - 6, 19, rightH);
    } else if (this.mood === 'curious') {
      drawPill(cx - eyeSpacing, cy + 5, 19, 24 * blinkScale);
      drawPill(cx + eyeSpacing, cy - 9, 23, 40 * blinkScale);
    } else if (this.mood === 'relieved') {
      ctx.strokeStyle = '#edf5fc';
      ctx.lineWidth = 12;
      ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        const ex = cx + side * eyeSpacing;
        ctx.beginPath();
        ctx.moveTo(ex - 23, cy + 5);
        ctx.quadraticCurveTo(ex, cy + 5 + 22 * blinkScale, ex + 23, cy + 5);
        ctx.stroke();
      }
    } else if (this.mood === 'smug') {
      ctx.strokeStyle = '#edf5fc';
      ctx.lineWidth = 13;
      ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        const ex = cx + side * eyeSpacing;
        ctx.beginPath();
        ctx.arc(ex, cy + 12, 23, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      }
    } else if (this.mood === 'alert') {
      const ry = 40 * blinkScale;
      drawPill(cx - eyeSpacing, cy, 16, ry);
      drawPill(cx + eyeSpacing, cy, 16, ry);
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#3b1520';
      drawPill(cx - eyeSpacing, cy, 4.2, 17 * blinkScale);
      drawPill(cx + eyeSpacing, cy, 4.2, 17 * blinkScale);
    }

    ctx.restore();
    this.faceTex.needsUpdate = true;
  }

  getPreset(mood = this.mood) {
    return MOOD_PRESETS[mood] || MOOD_PRESETS.normal;
  }

  setMood(mood) {
    if (!Object.hasOwn(MOOD_PRESETS, mood)) return;
    this.mood = mood;
    this.expressionUntil = null;
    if (mood === 'off') {
      this.targetPower = 0;
      this.isBooting = false;
      this.velocity.set(0, 0, 0);
      this.targetPos = null;
    } else {
      this.targetPower = 1;
    }
    this._drawFace();
    return this.getPreset(mood);
  }

  playExpression(mood, { interrupt = false } = {}) {
    if (this.mood === 'off' || this.isFlying || (this.isCarried && mood === 'angry')) return false;
    if (mood === 'normal') {
      this.setMood('normal');
      return true;
    }
    if (!Object.hasOwn(EXPRESSION_SECONDS, mood) || mood === this.mood ||
      (!interrupt && this.time < this.expressionReadyAt)) return false;
    this.setMood(mood);
    this.expressionUntil = this.time + EXPRESSION_SECONDS[mood];
    this.expressionReadyAt = this.expressionUntil + 0.65;
    return true;
  }

  powerOn() {
    this.isBooting = true;
    this.bootTimer = 0;
    this.setMood('normal');
    this.expressionReadyAt = 0;
    return {
      dotColor: '#6692a8',
    };
  }

  powerOff() {
    return this.setMood('off');
  }

  setWander(enabled) {
    this.wanderEnabled = enabled;
    if (!enabled) this.targetPos = null;
  }

  attendTo(yaw, { player = false, duration = 3.2 } = {}) {
    if (typeof yaw !== 'number') return;
    this.attentionYaw = yaw;
    this.attentionPlayer = player;
    this.attentionRemaining = duration;
  }

  clearAttention() {
    this.attentionRemaining = 0;
    this.attentionPlayer = false;
  }

  setCarried(carried) {
    this.isCarried = carried;
    if (carried) {
      this.velocity.set(0, 0, 0);
      this.targetPos = null;
      this.playExpression('smug', { interrupt: true });
    } else if (this.mood === 'smug') {
      this.setMood('normal');
    }
  }

  get isFlying() {
    return !!this.arcAnim || !!this.curveAnim;
  }

  /**
   * Toss Kimi up to the mouth, then follow the same elbow as the visible pipe.
   */
  tossIntoVent(fromWorldPos, intakeCurve, onLanded) {
    this.isCarried = false;
    this.velocity.set(0, 0, 0);
    this.targetPos = null;
    this.pathQueue = [];
    this.onPathComplete = null;
    this.curveAnim = null;
    this.ventBranch = 'trunk';
    this.setMood('scared');
    const mouth = intakeCurve.getPoint(0);
    const approach = new THREE.CubicBezierCurve3(
      fromWorldPos.clone(),
      fromWorldPos.clone().lerp(mouth, 0.55).add(new THREE.Vector3(0, 0.18, 0)),
      mouth.clone().addScaledVector(intakeCurve.getTangent(0), -0.42),
      mouth
    );
    const curve = new THREE.CurvePath();
    curve.add(approach);
    curve.add(intakeCurve);
    const intakeEnd = intakeCurve.getPoint(1);
    // The throw carries the orb a short way down the straight rail after the bend.
    const coastEnd = intakeEnd.clone().addScaledVector(intakeCurve.getTangent(1), 1.35);
    curve.add(new THREE.LineCurve3(intakeEnd, coastEnd));
    this.root.position.copy(fromWorldPos);
    this.arcAnim = {
      curve,
      to: coastEnd,
      elapsed: 0,
      duration: 1.15,
      targetLevel: 'vent',
      onLanded,
    };
  }

  /**
   * Slide Kimi Orb smoothly through a 3D curved pipe (East auto-drop chute OR comical West return-flush pipe!)
   */
  slideAlongCurve(points, { duration = 1.0, targetLevel = 'floor', mood = 'smug', landMood = null, onLanded } = {}) {
    this.isCarried = false;
    this.velocity.set(0, 0, 0);
    this.targetPos = null;
    this.pathQueue = [];
    this.onPathComplete = null;
    this.arcAnim = null;
    this.setMood(mood);
    const cloned = points.map((p) => p.clone());
    // Start smoothly from current position if already near the pipe mouth
    cloned[0].copy(this.root.position);
    this.curveAnim = {
      curve: new THREE.CatmullRomCurve3(cloned),
      endPos: cloned[cloned.length - 1].clone(),
      elapsed: 0,
      duration,
      targetLevel,
      landMood,
      onLanded,
    };
  }

  /**
   * Slide Kimi Orb down the East drop chute back onto the floor!
   */
  dropFromVent(toFloorPos, onLanded) {
    const start = this.root.position.clone();
    const mid = new THREE.Vector3(toFloorPos.x, Math.max(0.9, start.y * 0.45), (start.z + toFloorPos.z) * 0.5);
    this.slideAlongCurve([start, mid, toFloorPos.clone()], {
      duration: 0.75,
      targetLevel: 'floor',
      mood: 'smug',
      landMood: 'normal',
      onLanded,
    });
  }

  /**
   * Roll along an ordered list of 3D waypoints (supports sloped upper/lower vent ramps + arrival callback!)
   */
  rollAlongPath(points, onComplete = null) {
    if (this.mood === 'off' || this.isCarried || this.isFlying || !points?.length) return false;
    this.pathQueue = points.map(
      (pt) =>
        new THREE.Vector3(
          THREE.MathUtils.clamp(pt.x, this.bounds.minX, this.bounds.maxX),
          this.level === 'vent' ? pt.y : this.baseY,
          THREE.MathUtils.clamp(pt.z, this.bounds.minZ, this.bounds.maxZ)
        )
    );
    this.onPathComplete = onComplete;
    this.targetPos = this.pathQueue.shift() || null;
    return true;
  }

  rollTo(point, onComplete = null) {
    if (this.mood === 'off' || this.isCarried || this.isFlying) return;
    this.pathQueue = [];
    this.onPathComplete = onComplete;
    this.targetPos = new THREE.Vector3(
      THREE.MathUtils.clamp(point.x, this.bounds.minX, this.bounds.maxX),
      this.level === 'vent' ? (typeof point.y === 'number' ? point.y : this.baseY) : this.baseY,
      THREE.MathUtils.clamp(point.z, this.bounds.minZ, this.bounds.maxZ)
    );
  }

  update(dt, playerWorldPos, lookTargetWorldPos) {
    this.time += dt;
    this.attentionRemaining = Math.max(0, this.attentionRemaining - dt);
    if (this.expressionUntil !== null && this.time >= this.expressionUntil) this.setMood('normal');

    // 1. Boot-up flickering sequence
    if (this.isBooting) {
      this.bootTimer += dt;
      if (this.bootTimer < 0.35) {
        this.power = Math.random() > 0.55 ? 0.35 : 0.02;
      } else if (this.bootTimer < 0.85) {
        this.power = THREE.MathUtils.lerp(this.power, 0.72, dt * 8);
      } else if (this.bootTimer < 1.35) {
        this.power = THREE.MathUtils.lerp(this.power, 1.0, dt * 8);
      } else {
        this.power = 1.0;
        this.isBooting = false;
        this.playExpression('curious');
      }
    } else {
      this.power = THREE.MathUtils.lerp(this.power, this.targetPower, Math.min(1, dt * 6));
    }

    // 2. Smooth PBR color & gentle internal luminescence transition
    const preset = this.getPreset(this.mood);
    const lerpSpeed = Math.min(1, dt * 6.5);
    const prevTopHex = this.curTop.getHex();
    const prevBotHex = this.curBottom.getHex();

    this.curTop.lerp(preset.topColor, lerpSpeed);
    this.curBottom.lerp(preset.bottomColor, lerpSpeed);
    this.curEmissive.lerp(preset.emissiveColor, lerpSpeed);
    this.curLight.lerp(preset.lightColor, lerpSpeed);
    this.curEmissiveIntensity = THREE.MathUtils.lerp(this.curEmissiveIntensity, preset.emissiveIntensity, lerpSpeed);

    if (this.curTop.getHex() !== prevTopHex || this.curBottom.getHex() !== prevBotHex) {
      this._drawShellGradient();
    }

    const breath = 0.92 + 0.08 * Math.sin(this.time * 2.2);
    const alertPulse = this.mood === 'alert' ? 1.0 + 0.35 * Math.sin(this.time * 10.0) : 1.0;

    this.coreMat.emissive.copy(this.curEmissive);
    const ductVisibility = this.level === 'vent' ? 1.45 : 1;
    this.coreMat.emissiveIntensity = this.curEmissiveIntensity * this.power * breath * alertPulse * ductVisibility;

    this.pointLight.color.copy(this.curLight);
    this.pointLight.intensity = preset.lightIntensity * this.power * breath * alertPulse;

    // Scanning ring only visible when actively thinking / alerting / booting
    const showRing = this.power > 0.3 && (this.mood === 'thinking' || this.mood === 'alert' || this.isBooting);
    this.scanMat.opacity = THREE.MathUtils.lerp(this.scanMat.opacity, showRing ? 0.36 : 0, dt * 7);
    this.scanMat.color.copy(this.mood === 'alert' ? this._alertRingColor : this._scanRingColor);
    this.scanRing.rotation.z += dt * (this.mood === 'alert' ? 3.6 : 1.8);

    // 2.5. Parabolic Toss / Curved Pipe Slide Animation (floor <-> overhead vent / return flush!)
    if (this.curveAnim) {
      const c = this.curveAnim;
      c.elapsed += dt;
      const u = Math.min(1, c.elapsed / c.duration);
      // Smooth gravity/gust acceleration along the pipe curve
      const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      c.curve.getPoint(ease, this.root.position);

      this.bodyPivot.position.set(0, this.radius, 0);
      this.bodyPivot.rotation.x += dt * 15;
      this.bodyPivot.rotation.z = Math.sin(u * Math.PI * 6) * 0.34;
      this.bodyPivot.scale.set(0.92, 1.14, 0.92);

      if (u >= 1) {
        this.root.position.copy(c.endPos);
        this.level = c.targetLevel;
        this.ventBranch = 'trunk';
        this.baseY = c.targetLevel === 'vent' ? c.endPos.y : 0;
        this.bounds = c.targetLevel === 'vent' ? { ...this.ventBounds } : { ...this.floorBounds };
        this.bodyPivot.rotation.set(0, 0, 0);
        this.bodyPivot.scale.set(1.22, 0.76, 1.22); // comical squishy landing bounce!
        const cb = c.onLanded;
        this.curveAnim = null;
        this.setMood('normal');
        if (c.landMood) this.playExpression(c.landMood, { interrupt: true });
        cb?.();
      }
    } else if (this.arcAnim) {
      const a = this.arcAnim;
      a.elapsed += dt;
      const u = Math.min(1, a.elapsed / a.duration);
      const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      a.curve.getPoint(ease, this.root.position);

      // Cute tumbling squash-and-stretch while flying through the air!
      this.bodyPivot.position.set(0, this.radius, 0);
      this.bodyPivot.rotation.x += dt * 11;
      this.bodyPivot.rotation.z = Math.sin(u * Math.PI * 3) * 0.28;
      this.bodyPivot.scale.set(0.94, 1.12, 0.94);

      if (u >= 1) {
        this.root.position.copy(a.to);
        this.level = a.targetLevel;
        this.ventBranch = 'trunk';
        this.baseY = a.targetLevel === 'vent' ? a.to.y : 0;
        this.bounds = a.targetLevel === 'vent' ? { ...this.ventBounds } : { ...this.floorBounds };
        this.bodyPivot.rotation.set(0, 0, 0);
        this.bodyPivot.scale.set(1.16, 0.82, 1.16); // soft squishy landing bounce!
        const cb = a.onLanded;
        this.arcAnim = null;
        this.setMood('normal');
        cb?.();
      }
    } else if (!this.isCarried && this.power > 0.4) {
      if (!this.targetPos && this.wanderEnabled) {
        this.wanderPause -= dt;
        if (this.wanderPause <= 0) {
          let tx = 0;
          let tz = 0;
          for (let tries = 0; tries < 6; tries++) {
            tx = (Math.random() - 0.5) * 4.4;
            tz = (Math.random() - 0.5) * 3.4 + 0.35;
            if (!playerWorldPos || Math.hypot(tx - playerWorldPos.x, tz - playerWorldPos.z) > 0.95) {
              break;
            }
          }
          this.targetPos = new THREE.Vector3(tx, this.baseY, tz);
          this.wanderPause = 1.6 + Math.random() * 2.2;
        }
      }

      if (this.targetPos) {
        const toTarget = this._tmpToTarget.subVectors(this.targetPos, this.root.position);
        if (this.level !== 'vent') toTarget.y = 0;
        const dist = toTarget.length();

        if (dist < 0.09) {
          this.root.position.copy(this.targetPos);
          this.baseY = this.level === 'vent' ? this.targetPos.y : 0;
          if (this.pathQueue.length > 0) {
            this.targetPos = this.pathQueue.shift();
          } else {
            this.targetPos = null;
            this.velocity.set(0, 0, 0);
            if (this.onPathComplete) {
              const cb = this.onPathComplete;
              this.onPathComplete = null;
              cb();
            }
          }
        } else {
          const maxSpd = this.level === 'vent' ? 3.15 : 2.35;
          const desiredSpeed = Math.min(maxSpd, dist * 2.5 + 0.34);
          const desiredVel = toTarget.normalize().multiplyScalar(desiredSpeed);
          this.velocity.lerp(desiredVel, Math.min(1, dt * 5.8));
        }
      } else {
        this.velocity.multiplyScalar(Math.max(0, 1 - dt * 5.8));
      }

      if (playerWorldPos && this.level === 'floor') {
        const away = this._tmpAway.subVectors(this.root.position, playerWorldPos);
        away.y = 0;
        const pDist = away.length();
        const minSep = 0.46;
        if (pDist < minSep && pDist > 0.001) {
          away.normalize();
          this.root.position.x = playerWorldPos.x + away.x * minSep;
          this.root.position.z = playerWorldPos.z + away.z * minSep;
          this.velocity.addScaledVector(away, 0.5);
        }
      }

      this.root.position.x = THREE.MathUtils.clamp(this.root.position.x + this.velocity.x * dt, this.bounds.minX, this.bounds.maxX);
      this.root.position.z = THREE.MathUtils.clamp(this.root.position.z + this.velocity.z * dt, this.bounds.minZ, this.bounds.maxZ);
      if (this.level === 'vent') {
        this.root.position.y = THREE.MathUtils.clamp(this.root.position.y + this.velocity.y * dt, 2.4, 6.0);
        this.baseY = this.root.position.y;
      } else {
        this.root.position.y = this.baseY;
      }

      const speed = Math.hypot(this.velocity.x, this.velocity.y, this.velocity.z);
      if (speed > 0.015) {
        // Scroll the subtle patina roughness/bump UV smoothly as the ball rolls (tactile rolling with zero ugly white lines!)
        this.coreMat.roughnessMap.offset.y -= (speed * dt) / (Math.PI * 2 * this.radius);
        this.coreMat.bumpMap.offset.y = this.coreMat.roughnessMap.offset.y;

        const targetYaw = Math.atan2(this.velocity.x, this.velocity.z);
        let diff = targetYaw - this.facingYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.facingYaw += diff * Math.min(1, dt * 6.5);
      } else if (this.attentionRemaining > 0) {
        const dx = this.attentionPlayer && playerWorldPos ? playerWorldPos.x - this.root.position.x : 0;
        const dz = this.attentionPlayer && playerWorldPos ? playerWorldPos.z - this.root.position.z : 0;
        const targetYaw = this.attentionPlayer && playerWorldPos ? Math.atan2(dx, dz) : this.attentionYaw;
        let diff = targetYaw - this.facingYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.facingYaw += diff * Math.min(1, dt * 4.5);
      } else if (lookTargetWorldPos) {
        const dx = lookTargetWorldPos.x - this.root.position.x;
        const dz = lookTargetWorldPos.z - this.root.position.z;
        const targetYaw = Math.atan2(dx, dz);
        let diff = targetYaw - this.facingYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.facingYaw += diff * Math.min(1, dt * 3.2);
      }

      this.bodyPivot.rotation.y = this.facingYaw;
      const tiltForward = Math.min(0.28, speed * 0.16);
      const bob = speed > 0.08 ? Math.abs(Math.sin(this.time * 10.5)) * 0.026 * Math.min(1, speed) : 0;

      let extraY = 0;
      let extraRotZ = 0;
      let shakeX = 0;
      if (this.mood === 'angry') {
        shakeX = Math.sin(this.time * 36) * 0.008;
        extraRotZ = Math.sin(this.time * 18) * 0.06;
      } else if (this.mood === 'scared') {
        shakeX = Math.sin(this.time * 48) * 0.012;
        extraY = -0.01;
      } else if (this.mood === 'smug') {
        extraY = Math.abs(Math.sin(this.time * 4.5)) * 0.05;
      } else if (this.mood === 'curious') {
        extraRotZ = 0.13;
      } else if (this.mood === 'normal') {
        extraY = Math.sin(this.time * 2.2) * 0.007;
      }

      this.bodyPivot.position.set(shakeX, this.radius + bob + extraY, 0);
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, tiltForward, dt * 8);
      this.bodyPivot.rotation.z = THREE.MathUtils.lerp(this.bodyPivot.rotation.z, extraRotZ, dt * 10);

      const stretch = 1 + Math.min(0.055, speed * 0.028);
      this.bodyPivot.scale.set(
        THREE.MathUtils.lerp(this.bodyPivot.scale.x, 1 / Math.sqrt(stretch), dt * 10),
        THREE.MathUtils.lerp(this.bodyPivot.scale.y, stretch, dt * 10),
        THREE.MathUtils.lerp(this.bodyPivot.scale.z, 1 / Math.sqrt(stretch), dt * 10)
      );
    } else if (this.isCarried) {
      // Carried in hands: frequently looks straight back at camera lens, occasionally glances nervously left/right
      const cycle = this.time % 5.6;
      let targetLookYaw = 0;
      if (cycle > 3.6 && cycle < 4.55) {
        targetLookYaw = 0.62;
      } else if (cycle >= 4.55 && cycle < 5.2) {
        targetLookYaw = -0.52;
      }
      const wriggleYaw = this.mood === 'angry' ? Math.sin(this.time * 16) * 0.08 : Math.sin(this.time * 4) * 0.04;
      const desiredYaw = targetLookYaw + wriggleYaw;
      const desiredPitch = -0.22 + Math.sin(this.time * 6) * 0.04;

      this.bodyPivot.position.set(
        this.mood === 'angry' ? Math.sin(this.time * 24) * 0.006 : 0,
        Math.sin(this.time * 4.2) * 0.008,
        0
      );
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, desiredPitch, Math.min(1, dt * 8));
      this.bodyPivot.rotation.y = THREE.MathUtils.lerp(this.bodyPivot.rotation.y, desiredYaw, Math.min(1, dt * 7));
      this.bodyPivot.rotation.z = THREE.MathUtils.lerp(
        this.bodyPivot.rotation.z,
        this.mood === 'angry' ? Math.sin(this.time * 14) * 0.09 : Math.sin(this.time * 3) * 0.04,
        Math.min(1, dt * 8)
      );
      this.bodyPivot.scale.set(1.01, 0.99, 1.01);
    }

    // 4. Natural blinking
    this.blinkTimer -= dt;
    let needsFaceRedraw = this.mood === 'scared' || this.isBooting;
    if (this.blinkTimer <= 0) {
      this.blinkProgress += dt * 13;
      needsFaceRedraw = true;
      if (this.blinkProgress >= 2) {
        this.blinkProgress = 0;
        this.blinkTimer = 2.2 + Math.random() * 3.4;
      }
    }
    const prevBlink = this.blinkProgress > 1 ? 2 - this.blinkProgress : this.blinkProgress;
    if (needsFaceRedraw) {
      const saved = this.blinkProgress;
      this.blinkProgress = prevBlink;
      this._drawFace();
      this.blinkProgress = saved;
    }
  }
}

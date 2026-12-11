import * as THREE from 'three';
import { DustCreatureModel } from './DustCreatureModel.js';

export const KIMI_VISION_LAYER = 1;
const BODY_RADIUS = 0.42;
const PLAYER_RADIUS = 0.26;
const BODY_CLEARANCE = BODY_RADIUS + PLAYER_RADIUS;
const CORRUPTION_TIME = 5.55;
const EXECUTION_TIME = 2.25;
// Fair human-dodgeable windup (1.42s) so player can evade locally even if AI is delayed 20s or offline!
const WINDUP_TIME = 1.42;
const PALM_REACH = 1.04;
const PALM_RADIUS = 0.18;
const HOME = new THREE.Vector3(0.0, 0, 2.55);
const APPROACH_LISTEN_TIME = 8.5;
const TERMINAL_LISTEN_TIME = 10.5;
// The route visits the maintenance and junction lanes, outside the two shelter areas.
const PATROL_LOOP = [
  { point: HOME, pause: 11 },
  { point: new THREE.Vector3(-0.2, 0, 6.65), pause: 0 },
  { point: new THREE.Vector3(5.7, 0, 6.65), pause: 10 },
  { point: new THREE.Vector3(5.8, 0, -2.85), pause: 12 },
  { point: new THREE.Vector3(2.65, 0, -6.6), pause: 10 },
  { point: new THREE.Vector3(-2.75, 0, -6.6), pause: 0 },
  { point: new THREE.Vector3(-4.4, 0, -2.85), pause: 12 },
  { point: new THREE.Vector3(-4.4, 0, 2.7), pause: 0 },
];
const COAT_POINTS = 640;
const SWARM_POINTS = 420;

const particleVertex = `
  attribute float diameter;
  attribute float opacity;
  uniform float pointScale;
  varying float vOpacity;
  void main() {
    vOpacity = opacity;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(diameter * pointScale / max(0.25, -mv.z), 1.0, 23.0);
  }
`;

const particleFragment = `
  varying float vOpacity;
  uniform float rimBrightness;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float grain = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);
    float radius = length(p * vec2(0.95, 1.04)) + (grain - 0.5) * 0.38;
    float alpha = (1.0 - smoothstep(0.24, 0.94, radius)) * mix(0.56, 1.0, grain) * vOpacity;
    if (alpha < 0.02) discard;
    float lit = smoothstep(-0.37, 0.52, p.x - p.y) * smoothstep(0.26, 0.91, radius) * grain;
    vec3 charcoal = vec3(0.004, 0.006, 0.008) + vec3(0.067, 0.086, 0.11) * lit * rimBrightness;
    gl_FragColor = vec4(charcoal, alpha);
    #include <colorspace_fragment>
  }
`;

function makeCloud(count) {
  const geometry = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['diameter', 1], ['opacity', 1]]) {
    geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * size), size)
      .setUsage(THREE.DynamicDrawUsage));
  }
  const material = new THREE.ShaderMaterial({
    vertexShader: particleVertex, fragmentShader: particleFragment,
    uniforms: { pointScale: { value: 720 }, rimBrightness: { value: 1 } },
    transparent: true, depthWrite: false, toneMapped: false,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.visible = false;
  const pixelSize = new THREE.Vector2();
  points.onBeforeRender = (renderer, _scene, camera) => {
    material.uniforms.pointScale.value = renderer.getDrawingBufferSize(pixelSize).y * camera.projectionMatrix.elements[5] / 2;
  };
  return points;
}

function commitCloud(cloud, count) {
  cloud.geometry.setDrawRange(0, count);
  cloud.visible = count > 0;
  for (const attr of Object.values(cloud.geometry.attributes)) attr.needsUpdate = true;
}

function writeParticle(cloud, index, position, size, alpha) {
  const attrs = cloud.geometry.attributes;
  attrs.position.setXYZ(index, position.x, position.y, position.z);
  attrs.diameter.setX(index, size);
  attrs.opacity.setX(index, alpha);
}

function makeShadowMaterial(coverage) {
  const material = new THREE.MeshBasicMaterial({
    color: 0x0c0e13, transparent: true, opacity: 0.89,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.shadowCoverage = coverage;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vShadowCoat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShadowCoat = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vShadowCoat;
        uniform float shadowCoverage;
        float shadowNoise(vec3 p) {
          vec3 cell = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float h = dot(cell, vec3(1.0, 37.0, 113.0));
          vec4 a = fract(sin(h + vec4(0.0, 1.0, 37.0, 38.0)) * 43758.5453);
          vec4 b = fract(sin(h + vec4(113.0, 114.0, 150.0, 151.0)) * 43758.5453);
          vec4 c = mix(a, b, f.z);
          return mix(mix(c.x, c.y, f.x), mix(c.z, c.w, f.x), f.y);
        }
      `)
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
        float spread = abs(vShadowCoat.y - 1.08) * 0.73 + abs(vShadowCoat.x) * 0.33;
        spread += shadowNoise(vShadowCoat * 26.0) * 0.28 + shadowNoise(vShadowCoat * 98.0) * 0.11;
        float coat = smoothstep(spread - 0.055, spread + 0.05, shadowCoverage);
        diffuseColor.a *= coat;
        if (diffuseColor.a < 0.015) discard;
      `);
  };
  return material;
}

// The figure is a sampling guide made of tapered limb volumes. The human
// camera sees only proximity dust and particles emitted on the coat surface.
function makeFigure() {
  const random = THREE.MathUtils.seededRandom;
  random(2159);
  const segments = [
    [[-0.13, 1.92, 0.03], [-0.20, 2.11, 0.08], 0.13, 0.09, 185],
    [[-0.08, 1.36, 0.01], [0.03, 1.88, 0.02], 0.17, 0.23, 440],
    [[-0.15, 1.38, 0.02], [-0.26, 0.72, 0.1], 0.12, 0.08, 160],
    [[-0.26, 0.72, 0.1], [-0.26, 0.08, 0.05], 0.08, 0.067, 160],
    [[0.07, 1.37, -0.03], [0.21, 0.68, -0.08], 0.11, 0.08, 160],
    [[0.21, 0.68, -0.08], [0.21, 0.08, 0.04], 0.08, 0.065, 155],
    [[-0.26, 0.08, -0.03], [-0.26, 0.06, 0.22], 0.073, 0.045, 85],
    [[0.21, 0.08, -0.04], [0.21, 0.055, 0.19], 0.073, 0.045, 85],
    [[-0.18, 1.76, 0.03], [-0.36, 1.38, 0.03], 0.095, 0.055, 110],
    [[-0.36, 1.38, 0.03], [-0.43, 0.99, 0.14], 0.056, 0.045, 105],
    [[0.23, 1.79, 0.00], [0.44, 1.24, -0.05], 0.115, 0.081, 145, 0, 0.32],
    [[0.44, 1.24, -0.05], [0.50, 0.72, 0.05], 0.081, 0.09, 160, 0.32, 0.95],
    [[0.50, 0.74, 0.05], [0.51, 0.53, 0.11], 0.113, 0.123, 130, 0.94, 1],
  ];
  for (let i = 0; i < 5; i++) {
    const x = 0.405 + 0.053 * i;
    segments.push([[x, 0.58, 0.11], [x + 0.004, 0.34 + 0.048 * Math.abs(i - 2), 0.17],
      0.027, 0.012, 42, 1, 1]);
  }
  const points = [];
  for (const [start, end, r1, r2, count, reachStart = 0, reachEnd = 0] of segments) {
    const a = new THREE.Vector3(...start);
    const b = new THREE.Vector3(...end);
    const axis = b.clone().sub(a).normalize();
    const x = axis.clone().cross(new THREE.Vector3(0, 0, 1)).normalize();
    const z = axis.clone().cross(x);
    for (let i = 0; i < count; i++) {
      const t = random();
      const angle = random() * Math.PI * 2;
      const r = THREE.MathUtils.lerp(r1, r2, t) * (0.43 + 0.66 * Math.sqrt(random()));
      points.push({
        position: a.clone().lerp(b, t).addScaledVector(x, Math.cos(angle) * r).addScaledVector(z, Math.sin(angle) * r),
        reach: THREE.MathUtils.lerp(reachStart, reachEnd, t),
        phase: random() * 10, size: 0.012 + random() * 0.023,
      });
    }
  }
  return points;
}

export class Depressurized {
  constructor(scene, showKimiVision = false) {
    this.position = HOME.clone();
    this.point = new THREE.Vector3();
    this.palm = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.yaw = -Math.PI / 2;
    this.state = 'patrol';
    this.patrolIndex = 0;
    this.elapsed = 0;
    this.trackingTerminal = false;
    this.time = 0;
    this.lurePoint = new THREE.Vector3();
    this.soundTarget = new THREE.Vector3(Infinity, 0, Infinity);
    this.soundPath = [];
    this.soundRepathAt = 0;
    this.lureUntil = -999;
    this.dust = makeCloud(88);
    this.marks = makeCloud(COAT_POINTS + SWARM_POINTS);
    this.marks.renderOrder = 3;
    this.marks.material.uniforms.rimBrightness.value = 1.75;
    this.shadowCoverage = { value: 0 };
    this.shadowMaterial = makeShadowMaterial(this.shadowCoverage);
    this.contactLight = new THREE.PointLight(0xc3cad4, 0, 1.55, 2);
    this.contactLight.visible = false;
    this.markPoints = [];
    this.swarmSeeds = Array.from({ length: SWARM_POINTS }, () => ({
      angle: Math.random() * Math.PI * 2,
      phase: Math.random(),
      radius: 0.08 + Math.random() * 0.27,
      size: 0.045 + Math.random() * 0.13,
    }));
    this.dustPoints = Array.from({ length: 88 }, () => ({
      angle: Math.random() * Math.PI * 2, phase: Math.random(),
      spread: Math.random(), speed: 0.6 + Math.random() * 0.55,
    }));
    scene.add(this.dust, this.marks, this.contactLight);
    this.figurePoints = makeFigure();
    this.figure = makeCloud(this.figurePoints.length);
    this.figure.layers.set(KIMI_VISION_LAYER);
    this.figure.material.uniforms.rimBrightness.value = 3.6;
    scene.add(this.figure);
    this.creatureModel = null;
    DustCreatureModel.load(KIMI_VISION_LAYER)
      .then((model) => {
        this.creatureModel = model;
        scene.add(model);
        this.figure.removeFromParent();
        this.figure = null;
      })
      .catch((error) => {
        console.warn('[Depressurized] 怪物模型加载失败，保留粒子形体：', error.message);
      });
  }

  get isGrabbing() { return this.state === 'execution'; }

  get corruption() {
    if (this.isGrabbing) return 1;
    return this.state === 'creeping' ? this.elapsed / CORRUPTION_TIME : 0;
  }

  get execution() { return this.isGrabbing ? this.elapsed / EXECUTION_TIME : 0; }

  get movementScale() {
    return this.state === 'creeping' ? THREE.MathUtils.lerp(0.91, 0.44, this.corruption ** 0.65) : 1;
  }

  get lift() {
    const t = this.execution;
    return THREE.MathUtils.smoothstep(t, 0.04, 0.47) * (1.03 + Math.sin(t * 19) * 0.04);
  }

  blocksMove(fromX, fromZ, nextX, nextZ) {
    const x = fromX - this.position.x;
    const z = fromZ - this.position.z;
    const dx = nextX - fromX;
    const dz = nextZ - fromZ;
    const movementSq = dx * dx + dz * dz;
    if (movementSq < 1e-10) return false;
    const currentSq = x * x + z * z;
    if (currentSq < BODY_CLEARANCE * BODY_CLEARANCE) {
      // Recover from an overlap (e.g. when restoring a checkpoint).
      return x * dx + z * dz < 0;
    }
    const t = THREE.MathUtils.clamp(-(x * dx + z * dz) / movementSq, 0, 1);
    return (x + dx * t) ** 2 + (z + dz * t) ** 2 < BODY_CLEARANCE * BODY_CLEARANCE;
  }

  sense(position) {
    if (this.position.distanceToSquared(position) > 5.5 ** 2) return null;
    return { position: this.position, state: this.state };
  }

  stepToward(target, speed, dt, player, canOccupy) {
    const dx = target.x - this.position.x;
    const dz = target.z - this.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.005) return;
    this.yaw = Math.atan2(dx, dz);
    const stride = Math.min(dist, speed * dt);
    const vx = (dx * stride) / dist;
    const vz = (dz * stride) / dist;
    const ok = (nx, nz) =>
      canOccupy(nx, nz, BODY_RADIUS) && Math.hypot(nx - player.x, nz - player.z) >= BODY_CLEARANCE;

    if (ok(this.position.x + vx, this.position.z + vz)) {
      this.position.set(this.position.x + vx, 0, this.position.z + vz);
    } else if (ok(this.position.x + vx, this.position.z)) {
      this.position.x += vx;
    } else if (ok(this.position.x, this.position.z + vz)) {
      this.position.z += vz;
    }
  }

  /**
   * Lure the Depressurized away from mid-bay toward a loud sound source (e.g. Kimi clanging the vent pipe!).
   */
  lureTo(x, z, duration = 7.2) {
    if (this.isGrabbing || this.state === 'creeping') return false;
    this.lurePoint.set(x, 0, z);
    this.lureUntil = this.time + duration;
    this.enter('lured');
    return true;
  }

  followPath(target, speed, dt, player, canOccupy, findFloorPath) {
    if (this.time >= this.soundRepathAt || this.soundTarget.distanceToSquared(target) > 0.09) {
      this.soundTarget.copy(target);
      this.soundPath = findFloorPath?.(this.position.x, this.position.z, target.x, target.z, BODY_RADIUS + 0.08) || [];
      this.soundRepathAt = this.time + 1.1;
    }
    while (this.soundPath.length && this.position.distanceToSquared(this.soundPath[0]) < 0.035) {
      this.soundPath.shift();
    }
    this.stepToward(this.soundPath[0] || target, speed, dt, player, canOccupy);
  }

  enter(state) {
    this.state = state;
    this.elapsed = 0;
    return state;
  }

  update(dt, player, {
    paused, canGrab, canOccupy, canSeePlayer = true, isPlayerHidden = false, terminalNoise = null, findFloorPath,
  }) {
    if (paused) return null;
    this.elapsed += dt;
    this.time += dt;
    if (this.isGrabbing) {
      if (this.elapsed < EXECUTION_TIME) return null;
      this.enter('recover');
      return 'release';
    }
    if (this.state === 'creeping') {
      if (this.elapsed < CORRUPTION_TIME) return null;
      this.position.set(player.x - Math.sin(this.yaw) * 0.76, 0, player.z - Math.cos(this.yaw) * 0.76);
      return this.enter('execution');
    }
    if (this.state === 'windup') {
      if (this.elapsed < WINDUP_TIME) return null;
      this.palm.set(this.position.x + Math.sin(this.yaw) * PALM_REACH, 1.06,
        this.position.z + Math.cos(this.yaw) * PALM_REACH);
      const hits = Math.hypot(this.palm.x - player.x, this.palm.z - player.z) <= PALM_RADIUS + PLAYER_RADIUS;
      return this.enter(canGrab && canSeePlayer && !isPlayerHidden && hits ? 'creeping' : 'recover');
    }
    if (this.state === 'recover') {
      if (this.elapsed >= 1.65) this.enter('patrol');
      return null;
    }
    if (this.state === 'lured') {
      if (this.time >= this.lureUntil) {
        this.enter('patrol');
        return null;
      }
      this.followPath(this.lurePoint, 1.18, dt, player, canOccupy, findFloorPath);
      return null;
    }
    const distance = Math.hypot(player.x - this.position.x, player.z - this.position.z);
    const inBay = player.x > -5.55 && player.x < 7.25 && distance < 5.0;
    const hearsTerminal = Boolean(terminalNoise);
    if (hearsTerminal || (!isPlayerHidden && inBay)) {
      if (canGrab && canSeePlayer && distance < 1.28) {
        this.yaw = Math.atan2(player.x - this.position.x, player.z - this.position.z);
        return this.enter('windup');
      }
      const target = terminalNoise || this.target.set(
        THREE.MathUtils.clamp(player.x, -4.8, 6.4), 0, player.z
      );
      if ((this.state !== 'listen' && this.state !== 'approach') || (hearsTerminal && !this.trackingTerminal)) {
        this.trackingTerminal = hearsTerminal;
        this.yaw = Math.atan2(target.x - this.position.x, target.z - this.position.z);
        this.enter('listen');
      }
      if (this.state === 'listen') {
        const listenTime = this.trackingTerminal ? TERMINAL_LISTEN_TIME : APPROACH_LISTEN_TIME;
        if (this.elapsed < listenTime) return null;
        this.enter('approach');
      }
      this.followPath(target, hearsTerminal ? 1.32 : 1.12, dt, player, canOccupy, findFloorPath);
    } else {
      this.trackingTerminal = false;
      const stop = PATROL_LOOP[this.patrolIndex];
      if (this.state === 'patrol_wait') {
        if (this.elapsed < stop.pause) return null;
        this.patrolIndex = (this.patrolIndex + 1) % PATROL_LOOP.length;
        this.enter('patrol');
      } else if (this.position.distanceToSquared(stop.point) < 0.12) {
        if (stop.pause > 0) {
          this.enter('patrol_wait');
          return null;
        }
        this.patrolIndex = (this.patrolIndex + 1) % PATROL_LOOP.length;
      }
      this.state = 'patrol';
      this.followPath(PATROL_LOOP[this.patrolIndex].point, 0.86, dt, player, canOccupy, findFloorPath);
    }
    return null;
  }

  updateVisuals(playerPosition, playerRoot) {
    const dist = Math.hypot(playerPosition.x - this.position.x, playerPosition.z - this.position.z);
    const baseNear = 1 - THREE.MathUtils.smoothstep(dist, 0.55, 2.55);
    const near = this.state === 'windup' ? Math.max(baseNear, 0.92) : baseNear;
    let count = 0;
    if (near > 0.01) {
      const swirlSpeed = this.state === 'windup' ? 1.15 : 0.58;
      for (const particle of this.dustPoints) {
        const life = (particle.phase + this.time * particle.speed * swirlSpeed) % 1;
        if (particle.spread > 0.32 + near * 0.68) continue;
        const a = particle.angle + life * (this.state === 'windup' ? 2.1 : 1.18);
        const r = 0.22 + particle.spread * 0.52 + life * 0.52;
        this.point.set(this.position.x + Math.cos(a) * r, 0.035 + life * (0.16 + near * 0.5),
          this.position.z + Math.sin(a) * r);
        writeParticle(this.dust, count++, this.point, 0.028 + life * 0.048,
          Math.sin(life * Math.PI) * near * (this.state === 'windup' ? 0.92 : 0.76));
      }
    }
    commitCloud(this.dust, count);
    this.drawCorruption(playerRoot);
    if (this.creatureModel) {
      const reach = this.isGrabbing ? 1 : this.state === 'creeping' ? 0.23
        : this.state === 'windup' ? this.elapsed / WINDUP_TIME : 0;
      this.creatureModel.position.copy(this.position);
      this.creatureModel.rotation.y = this.yaw;
      this.creatureModel.updateRig(this.time, this.state, reach);
    } else if (this.figure) {
      this.drawFigure();
    }
  }

  drawFigure() {
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const reach = this.isGrabbing ? 1 : this.state === 'creeping' ? 0.23
      : this.state === 'windup' ? this.elapsed / WINDUP_TIME : 0;
    const gesture = THREE.MathUtils.smoothstep(reach, 0, 1);
    this.figurePoints.forEach(({ position, reach: weight, phase, size }, i) => {
      const drift = Math.sin(this.time * 5.5 + phase) * 0.014;
      const x = position.x - weight * gesture * 0.48;
      const z = position.z + weight * gesture * 0.77;
      const y = position.y + weight * gesture * 0.51;
      this.point.set(this.position.x + x * cos + z * sin + drift, y + drift,
        this.position.z - x * sin + z * cos);
      writeParticle(this.figure, i, this.point, size * 1.28, 0.57 + 0.31 * Math.sin(phase + this.time * 2) ** 2);
    });
    commitCloud(this.figure, this.figurePoints.length);
  }

  bindCoat(root) {
    this.shadowCoat?.removeFromParent();
    this.shadowCoat = null;
    this.markRoot = root;
    this.markPoints = [];
    this.markMesh = null;
    root.traverse(obj => {
      if (!this.markMesh && obj.isSkinnedMesh) this.markMesh = obj;
    });
    if (!this.markMesh) return;
    const source = this.markMesh;
    const geometry = source.geometry.attributes.position;
    const coat = new THREE.SkinnedMesh(source.geometry, this.shadowMaterial);
    coat.bindMode = source.bindMode;
    coat.bind(source.skeleton, source.bindMatrix);
    coat.frustumCulled = false;
    coat.renderOrder = 2;
    source.add(coat);
    this.shadowCoat = coat;
    const stride = geometry.count / COAT_POINTS;
    for (let n = 0; n < COAT_POINTS; n++) {
      const index = Math.floor((n + Math.random()) * stride);
      const x = geometry.getX(index);
      const y = geometry.getY(index);
      const phase = Math.random();
      this.markPoints.push({
        index, phase,
        spread: Math.abs(y - 1.08) * 0.73 + Math.abs(x) * 0.33 + Math.random() * 0.34,
      });
    }
  }

  drawCorruption(root) {
    if (this.state !== 'creeping' && !this.isGrabbing) {
      this.shadowCoat?.removeFromParent();
      this.shadowCoat = null;
      this.markRoot = null;
      this.contactLight.visible = false;
      if (this.marks.visible) commitCloud(this.marks, 0);
      return;
    }
    if (this.markRoot !== root) this.bindCoat(root);
    root.updateMatrixWorld(true);
    const execution = this.execution;
    const coverage = this.isGrabbing
      ? 0.76 + 0.53 * THREE.MathUtils.smoothstep(execution, 0.39, 0.76)
      : 0.10 + this.corruption * 0.66;
    const engulf = THREE.MathUtils.smoothstep(execution, 0.39, 0.78);
    const dispersal = THREE.MathUtils.smoothstep(execution, 0.75, 1);
    this.shadowCoverage.value = coverage;
    this.shadowMaterial.opacity = this.isGrabbing ? 0.73 + engulf * 0.25 : 0.82;
    this.marks.material.uniforms.rimBrightness.value = 1.72 - engulf * 0.45;
    this.contactLight.visible = true;
    this.contactLight.intensity = (0.85 + coverage * 2.7) * (1 - engulf * 0.7);
    this.contactLight.position.copy(root.position);
    this.contactLight.position.x -= 0.18;
    this.contactLight.position.y += 0.92;
    this.contactLight.position.z += 0.55;
    let count = 0;
    const mesh = this.markMesh;
    const tuck = 1 - dispersal;
    if (mesh) {
      for (const { index, phase, spread } of this.markPoints) {
        if (spread > coverage + 0.07) continue;
        mesh.getVertexPosition(index, this.point).applyMatrix4(mesh.matrixWorld);
        const flicker = Math.sin(this.time * 15 + phase * 30);
        const lift = (phase + this.time * 0.7) % 1;
        this.point.z += 0.018 + lift * (0.043 + engulf * 0.12);
        this.point.x += flicker * (0.013 + engulf * 0.053);
        this.point.y += lift * (0.052 + engulf * 0.14 + dispersal * 0.28);
        const alpha = THREE.MathUtils.smoothstep(coverage - spread, -0.07, 0.14) *
          (0.62 + 0.23 * flicker) * tuck;
        writeParticle(this.marks, count++, this.point, 0.042 + phase * 0.055 + engulf * 0.03, alpha);
      }
    }
    // Dark layers start hugging the coat, then tighten around the airborne
    // silhouette in distinct bands before unravelling at the end of the shot.
    for (const seed of this.swarmSeeds) {
      if (seed.phase > coverage * 0.34 + engulf * 0.74) continue;
      const a = seed.angle + this.time * (1.3 + engulf * 3.8) + seed.phase * 9;
      const band = Math.min(4, Math.floor(seed.phase * 5));
      const y = engulf > 0 ? 0.18 + seed.phase * 0.92 - 0.12 * Math.sin(a * 2 + band) : 0.36 + seed.phase * 0.98;
      const r = seed.radius * (0.78 + engulf * 0.55) + dispersal * (0.12 + seed.phase * 0.72);
      this.point.set(root.position.x + Math.cos(a) * r, root.position.y + y + dispersal * seed.phase * 0.45,
        root.position.z + Math.sin(a) * r);
      writeParticle(this.marks, count++, this.point, seed.size * (0.62 + engulf * 0.8),
        (0.22 + engulf * 0.66) * tuck);
    }
    commitCloud(this.marks, count);
  }
}

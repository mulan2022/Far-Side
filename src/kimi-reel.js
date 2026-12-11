import * as THREE from 'three';
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { KimiOrb } from './assets/KimiOrb.js';
import { createIndustrialFloorTextures, createWallTextures } from './assets/textures.js';
import {
  createMoodyIndustrialEnv,
  createVolumetricLightShaft,
  createFloorMistSystem,
  LittleNightmaresGradeShader,
} from './game/VolumetricEffects.js';

const params = new URLSearchParams(window.location.search);
const autoShoot = params.has('autoshoot');
if (autoShoot) document.body.classList.add('autoshoot');

const DURATION = 10.0; // Exact 10.000s cute silent Kimi showcase!
const FPS = 60;
const TOTAL_FRAMES = Math.round(DURATION * FPS); // Exact 600 frames @ 60.000fps!

const stageWrap = document.getElementById('stage-wrap');
const hostEl = document.getElementById('reel-canvas-host');
const btnReplay = document.getElementById('btn-replay');
const btnRecord = document.getElementById('btn-record');
const selBg = document.getElementById('sel-bg');
const selFormat = document.getElementById('sel-format');
const progressFill = document.getElementById('progress-fill');
const timeLabel = document.getElementById('time-label');
const statusText = document.getElementById('status-text');

const PRESETS = {
  '720p': { w: 1280, h: 720, square: false },
  '1080p': { w: 1920, h: 1080, square: false },
  square: { w: 1080, h: 1080, square: true },
};

let currentPreset = PRESETS[params.get('size') || '1080p'] || PRESETS['1080p'];
if (params.get('size') && selFormat) selFormat.value = params.get('size');

let bgTheme = params.get('bg') === 'white' ? 'white' : 'dark';
if (selBg) selBg.value = bgTheme;

// --- 1. Studio Renderer ---
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(1);
renderer.setSize(currentPreset.w, currentPreset.h, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
hostEl.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const moodyEnv = createMoodyIndustrialEnv(renderer);

const camera = new THREE.PerspectiveCamera(29, currentPreset.w / currentPreset.h, 0.05, 30);
camera.position.set(0.0, 0.42, 1.44);

// Optional post-processing composer (used ONLY in dark space-station theme; pure white renders directly!)
const composer = new EffectComposer(renderer);
composer.setSize(currentPreset.w, currentPreset.h);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(currentPreset.w, currentPreset.h),
  0.22,
  0.52,
  0.74
);
composer.addPass(bloomPass);
const gradePass = new ShaderPass({
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
  },
  vertexShader: LittleNightmaresGradeShader.vertexShader,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    varying vec2 vUv;
    float rand(vec2 co) {
      return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
    }
    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;
      // Gentle cool deep-indigo shadow lift that preserves true Kimi azure blue without greenish-teal shift!
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col += vec3(0.018, 0.028, 0.048) * (1.0 - smoothstep(0.0, 0.35, luma));
      vec2 centered = vUv - 0.5;
      float vig = clamp(1.0 - dot(centered, centered) * 0.52, 0.62, 1.0);
      col *= vig;
      col += vec3((rand(vUv + fract(uTime * 0.37)) - 0.5) * 0.014);
      gl_FragColor = vec4(col, texel.a);
    }
  `,
});
composer.addPass(gradePass);

// --- 2A. Pure White Seamless Cyclorama Studio Group (Default!) ---
const whiteStudioGroup = new THREE.Group();
scene.add(whiteStudioGroup);

// Seamless pure-white shadow catcher: 100% pure #ffffff background + cozy soft diffused shadow directly beneath Kimi!
const shadowFloor = new THREE.Mesh(
  new THREE.PlaneGeometry(16, 16),
  new THREE.ShadowMaterial({
    color: 0x455f78,
    opacity: 0.14,
  })
);
shadowFloor.rotation.x = -Math.PI / 2;
shadowFloor.receiveShadow = true;
whiteStudioGroup.add(shadowFloor);

// Overhead studio softbox key light positioned high so the soft shadow sits snugly right underneath Kimi
const whiteKey = new THREE.DirectionalLight(0xfffcf7, 1.85);
whiteKey.position.set(0.65, 4.6, 1.35);
whiteKey.castShadow = true;
whiteKey.shadow.mapSize.set(2048, 2048);
whiteKey.shadow.camera.near = 0.5;
whiteKey.shadow.camera.far = 10;
whiteKey.shadow.camera.left = -1.6;
whiteKey.shadow.camera.right = 1.6;
whiteKey.shadow.camera.top = 1.6;
whiteKey.shadow.camera.bottom = -1.6;
whiteKey.shadow.bias = -0.0003;
whiteKey.shadow.radius = 10;
whiteStudioGroup.add(whiteKey);

// Diffused studio skylight + soft cool-pastel bounce so frosted-matte Kimi looks silky & tactile!
const whiteHemi = new THREE.HemisphereLight(0xf8fbff, 0xbcd1e4, 1.42);
whiteStudioGroup.add(whiteHemi);

// Crisp gentle back-left rim light sculpting the spherical silhouette against pure white
const whiteRim = new THREE.DirectionalLight(0xdaf0ff, 0.92);
whiteRim.position.set(-2.2, 2.3, -2.0);
whiteStudioGroup.add(whiteRim);

// Soft front fill so eyes & frosted dusty-blue gradient stay velvety
const whiteFill = new THREE.DirectionalLight(0xf0f7ff, 0.55);
whiteFill.position.set(-0.9, 0.85, 2.5);
whiteStudioGroup.add(whiteFill);

// --- 2B. Dark Industrial Diorama Group (Optional toggle!) ---
const darkStudioGroup = new THREE.Group();
scene.add(darkStudioGroup);

const floorTex = createIndustrialFloorTextures();
floorTex.map.repeat.set(4.5, 4.5);
floorTex.bumpMap.repeat.set(4.5, 4.5);
floorTex.roughnessMap.repeat.set(4.5, 4.5);

const darkFloor = new THREE.Mesh(
  new THREE.PlaneGeometry(12, 10),
  new THREE.MeshStandardMaterial({
    map: floorTex.map,
    bumpMap: floorTex.bumpMap,
    bumpScale: 0.014,
    roughnessMap: floorTex.roughnessMap,
    roughness: 0.72,
    metalness: 0.36,
    envMapIntensity: 0.58,
  })
);
darkFloor.rotation.x = -Math.PI / 2;
darkFloor.receiveShadow = true;
darkStudioGroup.add(darkFloor);

const wallTex = createWallTextures();
wallTex.map.repeat.set(4, 2);
const backWallMat = new THREE.MeshStandardMaterial({
  map: wallTex.map,
  roughness: 0.86,
  metalness: 0.25,
  envMapIntensity: 0.45,
});
new THREE.TextureLoader().load('/textures/bulkhead-wall.png', (tex) => {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1.2);
  backWallMat.map = tex;
  backWallMat.needsUpdate = true;
});
const backWall = new THREE.Mesh(new THREE.PlaneGeometry(10, 5), backWallMat);
backWall.position.set(0, 2.2, -1.55);
darkStudioGroup.add(backWall);

// Subtle dark industrial steel ribs & overhead pipes in background for moody depth
const steelMat = new THREE.MeshStandardMaterial({
  color: 0x1a2430,
  roughness: 0.68,
  metalness: 0.58,
  envMapIntensity: 0.42,
});
for (const rx of [-2.2, -0.95, 0.95, 2.2]) {
  const rib = new THREE.Mesh(new THREE.BoxGeometry(0.18, 4.8, 0.28), steelMat);
  rib.position.set(rx, 2.4, -1.42);
  darkStudioGroup.add(rib);
}
for (const [y, z, r] of [
  [1.05, -1.35, 0.055],
  [1.26, -1.32, 0.035],
  [0.14, -1.38, 0.048],
]) {
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 10, 12), steelMat);
  pipe.rotation.z = Math.PI / 2;
  pipe.position.set(0, y, z);
  darkStudioGroup.add(pipe);
}

// Neutral-cool studio lighting so official Kimi blue & angry plum-blue stay 100% pure and vibrant!
darkStudioGroup.add(new THREE.HemisphereLight(0xa4c8f2, 0x1c283a, 1.32));
const darkRim = new THREE.DirectionalLight(0x9ecaff, 1.35);
darkRim.position.set(-2.4, 2.6, -1.2);
darkStudioGroup.add(darkRim);
const darkFill = new THREE.PointLight(0xbedbff, 1.15, 5.2, 1.5);
darkFill.position.set(-0.75, 0.62, 1.35);
darkStudioGroup.add(darkFill);
const darkLowBounce = new THREE.PointLight(0x74a8f0, 0.62, 3.6, 1.6);
darkLowBounce.position.set(0.35, 0.16, 0.95);
darkStudioGroup.add(darkLowBounce);

const lampPivot = new THREE.Group();
lampPivot.position.set(0.0, 3.0, -0.05);
darkStudioGroup.add(lampPivot);
// Soft neutral-ivory spotlight (no heavy yellow tint -> zero greenish muddying of Kimi blue!)
const keySpot = new THREE.SpotLight(0xfff1de, 16.5, 9.5, Math.PI * 0.38, 0.96, 1.45);
keySpot.position.set(0, -0.35, 0);
keySpot.castShadow = true;
keySpot.shadow.mapSize.set(1024, 1024);
const spotTarget = new THREE.Object3D();
spotTarget.position.set(0, -3.0, 0.08);
lampPivot.add(spotTarget);
keySpot.target = spotTarget;
lampPivot.add(keySpot);

const godRay = createVolumetricLightShaft({
  topRadius: 0.14,
  bottomRadius: 1.05,
  height: 3.1,
  color: 0xd8e8ff,
  opacity: 0.12,
});
godRay.mesh.position.set(0, -0.35, 0);
lampPivot.add(godRay.mesh);

const floorMist = createFloorMistSystem(5.5, 10);
floorMist.group.position.set(0, -0.1, -0.35);
darkStudioGroup.add(floorMist.group);

// Dreamy floating dust motes catching the overhead spotlight cone
const dustCount = 150;
const dustPos = new Float32Array(dustCount * 3);
for (let i = 0; i < dustCount; i++) {
  dustPos[i * 3] = (Math.random() - 0.5) * 3.8;
  dustPos[i * 3 + 1] = 0.05 + Math.random() * 1.65;
  dustPos[i * 3 + 2] = (Math.random() - 0.5) * 2.4 - 0.2;
}
const dustGeo = new THREE.BufferGeometry();
dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
const dustPoints = new THREE.Points(
  dustGeo,
  new THREE.PointsMaterial({
    color: 0xdcecff,
    size: 0.015,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
);
darkStudioGroup.add(dustPoints);

// --- 3. Our Exact Frosted-Matte Kimi Orb ---
const kimi = new KimiOrb();
kimi.bounds = { minX: -1.6, maxX: 1.6, minZ: -1.0, maxZ: 1.0 };
kimi.setWander(false);
scene.add(kimi.root);

function applyTheme(theme) {
  bgTheme = theme === 'dark' ? 'dark' : 'white';
  document.body.classList.toggle('theme-dark', bgTheme === 'dark');

  if (bgTheme === 'white') {
    whiteStudioGroup.visible = true;
    darkStudioGroup.visible = false;
    scene.background = new THREE.Color('#ffffff');
    scene.fog = null;
    scene.environment = null;
    renderer.toneMapping = THREE.NoToneMapping; // Guarantees true pure #ffffff white background!
    kimi.pointLight.visible = false;
    kimi.coreMat.roughness = 0.95;
    kimi.coreMat.specularIntensity = 0.14;
    kimi.scanMat.blending = THREE.NormalBlending; // Visible delicate ring on white!
    kimi.scanMat.needsUpdate = true;
  } else {
    whiteStudioGroup.visible = false;
    darkStudioGroup.visible = true;
    scene.background = new THREE.Color('#0c1721');
    scene.fog = new THREE.FogExp2('#0e1b26', 0.18);
    scene.environment = moodyEnv;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.28;
    kimi.pointLight.visible = true;
    kimi.coreMat.roughness = 0.94;
    kimi.coreMat.specularIntensity = 0.18;
    kimi.scanMat.blending = THREE.AdditiveBlending;
    kimi.scanMat.needsUpdate = true;
  }
}

// --- 4. Continuous Lively 10-Second Choreography (ZERO Dead Pauses!) ---
const motionPath = new THREE.CatmullRomCurve3(
  [
    new THREE.Vector3(-0.62, 0, -0.05), // 0.0s: rolls eagerly in from left
    new THREE.Vector3(-0.24, 0, 0.14),  // 1.25s: greets camera & blinks
    new THREE.Vector3(0.08, 0, 0.18),   // 2.5s: curious thinking glide across center
    new THREE.Vector3(0.44, 0, 0.05),   // 3.75s: playful joyful hops over to right!
    new THREE.Vector3(0.18, 0, -0.06),  // 5.0s: startled shiver begins scurrying left
    new THREE.Vector3(-0.36, 0, -0.03), // 6.25s: scared retreat to left
    new THREE.Vector3(-0.08, 0, 0.24),  // 7.5s: huffy plum-red angry march right up close!
    new THREE.Vector3(0.18, 0, 0.16),   // 8.75s: melts into happy (^ ^) curve back
    new THREE.Vector3(0.0, 0, 0.06),    // 10.0s: lands sweetly dead-center!
  ],
  false,
  'catmullrom',
  0.5
);

const MOOD_CUES = [
  { at: 0.0, mood: 'normal', blink: false },
  { at: 1.0, mood: null, blink: true },           // cute greeting blink
  { at: 1.5, mood: 'thinking', blink: false },    // curious asymmetrical eyes + delicate scan ring
  { at: 3.0, mood: 'smug', blink: false },        // cheerful (^ ^) crescent smile + joyful hops!
  { at: 4.75, mood: 'scared', blink: false },     // startled tiny trembling eyes scurrying left!
  { at: 6.25, mood: 'angry', blink: false },      // huffy plum-red blush + furrowed eyes rolling close!
  { at: 7.9, mood: 'smug', blink: false },        // melts back into happy (^ ^) bounce!
  { at: 8.95, mood: 'normal', blink: true },      // calm adorable hero finale + blink
  { at: 9.55, mood: null, blink: true },          // second sweet blink right before 10s end
];

let reelTime = 0;
let firedCues = new Set();
let isRenderingVideo = false;
let smoothTiltZ = 0;

const pathPoint = new THREE.Vector3();
const prevPos = new THREE.Vector3();
const camLook = new THREE.Vector3(0, 0.16, 0);
const lookTarget = new THREE.Vector3(0, 0.34, 1.44);

function resetChoreography() {
  reelTime = 0;
  firedCues = new Set();
  smoothTiltZ = 0;
  const start = motionPath.getPoint(0);
  kimi.root.position.copy(start);
  prevPos.copy(start);
  kimi.velocity.set(0, 0, 0);
  kimi.targetPos = null;
  kimi.facingYaw = 0.32;
  kimi.bodyPivot.rotation.set(0, 0.32, 0);
  kimi.bodyPivot.position.set(0, kimi.radius, 0);
  kimi.bodyPivot.scale.set(1, 1, 1);
  kimi.power = 1.0;
  kimi.targetPower = 1.0;
  kimi.isBooting = false;
  kimi.time = 0;
  kimi.blinkTimer = 3.0;
  kimi.blinkProgress = 0;
  kimi.setMood('normal');
  // Snap camera immediately to clean opening frame
  camera.position.set(start.x * 0.3, 0.4, currentPreset.square ? 1.52 : 1.36);
  camLook.set(start.x * 0.58, 0.16, start.z * 0.42);
  camera.lookAt(camLook);
  firedCues.add(0);
}

function applyPreset(key) {
  currentPreset = PRESETS[key] || PRESETS['1080p'];
  stageWrap.classList.toggle('square', currentPreset.square);
  renderer.setSize(currentPreset.w, currentPreset.h, false);
  camera.aspect = currentPreset.w / currentPreset.h;
  camera.updateProjectionMatrix();
  composer.setSize(currentPreset.w, currentPreset.h);
  bloomPass.setSize(currentPreset.w, currentPreset.h);
}

selFormat?.addEventListener('change', () => {
  if (isRenderingVideo) return;
  applyPreset(selFormat.value);
});

selBg?.addEventListener('change', () => {
  if (isRenderingVideo) return;
  applyTheme(selBg.value);
});

btnReplay?.addEventListener('click', () => {
  if (isRenderingVideo) return;
  resetChoreography();
});

// Smooth progress along curve (0-8.9s continuously rolling, gentle landing ease 8.9-10.0s)
function pathProgress(t) {
  const u = THREE.MathUtils.clamp(t / DURATION, 0, 1);
  return u < 0.89 ? u / 0.945 : 0.89 / 0.945 + (1 - 0.89 / 0.945) * THREE.MathUtils.smoothstep(u, 0.89, 1.0);
}

function stepFrame(dt) {
  reelTime += dt;

  for (let i = 0; i < MOOD_CUES.length; i++) {
    const cue = MOOD_CUES[i];
    if (!firedCues.has(i) && reelTime >= cue.at) {
      firedCues.add(i);
      if (cue.mood) kimi.setMood(cue.mood);
      if (cue.blink) kimi.blinkTimer = 0.01;
    }
  }

  if (!isRenderingVideo && reelTime >= DURATION + 0.35) {
    resetChoreography();
  }

  const t = Math.min(reelTime, DURATION);
  const u = pathProgress(t);
  motionPath.getPointAt(u, pathPoint);

  const safeDt = Math.max(dt, 0.004);
  const vx = (pathPoint.x - prevPos.x) / safeDt;
  const vz = (pathPoint.z - prevPos.z) / safeDt;
  const speed = Math.hypot(vx, vz);

  kimi.targetPos = null;
  kimi.velocity.set(0, 0, 0);
  kimi.root.position.copy(pathPoint);
  prevPos.copy(pathPoint);

  lookTarget.copy(camera.position);
  if (t > 1.5 && t < 3.0) {
    lookTarget.x += Math.sin((t - 1.5) * 3.2) * 0.55;
    lookTarget.y += 0.22;
  } else if (t > 4.75 && t < 6.2) {
    lookTarget.x += Math.sin(t * 10.5) * 0.42;
  }

  kimi.update(dt, null, lookTarget);

  let targetTiltZ = 0;
  if (speed > 0.01) {
    kimi.coreMat.roughnessMap.offset.y -= (speed * dt) / (Math.PI * 2 * kimi.radius);
    kimi.coreMat.bumpMap.offset.y = kimi.coreMat.roughnessMap.offset.y;

    const moveYaw = Math.atan2(vx, vz);
    const toCamYaw = Math.atan2(
      camera.position.x - kimi.root.position.x,
      camera.position.z - kimi.root.position.z
    );
    let dYaw = moveYaw - toCamYaw;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    const clampedYaw = toCamYaw + THREE.MathUtils.clamp(dYaw * 0.48, -0.42, 0.42);

    let diff = clampedYaw - kimi.facingYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    kimi.facingYaw += diff * Math.min(1, dt * 8.0);
    kimi.bodyPivot.rotation.y = kimi.facingYaw;

    const rollBob = Math.abs(Math.sin(t * 9.5)) * 0.022 * Math.min(1, speed * 2.2);
    kimi.bodyPivot.position.y += rollBob;
    kimi.bodyPivot.rotation.x = THREE.MathUtils.lerp(
      kimi.bodyPivot.rotation.x,
      Math.min(0.22, speed * 0.28),
      Math.min(1, dt * 9)
    );
    targetTiltZ += THREE.MathUtils.clamp(-vx * 0.32, -0.2, 0.2);

    const stretch = 1 + Math.min(0.055, speed * 0.075);
    kimi.bodyPivot.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
  }

  // Extra signature cute tilts & huffy hops on emotion beats
  if (t > 1.5 && t < 3.0) {
    targetTiltZ += Math.sin((t - 1.5) * 3.4) * 0.16;
  } else if (t > 6.25 && t < 7.85) {
    const huff = Math.abs(Math.sin((t - 6.25) * 5.2)) * 0.032;
    kimi.bodyPivot.position.y += huff;
    targetTiltZ += Math.sin(t * 22) * 0.08;
  } else if (t > 8.95) {
    targetTiltZ += Math.sin((t - 8.95) * 4.5) * 0.12;
  }
  smoothTiltZ = THREE.MathUtils.lerp(smoothTiltZ, targetTiltZ, Math.min(1, dt * 9));
  kimi.bodyPivot.rotation.z = smoothTiltZ;

  // Smooth telephoto studio camera gently tracking Kimi + playful close-up push on 'angry'
  const angryZoom = t > 6.2 && t < 8.0 ? -0.17 : 0.0;
  const targetCamX = kimi.root.position.x * 0.3;
  const targetCamY = 0.4 + Math.sin(t * 1.1) * 0.012;
  const targetCamZ = (currentPreset.square ? 1.52 : 1.36) + angryZoom;

  camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetCamX, Math.min(1, dt * 4.5));
  camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetCamY, Math.min(1, dt * 4.5));
  camera.position.z = THREE.MathUtils.lerp(camera.position.z, targetCamZ, Math.min(1, dt * 3.6));

  camLook.x = THREE.MathUtils.lerp(camLook.x, kimi.root.position.x * 0.58, Math.min(1, dt * 5.5));
  camLook.y = THREE.MathUtils.lerp(camLook.y, 0.16 + (kimi.bodyPivot.position.y - kimi.radius) * 0.42, Math.min(1, dt * 7));
  camLook.z = THREE.MathUtils.lerp(camLook.z, kimi.root.position.z * 0.42, Math.min(1, dt * 5.5));
  camera.lookAt(camLook);

  if (progressFill) progressFill.style.width = `${(t / DURATION) * 100}%`;
  if (timeLabel) timeLabel.textContent = `${t.toFixed(1)} / ${DURATION.toFixed(1)}s`;

  if (bgTheme === 'white') {
    renderer.render(scene, camera);
  } else {
    gradePass.uniforms.uTime.value = t;
    godRay.material.uniforms.uTime.value = t;
    lampPivot.rotation.z = Math.sin(t * 0.95) * 0.04;
    // Brief subtle lamp dip right on the 'scared' beat!
    const lampMul = t > 4.65 && t < 5.25 && Math.sin(t * 58) * Math.cos(t * 27) > 0.15 ? 0.45 : 1.0;
    keySpot.intensity = 16.5 * lampMul;
    godRay.material.uniforms.uOpacity.value = 0.12 * lampMul;
    floorMist.update(dt);
    const dArr = dustGeo.attributes.position.array;
    for (let i = 0; i < dustCount; i++) {
      dArr[i * 3 + 1] += dt * 0.022;
      dArr[i * 3] += Math.sin(t * 0.6 + i) * dt * 0.008;
      if (dArr[i * 3 + 1] > 1.7) dArr[i * 3 + 1] = 0.05;
    }
    dustGeo.attributes.position.needsUpdate = true;
    composer.render();
  }
}

/**
 * Deterministic 60.000fps Offline MP4 Export using WebCodecs VideoEncoder + mp4-muxer!
 * - Renders EXACTLY 600 frames at exact 1/60s dt (ZERO dropped frames, ZERO freezes, ZERO stutter!)
 * - Standard fast-start non-fragmented H.264 MP4 with keyframe every 0.5s (30 frames)
 */
async function exportPerfectMP4(uploadToDevServer = false) {
  if (isRenderingVideo) return;
  isRenderingVideo = true;

  if (btnRecord) {
    btnRecord.disabled = true;
    btnRecord.classList.add('recording');
    btnRecord.textContent = '● 逐帧渲染中…';
  }
  if (selFormat) selFormat.disabled = true;
  if (selBg) selBg.disabled = true;

  try {
    if (typeof window.VideoEncoder === 'undefined' || typeof window.VideoFrame === 'undefined') {
      throw new Error('当前浏览器不支持 WebCodecs VideoEncoder（请使用新版 Chrome / Edge）');
    }

    const width = currentPreset.w;
    const height = currentPreset.h;

    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: {
        codec: 'avc',
        width,
        height,
      },
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });

    let encoderErr = null;
    const encoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (err) => {
        encoderErr = err;
      },
    });

    // Pick a supported H.264 codec profile cleanly (avc1.640028 High@4.0 -> avc1.4d0028 Main -> avc1.420028 Baseline)
    const codecCandidates = ['avc1.640028', 'avc1.4d0028', 'avc1.420028', 'avc1.42E01F'];
    let chosenCodec = null;
    for (const codec of codecCandidates) {
      const check = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate: 10_000_000,
        framerate: FPS,
        avc: { format: 'avc' },
      });
      if (check.supported) {
        chosenCodec = codec;
        break;
      }
    }
    if (!chosenCodec) throw new Error('未找到可用的 H.264 VideoEncoder 配置');

    encoder.configure({
      codec: chosenCodec,
      width,
      height,
      bitrate: 10_000_000,
      framerate: FPS,
      avc: { format: 'avc' },
    });

    resetChoreography();

    const frameDurUs = Math.round(1_000_000 / FPS);
    const fixedDt = 1 / FPS;

    for (let i = 0; i < TOTAL_FRAMES; i++) {
      if (encoderErr) throw encoderErr;

      // Exact deterministic 1/60s step & render
      stepFrame(fixedDt);

      const frame = new VideoFrame(renderer.domElement, {
        timestamp: i * frameDurUs,
        duration: frameDurUs,
      });

      // Keyframe every 0.5s (30 frames) so scrubbing & playback never pause!
      encoder.encode(frame, { keyFrame: i % 30 === 0 });
      frame.close();

      // Gentle backpressure pacing + UI progress update every 12 frames
      if (encoder.encodeQueueSize > 8 || i % 12 === 0) {
        if (statusText) {
          const pct = Math.round(((i + 1) / TOTAL_FRAMES) * 100);
          statusText.textContent = `正在精准逐帧导出 60fps MP4… ${pct}% (${i + 1}/${TOTAL_FRAMES} 帧)`;
        }
        await new Promise((r) => setTimeout(r, 0));
        while (encoder.encodeQueueSize > 10) {
          await new Promise((r) => setTimeout(r, 8));
        }
      }
    }

    await encoder.flush();
    encoder.close();
    muxer.finalize();

    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    const filename = 'kimi-demo-10s.mp4';

    if (uploadToDevServer) {
      const saved = await fetch(`/__save-reel?name=${encodeURIComponent(filename)}`, {
        method: 'POST',
        body: blob,
      });
      if (!saved.ok) throw new Error(`Unable to save reel (HTTP ${saved.status})`);
      document.title = `REEL_DONE:${filename}:${blob.size}:frames=${TOTAL_FRAMES}`;
    } else {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }

    if (statusText) {
      statusText.textContent = `✔ 已精准导出 ${filename}（600 帧 · 恒定 60fps · ${(blob.size / 1024 / 1024).toFixed(2)} MB）！`;
    }
  } catch (err) {
    console.error(err);
    document.title = `REEL_ERR:${err.message || err}`;
    if (statusText) statusText.textContent = `导出失败：${err.message || err}`;
  } finally {
    isRenderingVideo = false;
    if (btnRecord) {
      btnRecord.disabled = false;
      btnRecord.classList.remove('recording');
      btnRecord.textContent = '● 录制 10 秒视频';
    }
    if (selFormat) selFormat.disabled = false;
    if (selBg) selBg.disabled = false;
    resetChoreography();
  }
}

btnRecord?.addEventListener('click', () => exportPerfectMP4(false));

applyTheme(bgTheme);
applyPreset(selFormat?.value || '1080p');
resetChoreography();

const clock = new THREE.Clock();
let autoStarted = false;

function animate() {
  requestAnimationFrame(animate);
  if (isRenderingVideo) return;
  const dt = Math.min(clock.getDelta(), 0.05);
  if (autoShoot && !autoStarted) {
    autoStarted = true;
    setTimeout(() => exportPerfectMP4(true), 450);
  }
  stepFrame(dt);
}

animate();

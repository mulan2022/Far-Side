import * as THREE from 'three';

/**
 * Cinematic Little Nightmares Atmospheric Effects Toolkit:
 * 1. Soft Fresnel-faded Volumetric God-Ray Light Shafts (GLSL shader with animated wispy dust noise)
 * 2. Moody Dark-Teal Industrial PMREM Environment Map (so rusted steel & dark gloves never crush to flat black!)
 * 3. Drifting Low-Lying Floor Mist Billboards
 * 4. Cinematic Split-Tone Color Grading + Soft Vignette + Film Grain Post-Processing Shader
 */

const VOLUMETRIC_SHAFT_VERT = `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const VOLUMETRIC_SHAFT_FRAG = `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uTime;

  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    // Soft edge falloff so cylinder/cone silhouette NEVER looks like hard geometry!
    vec3 viewDir = normalize(vViewPos);
    float edgeFade = pow(abs(dot(normalize(vNormalView), viewDir)), 1.65);

    // Smooth vertical attenuation: strongest near lamp/grate top (vUv.y ~ 1), melting cleanly near floor (vUv.y ~ 0)
    float vertFade = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.78, vUv.y);

    // Slow drifting wispy dust turbulence inside the light shaft
    float wisp1 = noise(vec2(vUv.x * 5.0 + uTime * 0.06, vUv.y * 3.5 - uTime * 0.14));
    float wisp2 = noise(vec2(vUv.x * 9.0 - uTime * 0.04, vUv.y * 6.0 - uTime * 0.09));
    float wisp = 0.65 + 0.35 * (wisp1 * 0.6 + wisp2 * 0.4);

    float alpha = edgeFade * vertFade * wisp * uOpacity;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

export function createVolumetricLightShaft({
  topRadius = 0.25,
  bottomRadius = 1.65,
  height = 5.2,
  color = 0xffc882,
  opacity = 0.16,
}) {
  const geo = new THREE.CylinderGeometry(topRadius, bottomRadius, height, 28, 1, true);
  geo.translate(0, -height / 2, 0);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
    },
    vertexShader: VOLUMETRIC_SHAFT_VERT,
    fragmentShader: VOLUMETRIC_SHAFT_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 4;
  return { mesh, material: mat };
}

/**
 * Generates a realistic optical tactical flashlight lens gobo (cookie) texture:
 * - High-intensity concentrated inner LED hotspot core
 * - Subtle concentric collimator Fresnel optical ring
 * - Smooth feathered outer spill fading cleanly to zero at the margin
 */
export function createFlashlightGoboTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size * 0.5;
  const cy = size * 0.5;
  const rMax = size * 0.49;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  // 1. Velvety soft diffused illumination pool (NO blinding center hotspot glare!)
  const baseGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rMax);
  baseGrad.addColorStop(0.0, 'rgba(222, 234, 244, 0.86)');
  baseGrad.addColorStop(0.46, 'rgba(204, 220, 234, 0.74)');
  baseGrad.addColorStop(0.72, 'rgba(150, 178, 200, 0.46)');
  baseGrad.addColorStop(0.84, 'rgba(72, 102, 126, 0.14)');
  baseGrad.addColorStop(0.95, 'rgba(18, 28, 38, 0.03)');
  baseGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // 2. Whisper-subtle single optical circle showing the soft scan boundary without visual noise
  ctx.save();
  ctx.strokeStyle = 'rgba(176, 224, 246, 0.22)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, rMax * 0.77, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Soft Diffused Optical Scanner & Flashlight Rig:
 * - Soft-box diffused SpotLight with projected circular scan-zone boundary ring (`spot.map`) + gentle moving shadows
 * - Gentle peripheral spill SpotLight so dark rooms open up comfortably without glaring highlights
 * - Ultra-gentle surface bounce light + faint Fresnel dust beam clipped to hit distance
 */
export function createTacticalFlashlightRig(scene) {
  const goboTex = createFlashlightGoboTexture();

  // 1. Primary soft diffused scanner illumination beam with projected circular scan boundary & real shadows
  const coreSpot = new THREE.SpotLight(0xebf3fa, 44, 24.0, 0.42, 0.52, 1.42);
  coreSpot.map = goboTex;
  coreSpot.castShadow = true;
  coreSpot.shadow.mapSize.set(512, 512);
  coreSpot.shadow.bias = -0.0005;
  coreSpot.shadow.normalBias = 0.025;
  coreSpot.shadow.autoUpdate = false;
  coreSpot.shadow.camera.near = 0.38;
  coreSpot.shadow.camera.far = 24.0;
  coreSpot.visible = false;

  const coreTarget = new THREE.Object3D();
  coreSpot.target = coreTarget;

  // 2. Soft gentle peripheral spill cone (zero glare, cozy readable darkness around player)
  const spillSpot = new THREE.SpotLight(0xd8e8f6, 13, 14.0, 0.84, 0.96, 1.5);
  spillSpot.castShadow = false;
  spillSpot.visible = false;
  spillSpot.target = coreTarget;

  // 3. Very gentle reflected surface bounce light (zero blown-out glossy patch!)
  const bounceLight = new THREE.PointLight(0xd4e6f5, 0, 5.5, 1.65);
  bounceLight.castShadow = false;
  bounceLight.visible = false;

  // 4. Ultra-subtle Fresnel-faded dusty volumetric cone (clipped cleanly to hit distance!)
  // Built along +Z from z=0 (nozzle) to z=1 (scaled dynamically to hitDist)
  const coneGeo = new THREE.CylinderGeometry(0.032, 0.46, 1.0, 24, 1, true);
  coneGeo.translate(0, -0.5, 0);
  coneGeo.rotateX(-Math.PI / 2);

  const volMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xe6f4ff) },
      uOpacity: { value: 0.042 },
      uTime: { value: 0 },
    },
    vertexShader: VOLUMETRIC_SHAFT_VERT,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        // Strong Fresnel edge falloff: zero sharp triangle silhouette!
        vec3 V = normalize(vViewPos);
        float edge = pow(abs(dot(normalize(vNormalView), V)), 2.25);
        // Brightest near the dusty lens (vUv.y ~ 1), melting smoothly to 0 far out (vUv.y ~ 0)
        float axial = smoothstep(0.0, 0.65, vUv.y) * smoothstep(1.0, 0.9, vUv.y);
        float dust = 0.72 + 0.28 * noise(vec2(vUv.x * 6.0 + uTime * 0.08, vUv.y * 5.0 - uTime * 0.22));
        gl_FragColor = vec4(uColor, edge * axial * dust * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
  });

  const volCone = new THREE.Mesh(coneGeo, volMat);
  volCone.visible = false;
  volCone.renderOrder = 4;

  scene.add(coreSpot, spillSpot, coreTarget, bounceLight, volCone);

  const _dir = new THREE.Vector3();
  const _origin = new THREE.Vector3();
  const _bouncePos = new THREE.Vector3();
  const _normalColor = new THREE.Color(0xe6f4ff);
  const _scanColor = new THREE.Color(0x9ceaff);
  const _coreWhite = new THREE.Color(0xf6fbff);
  const _coreScan = new THREE.Color(0xdcf6ff);
  let wasOn = false;
  let warmUp = 0;
  let nextShadowAt = 0;

  return {
    coreSpot,
    spillSpot,
    bounceLight,
    volCone,
    update(active, nozzleWorldPos, aimWorldPoint, sweeping, dt, timeSec) {
      if (!active || !nozzleWorldPos || !aimWorldPoint) {
        wasOn = false;
        warmUp = 0;
        coreSpot.visible = false;
        spillSpot.visible = false;
        bounceLight.visible = false;
        volCone.visible = false;
        return;
      }

      if (!wasOn) {
        wasOn = true;
        warmUp = 0;
        nextShadowAt = timeSec;
      }
      if (timeSec >= nextShadowAt) {
        coreSpot.shadow.needsUpdate = true;
        nextShadowAt = timeSec + 1 / 30;
      }
      warmUp = Math.min(1, warmUp + dt * 11.0);
      // Crisp physical tactical LED turn-on surge (subtle ~90ms ramp)
      const powerMult = warmUp < 0.35 ? 0.55 + warmUp * 1.4 : 1.0;

      _dir.subVectors(aimWorldPoint, nozzleWorldPos);
      const hitDist = Math.max(0.45, _dir.length());
      _dir.divideScalar(hitDist);

      // Push real light emitter 0.16m in front of scanner lens so protagonist's fingers/body NEVER shadow the beam!
      _origin.copy(nozzleWorldPos).addScaledVector(_dir, 0.16);
      coreSpot.position.copy(_origin);
      spillSpot.position.copy(_origin);
      coreTarget.position.copy(aimWorldPoint);

      // Soft diffused scanner lighting; gentle cool-cyan hint when actively locking onto a scannable prop!
      coreSpot.color.lerp(sweeping ? _coreScan : _coreWhite, Math.min(1, dt * 8));
      coreSpot.intensity = 44 * powerMult;
      spillSpot.intensity = 13 * powerMult;

      // Gentle surface bounce light pulled 0.42m off the struck surface toward the player
      const bounceOffset = Math.min(0.44, hitDist * 0.35);
      _bouncePos.copy(aimWorldPoint).addScaledVector(_dir, -bounceOffset);
      bounceLight.position.copy(_bouncePos);
      const distAtten = THREE.MathUtils.clamp(1.0 - (hitDist - 1.5) / 14.0, 0.2, 1.0);
      bounceLight.intensity = 2.6 * distAtten * powerMult;
      bounceLight.color.lerp(sweeping ? _scanColor : _normalColor, Math.min(1, dt * 8));

      // Ultra-soft Fresnel dust beam clipped to actual hit distance so it NEVER pokes through solid walls!
      const beamLen = Math.min(4.8, Math.max(0.35, hitDist - 0.12));
      const beamRadiusScale = Math.max(0.55, beamLen / 4.8);
      volCone.position.copy(nozzleWorldPos);
      volCone.lookAt(aimWorldPoint);
      volCone.scale.set(beamRadiusScale, beamRadiusScale, beamLen);
      volMat.uniforms.uTime.value = timeSec;
      volMat.uniforms.uColor.value.lerp(sweeping ? _scanColor : _normalColor, Math.min(1, dt * 8));
      volMat.uniforms.uOpacity.value = THREE.MathUtils.lerp(
        volMat.uniforms.uOpacity.value,
        (sweeping ? 0.044 : 0.025) * powerMult,
        Math.min(1, dt * 10)
      );

      coreSpot.visible = true;
      spillSpot.visible = true;
      bounceLight.visible = true;
      volCone.visible = true;
    },
  };
}

/**
 * Generates a custom dark-teal + warm-amber industrial PMREM environment texture
 * so PBR metals, rusted walls, cryo-pods, and dark gloves have crisp readable rim sheen in shadow!
 */
export function createMoodyIndustrialEnv(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#080d12');

  // Crisp narrow cool-silver overhead strip reflections (produces sharp Alien / RE wet-steel glints!)
  const coolBarA = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 1.4),
    new THREE.MeshBasicMaterial({ color: 0xc2ddf0, side: THREE.DoubleSide })
  );
  coolBarA.position.set(0, 6.2, 0);
  coolBarA.rotation.x = Math.PI / 2;
  envScene.add(coolBarA);

  // Subtle icy lunar rim reflection card on the West axis
  const moonCard = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 6),
    new THREE.MeshBasicMaterial({ color: 0x5c88a8, side: THREE.DoubleSide })
  );
  moonCard.position.set(-7.5, 2.2, 0);
  moonCard.rotation.y = Math.PI / 2;
  envScene.add(moonCard);

  // Deep muted slate side fill so dark ribs stay legible without washing out shadows
  const rightCard = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 6),
    new THREE.MeshBasicMaterial({ color: 0x1a2834, side: THREE.DoubleSide })
  );
  rightCard.position.set(7.5, 2, 0);
  rightCard.rotation.y = -Math.PI / 2;
  envScene.add(rightCard);

  const floorCard = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 16),
    new THREE.MeshBasicMaterial({ color: 0x090e14, side: THREE.DoubleSide })
  );
  floorCard.position.set(0, -4, 0);
  floorCard.rotation.x = -Math.PI / 2;
  envScene.add(floorCard);

  const rt = pmrem.fromScene(envScene, 0.035);
  pmrem.dispose();
  return rt.texture;
}

/**
 * Soft drifting low-lying floor mist clouds (classic Little Nightmares damp air weight)
 */
export function createFloorMistSystem(width = 18, count = 24, depth = 10.5) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 124);
  grad.addColorStop(0, 'rgba(130, 175, 200, 0.24)');
  grad.addColorStop(0.5, 'rgba(92, 138, 164, 0.11)');
  grad.addColorStop(1, 'rgba(40, 70, 90, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  const group = new THREE.Group();
  const puffs = [];

  for (let i = 0; i < count; i++) {
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity: 0.18 + (i % 4) * 0.035,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    const scaleX = 3.2 + (i % 5) * 0.9;
    const scaleY = 1.15 + (i % 3) * 0.35;
    sp.scale.set(scaleX, scaleY, 1);
    const baseX = -width * 0.5 + (i / count) * width;
    const z = -depth * 0.5 + (((i * 7) % 11) / 10) * depth;
    sp.position.set(baseX, 0.38 + (i % 3) * 0.18, z);
    group.add(sp);
    puffs.push({ sprite: sp, speed: 0.09 + (i % 4) * 0.035, halfW: width * 0.55 });
  }

  return {
    group,
    update(dt) {
      for (const p of puffs) {
        p.sprite.position.x += p.speed * dt;
        if (p.sprite.position.x > p.halfW) p.sprite.position.x = -p.halfW;
      }
    },
  };
}

/**
 * Little Nightmares Split-Tone Cinema Color Grading + Soft Vignette + Fine Film Grain Shader
 * - Lifts crushed blacks slightly into atmospheric cold teal-slate so dark areas stay readable!
 * - Pushes highlights gently toward warm ochre/amber for classic Tarsier Studios contrast!
 */
export const LittleNightmaresGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTexel: { value: new THREE.Vector2() },
    uSharpen: { value: 0 },
    uTime: { value: 0 },
    uVignette: { value: 0.56 },
    uGrain: { value: 0.024 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 uTexel;
    uniform float uSharpen;
    uniform float uTime;
    uniform float uVignette;
    uniform float uGrain;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;
      if (uSharpen > 0.0) {
        vec2 dx = vec2(uTexel.x, 0.0);
        vec2 dy = vec2(0.0, uTexel.y);
        vec3 adjacent = texture2D(tDiffuse, vUv - dx).rgb + texture2D(tDiffuse, vUv + dx).rgb
          + texture2D(tDiffuse, vUv - dy).rgb + texture2D(tDiffuse, vUv + dy).rgb;
        // Keep thin bright lamps and blue scanner edges from producing halos.
        vec3 detail = clamp(col - adjacent * 0.25, vec3(-0.055), vec3(0.055));
        col = max(vec3(0.0), col + detail * uSharpen);
      }

      // Deep velvety obsidian-slate shadows (zero milky grey wash!) + crisp cold lunar silver highlights
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 shadowTint = vec3(0.008, 0.013, 0.020);
      vec3 highlightTint = vec3(1.01, 1.03, 1.06);

      col = mix(col + shadowTint * (1.0 - smoothstep(0.0, 0.32, luma)), col * highlightTint, smoothstep(0.35, 0.92, luma));

      // Crisp moody film S-curve contrast preserving rich blacks & sharp wet steel highlights
      float gray = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(gray), col, 0.92);
      col = mix(col, smoothstep(0.0, 1.0, col), 0.24);

      // Oppressive cinema vignette framing the dark space-station edges
      vec2 centered = vUv - 0.5;
      float dist = dot(centered, centered);
      float vig = clamp(1.0 - dist * uVignette * 1.55, 0.42, 1.0);
      col *= vig;

      // Subtle animated 35mm film grain
      float g = (rand(vUv + fract(uTime * 0.37)) - 0.5) * uGrain;
      col += vec3(g);

      gl_FragColor = vec4(col, texel.a);
    }
  `,
};

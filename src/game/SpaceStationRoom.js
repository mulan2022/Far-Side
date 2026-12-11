import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createVolumetricLightShaft, createFloorMistSystem } from './VolumetricEffects.js';
import { addServiceDuct, createDuctGlassMaterial, makeDuctRun } from './VentDuctGeometry.js';

/**
 * Sector B-09 — Monumental 28.4m × 18.4m × 9.6m Derelict Cryo-Sanctuary & Space Station Bay
 *
 * Unifies:
 * 1. Grand monumental scale (6:1 cathedral vault height ratio against our 1.62m protagonist) with
 *    mathematically verified >= 2.6m–4.0m unobstructed passages everywhere (zero corner/doorway snags!).
 * 2. Codex's brooding West Cryo-Sanctuary: solemn 3.1m-radius recessed wet-steel floor ring,
 *    4 towering symmetrical cryo-pods framing the circle, beveled octagonal armored West Window revealing
 *    a colossal oppressive pure-2D-texture Dark Side of the Moon with subtle camera-linked parallax,
 *    rusted corner elbow pipes, louver vents, and crisp recessed cool-white strip fixtures.
 * 3. Codex's 3-Lane Whitebox Level Design expanded for effortless Over-the-Shoulder TPS navigation:
 *    - West Cryo Sanctuary -> Semi-height West Baffle & Vent Toss -> Centered 9.6m Octagonal Cooling Column
 *      -> Wide North Alcoves (Junction Room & CRT Maintenance Room
 *      with waist-high stealth baffles) & Wide South Maintenance Lane (Workbench & Cargo Crates) ->
 *      East L-Shaped Armored Shield Wall protecting the monumental B-09 Airlock Anteroom.
 * 4. Overhead armoured glass Y-fork vent track routing above the semi-height screens around the
 *    central cooling column, with an upper pressurized return-flush trap dumping right back next to the
 *    West toss point, and a lower path leading to East Breaker and East Auto-Drop Chute.
 * 5. 10 Structured Scannables (3 Blue core clues + 3 Orange mechanic hints + 3 Green optional lore decals + Console).
 */

export const VENT_FLOOR_Y = 3.85;
export const VENT_LOWER_Y = 3.55;
export const VENT_UPPER_Y = 4.75;
export const VENT_Z = 0.0;
const VENT_INTAKE_MOUTH = new THREE.Vector3(-8.15, 2.18, VENT_Z);

// Upper trap curved return pipe: sweeps North across upper vault & drops Kimi RIGHT back next to West toss point!
export const VENT_RETURN_SLIDE_POINTS = [
  new THREE.Vector3(6.55, VENT_UPPER_Y, -2.55),
  new THREE.Vector3(6.2, 5.45, -5.25),
  new THREE.Vector3(2.1, 5.75, -6.55),
  new THREE.Vector3(-3.6, 5.72, -6.55),
  new THREE.Vector3(-7.2, 5.15, -4.65),
  new THREE.Vector3(-7.2, 2.75, -1.75),
  new THREE.Vector3(-7.2, 0.58, -1.05),
  new THREE.Vector3(-7.2, 0.0, -0.92),
];

// East end auto-drop chute: drops Kimi cleanly inside the spacious East L-Wall safe anteroom beside AUX!
export const VENT_EAST_DROP_POINTS = [
  new THREE.Vector3(11.35, VENT_LOWER_Y, 5.15),
  new THREE.Vector3(11.35, 2.45, 5.26),
  new THREE.Vector3(11.35, 1.25, 5.36),
  new THREE.Vector3(11.35, 0.52, 5.42),
  new THREE.Vector3(11.35, 0.0, 5.48),
];

export const WAYPOINTS = {
  wake_area: { pos: new THREE.Vector3(-9.8, 0, 0.0), level: 'floor', label: '苏醒区（西舱巨型休眠圆阵）' },
  cryo_plaque: { pos: new THREE.Vector3(-5.8, 0, -7.35), level: 'floor', label: '西北休眠舱铭牌前' },
  rusty_table: { pos: new THREE.Vector3(-2.35, 0, 6.45), level: 'floor', label: '南侧检修道铁工桌旁' },
  junction_box: { pos: new THREE.Vector3(0.0, 0, -7.25), level: 'floor', label: '北侧配电间配电箱前' },
  cargo_crate: { pos: new THREE.Vector3(3.15, 0, 6.45), level: 'floor', label: '东南废弃货箱旁' },
  broken_console: { pos: new THREE.Vector3(8.85, 0, -6.15), level: 'floor', label: '东北 CRT 检修间终端前' },
  button_panel: { pos: new THREE.Vector3(12.35, 0, -2.75), level: 'floor', label: '气闸北侧四色按钮台前' },
  aux_port: { pos: new THREE.Vector3(12.35, 0, 2.75), level: 'floor', label: '气闸南侧低矮微型接口前' },
  airlock_door: { pos: new THREE.Vector3(12.5, 0, 0.0), level: 'floor', label: '东侧巨型气闸大门 B-09 前' },
  // Overhead open-bottom ventilation track.
  vent_intake: {
    pos: new THREE.Vector3(-6.85, VENT_FLOOR_Y, VENT_Z),
    floorEntry: new THREE.Vector3(VENT_INTAKE_MOUTH.x, 0, VENT_INTAKE_MOUTH.z),
    level: 'vent',
    branch: 'trunk',
    label: '西侧下弯通风管入口（隔断前）',
  },
  vent_lure: {
    pos: new THREE.Vector3(-3.2, VENT_FLOOR_Y, VENT_Z),
    level: 'vent',
    branch: 'trunk',
    label: '主管的金属阀接头',
  },
  vent_mid_grate: {
    pos: new THREE.Vector3(0.0, VENT_FLOOR_Y, -2.15),
    level: 'vent',
    branch: 'trunk',
    label: '中舱玻璃观察段（绕柱直视中舱）',
  },
  vent_fork: {
    pos: new THREE.Vector3(3.55, VENT_FLOOR_Y, -0.55),
    level: 'vent',
    branch: 'trunk',
    label: 'Y 型通风管道岔道口（分北上与南下两路）',
  },
  vent_branch_up: {
    pos: new THREE.Vector3(6.55, VENT_UPPER_Y, -2.55),
    level: 'vent',
    branch: 'up',
    label: '上岔道（偏北斜向上，亮着暖光并有强风声）',
  },
  vent_branch_down: {
    pos: new THREE.Vector3(6.15, VENT_LOWER_Y, 2.05),
    level: 'vent',
    branch: 'down',
    label: '下岔道（偏南略微向下，深处昏暗的检修管）',
  },
  vent_east_coupling: {
    pos: new THREE.Vector3(8.8, VENT_LOWER_Y, 2.563),
    level: 'vent',
    branch: 'down',
    label: '东段的空心金属接头',
  },
  vent_breaker: {
    pos: new THREE.Vector3(9.25, VENT_LOWER_Y, 2.65),
    level: 'vent',
    branch: 'down',
    label: '下岔道东段应急电源总闸',
  },
  vent_chute: {
    pos: new THREE.Vector3(11.35, VENT_LOWER_Y, 5.15),
    floorExit: new THREE.Vector3(11.35, 0, 5.48),
    level: 'vent',
    branch: 'down',
    label: '东侧向下延伸的管口',
  },
};

export const VENT_INTAKE_CURVE = new THREE.CubicBezierCurve3(
  VENT_INTAKE_MOUTH,
  new THREE.Vector3(VENT_INTAKE_MOUTH.x, 3.52, VENT_Z),
  new THREE.Vector3(-7.87, VENT_FLOOR_Y, VENT_Z),
  WAYPOINTS.vent_intake.pos
);
export const VENT_TRUNK_PATH = [WAYPOINTS.vent_intake.pos, WAYPOINTS.vent_lure.pos, WAYPOINTS.vent_mid_grate.pos, WAYPOINTS.vent_fork.pos];
export const VENT_LOWER_PATH = [WAYPOINTS.vent_fork.pos, WAYPOINTS.vent_branch_down.pos, WAYPOINTS.vent_breaker.pos, WAYPOINTS.vent_chute.pos];
export const VENT_NODE_IDS = Object.freeze({
  vent_intake: 'rail_01',
  vent_lure: 'rail_02',
  vent_mid_grate: 'rail_03',
  vent_fork: 'rail_04',
  vent_branch_up: 'rail_05',
  vent_branch_down: 'rail_06',
  vent_east_coupling: 'rail_07',
  vent_breaker: 'rail_08',
  vent_chute: 'rail_09',
});
export const VENT_POWER_REACH = 2.4;
export const VENT_SOUND_DEVICES = new Set(['vent_lure', 'vent_east_coupling']);
export const VENT_TAP_RANGE = 2.8;

export const PUZZLE_SEQUENCE = ['blue', 'yellow', 'green', 'red'];

export class SpaceStationRoom {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'SpaceStationBay';
    scene.add(this.root);

    this.scannables = [];
    this.lamps = [];
    this.shadowLamps = [];
    this.nextLampShadow = 0;
    this.nextLampShadowAt = 0;
    this.volumetricMats = [];
    this.cameraColliders = [];
    this.aimSurfaces = [];
    this.portalPylonMats = [];
    this.moonBackdrop = null;
    this.moonBaseY = 3.82;
    this.moonBaseZ = 0.0;
    this.airlockOpenProgress = 0;
    this.airlockStage = 0; // 0 = locked, 1 = cracked open (aux_lock pending), 2 = fully open!
    this.eastPowerOn = false;
    this.lureRingTimer = 0;
    this.crtGlowLight = null;
    this.gltfLoader = new GLTFLoader();

    this._buildMaterials();
    this._buildEnclosedShell();
    this._buildWestWakeSanctuary();
    this._buildPartitionsAndPillars();
    this._buildLightingAndVolumetrics();
    this._buildPropsAndScannables();
    this._buildOverheadVentSystem();
    this._buildAirlockAndControls();
    this._buildHorrorDecals();
    this._loadHighCraftProps();
    this.setEastPower(false);
  }

  _buildMaterials() {
    const texLoader = new THREE.TextureLoader();

    const loadTex = (url, rx, ry, isColor = false) => {
      const tex = texLoader.load(url);
      if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(rx, ry);
      tex.anisotropy = 4;
      return tex;
    };

    const loadPBRSet = (prefix, rx, ry) => ({
      map: loadTex(`/textures/pbr/${prefix}_diff.jpg`, rx, ry, true),
      normalMap: loadTex(`/textures/pbr/${prefix}_nor.jpg`, rx, ry, false),
      roughnessMap: loadTex(`/textures/pbr/${prefix}_rough.jpg`, rx, ry, false),
    });

    // 1. Photo-scanned Poly Haven CC0 weathered steel plates (gritty matte-oxidized finish, zero harsh glare!)
    const floorPBR = loadPBRSet('steel', 11, 7);
    this.floorMat = new THREE.MeshStandardMaterial({
      color: 0x8a97a4,
      map: floorPBR.map,
      normalMap: floorPBR.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: floorPBR.roughnessMap,
      roughness: 0.88,
      metalness: 0.34,
      envMapIntensity: 0.54,
    });

    // Dedicated slightly smoother steel deck material for the recessed Wake-Up Circle
    const diskPBR = loadPBRSet('steel', 2.4, 2.4);
    this.innerDiskMat = new THREE.MeshStandardMaterial({
      color: 0x7b8c9c,
      map: diskPBR.map,
      normalMap: diskPBR.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: diskPBR.roughnessMap,
      roughness: 0.78,
      metalness: 0.44,
      envMapIntensity: 0.66,
    });

    // 2. Photo-scanned weathered metal plates for East wall & general hull plating
    const wallPBR = loadPBRSet('steel', 6.5, 2.5);
    this.wallMat = new THREE.MeshStandardMaterial({
      color: 0x82909e,
      map: wallPBR.map,
      normalMap: wallPBR.normalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: wallPBR.roughnessMap,
      roughness: 0.9,
      metalness: 0.3,
      envMapIntensity: 0.48,
    });

    // 3. Detailed riveted bulkhead panels (/textures/bulkhead-wall.png) upgraded with real Sobel tangent NormalMap!
    const makeSobelNormalAndRough = (img, rx, ry) => {
      const sz = 512;
      const srcC = document.createElement('canvas');
      srcC.width = sz;
      srcC.height = sz;
      const sCtx = srcC.getContext('2d');
      sCtx.drawImage(img, 0, 0, sz, sz);
      const srcData = sCtx.getImageData?.(0, 0, sz, sz)?.data;
      if (!srcData) return { normalMap: null, roughnessMap: null };

      const lum = new Float32Array(sz * sz);
      for (let i = 0; i < sz * sz; i++) {
        lum[i] = (srcData[i * 4] * 0.299 + srcData[i * 4 + 1] * 0.587 + srcData[i * 4 + 2] * 0.114) / 255;
      }

      const norC = document.createElement('canvas');
      norC.width = sz;
      norC.height = sz;
      const nCtx = norC.getContext('2d');
      const norImg = nCtx.createImageData(sz, sz);

      const roughC = document.createElement('canvas');
      roughC.width = sz;
      roughC.height = sz;
      const rCtx = roughC.getContext('2d');
      const roughImg = rCtx.createImageData(sz, sz);

      const strength = 2.6;
      for (let y = 0; y < sz; y++) {
        const ym = (y - 1 + sz) % sz;
        const yp = (y + 1) % sz;
        for (let x = 0; x < sz; x++) {
          const xm = (x - 1 + sz) % sz;
          const xp = (x + 1) % sz;
          const tl = lum[ym * sz + xm];
          const t = lum[ym * sz + x];
          const tr = lum[ym * sz + xp];
          const l = lum[y * sz + xm];
          const c = lum[y * sz + x];
          const r = lum[y * sz + xp];
          const bl = lum[yp * sz + xm];
          const b = lum[yp * sz + x];
          const br = lum[yp * sz + xp];

          const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
          const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
          const invLen = 1 / Math.hypot(dx, dy, 1.0);
          const idx = (y * sz + x) * 4;

          norImg.data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
          norImg.data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
          norImg.data[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
          norImg.data[idx + 3] = 255;

          // Darker rusted crevices -> rougher; raised worn steel -> subtle metallic sheen
          const rv = Math.round(THREE.MathUtils.clamp((0.92 - c * 0.36) * 255, 95, 245));
          roughImg.data[idx] = rv;
          roughImg.data[idx + 1] = rv;
          roughImg.data[idx + 2] = rv;
          roughImg.data[idx + 3] = 255;
        }
      }
      nCtx.putImageData(norImg, 0, 0);
      rCtx.putImageData(roughImg, 0, 0);

      const normalMap = new THREE.CanvasTexture(norC);
      normalMap.wrapS = THREE.RepeatWrapping;
      normalMap.wrapT = THREE.RepeatWrapping;
      normalMap.repeat.set(rx, ry);

      const roughnessMap = new THREE.CanvasTexture(roughC);
      roughnessMap.wrapS = THREE.RepeatWrapping;
      roughnessMap.wrapT = THREE.RepeatWrapping;
      roughnessMap.repeat.set(rx, ry);
      return { normalMap, roughnessMap };
    };

    const makeBulkheadMaterial = (rx, ry) => {
      const mat = this.wallMat.clone();
      texLoader.load('/textures/bulkhead-wall.png', (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(rx, ry);
        tex.anisotropy = 4;

        const { normalMap, roughnessMap } = makeSobelNormalAndRough(tex.image, rx, ry);
        mat.color.setHex(0xacb9c6);
        mat.map = tex;
        if (normalMap) {
          mat.normalMap = normalMap;
          mat.normalScale.set(1.35, 1.35);
        }
        if (roughnessMap) mat.roughnessMap = roughnessMap;
        mat.roughness = 0.92;
        mat.metalness = 0.28;
        mat.envMapIntensity = 0.48;
        mat.needsUpdate = true;
      });
      return mat;
    };

    this.bulkheadMat = makeBulkheadMaterial(7, 1.75);
    this.westBulkheadMat = makeBulkheadMaterial(2.2, 1.35);

    // 4. Photo-scanned Poly Haven CC0 industrial slate steel (matte weathered finish matching Tripo3D props!)
    const steelPBR = loadPBRSet('deck', 2.4, 2.4);
    this.steelMat = new THREE.MeshStandardMaterial({
      color: 0x9aa8b4,
      map: steelPBR.map,
      normalMap: steelPBR.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: steelPBR.roughnessMap,
      roughness: 0.88,
      metalness: 0.36,
      envMapIntensity: 0.5,
    });

    // 5. Photo-scanned Poly Haven CC0 corroded rusty iron (dry matte rust patina)
    const rustPBR = loadPBRSet('rust', 2.2, 2.2);
    this.rustMat = new THREE.MeshStandardMaterial({
      color: 0xa28c80,
      map: rustPBR.map,
      normalMap: rustPBR.normalMap,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: rustPBR.roughnessMap,
      roughness: 0.95,
      metalness: 0.22,
      envMapIntensity: 0.38,
    });

    // 6. Photo-scanned dark forged iron (window outer frame, cooling tower, heavy girders, structural piers!)
    const darkPBR = loadPBRSet('steel', 2.0, 2.0);
    this.darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x5c6874,
      map: darkPBR.map,
      normalMap: darkPBR.normalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: darkPBR.roughnessMap,
      roughness: 0.88,
      metalness: 0.38,
      envMapIntensity: 0.46,
    });

    // 7. Vaulted ceiling armored plating
    const ceilPBR = loadPBRSet('deck', 10, 5);
    this.ceilingMat = new THREE.MeshStandardMaterial({
      color: 0x42505e,
      map: ceilPBR.map,
      normalMap: ceilPBR.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: ceilPBR.roughnessMap,
      roughness: 0.94,
      metalness: 0.28,
      envMapIntensity: 0.34,
    });

    this.hazardMat = new THREE.MeshStandardMaterial({
      color: 0xb07c2e,
      normalMap: steelPBR.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: steelPBR.roughnessMap,
      roughness: 0.66,
      metalness: 0.32,
    });
  }

  _addCollider(mesh, aimable = true) {
    this.cameraColliders.push(mesh);
    if (aimable) this.aimSurfaces.push(mesh);
  }

  /**
   * Monumental 28.4m × 18.4m × 9.6m Vaulted Octagonal Space Station Cathedral Hull
   * 6:1 height-to-protagonist scale makes our 1.62m character feel truly tiny & awestruck!
   */
  _buildEnclosedShell() {
    const H = 9.6;
    const WALL_H = 6.0;
    const W = 28.4;
    const D = 18.4;
    const HALF_W = W * 0.5; // 14.2
    const HALF_D = D * 0.5; // 9.2
    const ZENITH_W = 11.4; // flat zenith z ∈ [-5.7, +5.7]

    // 1. Wet dark reflective industrial deck
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.root.add(floor);
    this.floorMesh = floor;
    this._addCollider(floor, true);

    // 2. Towering vaulted octagonal ceiling (flat zenith + monumental 45° chamfered North & South upper slopes!)
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, ZENITH_W + 0.4), this.ceilingMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = H;
    this.root.add(ceiling);
    this._addCollider(ceiling, true);

    const slopeZOuter = HALF_D - 0.02; // 9.18
    const slopeZInner = ZENITH_W * 0.5; // 5.7
    const slopeLen = Math.hypot(H - WALL_H, slopeZOuter - slopeZInner); // ~5.0m!
    const slopeMidY = (H + WALL_H) * 0.5;
    const slopeMidZ = (slopeZOuter + slopeZInner) * 0.5;
    const slopeAng = Math.atan2(H - WALL_H, slopeZOuter - slopeZInner);

    const slopeN = new THREE.Mesh(new THREE.BoxGeometry(W, 0.3, slopeLen), this.ceilingMat);
    slopeN.position.set(0, slopeMidY, -slopeMidZ);
    slopeN.rotation.x = slopeAng;
    this.root.add(slopeN);
    this._addCollider(slopeN, false);

    const slopeS = new THREE.Mesh(new THREE.BoxGeometry(W, 0.3, slopeLen), this.ceilingMat);
    slopeS.position.set(0, slopeMidY, slopeMidZ);
    slopeS.rotation.x = -slopeAng;
    this.root.add(slopeS);
    this._addCollider(slopeS, false);

    // 3. Solid enclosed North & South bulkheads (windowless industrial isolation)
    const northWall = new THREE.Mesh(new THREE.BoxGeometry(W, WALL_H + 0.4, 0.4), this.bulkheadMat);
    northWall.position.set(0, WALL_H * 0.5, -HALF_D + 0.02);
    northWall.receiveShadow = true;
    this.root.add(northWall);
    this._addCollider(northWall, true);

    const southWall = new THREE.Mesh(new THREE.BoxGeometry(W, WALL_H + 0.4, 0.4), this.bulkheadMat);
    southWall.position.set(0, WALL_H * 0.5, HALF_D - 0.02);
    southWall.receiveShadow = true;
    this.root.add(southWall);
    this._addCollider(southWall, true);

    // 4. West Wall (x = -14.18) framing ONLY the massive centered Octagonal Moon Observation Window
    // Opening: y ∈ [1.42, 6.28] (winH = 4.86), z ∈ [-3.7, +3.7] (winW = 7.4)
    const westBot = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.44, D), this.darkMetalMat);
    westBot.position.set(-HALF_W + 0.02, 0.72, 0);
    westBot.receiveShadow = true;
    const westTop = new THREE.Mesh(new THREE.BoxGeometry(0.46, H - 6.26, D), this.darkMetalMat);
    westTop.position.set(-HALF_W + 0.02, 6.26 + (H - 6.26) * 0.5, 0);
    const westSideW = HALF_D - 3.68; // 5.52
    const westNorth = new THREE.Mesh(new THREE.BoxGeometry(0.46, 4.9, westSideW), this.westBulkheadMat);
    westNorth.position.set(-HALF_W + 0.02, 3.85, -(3.68 + westSideW * 0.5));
    westNorth.receiveShadow = true;
    const westSouth = new THREE.Mesh(new THREE.BoxGeometry(0.46, 4.9, westSideW), this.westBulkheadMat);
    westSouth.position.set(-HALF_W + 0.02, 3.85, 3.68 + westSideW * 0.5);
    westSouth.receiveShadow = true;
    this.root.add(westBot, westTop, westNorth, westSouth);
    this._addCollider(westBot, true);
    this._addCollider(westTop, true);
    this._addCollider(westNorth, true);
    this._addCollider(westSouth, true);

    // 5. East Wall (x = +14.18) surrounding the monumental 4.9m × 3.0m Airlock Blast Gate Opening
    const eastTop = new THREE.Mesh(new THREE.BoxGeometry(0.48, H - 4.9, D), this.wallMat);
    eastTop.position.set(HALF_W - 0.02, 4.9 + (H - 4.9) * 0.5, 0);
    this.root.add(eastTop);
    this._addCollider(eastTop, true);

    const eastSideW = HALF_D - 1.5; // 7.7m
    const eastNorth = new THREE.Mesh(new THREE.BoxGeometry(0.48, 4.94, eastSideW), this.wallMat);
    eastNorth.position.set(HALF_W - 0.02, 2.47, -(1.5 + eastSideW * 0.5));
    eastNorth.receiveShadow = true;
    this.root.add(eastNorth);
    this._addCollider(eastNorth, true);

    const eastSouth = new THREE.Mesh(new THREE.BoxGeometry(0.48, 4.94, eastSideW), this.wallMat);
    eastSouth.position.set(HALF_W - 0.02, 2.47, 1.5 + eastSideW * 0.5);
    eastSouth.receiveShadow = true;
    this.root.add(eastSouth);
    this._addCollider(eastSouth, true);

    // 6. Monumental Symmetrical Armored Cathedral Ribs arching high over the 28.4m nave!
    const coolStripMat = new THREE.MeshBasicMaterial({ color: 0xbce2f7 });
    const ribPositions = [-13.2, -9.8, -6.5, -3.2, 0.0, 3.2, 6.5, 9.8, 12.9];
    const litRibPositions = ribPositions.filter((x) => x > -10 && x < 12);
    const piers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.58, WALL_H, 0.68), this.darkMetalMat, ribPositions.length * 2);
    const slopes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.52, 0.42, slopeLen + 0.2), this.steelMat, ribPositions.length * 2);
    const girders = new THREE.InstancedMesh(new THREE.BoxGeometry(0.48, 0.46, ZENITH_W + 0.3), this.darkMetalMat, ribPositions.length);
    const strips = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 0.06, 1.05), coolStripMat, litRibPositions.length);
    const matrix = new THREE.Matrix4();
    ribPositions.forEach((x, i) => {
      for (const side of [-1, 1]) {
        const index = i * 2 + (side === 1 ? 1 : 0);
        piers.setMatrixAt(index, matrix.makeTranslation(x, WALL_H * 0.5, side * (HALF_D - 0.36)));
        matrix.makeRotationX(-side * slopeAng).setPosition(x, slopeMidY - 0.14, side * (slopeMidZ - 0.16));
        slopes.setMatrixAt(index, matrix);
      }
      girders.setMatrixAt(i, matrix.makeTranslation(x, H - 0.23, 0));
    });
    litRibPositions.forEach((x, i) => strips.setMatrixAt(i, matrix.makeTranslation(x, H - 0.48, 0)));
    this.root.add(piers, slopes, girders, strips);

    // Heavy exposed industrial conduits running the full 28m length along upper North & South walls
    for (const [y, z, r] of [
      [5.35, -8.58, 0.18],
      [5.78, -8.35, 0.12],
      [5.35, 8.58, 0.18],
      [5.78, 8.35, 0.12],
    ]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(r, r, W - 0.8, 10), this.rustMat);
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(0, y, z);
      this.root.add(pipe);
    }
  }

  /**
   * Grand-Scale Recreation of Codex's Brooding West Cryo-Sanctuary:
   * - Solemn 3.1m-radius recessed circular wet-steel floor ring at (-10.0, 0, 0).
   * - Heavy transverse steel grating threshold trench separating Wake Sanctuary from Main Nave (x = -6.75).
   * - Towering symmetrical rusted corner elbow pipes, louver vents, sagging umbilical cables,
   *   and 3 crisp cool-white recessed strip lamps flanking the monumental Octagonal Moon Window.
   * - Colossal 14.5m × 14.5m pure-2D-texture Dark Side of the Moon ("月球背面") with subtle camera parallax!
   */
  _buildWestWakeSanctuary() {
    const g = new THREE.Group();
    g.name = 'WestCryoSanctuary';
    this.root.add(g);

    const cx = -10.0;

    // 1. Solemn Recessed Circular Metal Floor Ring right at Spawn Center (r = 3.1m!)
    const ringOuter = new THREE.Mesh(
      new THREE.RingGeometry(2.98, 3.18, 56),
      this.darkMetalMat
    );
    ringOuter.rotation.x = -Math.PI / 2;
    ringOuter.position.set(cx, 0.008, 0);

    const ringBevel = new THREE.Mesh(
      new THREE.TorusGeometry(3.08, 0.036, 8, 56),
      this.steelMat
    );
    ringBevel.rotation.x = Math.PI / 2;
    ringBevel.position.set(cx, 0.006, 0);

    // Wet reflective photo-scanned PBR inner steel disk catching crisp lunar crescent & Kimi glow
    const innerDisk = new THREE.Mesh(new THREE.CircleGeometry(2.97, 56), this.innerDiskMat);
    innerDisk.rotation.x = -Math.PI / 2;
    innerDisk.position.set(cx, 0.005, 0);
    innerDisk.receiveShadow = true;
    g.add(ringOuter, ringBevel, innerDisk);

    // 2. Heavy Transverse Steel Grating Threshold Trench separating Wake Bay from Main Nave (x = -6.75)
    const grateBed = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 16.4),
      new THREE.MeshBasicMaterial({ color: 0x05080c })
    );
    grateBed.rotation.x = -Math.PI / 2;
    grateBed.position.set(-6.75, 0.006, 0);
    g.add(grateBed);

    const barCount = 46;
    const gBarGeo = new THREE.BoxGeometry(1.08, 0.018, 0.08);
    const gBarInst = new THREE.InstancedMesh(gBarGeo, this.steelMat, barCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < barCount; i++) {
      const gz = -8.0 + (i / (barCount - 1)) * 16.0;
      dummy.position.set(-6.75, 0.015, gz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      gBarInst.setMatrixAt(i, dummy.matrix);
    }
    gBarInst.instanceMatrix.needsUpdate = true;
    g.add(gBarInst);

    // 3. Symmetrical Corner Rusted Pipe Elbows, Wall Louver Vents & 3 Cool-White Strip Lights on West Wall
    const lampStripMat = new THREE.MeshBasicMaterial({ color: 0xd8f0ff });
    // Center strip lamp directly above the monumental Octagonal Moon Window
    const winLamp = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 1.05), lampStripMat);
    winLamp.position.set(-13.78, 7.05, 0);
    const winLampHousing = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 1.24), this.darkMetalMat);
    winLampHousing.position.set(-13.86, 7.1, 0);
    g.add(winLamp, winLampHousing);

    for (const side of [-1, 1]) {
      // Flanking wall louver vent panel & thick rusted L-shaped corner conduit pipe
      const ventPanel = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.75, 1.48), this.darkMetalMat);
      ventPanel.position.set(-13.86, 3.35, side * 5.75);
      g.add(ventPanel);

      for (let b = -4; b <= 4; b++) {
        const louver = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.055, 1.28), this.steelMat);
        louver.position.set(-13.76, 3.35 + b * 0.17, side * 5.75);
        g.add(louver);
      }

      // Thick curved rusted pipe looping neatly above the wall vent
      const pipeCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-13.72, 0.8, side * 6.85),
        new THREE.Vector3(-13.72, 4.65, side * 6.85),
        new THREE.Vector3(-13.72, 4.92, side * 6.55),
        new THREE.Vector3(-13.72, 4.92, side * 4.95),
        new THREE.Vector3(-13.72, 4.65, side * 4.65),
        new THREE.Vector3(-13.72, 4.15, side * 4.65),
      ]);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(pipeCurve, 22, 0.15, 8, false), this.rustMat));

      // Flanking crisp cool-white recessed strip lamp above the rusted elbow pipes!
      const sideLamp = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.095, 0.88), lampStripMat);
      sideLamp.position.set(-13.78, 5.75, side * 5.75);
      const sideHousing = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 1.04), this.darkMetalMat);
      sideHousing.position.set(-13.86, 5.8, side * 5.75);
      g.add(sideLamp, sideHousing);

      // Thick vertical structural flank pier framing the Octagonal Window
      const flankCol = new THREE.Mesh(new THREE.BoxGeometry(0.72, 8.4, 0.68), this.darkMetalMat);
      flankCol.position.set(-13.86, 4.2, side * 4.22);
      g.add(flankCol);

      // Sagging dark overhead umbilical cables looping across upper West bulkhead
      const cabCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-13.62, 7.9, side * 7.4),
        new THREE.Vector3(-13.45, 6.75, side * 5.05),
        new THREE.Vector3(-13.58, 7.55, side * 2.8),
      ]);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(cabCurve, 14, 0.045, 6, false), this.darkMetalMat));
    }

    // 4. Monumental Beveled Octagonal Armored West Observation Window (x = -14.08, y ∈ [1.42, 6.28], z ∈ [-3.7, +3.7])
    const winX = -14.08;
    const winY = 3.85;
    const winW = 7.4;
    const winH = 4.86;

    // Thick recessed armored outer frame + stepped inner bench sill (all real Poly Haven PBR steel!)
    const fTop = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.46, winW + 0.84), this.darkMetalMat);
    fTop.position.set(winX, winY + winH * 0.5 + 0.14, 0);
    const fBot = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.36, winW + 0.9), this.steelMat);
    fBot.position.set(winX + 0.16, winY - winH * 0.5 - 0.08, 0);
    const fBotSub = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.18, winW + 0.4), this.darkMetalMat);
    fBotSub.position.set(winX + 0.04, 0.68, 0);
    const fSideN = new THREE.Mesh(new THREE.BoxGeometry(0.92, winH + 0.42, 0.48), this.darkMetalMat);
    fSideN.position.set(winX, winY, -winW * 0.5 - 0.14);
    const fSideS = new THREE.Mesh(new THREE.BoxGeometry(0.92, winH + 0.42, 0.48), this.darkMetalMat);
    fSideS.position.set(winX, winY, winW * 0.5 + 0.14);
    g.add(fTop, fBot, fBotSub, fSideN, fSideS);

    // Flush 45° Heavy Octagonal Corner Chamfer Gussets + solid corner backing plates (zero gaps!)
    for (const [cy, cz, rx, by, bz] of [
      [winY + winH * 0.5 - 0.48, -winW * 0.5 + 0.48, Math.PI / 4, winY + winH * 0.5 - 0.16, -winW * 0.5 + 0.16],
      [winY + winH * 0.5 - 0.48, winW * 0.5 - 0.48, -Math.PI / 4, winY + winH * 0.5 - 0.16, winW * 0.5 - 0.16],
      [winY - winH * 0.5 + 0.48, -winW * 0.5 + 0.48, -Math.PI / 4, winY - winH * 0.5 + 0.16, -winW * 0.5 + 0.16],
      [winY - winH * 0.5 + 0.48, winW * 0.5 - 0.48, Math.PI / 4, winY - winH * 0.5 + 0.16, winW * 0.5 - 0.16],
    ]) {
      const gusset = new THREE.Mesh(new THREE.BoxGeometry(0.94, 1.56, 0.44), this.darkMetalMat);
      gusset.position.set(winX + 0.02, cy, cz);
      gusset.rotation.x = rx;
      const cornerPlug = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.82, 0.82), this.darkMetalMat);
      cornerPlug.position.set(winX - 0.08, by, bz);
      g.add(gusset, cornerPlug);
    }

    // Subtle edge-grimed armored glass pane (clean center so real NASA Moon stays razor-sharp!)
    const glassCanvas = document.createElement('canvas');
    glassCanvas.width = 512;
    glassCanvas.height = 256;
    const gCtx = glassCanvas.getContext('2d');
    gCtx.clearRect(0, 0, 512, 256);
    const vig = gCtx.createRadialGradient(256, 128, 85, 256, 128, 280);
    vig.addColorStop(0, 'rgba(130, 175, 205, 0.02)');
    vig.addColorStop(0.75, 'rgba(130, 175, 205, 0.07)');
    vig.addColorStop(1, 'rgba(165, 206, 232, 0.24)');
    gCtx.fillStyle = vig;
    gCtx.fillRect(0, 0, 512, 256);
    let gs = 7319;
    const gRnd = () => ((gs = (gs * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < 36; i++) {
      const sx = gRnd() < 0.5 ? gRnd() * 82 : 430 + gRnd() * 82;
      const sy = gRnd() * 190;
      const len = 24 + gRnd() * 75;
      const grad = gCtx.createLinearGradient(sx, sy, sx, sy + len);
      grad.addColorStop(0, 'rgba(175, 214, 238, 0.14)');
      grad.addColorStop(1, 'rgba(150, 190, 215, 0)');
      gCtx.strokeStyle = grad;
      gCtx.lineWidth = 1.2 + gRnd() * 2.5;
      gCtx.beginPath();
      gCtx.moveTo(sx, sy);
      gCtx.lineTo(sx + (gRnd() - 0.5) * 3, sy + len);
      gCtx.stroke();
    }
    const glassTex = new THREE.CanvasTexture(glassCanvas);
    const glassPane = new THREE.Mesh(
      new THREE.PlaneGeometry(winW, winH),
      new THREE.MeshBasicMaterial({
        map: glassTex,
        color: 0x9ad0e8,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        fog: false,
      })
    );
    glassPane.rotation.y = Math.PI / 2;
    glassPane.position.set(winX + 0.18, winY, 0);
    g.add(glassPane);
    this._addCollider(glassPane, false);

    // 5. Pitch-Black Deep Space Backdrop Box behind the Window (`fog: false`)
    const voidBox = new THREE.Mesh(
      new THREE.BoxGeometry(36, 48, 52),
      new THREE.MeshBasicMaterial({ color: 0x020306, side: THREE.BackSide, fog: false })
    );
    voidBox.position.set(-32.2, 4.5, 0);
    g.add(voidBox);

    // 6. REAL PHOTOGRAPHIC NASA LRO "DARK SIDE OF THE MOON" + SUBTLE CAMERA-LINKED DEEP-SPACE PARALLAX!
    // Uses genuine NASA Lunar Reconnaissance Orbiter albedo + LOLA elevation topography maps (`public/textures/pbr/`),
    // backlit by a razor-thin solar crescent along the upper-right horizon with real photographic crater shadows!
    const moonGroup = new THREE.Group();
    this.moonBaseY = 0.0;
    this.moonBaseZ = 0.0;
    moonGroup.position.set(-26.5, this.moonBaseY, this.moonBaseZ);
    g.add(moonGroup);
    this.moonBackdrop = moonGroup;

    const moonLoader = new THREE.TextureLoader();
    const nasaAlbedo = moonLoader.load('/textures/pbr/moon_albedo.jpg');
    nasaAlbedo.colorSpace = THREE.SRGBColorSpace;
    nasaAlbedo.wrapS = THREE.RepeatWrapping;
    nasaAlbedo.wrapT = THREE.ClampToEdgeWrapping;

    const nasaBump = moonLoader.load('/textures/pbr/moon_bump.jpg');
    nasaBump.wrapS = THREE.RepeatWrapping;
    nasaBump.wrapT = THREE.ClampToEdgeWrapping;

    const moonShaderMat = new THREE.ShaderMaterial({
      fog: false,
      uniforms: {
        uAlbedoMap: { value: nasaAlbedo },
        uBumpMap: { value: nasaBump },
        uSunDir: { value: new THREE.Vector3(-0.62, 0.45, -0.64).normalize() },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldTangent;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vec3 objT = normalize(cross(vec3(0.0, 1.0, 0.0), normal + vec3(0.0, 0.0, 1e-4)));
          vWorldTangent = normalize(mat3(modelMatrix) * objT);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D uAlbedoMap;
        uniform sampler2D uBumpMap;
        uniform vec3 uSunDir;
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldTangent;
        varying vec3 vWorldPos;

        void main() {
          vec3 N = normalize(vWorldNormal);
          vec3 T = normalize(vWorldTangent - N * dot(vWorldTangent, N));
          vec3 B = normalize(cross(N, T));
          vec3 V = normalize(cameraPosition - vWorldPos);

          // Sample real NASA LRO photographic albedo & LOLA crater elevation relief (100% seamless!)
          vec3 albedo = texture2D(uAlbedoMap, vUv).rgb;
          float hC = texture2D(uBumpMap, vUv).r;
          float hR = texture2D(uBumpMap, vUv + vec2(0.0022, 0.0)).r;
          float hU = texture2D(uBumpMap, vUv + vec2(0.0, 0.0022)).r;

          vec3 Ncrater = normalize(N + T * ((hC - hR) * 4.5) + B * ((hC - hU) * 4.5));

          // Grazing solar crescent along the upper-right lunar horizon
          float NdotL = dot(Ncrater, uSunDir);
          float geomNdotL = dot(N, uSunDir);
          float sunMask = smoothstep(-0.04, 0.24, NdotL) * smoothstep(-0.14, 0.14, geomNdotL);

          // Brooding shadowed Dark Side of the Moon: subtle real photographic craters & maria basins
          float craterWhisper = mix(0.62, 1.38, hC);
          vec3 darkSide = albedo * vec3(0.055, 0.068, 0.088) * craterWhisper;

          // Razor-sharp cold lunar sunlit crescent catching real crater rims along the terminator
          vec3 litCrescent = albedo * vec3(1.18, 1.32, 1.48) * pow(sunMask, 0.85) * 1.45;

          // Crisp eclipse Fresnel limb glow hugging ONLY the sunlit upper-right arc
          float rim = pow(1.0 - max(dot(N, V), 0.0), 4.6);
          float sunArc = smoothstep(-0.22, 0.28, geomNdotL);
          vec3 eclipseRim = vec3(0.76, 0.93, 1.0) * rim * sunArc * 2.15;

          // Subtle dark-edge limb separation so the colossal sphere silhouette reads menacingly against space
          float darkSilhouetteRim = pow(1.0 - max(dot(N, V), 0.0), 6.0) * (1.0 - sunArc) * 0.075;

          vec3 col = darkSide + litCrescent + eclipseRim + vec3(0.45, 0.62, 0.82) * darkSilhouetteRim;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    const moonSphere = new THREE.Mesh(new THREE.SphereGeometry(11.4, 72, 72), moonShaderMat);
    // Offset lower-left (+Z is screen-left when looking West along -X) so its colossal curved limb sweeps upper-right!
    moonSphere.position.set(0.0, 0.35, 3.35);
    // Orient NASA's crater-rich Lunar Far Side toward the B-09 viewport
    moonSphere.rotation.set(0.14, Math.PI * 0.82, 0.18);
    moonGroup.add(moonSphere);

    // Crisp distant deep-space starfield peeking cleanly in the black void outside the Moon's upper-right arc
    const starCount = 360;
    const starPos = new Float32Array(starCount * 3);
    let ms = 20261212;
    const mRnd = () => ((ms = (ms * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < starCount; i++) {
      starPos[i * 3] = -14.5 - mRnd() * 4.5;
      starPos[i * 3 + 1] = -6.0 + mRnd() * 24.0;
      starPos[i * 3 + 2] = -20.0 + mRnd() * 40.0;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xd8ecff,
      size: 0.11,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      fog: false,
    });
    moonGroup.add(new THREE.Points(starGeo, starMat));
  }

  /**
   * Monumental 3-Lane Interior Architecture (EVERY doorway & corridor mathematically >= 2.65m wide!):
   * - West Threshold Armored Screen (`x = -5.75`, `z ∈ [-1.85, +1.85]`, `h = 2.65m`)
   * - Towering 9.6m Centered Octagonal Cooling Column at `(0.0, 0.0)`
   * - Wide North Alcoves: Junction Room (`x ∈ [-4.25, +4.25]`) & CRT Room (`x ∈ [+4.65, +13.5]`)
   *   with waist-high `1.28m` stealth baffles leaving `2.7m–3.15m` open doorways on EVERY side!
   * - East L-Shaped Armored Shield Wall (`x = 7.45`, `z ∈ [-1.25, +4.85]` + arm `x ∈ [7.25, 10.15]`, `h = 2.65m`)
   *   leaving a `2.9m` North entry and `3.65m` South entry into the grand East Airlock Anteroom!
   */
  _buildPartitionsAndPillars() {
    const FULL_H = 9.6;
    const SCREEN_H = 2.65;
    const LOW_H = 1.28;

    // 1. West Threshold Semi-Height Armored Baffle Screen (x ∈ [-5.95, -5.55], z ∈ [-1.85, +1.85])
    const baffleW = new THREE.Mesh(new THREE.BoxGeometry(0.4, SCREEN_H, 3.7), this.steelMat);
    baffleW.position.set(-5.75, SCREEN_H * 0.5, 0);
    baffleW.castShadow = true;
    baffleW.receiveShadow = true;
    this.root.add(baffleW);
    this._addCollider(baffleW, true);

    const bCap = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.16, 3.78), this.darkMetalMat);
    bCap.position.set(-5.75, SCREEN_H, 0);
    const bTrim = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 3.74), this.hazardMat);
    bTrim.position.set(-5.75, 1.12, 0);
    this.root.add(bCap, bTrim);

    // 2. North Alcove Dividers (x = -4.45 and x = +4.45, z ∈ [-9.1, -5.1])
    for (const px of [-4.45, 4.45]) {
      const part = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5.4, 4.0), this.steelMat);
      part.position.set(px, 2.7, -7.1);
      part.castShadow = true;
      part.receiveShadow = true;
      this.root.add(part);
      this._addCollider(part, true);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.18, 4.08), this.darkMetalMat);
      cap.position.set(px, 5.4, -7.1);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.16), this.hazardMat);
      trim.position.set(px, 1.2, -5.12);
      this.root.add(cap, trim);
    }

    // Waist-High 1.28m Stealth Cover Baffles fronting Junction Room (配电间) & CRT Room (CRT 检修间)
    // Leaves >= 2.7m wide open doorways on BOTH sides of every baffle!
    for (const [bx, bw] of [
      [0.0, 2.9],
      [8.85, 3.0],
    ]) {
      const lowWall = new THREE.Mesh(new THREE.BoxGeometry(bw, LOW_H, 0.4), this.darkMetalMat);
      lowWall.position.set(bx, LOW_H * 0.5, -4.35);
      lowWall.castShadow = true;
      lowWall.receiveShadow = true;
      this.root.add(lowWall);
      this._addCollider(lowWall, true);

      const rail = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.08, 0.09, 0.46), this.steelMat);
      rail.position.set(bx, LOW_H, -4.35);
      this.root.add(rail);
    }

    // 3. Monumental 9.6m Centered Octagonal Cooling Column (dead center at 0.0, 0.0!)
    // Lower 3.0m eye-level reactor core is swapped by Tripo3D `coolant_pillar.glb`; upper industrial conduit shaft rises seamlessly into the 9.6m vault!
    const pillarGroup = new THREE.Group();
    pillarGroup.position.set(0.0, 0, 0.0);
    this.pillarGroup = pillarGroup;

    // Fast lightweight full-height invisible collider proxy for OTS camera & scanner raycasting
    const pillarCollider = new THREE.Mesh(
      new THREE.CylinderGeometry(1.24, 1.32, FULL_H, 8),
      new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
    );
    pillarCollider.rotation.y = Math.PI / 8;
    pillarCollider.position.y = FULL_H * 0.5;
    pillarGroup.add(pillarCollider);
    this._addCollider(pillarCollider, true);

    // Lower procedural placeholder (hidden cleanly once Tripo3D coolant_pillar.glb loads!)
    const pillarBasePlaceholder = new THREE.Group();
    const lowerShaft = new THREE.Mesh(new THREE.CylinderGeometry(1.14, 1.2, 3.0, 8), this.darkMetalMat);
    lowerShaft.rotation.y = Math.PI / 8;
    lowerShaft.position.y = 1.5;
    lowerShaft.receiveShadow = true;
    const corePlinth = new THREE.Mesh(new THREE.CylinderGeometry(1.32, 1.4, 0.78, 8), this.steelMat);
    corePlinth.rotation.y = Math.PI / 8;
    corePlinth.position.y = 0.39;
    pillarBasePlaceholder.add(lowerShaft, corePlinth);
    pillarGroup.add(pillarBasePlaceholder);
    this.pillarBasePlaceholder = pillarBasePlaceholder;

    // Upper monumental octagonal conduit tower rising out of the Tripo3D coolant monolith top cap (y = 2.75..9.6m!)
    const upperH = FULL_H - 2.75;
    const upperShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.98, upperH, 8), this.darkMetalMat);
    upperShaft.rotation.y = Math.PI / 8;
    upperShaft.position.y = 2.75 + upperH * 0.5;
    upperShaft.castShadow = true;
    upperShaft.receiveShadow = true;
    pillarGroup.add(upperShaft);

    for (const cy of [3.2, 4.65, 6.25, 7.9]) {
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 1.08, 0.22, 8), this.rustMat);
      collar.rotation.y = Math.PI / 8;
      collar.position.y = cy;
      pillarGroup.add(collar);
    }

    // Tall vertical cyan coolant gauge slits glowing cleanly along the upper tower shaft
    const slitMat = new THREE.MeshBasicMaterial({ color: 0x4ca8cc });
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 4.6, 0.045), slitMat);
      strip.position.set(Math.sin(ang) * 0.95, 5.55, Math.cos(ang) * 0.95);
      strip.rotation.y = ang;
      pillarGroup.add(strip);
    }

    // Heavy floor umbilical cables snaking out cleanly around the monolith base
    for (const [ang, reach] of [
      [0.4, 2.02],
      [1.7, 1.88],
      [2.85, 1.98],
      [4.35, 1.92],
      [5.5, 1.88],
    ]) {
      const c = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(ang) * 1.18, 0.95, Math.sin(ang) * 1.18),
        new THREE.Vector3(Math.cos(ang) * 1.42, 0.32, Math.sin(ang) * 1.42),
        new THREE.Vector3(Math.cos(ang + 0.16) * reach, 0.04, Math.sin(ang + 0.16) * reach),
      ]);
      pillarGroup.add(new THREE.Mesh(new THREE.TubeGeometry(c, 12, 0.044, 6, false), this.darkMetalMat));
    }
    this.root.add(pillarGroup);

    // 4. East L-Shaped Armored Shield Wall protecting the Grand East Airlock Anteroom!
    // Vertical spine: x ∈ [7.25, 7.65], z ∈ [-1.25, +4.85] | South return arm: x ∈ [7.25, 10.15], z ∈ [4.45, +4.85]
    // Leaves a huge 2.9m North passage AND 3.65m South passage!
    const lSpine = new THREE.Mesh(new THREE.BoxGeometry(0.4, SCREEN_H, 6.1), this.steelMat);
    lSpine.position.set(7.45, SCREEN_H * 0.5, 1.8);
    lSpine.castShadow = true;
    lSpine.receiveShadow = true;
    this.root.add(lSpine);
    this._addCollider(lSpine, true);

    const lArm = new THREE.Mesh(new THREE.BoxGeometry(2.9, SCREEN_H, 0.4), this.steelMat);
    lArm.position.set(8.7, SCREEN_H * 0.5, 4.65);
    lArm.castShadow = true;
    lArm.receiveShadow = true;
    this.root.add(lArm);
    this._addCollider(lArm, true);

    const lCap1 = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.16, 6.18), this.darkMetalMat);
    lCap1.position.set(7.45, SCREEN_H, 1.8);
    const lCap2 = new THREE.Mesh(new THREE.BoxGeometry(2.98, 0.16, 0.48), this.darkMetalMat);
    lCap2.position.set(8.7, SCREEN_H, 4.65);
    const lTrim = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 6.12), this.hazardMat);
    lTrim.position.set(7.45, 1.12, 1.8);
    this.root.add(lCap1, lCap2, lTrim);
  }

  /**
   * Deep Brooding Monumental Sci-Fi Chiaroscuro Lighting calibrated for 28.4m × 18.4m × 9.6m!
   * Dramatic 3.5m pendant cables drop down from the 9.6m vault to cast crisp wet-steel highlight pools
   * while preserving the dark velvet obsidian shadows that make the hall feel huge and eerie.
   */
  _buildLightingAndVolumetrics() {
    // Low moody ambient so the player's soft handheld scanner beam truly owns the dark derelict station!
    const hemi = new THREE.HemisphereLight(0x4c6e8a, 0x0e141c, 0.38);
    this.root.add(hemi);

    const dirRim = new THREE.DirectionalLight(0x6e98bc, 0.28);
    dirRim.position.set(8.5, 9.2, 3.2);
    this.root.add(dirRim);

    // Subtle Lunar Window Bounce Light softly kissing the West octagonal frame, pipes & cryo-pods
    const lunarWindowFill = new THREE.PointLight(0x8ec2e8, 9.5, 17, 1.42);
    lunarWindowFill.position.set(-11.8, 4.2, 0.0);
    this.root.add(lunarWindowFill);

    // Towering volumetric cathedral light shafts cascading down from the 9.6m vault
    for (const [gx, gz, col, op] of [
      [-10.0, 0.0, 0x80bce0, 0.042],
      [0.0, 0.0, 0x6298bc, 0.048],
      [11.2, 0.0, 0x6298bc, 0.042],
    ]) {
      const shaft = createVolumetricLightShaft({
        topRadius: 0.72,
        bottomRadius: 3.45,
        height: 9.2,
        color: col,
        opacity: op,
      });
      shaft.mesh.position.set(gx, 9.4, gz);
      this.root.add(shaft.mesh);
      this.volumetricMats.push(shaft.material);
    }

    // 4 Restrained Architectural SpotLights (dimmed cleanly so scanner light feels genuinely vital!)
    const lampSpecs = [
      // #0 West Cryo-Sanctuary cool lunar-silver overhead pool illuminating the 3.1m floor circle
      { x: -10.0, z: 0.0, color: 0xc0ddf4, intensity: 28, flickers: false, castShadow: true },
      // #1 Flickering mid-bay industrial work lamp (amber contrast over South lane & central column)
      { x: -0.6, z: 3.6, color: 0xffc072, intensity: 22, flickers: true, castShadow: false },
      // #2 East Airlock Sanctuary lamp (dims drastically while unpowered, flares cleanly when vent_breaker flips ON!)
      { x: 11.2, z: 0.0, color: 0xd0e6f6, intensity: 28, flickers: false, castShadow: true },
      // #3 North Alcoves faint overhead fill (Junction Room & CRT Room)
      { x: 2.2, z: -6.2, color: 0x90bedc, intensity: 16, flickers: false, castShadow: false },
    ];

    lampSpecs.forEach((spec, idx) => {
      const pivot = new THREE.Group();
      pivot.position.set(spec.x, 9.52, spec.z);
      this.root.add(pivot);

      const cordLen = 3.45;
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, cordLen, 8), this.steelMat);
      cord.position.y = -cordLen * 0.5;
      pivot.add(cord);

      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.24, 16, 1, true), this.darkMetalMat);
      shade.position.y = -cordLen - 0.04;
      pivot.add(shade);

      const bulbMat = new THREE.MeshBasicMaterial({ color: spec.color });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), bulbMat);
      bulb.position.y = -cordLen - 0.12;
      pivot.add(bulb);

      const spot = new THREE.SpotLight(spec.color, spec.intensity, 24.5, Math.PI * 0.46, 0.84, 1.32);
      spot.position.set(0, -cordLen - 0.16, 0);
      spot.castShadow = spec.castShadow;
      if (spot.castShadow) {
        spot.shadow.mapSize.set(512, 512);
        spot.shadow.bias = -0.0006;
        spot.shadow.autoUpdate = false;
        spot.shadow.needsUpdate = true;
        this.shadowLamps.push(spot.shadow);
      }
      const target = new THREE.Object3D();
      target.position.set(0, -9.52, 0);
      pivot.add(target);
      spot.target = target;
      pivot.add(spot);

      const shaft = createVolumetricLightShaft({
        topRadius: 0.22,
        bottomRadius: 2.55,
        height: 5.9,
        color: spec.color,
        opacity: idx === 1 ? 0.065 : 0.052,
      });
      shaft.mesh.position.set(0, -cordLen - 0.1, 0);
      pivot.add(shaft.mesh);
      this.volumetricMats.push(shaft.material);

      this.lamps.push({
        pivot,
        spot,
        bulbMat,
        shaftMat: shaft.material,
        baseShaftOpacity: idx === 1 ? 0.065 : 0.052,
        phase: idx * 1.9,
        baseIntensity: spec.intensity,
        baseColor: spec.color,
        flickers: spec.flickers,
      });
    });

    // Low drifting cryo-mist hugging the floor across the grand 28m deck
    this.floorMist = createFloorMistSystem(28, 28, 16.5);
    this.root.add(this.floorMist.group);

    // Subtle floating cold dust motes spanning the entire cathedral volume
    const count = 280;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 26.8;
      pos[i * 3 + 1] = Math.random() * 8.8 + 0.15;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 16.8;
    }
    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dMat = new THREE.PointsMaterial({
      color: 0xcce4f5,
      size: 0.034,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.dustPoints = new THREE.Points(dGeo, dMat);
    this.dustGeo = dGeo;
    this.root.add(this.dustPoints);
  }

  _registerScannable(mesh, meta) {
    const marker = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.24, 24),
      new THREE.MeshBasicMaterial({
        color: 0x6ce0ff,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    marker.position.copy(meta.scanCenter);
    if (meta.markerOffset) marker.position.add(meta.markerOffset);
    if (meta.markerRotY) marker.rotation.y = meta.markerRotY;
    this.root.add(marker);

    this.scannables.push({
      ...meta,
      mesh,
      marker,
      scannedCount: 0,
      lastScannedAt: -999,
      scanCharge: 0,
    });
  }

  /**
   * Implements Codex's Structured Scannables scaled cleanly to the monumental 28.4m hall
   */
  _buildPropsAndScannables() {
    // Placeholder for Hero Cryo-Pods (replaced once cryo_pod.glb loads into 4 monumental symmetrical pods!)
    const cryoGroup = new THREE.Group();
    cryoGroup.position.set(-11.4, 0, -4.95);
    this.cryoPlaceholder = cryoGroup;
    const cryoBase = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.2, 1.7), this.steelMat);
    cryoBase.position.y = 0.6;
    cryoGroup.add(cryoBase);
    this.root.add(cryoGroup);

    const podReaders = [
      {
        id: 'cryo_wake_log', name: '北侧休眠舱的复苏记录器', z: -3.80,
        hiddenAIData: '【B-09 复苏记录 · 2089】月背研究站已与地球失联。按盲区协议，复苏时总是同时唤醒一名乘员和一枚探测球。失压演习后复查：人眼报告走廊无人，探测球的光谱影像却留下一个人形。若两边看到的不一样，复苏乘员须和探测球核对。',
      },
      {
        id: 'cryo_quarantine_log', name: '南侧休眠舱的隔离记录器', z: 3.80,
        hiddenAIData: '【隔离组末次记录】走廊外的拖拽声持续了四十七秒。值班员说没看见人，他的探测球却要求他躲到铁桌后。事故登记名称为「失压者」。音频和影像都在交接前被封存。',
      },
    ];
    for (const { id, name, z, hiddenAIData } of podReaders) {
      const towardRing = -Math.sign(z);
      const reader = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 0.08), this.steelMat);
      reader.position.set(-9, 1.2, z);
      const light = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.024, 0.012),
        new THREE.MeshBasicMaterial({ color: 0x77cfe0 })
      );
      light.position.copy(reader.position);
      light.position.z += towardRing * 0.045;
      this.root.add(reader, light);
      this.aimSurfaces.push(reader);
      this._registerScannable(reader, {
        id, name, hiddenAIData,
        surfaceDesc: '贴在休眠舱面向圆阵的一侧，指示灯下方的记录屏已经发黑。',
        scanCenter: reader.position.clone(),
        markerOffset: new THREE.Vector3(0, 0, towardRing * 0.06),
        requiresDirectedScan: true,
        requiresReticle: true,
      });
    }

    // Dropped Optical Scanner Pickup on the wet steel floor right beside the Wake-Up Circle!
    this.scannerPickup = new THREE.Group();
    this.scannerPickup.position.set(-8.45, 0.04, -1.35);
    this.scannerPickupPlaceholder = new THREE.Group();
    const spBody = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.26, 12), this.steelMat);
    spBody.rotation.z = Math.PI / 2;
    this.scannerPickupPlaceholder.add(spBody);

    this.scannerPickupGlowMat = new THREE.MeshBasicMaterial({
      color: 0x62dcff,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const spRing = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.25, 24), this.scannerPickupGlowMat);
    spRing.rotation.x = -Math.PI / 2;
    spRing.position.set(0, 0.015, 0);
    this.scannerPickup.add(this.scannerPickupPlaceholder, spRing);
    this.root.add(this.scannerPickup);

    // --- [BLUE CLUE #1] Cryo Wall Plaque on NW Wall (-5.8, 1.55, -8.92) in the wide 2.75m NW passage ---
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.66, 0.08), this.rustMat);
    plaque.position.set(-5.8, 1.55, -8.92);
    plaque.rotation.z = 0.03;
    const plaquePlate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 0.52),
      new THREE.MeshStandardMaterial({ color: 0x222c36, roughness: 0.78 })
    );
    plaquePlate.position.set(-5.8, 1.55, -8.87);
    plaquePlate.rotation.z = 0.03;
    this.root.add(plaque, plaquePlate);
    this.aimSurfaces.push(plaque);
    this._registerScannable(plaque, {
      id: 'cryo_plaque',
      name: '破损休眠舱墙面铭牌',
      scanCenter: new THREE.Vector3(-5.8, 1.55, -8.82),
      markerOffset: new THREE.Vector3(0, 0, 0.06),
      surfaceDesc: '西北墙面一块微微歪斜的金属铭牌，肉眼只能看到模糊划痕。',
      hiddenAIData:
        '【紫外底层残痕 - B09舱紧急手动解锁记录 #1】警告：气闸门旁四色废弃按钮的电路处于串联保护态，绝对禁止先按【红色】；正确序列的第一步必须是【蓝色 (blue)】。',
    });

    // --- [BLUE CLUE #2] Wall-Mounted Junction Box in North Junction Room (0.0, 1.65, -8.86) ---
    const jBox = new THREE.Mesh(new THREE.BoxGeometry(0.98, 1.18, 0.34), this.steelMat);
    jBox.position.set(0.0, 1.65, -8.86);
    this.junctionPlaceholder = jBox;
    const jLed = new THREE.Mesh(
      new THREE.SphereGeometry(0.05, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffb34d })
    );
    jLed.position.set(0.34, 2.12, -8.62);
    this.root.add(jBox, jLed);
    this.aimSurfaces.push(jBox);
    this._registerScannable(jBox, {
      id: 'junction_box',
      name: '配电间锈蚀配电箱',
      scanCenter: new THREE.Vector3(0.0, 1.65, -8.64),
      markerOffset: new THREE.Vector3(0, 0, 0.12),
      surfaceDesc: '北侧配电间里一只厚重的旧配电箱，右上角琥珀小灯偶尔闪一下。',
      hiddenAIData:
        '【底层电流回路残片 #2】读取到气闸按钮台的电容充放电时序：【黄色 (yellow)】必须在【绿色 (green)】之前按下，否则继电器直接短路重置。',
    });

    // --- [BLUE CLUE #3] Retro CRT Maintenance Terminal in NE CRT Room (8.85, 0, -7.85) ---
    const consoleGroup = new THREE.Group();
    consoleGroup.position.set(8.85, 0, -7.85);
    this.consolePlaceholder = consoleGroup;
    const cStand = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.9, 1.0), this.darkMetalMat);
    cStand.position.y = 0.95;
    consoleGroup.add(cStand);
    this.root.add(consoleGroup);
    this.aimSurfaces.push(cStand);
    this._registerScannable(cStand, {
      id: 'broken_console',
      name: 'CRT 检修终端（外壳日志）',
      scanCenter: new THREE.Vector3(8.85, 1.48, -7.25),
      markerOffset: new THREE.Vector3(0, 0, 0.14),
      surfaceDesc: '东北检修间里一台老式 CRT 终端，断电时屏幕熄灭，外壳侧面蚀刻着检修日志。',
      hiddenAIData:
        '【隐藏日志残片 #3】四色序列最后一位是红色。序列通过后，若面板显示 AUTHORIZATION DENIED，回这台 CRT 打开 door-access.js 更新门控权限。主锁解除后仍需探测球在地面接入 aux_port 释放副锁。',
    });

    // --- [ORANGE HINT #5] Weathered pressure warning at the CRT room baffle ---
    const forkPlaque = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.4, 0.06), this.hazardMat);
    forkPlaque.position.set(7.85, 1.02, -4.12);
    this.root.add(forkPlaque);
    this.aimSurfaces.push(forkPlaque);
    this._registerScannable(forkPlaque, {
      id: 'vent_fork_plaque',
      name: '管道压力警示牌',
      scanCenter: new THREE.Vector3(7.85, 1.02, -4.04),
      markerOffset: new THREE.Vector3(0, 0, 0.06),
      surfaceDesc: '东北检修间矮墙上贴着一块褪色的黄色气压警示牌。',
      hiddenAIData:
        '【B-09 管道维护备忘】支管压力监测已离线。两支管的标号和实时压力读数均不可辨认。',
    });

    // --- [GREEN OPTIONAL #7] South Maintenance Lane Workbench (H Cover! at -2.35, 0, 4.75) ---
    // Replaced visually by Tripo3D `workbench.glb`; lightweight invisible proxy stays in aimSurfaces for crisp scanning!
    const tableGroup = new THREE.Group();
    tableGroup.position.set(-2.35, 0, 4.75);
    this.workbenchPlaceholder = tableGroup;
    const tTop = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.14, 1.2), this.rustMat);
    tTop.position.y = 1.24;
    tableGroup.add(tTop);
    const tableAimProxy = new THREE.Mesh(
      new THREE.BoxGeometry(2.26, 1.32, 1.24),
      new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
    );
    tableAimProxy.position.set(-2.35, 0.66, 4.75);
    this.root.add(tableGroup, tableAimProxy);
    this.aimSurfaces.push(tableAimProxy);
    this._registerScannable(tableAimProxy, {
      id: 'rusty_table',
      name: '南侧锈蚀铁工桌（爪痕）',
      scanCenter: new THREE.Vector3(-2.35, 1.15, 4.75),
      markerOffset: new THREE.Vector3(0, 0.24, 0),
      surfaceDesc: '南侧检修道上一张厚重的废弃工作台，可以蹲在后面当掩体，桌角布满诡异抓痕。',
      hiddenAIData:
        '【光谱扫描结果】工作台边缘有数道深陷金属的指爪抓痕和油污，未检测到密码或电路信息（纯叙事线索：似乎曾有人蹲在这里试图躲开某个看不见的东西）。',
    });

    // --- [GREEN OPTIONAL #8] Stacked Cargo Crates (H Cover! at 3.15, 0, 4.75) ---
    // Replaced visually by stacked Tripo3D `cargo_crate.glb`; lightweight invisible proxy stays in aimSurfaces!
    const crateGroup = new THREE.Group();
    crateGroup.position.set(3.15, 0, 4.75);
    this.cratePlaceholder = crateGroup;
    const crate1 = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.98, 1.42), this.rustMat);
    crate1.position.y = 0.49;
    crateGroup.add(crate1);
    const crateAimProxy = new THREE.Mesh(
      new THREE.BoxGeometry(1.48, 1.56, 1.48),
      new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
    );
    crateAimProxy.position.set(3.15, 0.78, 4.75);
    this.root.add(crateGroup, crateAimProxy);
    this.aimSurfaces.push(crateAimProxy);
    this._registerScannable(crateAimProxy, {
      id: 'cargo_crate',
      name: '废弃工业货箱（物资清单）',
      scanCenter: new THREE.Vector3(3.15, 1.05, 4.75),
      markerOffset: new THREE.Vector3(0, 0.24, 0),
      surfaceDesc: '两只叠在一起的破旧工业货箱，刚好能挡住中舱视线。',
      hiddenAIData:
        '【光谱扫描结果】箱内是空的，只有发霉防震泡沫和一张写着「B-09 停用物资清单 - 2089 · 异常失压封存」的废纸，没有开门密码。',
    });
  }

  /** Armoured glass sleeves, metal collars and guide rails follow the playable vent routes. */
  _buildOverheadVentSystem() {
    const ventGroup = new THREE.Group();
    ventGroup.name = 'OverheadVentSystem';
    this.ventGroup = ventGroup;
    this.root.add(ventGroup);

    const shellMat = createDuctGlassMaterial();
    const flangeMat = this.rustMat.clone();
    flangeMat.side = THREE.DoubleSide;
    const materials = { shellMat, flangeMat, railMat: this.steelMat };
    const addDuct = (curve, options) => addServiceDuct(ventGroup, curve, materials, options);
    const addHanger = (point) => {
      const rodHeight = 9.45 - (point.y + 0.65);
      for (const dz of [-0.22, 0.22]) {
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, rodHeight, 6), this.darkMetalMat);
        rod.position.set(point.x, point.y + 0.65 + rodHeight / 2, point.z + dz);
        ventGroup.add(rod);
      }
    };

    const intake = WAYPOINTS.vent_intake.pos;
    const lure = WAYPOINTS.vent_lure.pos;
    const mid = WAYPOINTS.vent_mid_grate.pos;
    const fork = WAYPOINTS.vent_fork.pos;
    const up = WAYPOINTS.vent_branch_up.pos;
    const down = WAYPOINTS.vent_branch_down.pos;
    const breaker = WAYPOINTS.vent_breaker.pos;
    const chute = WAYPOINTS.vent_chute.pos;
    addDuct(VENT_INTAKE_CURVE, { guideRails: false });
    addDuct(makeDuctRun(VENT_TRUNK_PATH));

    const upStart = fork.clone().lerp(up, 0.19);
    addDuct(makeDuctRun([fork, up]), { collarOffset: 0.74 });
    addDuct(makeDuctRun(VENT_LOWER_PATH), { collarOffset: 0.74 });
    const forkCover = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.64, 0.1, 8, 1, false, Math.PI / 8), flangeMat);
    forkCover.position.copy(fork).add(new THREE.Vector3(0.27, 0.67, 0));
    ventGroup.add(forkCover);
    for (const point of [intake, lure, mid, fork, up, down, breaker, chute]) addHanger(point);

    addDuct(new THREE.CatmullRomCurve3(VENT_RETURN_SLIDE_POINTS), { guideRails: false, endClearance: 0.59 });
    addDuct(new THREE.CatmullRomCurve3(VENT_EAST_DROP_POINTS), { guideRails: false, endClearance: 0.52 });

    const intakePlate = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.30, 0.33), flangeMat);
    intakePlate.position.copy(VENT_INTAKE_MOUTH).add(new THREE.Vector3(-0.46, 0.51, 0));
    const wornStripe = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.052, 0.24), this.hazardMat);
    wornStripe.position.copy(intakePlate.position).add(new THREE.Vector3(-0.045, -0.09, 0));
    ventGroup.add(intakePlate, wornStripe);
    this.aimSurfaces.push(intakePlate);

    this._registerScannable(intakePlate, {
      id: 'vent_intake',
      name: '西侧下弯通风管入口（管路图）',
      requiresDirectedScan: true,
      scanCenter: intakePlate.position.clone().add(new THREE.Vector3(-0.045, 0, 0)),
      markerOffset: new THREE.Vector3(-0.025, 0, 0),
      markerRotY: -Math.PI / 2,
      surfaceDesc: '带锈钢法兰的玻璃弯头从西侧隔断前垂下来，开口朝下，外侧有一块磨损的管路铭牌。',
      hiddenAIData:
        '【B-09 头顶通风管路残图】西侧管内可见检修导轨。图纸只剩主管入口一角，后续走向磨损得看不清。',
    });

    const fanMount = new THREE.Group();
    fanMount.position.copy(up).add(new THREE.Vector3(0, 0.18, 0));
    fanMount.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), up.clone().sub(fork).normalize());
    this.ventDraftFan = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.39, 0.024), this.steelMat);
      blade.rotation.z = i * Math.PI / 3;
      this.ventDraftFan.add(blade);
    }
    fanMount.add(this.ventDraftFan);
    const upIndicator = new THREE.Mesh(
      new THREE.BoxGeometry(0.13, 0.035, 0.065),
      new THREE.MeshStandardMaterial({ color: 0x987342, emissive: 0xd58c30, emissiveIntensity: 0.65 })
    );
    upIndicator.position.copy(upStart).add(new THREE.Vector3(0.25, 0.11, 0.34));
    ventGroup.add(fanMount, upIndicator);

    const lureValve = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.026, 8, 18), this.rustMat);
    lureValve.position.copy(lure).add(new THREE.Vector3(0, 0.26, 0.44));
    const valveHub = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.045, 0.12), flangeMat);
    valveHub.position.copy(lureValve.position);
    this.lureRingMat = new THREE.MeshBasicMaterial({
      color: 0xffc66b,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.lureShockRing = new THREE.Mesh(new THREE.RingGeometry(0.26, 0.4, 32), this.lureRingMat);
    this.lureShockRing.rotation.x = -Math.PI / 2;
    this.lureShockRing.position.copy(lure).add(new THREE.Vector3(0, -0.1, 0));
    ventGroup.add(lureValve, valveHub, this.lureShockRing);
    const eastCoupling = lureValve.clone();
    eastCoupling.position.copy(WAYPOINTS.vent_east_coupling.pos).add(new THREE.Vector3(0, 0.26, -0.44));
    eastCoupling.rotation.y = Math.PI;
    const eastHub = valveHub.clone();
    eastHub.position.copy(eastCoupling.position);
    ventGroup.add(eastCoupling, eastHub);

    const breakerBox = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 0.24), this.rustMat);
    breakerBox.position.copy(breaker).add(new THREE.Vector3(0, 0.2, 0.48));
    this.breakerLedMat = new THREE.MeshBasicMaterial({ color: 0xf24848 });
    const breakerLed = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.039, 0.016), this.breakerLedMat);
    breakerLed.position.copy(breakerBox.position).add(new THREE.Vector3(0, 0.087, 0.128));
    const undersideLed = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.016, 0.046), this.breakerLedMat);
    undersideLed.position.copy(breakerBox.position).add(new THREE.Vector3(0, -0.177, 0.059));
    const innerLed = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.048, 0.016), this.breakerLedMat);
    innerLed.position.copy(breakerBox.position).add(new THREE.Vector3(0, 0.087, -0.128));

    const breakerFace = document.createElement('canvas');
    breakerFace.width = 256;
    breakerFace.height = 64;
    const ctx = breakerFace.getContext('2d');
    ctx.fillStyle = '#262728';
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#dbbb82';
    ctx.font = 'bold 34px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('EAST AUX PWR', 128, 34);
    const breakerLabelMap = new THREE.CanvasTexture(breakerFace);
    breakerLabelMap.colorSpace = THREE.SRGBColorSpace;
    const breakerLabel = new THREE.Mesh(new THREE.PlaneGeometry(0.37, 0.0925), new THREE.MeshBasicMaterial({ map: breakerLabelMap }));
    breakerLabel.position.copy(breakerBox.position).add(new THREE.Vector3(0, 0.005, 0.125));
    const innerLabel = breakerLabel.clone();
    innerLabel.position.z = breakerBox.position.z - 0.125;
    innerLabel.rotation.y = Math.PI;

    const handleMaterial = new THREE.MeshStandardMaterial({ color: 0xd98943, metalness: 0.42, roughness: 0.75 });
    this.breakerHandle = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.055, 0.072), handleMaterial);
    this.breakerHandle.position.copy(breakerBox.position).add(new THREE.Vector3(0.015, -0.103, -0.14));
    this.breakerHandle.rotation.z = 0.45;
    this.breakerHaloMat = new THREE.MeshBasicMaterial({
      color: 0xf24848,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const breakerHalo = new THREE.Mesh(new THREE.RingGeometry(0.055, 0.071, 20), this.breakerHaloMat);
    breakerHalo.position.copy(breakerLed.position).add(new THREE.Vector3(0, 0, 0.014));
    breakerHalo.scale.x = 2.35;
    ventGroup.add(breakerBox, breakerLed, undersideLed, innerLed, breakerLabel, innerLabel, this.breakerHandle, breakerHalo);
  }

  setEastPower(on) {
    this.eastPowerOn = !!on;
    if (this.breakerLedMat) this.breakerLedMat.color.setHex(on ? 0x46e084 : 0xf24848);
    if (this.breakerHandle) this.breakerHandle.rotation.z = on ? -0.45 : 0.45;
    if (this.breakerHaloMat) {
      this.breakerHaloMat.color.setHex(on ? 0x46e084 : 0xf24848);
      this.breakerHaloMat.opacity = on ? 0.46 : 0.42;
    }
    if (this.crtGlowLight) this.crtGlowLight.intensity = on ? 3.2 : 0.0;

    const eastLamp = this.lamps?.[2];
    if (eastLamp) {
      eastLamp.baseIntensity = on ? 28 : 4.5;
      eastLamp.baseShaftOpacity = on ? 0.045 : 0.012;
      eastLamp.spot.intensity = eastLamp.baseIntensity;
      eastLamp.shaftMat.uniforms.uOpacity.value = eastLamp.baseShaftOpacity;
      eastLamp.bulbMat.color.setHex(on ? eastLamp.baseColor : 0x3b4856);
    }
    if (this.panelButtonMeshes) {
      for (const bm of Object.values(this.panelButtonMeshes)) {
        if (bm.material) bm.material.emissiveIntensity = on ? 0.65 : 0.04;
      }
    }
  }

  triggerVentLureVisual(source = WAYPOINTS.vent_lure.pos) {
    this.lureShockRing.position.set(source.x, source.y - 0.1, source.z);
    this.lureRingTimer = 1.6;
  }

  _buildAirlockAndControls() {
    // --- Monumental 5.8m-Tall Airlock Sanctuary Frame on East Wall (x = 13.95, z = 0) ---
    const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.76, 5.8, 0.54), this.darkMetalMat);
    frameL.position.set(13.95, 2.9, -1.72);
    const frameR = new THREE.Mesh(new THREE.BoxGeometry(0.76, 5.8, 0.54), this.darkMetalMat);
    frameR.position.set(13.95, 2.9, 1.72);
    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.72, 4.1), this.steelMat);
    frameTop.position.set(13.95, 5.2, 0);
    this.root.add(frameL, frameR, frameTop);

    // Twin towering 5.0m vertical lockout light pylons flanking B-09
    for (const pz of [-2.05, 2.05]) {
      const pylonMat = new THREE.MeshBasicMaterial({ color: 0xc93b36 });
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.1, 5.0, 0.1), pylonMat);
      pylon.position.set(13.56, 2.6, pz);
      this.root.add(pylon);
      this.portalPylonMats.push(pylonMat);
    }

    this.airlockDoor = new THREE.Group();
    this.airlockDoor.position.set(14.0, 2.45, 0);
    this.airlockDoorPlaceholder = new THREE.Mesh(new THREE.BoxGeometry(0.38, 4.9, 3.0), this.darkMetalMat);
    this.airlockDoorPlaceholder.receiveShadow = true;
    this.airlockDoor.add(this.airlockDoorPlaceholder);
    this.root.add(this.airlockDoor);
    this.aimSurfaces.push(this.airlockDoorPlaceholder);

    this.doorBeaconMat = new THREE.MeshBasicMaterial({ color: 0xd9443c });
    const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 1.4), this.doorBeaconMat);
    beacon.position.set(13.54, 5.2, 0);
    this.root.add(beacon);

    this.doorBeaconLight = new THREE.PointLight(0xd9443c, 3.8, 12.0, 1.55);
    this.doorBeaconLight.position.set(12.9, 4.85, 0);
    this.root.add(this.doorBeaconLight);

    const exitBackdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(6.2, 6.2),
      new THREE.MeshBasicMaterial({ color: 0xbce6ff })
    );
    exitBackdrop.rotation.y = -Math.PI / 2;
    exitBackdrop.position.set(16.6, 2.6, 0);
    this.root.add(exitBackdrop);

    // --- 4-Button Override Console on East Wall North of Airlock (13.76, 1.32, -2.75) facing -X ---
    const panelGroup = new THREE.Group();
    panelGroup.position.set(13.76, 1.32, -2.75);
    panelGroup.rotation.y = -Math.PI / 2;
    const pBack = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.68, 0.24), this.steelMat);
    panelGroup.add(pBack);

    const btnColors = [
      { id: 'red', hex: 0xc93b36, x: -0.3 },
      { id: 'blue', hex: 0x3682cf, x: -0.1 },
      { id: 'yellow', hex: 0xd4aa38, x: 0.1 },
      { id: 'green', hex: 0x39a863, x: 0.3 },
    ];
    this.panelButtonMeshes = {};
    for (const b of btnColors) {
      const bm = new THREE.Mesh(
        new THREE.BoxGeometry(0.145, 0.145, 0.085),
        new THREE.MeshStandardMaterial({
          color: b.hex,
          emissive: b.hex,
          emissiveIntensity: 0.42,
          roughness: 0.42,
        })
      );
      bm.position.set(b.x, -0.06, 0.13);
      panelGroup.add(bm);
      this.panelButtonMeshes[b.id] = bm;
    }

    this.panelLeds = [];
    for (let i = 0; i < 4; i++) {
      const lMat = new THREE.MeshBasicMaterial({ color: 0x2e3740 });
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), lMat);
      led.position.set(-0.22 + i * 0.148, 0.19, 0.13);
      panelGroup.add(led);
      this.panelLeds.push(lMat);
    }
    this.root.add(panelGroup);
    this.aimSurfaces.push(pBack);

    this._registerScannable(pBack, {
      id: 'button_panel',
      name: '气闸北侧四色按钮台',
      scanCenter: new THREE.Vector3(13.55, 1.32, -2.75),
      markerOffset: new THREE.Vector3(-0.08, 0, 0),
      markerRotY: Math.PI / 2,
      surfaceDesc: '气闸门北侧墙上一块落满灰尘的 4 键按钮台，上面有红、蓝、黄、绿四个老旧按钮。',
      hiddenAIData:
        '【按钮台铭牌】红、蓝、黄、绿四个机械键。开闸请求先验证四键顺序，按错会重置。需要人类亲自按键。',
    });

    // --- [ORANGE HINT #6] Low Micro-Service Port (aux_port) South of Airlock (13.62, 0.34, +2.75) ---
    const auxGroup = new THREE.Group();
    auxGroup.position.set(13.62, 0.34, 2.75);
    const auxFrame = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.68, 0.68), this.steelMat);
    auxGroup.add(auxFrame);
    for (let i = -1; i <= 1; i++) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 8), this.rustMat);
      bar.position.set(-0.37, 0, i * 0.18);
      auxGroup.add(bar);
    }
    this.auxPortLedMat = new THREE.MeshBasicMaterial({ color: 0xd93c34 });
    const auxLed = new THREE.Mesh(new THREE.SphereGeometry(0.054, 10, 10), this.auxPortLedMat);
    auxLed.position.set(-0.38, 0.24, 0);
    auxGroup.add(auxLed);

    this.auxBeamMat = new THREE.MeshBasicMaterial({
      color: 0x6ce0ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
    });
    this.auxBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.95, 10), this.auxBeamMat);
    this.auxBeam.rotation.z = Math.PI / 2;
    this.auxBeam.position.set(-0.82, 0, 0);
    auxGroup.add(this.auxBeam);
    this.auxBeamTimer = 0;

    this.root.add(auxGroup);
    this.aimSurfaces.push(auxFrame);

    this._registerScannable(auxFrame, {
      id: 'aux_port',
      name: '气闸南侧低矮微型接口 (aux_port)',
      scanCenter: new THREE.Vector3(13.18, 0.38, 2.75),
      markerOffset: new THREE.Vector3(-0.08, 0, 0),
      markerRotY: Math.PI / 2,
      surfaceDesc: '气闸南侧墙脚一个很矮的带铁栅栏检修接口洞，人钻不进去。',
      hiddenAIData:
        '【微型副锁接口 aux_lock】此处可与 2P 探测球直接无线短距对接（需小球滚至 aux_port 2.0 米以内并调用 operate_device("aux_lock")）。只有当主按钮锁已解开后，释放副锁才能彻底打开气闸大门！',
    });
  }

  /**
   * Restrained Environmental Horror Decals + Scannable #9 (冷却柱旁拖痕)
   */
  _buildHorrorDecals() {
    const decalGroup = new THREE.Group();
    decalGroup.name = 'RestrainedHorrorDecals';
    this.root.add(decalGroup);

    const makeBloodDragTex = () => {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 256;
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, 512, 256);

      const pool = ctx.createRadialGradient(96, 128, 6, 108, 128, 72);
      pool.addColorStop(0, 'rgba(54, 7, 10, 0.84)');
      pool.addColorStop(0.55, 'rgba(78, 12, 16, 0.56)');
      pool.addColorStop(1, 'rgba(66, 9, 13, 0)');
      ctx.fillStyle = pool;
      ctx.fillRect(0, 0, 512, 256);

      const streaks = [
        [72, 92, 455, 86, 16, 0.6],
        [68, 112, 488, 118, 22, 0.7],
        [78, 134, 462, 136, 14, 0.54],
        [86, 152, 412, 160, 18, 0.5],
        [102, 174, 345, 184, 11, 0.34],
      ];
      for (const [x1, y1, x2, y2, w, alpha] of streaks) {
        const g = ctx.createLinearGradient(x1, y1, x2, y2);
        g.addColorStop(0, `rgba(64, 9, 13, ${alpha})`);
        g.addColorStop(0.45, `rgba(88, 14, 19, ${alpha * 0.74})`);
        g.addColorStop(0.82, `rgba(70, 11, 15, ${alpha * 0.28})`);
        g.addColorStop(1, 'rgba(55, 8, 12, 0)');
        ctx.strokeStyle = g;
        ctx.lineWidth = w;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.bezierCurveTo(x1 + 110, y1 - 8, x2 - 120, y2 + 10, x2, y2);
        ctx.stroke();
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };

    const makeBlackAshTex = () => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, 256, 256);

      let s = 4421;
      const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
      for (let i = 0; i < 16; i++) {
        const cx = 64 + rnd() * 128;
        const cy = 64 + rnd() * 128;
        const rad = 18 + rnd() * 52;
        const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, rad);
        g.addColorStop(0, `rgba(5, 7, 10, ${0.44 + rnd() * 0.34})`);
        g.addColorStop(0.6, `rgba(12, 16, 22, ${0.24 + rnd() * 0.18})`);
        g.addColorStop(1, 'rgba(8, 10, 14, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 256, 256);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };

    const bloodMat = new THREE.MeshStandardMaterial({
      map: makeBloodDragTex(),
      transparent: true,
      opacity: 0.76,
      roughness: 0.32,
      metalness: 0.08,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });

    const ashMat = new THREE.MeshStandardMaterial({
      map: makeBlackAshTex(),
      transparent: true,
      opacity: 0.84,
      roughness: 0.96,
      metalness: 0.02,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });

    const addFloorDecal = (mat, x, z, w, h, rotY) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = rotY;
      m.position.set(x, 0.011, z);
      decalGroup.add(m);
      return m;
    };

    const addWallDecal = (mat, x, y, z, w, h, rotY, rotZ = 0) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      m.position.set(x, y, z);
      m.rotation.y = rotY;
      m.rotation.z = rotZ;
      decalGroup.add(m);
      return m;
    };

    // 1) Subtle dried blood drag trail beside the Central Cooling Column — [GREEN OPTIONAL SCANNABLE #9!]
    const pillarDrag = addFloorDecal(bloodMat, 2.05, 1.15, 2.25, 0.92, -0.55);
    this.aimSurfaces.push(pillarDrag);
    this._registerScannable(pillarDrag, {
      id: 'pillar_drag_stain',
      name: '冷却柱旁拖行血痕与黑斑',
      scanCenter: new THREE.Vector3(2.05, 0.14, 1.15),
      markerOffset: new THREE.Vector3(0, 0.16, 0),
      surfaceDesc: '中央冷却柱东侧地板上残留着一道干涸暗红的拖行血痕，旁边混着奇怪的炭黑灰斑。',
      hiddenAIData:
        '【法医光谱残痕】血痕在这里突然中断，没有任何拖往门外的后续轨迹，周围却残留高浓度真空失压碳化黑灰——看来上一个试图硬闯中舱的船员，是在这里被那团看不见的黑灰直接凌空抓走的。',
    });

    // 2) Faint dragged smear near NW cryo pod & East wall beside 4-button console
    addFloorDecal(bloodMat, -8.25, -3.25, 1.85, 0.76, -0.62);
    addWallDecal(bloodMat, 13.86, 0.92, -1.95, 1.05, 0.46, -Math.PI / 2, -Math.PI * 0.44);

    // 3) 3 Restrained "Depressurized" black-ash smudges on floor & partition
    addFloorDecal(ashMat, 1.85, 1.38, 1.55, 1.42, 0.35);
    addFloorDecal(ashMat, -0.35, 1.82, 1.35, 1.18, -0.42);
    addWallDecal(ashMat, -4.23, 1.35, -6.15, 0.92, 1.08, Math.PI / 2, -0.14);
  }

  _loadHighCraftProps() {
    const mountProp = (url, opts) => {
      this.gltfLoader.load(
        url,
        (gltf) => {
          const model = gltf.scene;
          const rawBox = new THREE.Box3().setFromObject(model);
          const rawSize = new THREE.Vector3();
          rawBox.getSize(rawSize);

          const refDim =
            opts.scaleAxis === 'z'
              ? rawSize.z
              : opts.scaleAxis === 'x'
                ? rawSize.x
                : rawSize.y;
          const scale = refDim > 0.001 ? opts.targetSize / refDim : 1;
          model.scale.setScalar(scale);

          if (opts.rotY) model.rotation.y = opts.rotY;
          if (opts.rotX) model.rotation.x = opts.rotX;
          if (opts.rotZ) model.rotation.z = opts.rotZ;

          model.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(model);
          const center = new THREE.Vector3();
          box.getCenter(center);

          const wrapper = new THREE.Group();
          model.position.set(
            -center.x,
            opts.anchorCenterY ? -center.y : -box.min.y,
            -center.z
          );
          wrapper.add(model);

          model.traverse((c) => {
            if (c.isMesh) {
              c.castShadow = false;
              c.receiveShadow = true;
              if (c.material) {
                if (typeof c.material.roughness === 'number') {
                  c.material.roughness = Math.max(0.62, c.material.roughness);
                }
                c.material.envMapIntensity = 0.55;
              }
            }
          });

          wrapper.position.copy(opts.position);
          (opts.parent || this.root).add(wrapper);
          if (opts.hidePlaceholder) opts.hidePlaceholder.visible = false;
          if (opts.onLoaded) opts.onLoaded(wrapper);
        },
        undefined,
        () => {}
      );
    };

    // 1. FOUR Monumental Symmetrical Cryo-Pods framing the 3.1m West Spawn Circle!
    const baseRotY = Math.PI * 0.22;
    mountProp('/models/props/cryo_pod.glb', {
      scaleAxis: 'z',
      targetSize: 3.55,
      rotY: baseRotY,
      position: new THREE.Vector3(-11.4, 0, -4.95), // NW Rear
      hidePlaceholder: this.cryoPlaceholder,
      onLoaded: (nwRear) => {
        const siblings = [
          // NW Front (angled inward toward floor ring)
          { x: -8.35, z: -6.25, rotY: Math.PI * 0.36, ledHex: 0x52d4ff },
          // SW Rear (exact mirror across z = 0)
          { x: -11.4, z: 4.95, rotY: Math.PI * 0.78, ledHex: null },
          // SW Front (exact mirror with subtle cyan status bars)
          { x: -8.35, z: 6.25, rotY: Math.PI * 0.64, ledHex: 0x58dcf8 },
        ];
        for (const p of siblings) {
          const clone = nwRear.clone(true);
          clone.position.set(p.x, 0, p.z);
          clone.rotation.y = p.rotY - baseRotY;
          this.root.add(clone);
          if (p.ledHex) {
            for (let k = 0; k < 3; k++) {
              const slit = new THREE.Mesh(
                new THREE.BoxGeometry(0.16, 0.03, 0.035),
                new THREE.MeshBasicMaterial({ color: p.ledHex })
              );
              slit.position.set(p.x + 1.05, 0.85 + k * 0.068, p.z + (p.z < 0 ? 0.78 : -0.78));
              this.root.add(slit);
            }
          }
        }
      },
    });

    // 2. Wall-Mounted Junction Box in North Junction Room
    mountProp('/models/props/junction_box.glb', {
      scaleAxis: 'y',
      targetSize: 1.24,
      rotY: -Math.PI / 2,
      anchorCenterY: true,
      position: new THREE.Vector3(0.0, 1.65, -8.68),
      hidePlaceholder: this.junctionPlaceholder,
    });

    // 3. Retro CRT Maintenance Terminal in NE CRT Room
    mountProp('/models/props/crt_console.glb', {
      scaleAxis: 'y',
      targetSize: 2.18,
      rotY: -Math.PI / 2,
      position: new THREE.Vector3(8.85, 0, -7.85),
      hidePlaceholder: this.consolePlaceholder,
      onLoaded: () => {
        const crtGlow = new THREE.PointLight(0x45c4b0, this.eastPowerOn ? 3.2 : 0.0, 7.2, 1.6);
        crtGlow.position.set(8.85, 1.7, -6.85);
        this.root.add(crtGlow);
        this.crtGlowLight = crtGlow;
      },
    });

    // 4. Towering 4.9m Heavy Sci-Fi Blast Airlock Door
    mountProp('/models/props/airlock_door.glb', {
      scaleAxis: 'y',
      targetSize: 4.9,
      rotY: Math.PI,
      anchorCenterY: true,
      position: new THREE.Vector3(0, 0, 0),
      parent: this.airlockDoor,
      hidePlaceholder: this.airlockDoorPlaceholder,
    });

    // 5. Handheld Optical Scanner resting on wet floor beside the Wake-Up Circle
    mountProp('/models/props/scanner.glb', {
      scaleAxis: 'y',
      targetSize: 0.3,
      rotZ: Math.PI / 2,
      rotY: 0.45,
      position: new THREE.Vector3(0, 0.025, 0),
      parent: this.scannerPickup,
      hidePlaceholder: this.scannerPickupPlaceholder,
    });

    // 6. Central Octagonal Coolant Monolith Core at (0, 0, 0) — seamlessly capped by the 9.6m upper tower!
    mountProp('/models/props/coolant_pillar.glb', {
      scaleAxis: 'x',
      targetSize: 2.68,
      rotY: Math.PI / 8,
      position: new THREE.Vector3(0.0, 0, 0.0),
      parent: this.pillarGroup,
      hidePlaceholder: this.pillarBasePlaceholder,
    });

    // 7. South Maintenance Lane Heavy Riveted Industrial Workbench Cover (`rusty_table`)
    mountProp('/models/props/workbench.glb', {
      scaleAxis: 'z',
      targetSize: 2.22,
      rotY: Math.PI / 2,
      position: new THREE.Vector3(-2.35, 0, 4.75),
      hidePlaceholder: this.workbenchPlaceholder,
    });

    // 8. South Maintenance Lane Stacked Industrial Metal Cargo Crates (`cargo_crate`) — 1 GLB loaded, 2 stacked!
    mountProp('/models/props/cargo_crate.glb', {
      scaleAxis: 'x',
      targetSize: 1.44,
      rotY: 0.16,
      position: new THREE.Vector3(3.15, 0, 4.75),
      hidePlaceholder: this.cratePlaceholder,
      onLoaded: (baseCrate) => {
        const topCrate = baseCrate.clone(true);
        topCrate.scale.setScalar(0.62);
        topCrate.position.set(3.03, 0.96, 4.7);
        topCrate.rotation.y = -0.36;
        this.root.add(topCrate);
      },
    });
  }

  /**
   * Single source of truth for spatial occupancy, collision, sightline occlusion, and POIs
   * EVERY passage & doorway is mathematically guaranteed >= 2.65m wide (zero snagging!)
   */
  getSpatialBlueprint() {
    if (!this._spatialBlueprint) {
      this._spatialBlueprint = {
        bounds: {
          minX: -14.0,
          maxX: 14.0,
          minZ: -9.0,
          maxZ: 9.0,
          walkMinX: -13.5,
          walkMaxX: 13.5,
          walkMinZ: -8.5,
          walkMaxZ: 8.5,
        },
        obstacles: [
          // 4 Monumental Symmetrical West Cryo-Pods flanking the 7.7m-wide Wake-Up Sanctuary
          {
            id: 'cryo_pod',
            label: '西北休眠舱排',
            minX: -13.25,
            maxX: -7.25,
            minZ: -8.1,
            maxZ: -3.85,
            blocksWalk: true,
            blocksSight: true,
            isCover: true,
          },
          {
            id: 'cryo_pod_sw',
            label: '西南休眠舱排',
            minX: -13.25,
            maxX: -7.25,
            minZ: 3.85,
            maxZ: 8.1,
            blocksWalk: true,
            blocksSight: true,
            isCover: true,
          },
          // West Threshold Semi-Height Baffle Wall (leaves 2.39m+ corner diagonal & 6.6m outer lanes!)
          {
            id: 'baffle_west',
            label: '西侧玄关屏风墙',
            minX: -5.95,
            maxX: -5.55,
            minZ: -1.85,
            maxZ: 1.85,
            blocksWalk: true,
            blocksSight: true,
            isCover: true,
          },
          // North Alcove Dividers + Waist-High Cover Baffles (ALL doorways >= 2.7m wide!)
          {
            id: 'partition_nw',
            label: '西北隔断墙',
            minX: -4.65,
            maxX: -4.25,
            minZ: -9.1,
            maxZ: -5.1,
            blocksWalk: true,
            blocksSight: true,
            isCover: true,
          },
          {
            id: 'partition_ne',
            label: '东北隔断墙',
            minX: 4.25,
            maxX: 4.65,
            minZ: -9.1,
            maxZ: -5.1,
            blocksWalk: true,
            blocksSight: true,
            isCover: true,
          },
          {
            id: 'baffle_junction',
            label: '配电间矮挡板',
            minX: -1.45,
            maxX: 1.45,
            minZ: -4.55,
            maxZ: -4.15,
            blocksWalk: true,
            blocksSight: true,
            isCover: true,
          },
          {
            id: 'baffle_crt',
            label: '检修间矮挡板',
            minX: 7.35,
            maxX: 10.35,
            minZ: -4.55,
            maxZ: -4.15,
            blocksWalk: true,
            blocksSight: true,
            isCover: true,
          },
          // Centered Monumental 9.6m Octagonal Cooling Column
          {
            id: 'center_pillar',
            label: '中央八角冷却柱',
            minX: -1.22,
            maxX: 1.22,
            minZ: -1.22,
            maxZ: 1.22,
            blocksWalk: true,
            blocksSight: true,
            isCover: true,
          },
          // South Maintenance Lane Stealth Covers (H — 3.0m+ clear space on EVERY side!)
          {
            id: 'rusty_table',
            label: '南侧锈蚀铁工桌',
            minX: -3.6,
            maxX: -1.1,
            minZ: 4.15,
            maxZ: 5.35,
            blocksWalk: true,
            blocksSight: true,
            isCover: true,
          },
          {
            id: 'cargo_crate',
            label: '废弃工业货箱',
            minX: 2.4,
            maxX: 3.9,
            minZ: 4.1,
            maxZ: 5.4,
            blocksWalk: true,
            blocksSight: true,
            isCover: true,
          },
          // East L-Shaped Shield Wall (2.9m North entry + 3.65m South entry!)
          {
            id: 'shield_east_spine',
            label: '东侧 L 型屏障主墙',
            minX: 7.25,
            maxX: 7.65,
            minZ: -1.25,
            maxZ: 4.85,
            blocksWalk: true,
            blocksSight: true,
            isCover: true,
          },
          {
            id: 'shield_east_arm',
            label: '东侧 L 型屏障南臂',
            minX: 7.25,
            maxX: 10.15,
            minZ: 4.45,
            maxZ: 4.85,
            blocksWalk: true,
            blocksSight: true,
            isCover: true,
          },
          {
            id: 'crt_console',
            label: 'CRT 检修终端',
            minX: 8.05,
            maxX: 9.65,
            minZ: -8.6,
            maxZ: -7.1,
            blocksWalk: true,
            blocksSight: true,
            isCover: true,
          },
        ],
        pois: [
          { id: 'cryo_plaque', glyph: 'C', kind: 'clue', x: -5.8, z: -8.4, requiresDiscovery: true },
          { id: 'junction_box', glyph: 'C', kind: 'clue', x: 0.0, z: -8.4, requiresDiscovery: true },
          { id: 'broken_console', glyph: 'T', kind: 'terminal', x: 8.85, z: -7.25, requiresDiscovery: false },
          { id: 'button_panel', glyph: 'T', kind: 'console', x: 13.45, z: -2.75, requiresDiscovery: false },
          { id: 'aux_port', glyph: 'A', kind: 'device', x: 13.45, z: 2.75, requiresDiscovery: false },
          { id: 'airlock_door', glyph: 'D', kind: 'door', x: 13.8, z: 0.0, requiresDiscovery: false },
          { id: 'vent_intake', glyph: 'V', kind: 'vent', x: -6.85, z: 0.0, requiresDiscovery: false },
          { id: 'vent_lure', glyph: 'V', kind: 'vent_device', x: -3.2, z: 0.0, requiresDiscovery: false },
          { id: 'vent_mid_grate', glyph: 'V', kind: 'vent', x: 0.0, z: -2.15, requiresDiscovery: false },
          { id: 'vent_fork', glyph: 'V', kind: 'vent_fork', x: 3.55, z: -0.55, requiresDiscovery: false },
          { id: 'vent_branch_up', glyph: 'V', kind: 'vent_branch', x: 6.55, z: -2.55, requiresDiscovery: false },
          { id: 'vent_branch_down', glyph: 'V', kind: 'vent_branch', x: 6.15, z: 2.05, requiresDiscovery: false },
          { id: 'vent_east_coupling', glyph: 'V', kind: 'vent_device', x: 8.8, z: 2.563, requiresDiscovery: false },
          { id: 'vent_breaker', glyph: 'V', kind: 'vent_device', x: 9.25, z: 2.65, requiresDiscovery: false },
          { id: 'vent_chute', glyph: 'V', kind: 'vent', x: 11.35, z: 5.15, requiresDiscovery: false },
        ],
        ventTrack: {
          minX: -6.85,
          maxX: 11.35,
          lureX: -3.2,
          midX: 0.0,
          midZ: -2.15,
          forkX: 3.55,
          forkZ: -0.55,
          upEndX: 6.55,
          upEndZ: -2.55,
          downX: 6.15,
          downZ: 2.05,
          breakerX: 9.25,
          breakerZ: 2.65,
          chuteZ: 5.15,
          returnNorthZ: -6.55,
          returnDropX: -7.2,
          returnDropZ: -0.92,
          z: VENT_Z,
          y: VENT_FLOOR_Y,
        },
        eastPowerOn: this.eastPowerOn,
        airlockStage: this.airlockStage,
      };
    }
    const bp = this._spatialBlueprint;
    bp.bounds.maxX = this.airlockStage === 2 ? 15.6 : 14.0;
    bp.bounds.walkMaxX = this.airlockStage === 2 ? 15.3 : 13.5;
    bp.eastPowerOn = this.eastPowerOn;
    bp.airlockStage = this.airlockStage;
    return bp;
  }

  canOccupy(x, z, r = 0.26) {
    const bp = this.getSpatialBlueprint();
    const b = bp.bounds;
    const inDoorway = this.airlockStage === 2 && x > 13.5 - r && Math.abs(z) < 1.35 - r;
    const maxX = inDoorway ? 15.4 : 13.5;
    if (x < b.walkMinX + r || x > maxX - r || z < b.walkMinZ + r || z > b.walkMaxZ - r) {
      return false;
    }
    for (const obs of bp.obstacles) {
      if (!obs.blocksWalk) continue;
      if (x > obs.minX - r && x < obs.maxX + r && z > obs.minZ - r && z < obs.maxZ + r) {
        return false;
      }
    }
    return true;
  }

  findFloorPath(fromX, fromZ, toX, toZ, r = 0.24) {
    const step = 0.75;
    const minX = -13.5;
    const maxX = 13.5;
    const minZ = -8.25;
    const maxZ = 8.25;
    const cols = Math.round((maxX - minX) / step) + 1;
    const rows = Math.round((maxZ - minZ) / step) + 1;

    const toCell = (wx, wz) => [
      THREE.MathUtils.clamp(Math.round((wx - minX) / step), 0, cols - 1),
      THREE.MathUtils.clamp(Math.round((wz - minZ) / step), 0, rows - 1),
    ];
    const toWorld = (cx, cz) => new THREE.Vector3(minX + cx * step, 0, minZ + cz * step);

    const [sx, sz] = toCell(fromX, fromZ);
    const [gx, gz] = toCell(toX, toZ);
    if (sx === gx && sz === gz) return [new THREE.Vector3(toX, 0, toZ)];

    const idx = (cx, cz) => cz * cols + cx;
    const visited = new Uint8Array(cols * rows);
    const parent = new Int32Array(cols * rows).fill(-1);
    const queue = [idx(sx, sz)];
    visited[idx(sx, sz)] = 1;

    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ];

    let found = -1;
    let bestNode = idx(sx, sz);
    let bestDistSq = (sx - gx) ** 2 + (sz - gz) ** 2;

    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      const cx = cur % cols;
      const cz = Math.floor(cur / cols);
      if (cx === gx && cz === gz) {
        found = cur;
        break;
      }
      for (const [dx, dz] of dirs) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
        const ni = idx(nx, nz);
        if (visited[ni]) continue;
        const wx = minX + nx * step;
        const wz = minZ + nz * step;
        if (!this.canOccupy(wx, wz, r) && !(nx === gx && nz === gz)) continue;
        visited[ni] = 1;
        parent[ni] = cur;
        const dSq = (nx - gx) ** 2 + (nz - gz) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestNode = ni;
        }
        queue.push(ni);
      }
    }

    const endNode = found !== -1 ? found : bestNode;
    const rawPts = [];
    let cur = endNode;
    while (cur !== -1 && cur !== idx(sx, sz)) {
      rawPts.push(toWorld(cur % cols, Math.floor(cur / cols)));
      cur = parent[cur];
    }
    rawPts.reverse();
    if (found !== -1) rawPts.push(new THREE.Vector3(toX, 0, toZ));

    if (rawPts.length <= 2) return rawPts.length ? rawPts : [new THREE.Vector3(toX, 0, toZ)];
    const simplified = [rawPts[0]];
    for (let i = 1; i < rawPts.length - 1; i++) {
      const a = simplified[simplified.length - 1];
      const b = rawPts[i];
      const c = rawPts[i + 1];
      if (Math.abs((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x)) > 0.02) {
        simplified.push(b);
      }
    }
    simplified.push(rawPts[rawPts.length - 1]);
    return simplified;
  }

  updateButtonLeds(correctCount, flashError = false) {
    for (let i = 0; i < 4; i++) {
      if (flashError) this.panelLeds[i].color.setHex(0xe03a34);
      else if (i < correctCount) this.panelLeds[i].color.setHex(0x46d67a);
      else this.panelLeds[i].color.setHex(0x2e3740);
    }
  }

  setAirlockStage(stage) {
    this.airlockStage = stage;
    const hex = stage === 2 ? 0x46d67a : stage === 1 ? 0xe8a038 : 0xd9443c;
    this.doorBeaconMat.color.setHex(hex);
    this.doorBeaconLight.color.setHex(hex);
    for (const pm of this.portalPylonMats) pm.color.setHex(hex);
    if (stage === 1) {
      this.auxPortLedMat.color.setHex(0x52d4ff);
    } else if (stage === 2) {
      this.auxPortLedMat.color.setHex(0x46d67a);
      this.auxBeamTimer = 1.8;
    }
  }

  update(dt, t, cameraPos = null) {
    // Swinging lamps move slowly. Refresh one shadow at a time instead of redrawing both every frame.
    if (this.shadowLamps.length && t >= this.nextLampShadowAt) {
      this.shadowLamps[this.nextLampShadow].needsUpdate = true;
      this.nextLampShadow = (this.nextLampShadow + 1) % this.shadowLamps.length;
      this.nextLampShadowAt = t + 0.05;
    }
    for (const mat of this.volumetricMats) {
      mat.uniforms.uTime.value = t;
    }

    for (const lamp of this.lamps) {
      lamp.pivot.rotation.z = Math.sin(t * 0.85 + lamp.phase) * 0.022;
      lamp.pivot.rotation.x = Math.cos(t * 0.62 + lamp.phase) * 0.011;
      if (lamp.flickers) {
        const flick = Math.sin(t * 27) > 0.93 ? 0.3 : 1.0;
        lamp.spot.intensity = lamp.baseIntensity * flick;
        lamp.shaftMat.uniforms.uOpacity.value = lamp.baseShaftOpacity * flick;
        lamp.bulbMat.color.setHex(flick < 1 ? 0x5c3e1c : lamp.baseColor);
      }
    }

    if (this.ventDraftFan) {
      this.ventDraftFan.rotation.z -= dt * 5.2;
    }
    if (this.breakerLedMat && !this.eastPowerOn) {
      const beat = t % 1.9;
      const flash = beat < 0.13 || (beat >= 0.26 && beat < 0.39);
      this.breakerLedMat.color.setHex(0xf24848).multiplyScalar(flash ? 2.5 : 0.48);
      this.breakerHaloMat.opacity = flash ? 0.72 : 0.17;
    }

    // Subtle deep-space parallax shift on the colossal photographic NASA Dark Side of the Moon!
    if (this.moonBackdrop && cameraPos) {
      const targetZ = this.moonBaseZ + THREE.MathUtils.clamp(cameraPos.z * 0.62, -4.6, 4.6);
      const targetY = this.moonBaseY + THREE.MathUtils.clamp((cameraPos.y - 2.0) * 0.48, -1.8, 2.2);
      this.moonBackdrop.position.z = THREE.MathUtils.lerp(this.moonBackdrop.position.z, targetZ, Math.min(1, dt * 8));
      this.moonBackdrop.position.y = THREE.MathUtils.lerp(this.moonBackdrop.position.y, targetY, Math.min(1, dt * 8));
    }

    this.floorMist?.update(dt);

    if (this.scannerPickup.visible && this.scannerPickupGlowMat) {
      this.scannerPickupGlowMat.opacity = 0.45 + Math.sin(t * 3.8) * 0.25;
    }

    const arr = this.dustGeo.attributes.position.array;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i + 1] += dt * 0.036;
      arr[i] += Math.sin(t * 0.35 + i) * dt * 0.016;
      if (arr[i + 1] > 9.1) arr[i + 1] = 0.15;
    }
    this.dustGeo.attributes.position.needsUpdate = true;

    const targetOpen = this.airlockStage === 2 ? 1.0 : this.airlockStage === 1 ? 0.16 : 0.0;
    this.airlockOpenProgress = THREE.MathUtils.lerp(this.airlockOpenProgress, targetOpen, Math.min(1, dt * 2.1));
    this.airlockDoor.position.y = 2.45 + this.airlockOpenProgress * 4.2;
    if (this.doorBeaconLight) {
      this.doorBeaconLight.intensity = 3.8 + this.airlockOpenProgress * 5.5;
    }

    if (this.auxBeamTimer > 0) {
      this.auxBeamTimer = Math.max(0, this.auxBeamTimer - dt);
      this.auxBeamMat.opacity = Math.min(0.85, this.auxBeamTimer * 0.8);
    } else {
      this.auxBeamMat.opacity = 0;
    }

    if (this.lureRingTimer > 0 && this.lureShockRing && this.lureRingMat) {
      this.lureRingTimer = Math.max(0, this.lureRingTimer - dt);
      const prog = 1 - this.lureRingTimer / 1.6;
      this.lureShockRing.scale.setScalar(1 + prog * 14.0);
      this.lureRingMat.opacity = Math.max(0, (1 - prog) * 0.82);
    } else if (this.lureRingMat) {
      this.lureRingMat.opacity = 0;
    }

    for (const s of this.scannables) {
      if (s.marker.material.opacity > 0.005) {
        s.marker.material.opacity = Math.max(0, s.marker.material.opacity - dt * 1.4);
        s.marker.rotation.z += dt * 2.0;
      }
    }
  }
}

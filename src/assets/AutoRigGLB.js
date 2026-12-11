import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * AutoRiggedGLBPlayer (v2 — Full 18-Bone Rig with Elbows, Wrists, Hands & Pose Editor Support)
 * - Explicitly creates child Hand / Foot / HeadTip bones so SkeletonHelper clearly renders
 *   every segment (UpperArm -> Elbow/Forearm -> Hand, Thigh -> Knee/Shin -> Foot).
 * - Supports live interactive bone editing (manual gizmo + sliders), localStorage persistence,
 *   JSON export, AND true First-Person body mode (collapsing neck/head cleanly so you see your
 *   real Tripo3D arms holding the flashlight and cradling the Kimi Orb!).
 */

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

const STORAGE_KEY = 'kimi_horror_tripo_poses_v3';

const PLAYER_CLIPS = {
  Explore_Idle: 'explore_idle',
  Explore_Walk: 'explore_walk',
  Explore_Jog: 'explore_jog',
  Crouch_Idle: 'crouch_idle',
  Crouch_Move: 'crouch_move',
  Carry_Move: 'carry_move',
  Startled_Recoil: 'creature_recoil',
  Scanner_Pickup: 'scanner_pickup',
  Scanner_Raise: 'scanner_raise',
  Scanner_Lower: 'scanner_lower',
  Scanner_Lowered: 'scanner_lowered',
  Scanner_To_Ball: 'scanner_to_ball',
  Scanner_Walk: 'scanner_walk',
  Scanner_Jog: 'scanner_jog',
  Scanner_Lowered_Walk: 'scanner_lowered_walk',
  Scanner_Lowered_Jog: 'scanner_lowered_jog',
  Scanner_Crouch_Idle: 'scanner_crouch_idle',
  Scanner_Crouch_Move: 'scanner_crouch_move',
  Scanner_Lowered_Crouch_Idle: 'scanner_lowered_crouch_idle',
  Scanner_Lowered_Crouch_Move: 'scanner_lowered_crouch_move',
};

export const EDITABLE_BONES = [
  { key: 'rUpperArm', label: '右肩 (右上臂)' },
  { key: 'rForearm', label: '右肘 (右前臂)' },
  { key: 'rHand', label: '右手腕 (握灯)' },
  { key: 'lUpperArm', label: '左肩 (左上臂)' },
  { key: 'lForearm', label: '左肘 (左前臂)' },
  { key: 'lHand', label: '左手腕' },
  { key: 'chest', label: '胸腔 (Chest)' },
  { key: 'spine', label: '脊柱 (Spine)' },
  { key: 'head', label: '头部 (Head)' },
  { key: 'flashlight', label: '手电筒握姿', allowTranslate: true },
  { key: 'carryAnchor', label: '抱球位置', allowTranslate: true },
];

export function getDefaultPosePresets(hasAuthoredScannerSocket = false) {
  return {
    idle: {
      spine: [0.02, 0, 0],
      chest: [0.02, 0, 0],
      head: [0.08, 0, 0],
      lUpperArm: [0.08, 0.05, -0.45],
      lForearm: [-0.22, 0, 0.16],
      lHand: [0, 0, 0],
      rUpperArm: [-0.72, -0.18, 0.34],
      rForearm: [-0.68, 0.22, -0.16],
      rHand: [0.18, 0, 0],
      flashlightRot: hasAuthoredScannerSocket ? [0, 0, 0] : [-1.57, 0, 0],
      flashlightPos: hasAuthoredScannerSocket ? [0, 0, 0] : [0.016, -0.016, -0.018],
    },
    carry: {
      spine: [-0.03, 0, 0],
      chest: [-0.02, 0, 0],
      head: [0.22, 0, 0],
      lUpperArm: [-0.68, 0.38, -0.42],
      lForearm: [-0.78, -0.28, 0.32],
      lHand: [0.1, -0.18, 0],
      rUpperArm: [-0.68, -0.38, 0.42],
      rForearm: [-0.78, 0.28, -0.32],
      rHand: [0.1, 0.18, 0],
      carryAnchorPos: [0, -0.016, 0.34],
    },
  };
}

export class AutoRiggedGLBPlayer {
  constructor(gltf) {
    this.root = new THREE.Group();
    this.root.name = 'TripoRiggedProtagonist';
    this.pose = 'idle'; // 'idle' | 'walk' | 'carry'
    this.time = 0;
    this.flashlightOn = true;
    this.isAutoRigged = false;
    this.manualEditMode = false;
    this.fpBodyMode = false;
    this.skeletonHelper = null;
    this.mixer = null;
    this.bones = {};

    // Realistic Third-Person human scale (1.62m tall inside our 4.65m enclosed industrial bay!)
    const H = 1.62;
    this.height = H;

    let existingSkinned = null;
    gltf.scene.traverse((obj) => {
      if (obj.isSkinnedMesh) existingSkinned = obj;
    });

    if (existingSkinned) {
      this._setupPreRigged(gltf, H);
    }
    this.posePresets = this._loadSavedPresets();
    if (!existingSkinned) {
      this._setupAutoRigged(gltf, H);
    }

    this._buildFlashlight();
    this.applyPresetImmediately(this.pose);
  }

  _loadSavedPresets() {
    const hasAuthoredScannerSocket = Boolean(this.blenderSockets?.flashlight);
    const defaults = getDefaultPosePresets(hasAuthoredScannerSocket);
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      const idle = { ...defaults.idle, ...parsed.idle };
      if (hasAuthoredScannerSocket) {
        // Old saves can contain the previous defaults along with unrelated pose edits.
        const previous = getDefaultPosePresets().idle;
        for (const key of ['flashlightRot', 'flashlightPos']) {
          const saved = parsed.idle?.[key];
          if (saved?.length === 3 && previous[key].every((value, i) => value === saved[i])) {
            idle[key] = defaults.idle[key];
          }
        }
      }
      return {
        idle,
        carry: { ...defaults.carry, ...(parsed.carry || {}) },
      };
    } catch {
      return defaults;
    }
  }

  savePresetsToStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.posePresets));
    } catch {
      // ignore storage errors
    }
  }

  resetCurrentPreset() {
    const defaults = getDefaultPosePresets(Boolean(this.blenderSockets?.flashlight));
    const slot = this.pose === 'carry' ? 'carry' : 'idle';
    this.posePresets[slot] = structuredClone(defaults[slot]);
    this.savePresetsToStorage();
    this.applyPresetImmediately(slot);
  }

  _setupPreRigged(gltf, H) {
    const model = gltf.scene;
    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    box.getSize(size);
    const scale = size.y > 0.001 ? H / size.y : 1;
    model.scale.setScalar(scale);

    const sBox = new THREE.Box3().setFromObject(model);
    const sCenter = new THREE.Vector3();
    sBox.getCenter(sCenter);
    model.position.set(-sCenter.x, -sBox.min.y, -sCenter.z);

    let skinnedRef = null;
    this.executionBones = new Map();
    this.blenderSockets = { flashlight: null, carry: null };
    this.actions = {};
    this.currentAction = null;

    model.traverse((c) => {
      if (c.isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
        c.frustumCulled = false;
      }
      if (c.isSkinnedMesh && !skinnedRef) skinnedRef = c;
      if (c.isBone) {
        const lower = c.name.toLowerCase();
        const limb = lower.replace(/[._]/g, '');
        if (/^(upperarm|forearm|thigh|shin)[lr]$/.test(limb)) this.executionBones.set(limb, c);
        if (lower === 'neck' || lower.includes('neck')) this.bones.neck = c;
        if (lower === 'head' || lower.includes('head')) this.bones.head = c;
        if (lower === 'chest' || lower.includes('spine2') || lower.includes('chest')) this.bones.chest = c;
        if (lower === 'hand.r' || lower === 'hand_r' || lower === 'righthand') this.bones.rHand = c;
        if (lower === 'hand.l' || lower === 'hand_l' || lower === 'lefthand') this.bones.lHand = c;
      }
      const n = c.name.toLowerCase();
      if (n.includes('flashlightsocket')) this.blenderSockets.flashlight = c;
      if (n.includes('carryanchor')) this.blenderSockets.carry = c;
    });

    this.root.add(model);

    if (skinnedRef) {
      this.skeletonHelper = new THREE.SkeletonHelper(skinnedRef);
      this.skeletonHelper.visible = false;
      this.root.add(this.skeletonHelper);
    }

    this.clipNames = [];
    this.rightArmOverlayAction = null;

    if (gltf.animations && gltf.animations.length > 0) {
      this.mixer = new THREE.AnimationMixer(model);

      let rawIdleClip = null;
      let rawWalkClip = null;
      let rawCarryClip = null;

      for (const clip of gltf.animations) {
        this.clipNames.push(clip.name);
        if (Object.hasOwn(PLAYER_CLIPS, clip.name)) {
          this.actions[PLAYER_CLIPS[clip.name]] = this.mixer.clipAction(clip);
          continue;
        }
        const key = clip.name.toLowerCase();
        if (key.includes('flashlight') || key.includes('idle') || key.includes('ready')) {
          rawIdleClip = clip;
        } else if (key.includes('walk') || key.includes('run')) {
          rawWalkClip = clip;
        } else if (key.includes('carry') || key.includes('ball') || key.includes('hold')) {
          rawCarryClip = clip;
        }
      }

      // Layer mask helper: matches right shoulder/arm/hand/fingers (works with both "UpperArm.R" and sanitized "UpperArmR" / "Hand_R")
      const isRightArmTrack = (trackName) => {
        const node = trackName.replace(/\.(position|quaternion|scale)$/, '').toLowerCase();
        if (node.includes('flashlightsocket')) return true;
        return /(shoulder|upperarm|forearm|hand|thumb|index|middle|ring|pinky).*r$/.test(node);
      };

      if (rawIdleClip) {
        this.actions.idle = this.mixer.clipAction(rawIdleClip);
      }
      if (rawCarryClip) {
        this.actions.carry = this.mixer.clipAction(rawCarryClip);
      }

      if (rawWalkClip && rawIdleClip) {
        // Strip right-arm & right-finger tracks from walk so the curled hand NEVER opens while walking!
        const walkNoRightArm = new THREE.AnimationClip(
          rawWalkClip.name + '_LayeredBase',
          rawWalkClip.duration,
          rawWalkClip.tracks.filter((tr) => !isRightArmTrack(tr.name))
        );
        const rightArmHoldClip = new THREE.AnimationClip(
          rawIdleClip.name + '_RightArmMask',
          rawIdleClip.duration,
          rawIdleClip.tracks.filter((tr) => isRightArmTrack(tr.name))
        );
        this.actions.walk = this.mixer.clipAction(walkNoRightArm);
        if (rightArmHoldClip.tracks.length > 0) {
          this.rightArmOverlayAction = this.mixer.clipAction(rightArmHoldClip);
        }
      } else if (rawWalkClip) {
        this.actions.walk = this.mixer.clipAction(rawWalkClip);
      }

      const first = this.actions.explore_idle || this.actions.idle || this.mixer.clipAction(gltf.animations[0]);
      first.play();
      this.currentAction = first;
    }

    if (this.blenderSockets.carry) {
      this.carryAnchor = this.blenderSockets.carry;
    } else {
      this.carryAnchor = new THREE.Group();
      this.carryAnchor.position.set(0, H * 0.62, 0.34);
      this.root.add(this.carryAnchor);
    }
  }

  _setupAutoRigged(gltf, H) {
    let sourceMesh = null;
    gltf.scene.traverse((obj) => {
      if (obj.isMesh && !sourceMesh) sourceMesh = obj;
    });
    if (!sourceMesh) return;

    this.isAutoRigged = true;

    const geo = sourceMesh.geometry.clone();
    geo.computeBoundingBox();
    const rawBox = geo.boundingBox;
    const rawSize = new THREE.Vector3();
    const rawCenter = new THREE.Vector3();
    rawBox.getSize(rawSize);
    rawBox.getCenter(rawCenter);

    // Detect A-pose arm span along Z vs X, and find forward toe direction
    let rotY = 0;
    if (rawSize.z > rawSize.x * 1.35) {
      const posAttr = geo.attributes.position;
      const footMaxY = rawBox.min.y + rawSize.y * 0.06;
      let minFootX = Infinity;
      let maxFootX = -Infinity;
      const ankleMinY = rawBox.min.y + rawSize.y * 0.07;
      const ankleMaxY = rawBox.min.y + rawSize.y * 0.14;
      let ankleXSum = 0;
      let ankleCount = 0;

      for (let i = 0; i < posAttr.count; i += 4) {
        const y = posAttr.getY(i);
        const x = posAttr.getX(i);
        if (y <= footMaxY) {
          if (x < minFootX) minFootX = x;
          if (x > maxFootX) maxFootX = x;
        } else if (y >= ankleMinY && y <= ankleMaxY) {
          ankleXSum += x;
          ankleCount++;
        }
      }
      const ankleMeanX = ankleCount ? ankleXSum / ankleCount : 0;
      const forwardExtentPosX = maxFootX - ankleMeanX;
      const forwardExtentNegX = ankleMeanX - minFootX;
      rotY = forwardExtentPosX >= forwardExtentNegX ? -Math.PI / 2 : Math.PI / 2;
    }

    const scale = rawSize.y > 0.001 ? H / rawSize.y : 1;
    const bakeMatrix = new THREE.Matrix4()
      .makeScale(scale, scale, scale)
      .multiply(new THREE.Matrix4().makeRotationY(rotY))
      .multiply(new THREE.Matrix4().makeTranslation(-rawCenter.x, -rawBox.min.y, -rawCenter.z));

    geo.applyMatrix4(bakeMatrix);
    geo.computeBoundingBox();

    // --- Build Full 18-Bone Humanoid Skeleton (so Elbow, Wrist/Hand, Knee & Ankle ALL show up!) ---
    const bHips = new THREE.Bone();
    bHips.name = 'Hips';
    bHips.position.set(0, 0.47 * H, 0);

    const bSpine = new THREE.Bone();
    bSpine.name = 'Spine';
    bSpine.position.set(0, 0.09 * H, 0); // 0.56H
    bHips.add(bSpine);

    const bChest = new THREE.Bone();
    bChest.name = 'Chest';
    bChest.position.set(0, 0.10 * H, 0); // 0.66H
    bSpine.add(bChest);

    const bNeck = new THREE.Bone();
    bNeck.name = 'Neck';
    bNeck.position.set(0, 0.08 * H, 0); // 0.74H
    bChest.add(bNeck);

    const bHead = new THREE.Bone();
    bHead.name = 'Head';
    bHead.position.set(0, 0.06 * H, 0); // 0.80H
    bNeck.add(bHead);

    const bHeadTip = new THREE.Bone();
    bHeadTip.name = 'HeadTip';
    bHeadTip.position.set(0, 0.17 * H, 0); // 0.97H
    bHead.add(bHeadTip);

    // Character's Left Arm (+X): Shoulder -> Elbow (Forearm) -> Wrist (Hand) -> FingerTip
    const bLUpperArm = new THREE.Bone();
    bLUpperArm.name = 'LeftUpperArm';
    bLUpperArm.position.set(0.095 * H, 0.02 * H, 0); // (0.095H, 0.68H)
    bChest.add(bLUpperArm);

    const bLForearm = new THREE.Bone();
    bLForearm.name = 'LeftForearm'; // ELBOW JOINT!
    bLForearm.position.set(0.088 * H, -0.125 * H, 0); // (0.183H, 0.555H)
    bLUpperArm.add(bLForearm);

    const bLHand = new THREE.Bone();
    bLHand.name = 'LeftHand'; // WRIST / HAND JOINT!
    bLHand.position.set(0.068 * H, -0.115 * H, 0); // (0.251H, 0.44H)
    bLForearm.add(bLHand);

    const bLHandTip = new THREE.Bone();
    bLHandTip.name = 'LeftHandTip';
    bLHandTip.position.set(0.032 * H, -0.055 * H, 0);
    bLHand.add(bLHandTip);

    // Character's Right Arm (-X): Shoulder -> Elbow (Forearm) -> Wrist (Hand) -> FingerTip
    const bRUpperArm = new THREE.Bone();
    bRUpperArm.name = 'RightUpperArm';
    bRUpperArm.position.set(-0.095 * H, 0.02 * H, 0); // (-0.095H, 0.68H)
    bChest.add(bRUpperArm);

    const bRForearm = new THREE.Bone();
    bRForearm.name = 'RightForearm'; // ELBOW JOINT!
    bRForearm.position.set(-0.088 * H, -0.125 * H, 0); // (-0.183H, 0.555H)
    bRUpperArm.add(bRForearm);

    const bRHand = new THREE.Bone();
    bRHand.name = 'RightHand'; // WRIST / HAND JOINT!
    bRHand.position.set(-0.068 * H, -0.115 * H, 0); // (-0.251H, 0.44H)
    bRForearm.add(bRHand);

    const bRHandTip = new THREE.Bone();
    bRHandTip.name = 'RightHandTip';
    bRHandTip.position.set(-0.032 * H, -0.055 * H, 0);
    bRHand.add(bRHandTip);

    // Legs (with explicit Foot bones so shin segment draws cleanly!)
    const bLThigh = new THREE.Bone();
    bLThigh.name = 'LeftThigh';
    bLThigh.position.set(0.052 * H, -0.03 * H, 0); // 0.44H
    bHips.add(bLThigh);

    const bLShin = new THREE.Bone();
    bLShin.name = 'LeftShin';
    bLShin.position.set(0, -0.20 * H, 0); // 0.24H
    bLThigh.add(bLShin);

    const bLFoot = new THREE.Bone();
    bLFoot.name = 'LeftFoot';
    bLFoot.position.set(0, -0.19 * H, 0.02 * H); // 0.05H
    bLShin.add(bLFoot);

    const bRThigh = new THREE.Bone();
    bRThigh.name = 'RightThigh';
    bRThigh.position.set(-0.052 * H, -0.03 * H, 0);
    bHips.add(bRThigh);

    const bRShin = new THREE.Bone();
    bRShin.name = 'RightShin';
    bRShin.position.set(0, -0.20 * H, 0);
    bRThigh.add(bRShin);

    const bRFoot = new THREE.Bone();
    bRFoot.name = 'RightFoot';
    bRFoot.position.set(0, -0.19 * H, 0.02 * H);
    bRShin.add(bRFoot);

    const boneList = [
      bHips,        // 0
      bSpine,       // 1
      bChest,       // 2
      bNeck,        // 3
      bHead,        // 4
      bHeadTip,     // 5
      bLUpperArm,   // 6
      bLForearm,    // 7  (Left Elbow)
      bLHand,       // 8  (Left Wrist)
      bLHandTip,    // 9
      bRUpperArm,   // 10
      bRForearm,    // 11 (Right Elbow)
      bRHand,       // 12 (Right Wrist)
      bRHandTip,    // 13
      bLThigh,      // 14
      bLShin,       // 15 (Left Knee)
      bLFoot,       // 16 (Left Ankle)
      bRThigh,      // 17
      bRShin,       // 18 (Right Knee)
      bRFoot,       // 19 (Right Ankle)
    ];

    this.bones = {
      hips: bHips,
      spine: bSpine,
      chest: bChest,
      neck: bNeck,
      head: bHead,
      lUpperArm: bLUpperArm,
      lForearm: bLForearm,
      lHand: bLHand,
      rUpperArm: bRUpperArm,
      rForearm: bRForearm,
      rHand: bRHand,
      lThigh: bLThigh,
      lShin: bLShin,
      lFoot: bLFoot,
      rThigh: bRThigh,
      rShin: bRShin,
      rFoot: bRFoot,
    };

    // --- Region-Gated Smooth Humanoid Skinning with Elbow & Wrist Bands ---
    const pos = geo.attributes.position;
    const count = pos.count;
    const skinIndices = new Uint16Array(count * 4);
    const skinWeights = new Float32Array(count * 4);

    // Shoulder (0.095, 0.68) -> HandTip (0.275, 0.39)
    const shX = 0.095, shY = 0.68;
    const haX = 0.275, haY = 0.39;
    const armDx = haX - shX;
    const armDy = haY - shY;
    const armLenSq = armDx * armDx + armDy * armDy;

    for (let i = 0; i < count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const yF = vy / H;
      const axF = Math.abs(vx) / H;

      let i0 = 0, i1 = 0, i2 = 0, i3 = 0;
      let w0 = 1, w1 = 0, w2 = 0, w3 = 0;

      const armGate = yF < 0.59 ? 0.102 : 0.102 - (yF - 0.59) * 0.12;

      if (yF >= 0.725) {
        const tNeck = smoothstep(0.725, 0.76, yF);
        const tHead = smoothstep(0.76, 0.805, yF);
        i0 = 2; // Chest
        i1 = 3; // Neck
        i2 = 4; // Head
        w0 = 1 - tNeck;
        w1 = tNeck * (1 - tHead);
        w2 = tHead;
      } else if (yF >= 0.34 && axF > armGate) {
        const isLeft = vx >= 0;
        const bUp = isLeft ? 6 : 10;
        const bEl = isLeft ? 7 : 11;
        const bHa = isLeft ? 8 : 12;

        const tArm = Math.max(0, Math.min(1, ((axF - shX) * armDx + (yF - shY) * armDy) / armLenSq));
        const shoulderBlend = smoothstep(armGate, armGate + 0.036, axF);
        const elbowBlend = smoothstep(0.40, 0.54, tArm);
        const wristBlend = smoothstep(0.76, 0.88, tArm);

        i0 = 2;   // Chest
        i1 = bUp; // UpperArm
        i2 = bEl; // Forearm (Elbow)
        i3 = bHa; // Hand (Wrist)
        w0 = 1 - shoulderBlend;
        w1 = shoulderBlend * (1 - elbowBlend);
        w2 = shoulderBlend * elbowBlend * (1 - wristBlend);
        w3 = shoulderBlend * elbowBlend * wristBlend;
      } else if (yF >= 0.445) {
        const tSpine = smoothstep(0.455, 0.56, yF);
        const tChest = smoothstep(0.57, 0.68, yF);
        i0 = 0;
        i1 = 1;
        i2 = 2;
        w0 = 1 - tSpine;
        w1 = tSpine * (1 - tChest);
        w2 = tChest;
      } else {
        const isLeft = vx >= 0;
        const bTh = isLeft ? 14 : 17;
        const bSh = isLeft ? 15 : 18;
        const bFt = isLeft ? 16 : 19;

        const hipBlend = smoothstep(0.445, 0.39, yF);
        const kneeBlend = smoothstep(0.28, 0.20, yF);
        const ankleBlend = smoothstep(0.08, 0.04, yF);

        i0 = 0;
        i1 = bTh;
        i2 = bSh;
        i3 = bFt;
        w0 = 1 - hipBlend;
        w1 = hipBlend * (1 - kneeBlend);
        w2 = hipBlend * kneeBlend * (1 - ankleBlend);
        w3 = hipBlend * kneeBlend * ankleBlend;
      }

      const sum = w0 + w1 + w2 + w3 || 1;
      const base = i * 4;
      skinIndices[base] = i0;
      skinIndices[base + 1] = i1;
      skinIndices[base + 2] = i2;
      skinIndices[base + 3] = i3;

      skinWeights[base] = w0 / sum;
      skinWeights[base + 1] = w1 / sum;
      skinWeights[base + 2] = w2 / sum;
      skinWeights[base + 3] = w3 / sum;
    }

    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

    const mat = sourceMesh.material.clone();
    if (typeof mat.roughness === 'number') {
      mat.roughness = Math.max(0.62, mat.roughness);
    }

    this.skinnedMesh = new THREE.SkinnedMesh(geo, mat);
    this.skinnedMesh.castShadow = true;
    this.skinnedMesh.receiveShadow = true;
    this.skinnedMesh.frustumCulled = false;

    const skeleton = new THREE.Skeleton(boneList);
    this.skinnedMesh.add(bHips);
    this.skinnedMesh.bind(skeleton);
    this.root.add(this.skinnedMesh);

    this.skeletonHelper = new THREE.SkeletonHelper(this.skinnedMesh);
    this.skeletonHelper.visible = false;
    this.root.add(this.skeletonHelper);

    // Carry anchor attached to Chest
    this.carryAnchor = new THREE.Group();
    this.carryAnchor.name = 'CarryAnchor';
    const cPos = this.posePresets.carry.carryAnchorPos || [0, -0.02, 0.34];
    this.carryAnchor.position.set(cPos[0], cPos[1], cPos[2]);
    bChest.add(this.carryAnchor);
  }

  _buildFlashlight() {
    this.flashlightGroup = new THREE.Group();
    this.flashlightGroup.name = 'FlashlightMount';

    const metalMat = new THREE.MeshStandardMaterial({
      color: 0x3b424c,
      roughness: 0.36,
      metalness: 0.82,
    });

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.02, 0.15, 14), metalMat);
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.019, 0.045, 16), metalMat);
    head.position.y = 0.085;
    this.lensMat = new THREE.MeshBasicMaterial({ color: 0xeef8ff });
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.023, 16), this.lensMat);
    lens.rotation.x = -Math.PI / 2;
    lens.position.y = 0.108;
    const fallbackScannerMesh = new THREE.Group();
    fallbackScannerMesh.add(body, head, lens);
    this.flashlightGroup.add(fallbackScannerMesh);

    // Automatically upgrade held prop to the user's real Tripo3D optical scanner model!
    new GLTFLoader().load(
      '/models/props/scanner.glb',
      (gltf) => {
        const sModel = gltf.scene;
        const rawBox = new THREE.Box3().setFromObject(sModel);
        const rawSize = new THREE.Vector3();
        rawBox.getSize(rawSize);
        const scale = rawSize.y > 0.001 ? 0.22 / rawSize.y : 0.22;
        sModel.scale.setScalar(scale);

        // scanner.glb points along +Z; the authored hand socket points along +Y.
        sModel.rotation.x = -Math.PI / 2;
        const grip = new THREE.Vector3(-0.035, 0.32, -0.157);
        const lens = new THREE.Vector3(0.01, 0.79, rawBox.max.z);
        sModel.position.copy(grip).multiplyScalar(-scale).applyQuaternion(sModel.quaternion);
        sModel.updateMatrix();
        this.beamEmitterPivot.position.copy(lens).applyMatrix4(sModel.matrix);

        sModel.traverse((c) => {
          if (c.isMesh) {
            c.castShadow = false;
            c.receiveShadow = true;
          }
        });
        fallbackScannerMesh.visible = false;
        this.flashlightGroup.add(sModel);
      },
      undefined,
      () => {}
    );

    // Aimable beam emitter pivot sitting right at the scanner's lens nozzle.
    // Real high-lumen gobo SpotLight + bounce light + Fresnel dust cone live in world-space TacticalFlashlightRig
    // synced directly to this nozzle so bone scaling/animations never distort the beam!
    this.beamEmitterPivot = new THREE.Group();
    this.beamEmitterPivot.position.set(0, 0.115, 0);
    this.flashlightGroup.add(this.beamEmitterPivot);

    const target = new THREE.Object3D();
    target.position.set(0, 0, 4.0);
    this.beamEmitterPivot.add(target);
    this.scannerTipObj = this.beamEmitterPivot;
    this.scannerTargetObj = target;
    this.spotLight = null;
    this.beamCone = null;

    const handMount = this.blenderSockets?.flashlight || this.bones.rHand;
    if (handMount) {
      handMount.add(this.flashlightGroup);
    } else {
      this.flashlightGroup.position.set(-0.28, 0.85, 0.18);
      this.root.add(this.flashlightGroup);
    }
  }

  getEditableObject(key) {
    if (key === 'flashlight') return this.flashlightGroup;
    if (key === 'carryAnchor') return this.carryAnchor;
    return this.bones[key] || null;
  }

  /**
   * Capture current live bone / mount transforms into the active pose preset ('idle' or 'carry')
   */
  recordCurrentBoneToPreset(key) {
    const slot = this.pose === 'carry' ? 'carry' : 'idle';
    const preset = this.posePresets[slot];
    const obj = this.getEditableObject(key);
    if (!obj || !preset) return;

    const round = (v) => Math.round(v * 1000) / 1000;
    if (key === 'flashlight') {
      preset.flashlightRot = [round(obj.rotation.x), round(obj.rotation.y), round(obj.rotation.z)];
      preset.flashlightPos = [round(obj.position.x), round(obj.position.y), round(obj.position.z)];
    } else if (key === 'carryAnchor') {
      preset.carryAnchorPos = [round(obj.position.x), round(obj.position.y), round(obj.position.z)];
    } else {
      preset[key] = [round(obj.rotation.x), round(obj.rotation.y), round(obj.rotation.z)];
    }
    this.savePresetsToStorage();
  }

  applyPresetImmediately(poseName) {
    const slot = poseName === 'carry' ? 'carry' : 'idle';
    const p = this.posePresets[slot];
    if (!p) return;

    if (this.isAutoRigged) {
      for (const k of ['spine', 'chest', 'head', 'lUpperArm', 'lForearm', 'lHand', 'rUpperArm', 'rForearm', 'rHand']) {
        if (p[k] && this.bones[k]) {
          this.bones[k].rotation.set(p[k][0], p[k][1], p[k][2]);
        }
      }
    }
    if (p.flashlightRot && this.flashlightGroup) {
      this.flashlightGroup.rotation.set(p.flashlightRot[0], p.flashlightRot[1], p.flashlightRot[2]);
    }
    if (p.flashlightPos && this.flashlightGroup) {
      this.flashlightGroup.position.set(p.flashlightPos[0], p.flashlightPos[1], p.flashlightPos[2]);
    }
    if (p.carryAnchorPos && this.carryAnchor) {
      this.carryAnchor.position.set(p.carryAnchorPos[0], p.carryAnchorPos[1], p.carryAnchorPos[2]);
    }
  }

  exportPoseJSON() {
    return JSON.stringify(this.posePresets, null, 2);
  }

  setManualEditMode(enabled) {
    this.manualEditMode = enabled;
    if (enabled) {
      const slot = this.pose === 'carry' ? 'carry' : 'idle';
      this.applyPresetImmediately(slot);
    }
  }

  setFPBodyMode(enabled) {
    this.fpBodyMode = enabled;
    if (this.bones.neck) {
      // Collapse neck & head cleanly in First-Person so your real Tripo3D arms stay 100% visible
      // without the inside of your skull or bangs blocking the camera lens!
      const s = enabled ? 0.001 : 1.0;
      this.bones.neck.scale.setScalar(s);
    }
  }

  setPose(pose) {
    if (this.interaction) return;
    this.pose = pose;
    // Automatically tuck away handheld scanner while both hands are cradling the Kimi Orb or before pickup
    if (this.flashlightGroup) {
      this.flashlightGroup.visible = this.scannerEquipped !== false && pose !== 'carry' && pose !== 'carry_move';
    }
    if (this.mixer && this.actions) {
      const fallback = pose.includes('carry') ? 'carry'
        : /walk|jog|move/.test(pose) ? 'walk' : 'idle';
      const next = this.actions[pose] || this.actions[fallback];
      if (next && next !== this.currentAction) {
        next.reset().fadeIn(0.22).play();
        if (this.currentAction) this.currentAction.fadeOut(0.22);
        this.currentAction = next;
      }
      // Keep the Flashlight_Ready curled right arm + fingers locked on top whenever walking!
      if (this.rightArmOverlayAction) {
        if (next === this.actions.walk) {
          if (!this.rightArmOverlayAction.isRunning()) {
            this.rightArmOverlayAction.reset().fadeIn(0.18).play();
          }
        } else {
          this.rightArmOverlayAction.fadeOut(0.18);
        }
      }
      return;
    }
    if (this.manualEditMode) {
      this.applyPresetImmediately(pose);
    }
  }

  playInteraction(pose, contactFraction, onContact) {
    const action = this.actions?.[pose];
    if (!action || this.interaction) return false;
    this.pose = pose;
    if (action !== this.currentAction) this.currentAction?.fadeOut(0.09);
    this.rightArmOverlayAction?.fadeOut(0.09);
    action.reset().setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.fadeIn(0.09).play();
    this.currentAction = action;
    this.interaction = { action, contactFraction, onContact };
    return true;
  }

  cancelInteraction() {
    this.interaction = null;
  }

  struggleInAir(progress) {
    if (!this.executionBones?.size || this.currentAction?.getClip().name !== 'Startled_Recoil') return;
    this.airbornePose ??= [];
    const weight = THREE.MathUtils.smoothstep(progress, 0.08, 0.43);
    const kick = Math.sin(progress * 30) * weight;
    const tremble = Math.sin(progress * 47) * weight;
    for (const [name, bone] of this.executionBones) {
      this.airbornePose.push([bone, bone.quaternion.clone()]);
      const side = name.endsWith('r') ? 1 : -1;
      if (name.startsWith('thigh')) bone.rotateX((0.24 + side * kick * 0.35) * weight);
      else if (name.startsWith('shin')) bone.rotateX((0.42 + side * kick * 0.21) * weight);
      else if (name.startsWith('forearm')) bone.rotateX((-0.58 + side * tremble * 0.21) * weight);
      else bone.rotateZ(side * (0.34 + tremble * 0.09) * weight);
    }
  }

  setFlashlight(on) {
    this.flashlightOn = on;
    if (this.spotLight) this.spotLight.visible = on;
    if (this.beamCone) this.beamCone.visible = on;
    if (this.lensMat) this.lensMat.color.setHex(on ? 0xf2faff : 0x262a30);
  }

  setScannerEquipped(equipped) {
    this.scannerEquipped = equipped;
    if (this.flashlightGroup) {
      this.flashlightGroup.visible = equipped && this.pose !== 'carry' && this.pose !== 'carry_move';
    }
    if (!equipped) this.setFlashlight(false);
  }

  aimScannerAt(worldPoint) {
    if (!this.beamEmitterPivot || !worldPoint) return;
    this.beamEmitterPivot.lookAt(worldPoint);
  }

  getScannerRay() {
    if (!this.scannerTipObj || !this.scannerTargetObj) return null;
    const origin = new THREE.Vector3();
    const target = new THREE.Vector3();
    this.scannerTipObj.getWorldPosition(origin);
    this.scannerTargetObj.getWorldPosition(target);
    return {
      origin,
      direction: target.sub(origin).normalize(),
    };
  }

  setShowSkeleton(show) {
    if (this.skeletonHelper) {
      this.skeletonHelper.visible = show;
    }
  }

  getCarryWorldPosition(outVec = new THREE.Vector3()) {
    this.carryAnchor.getWorldPosition(outVec);
    return outVec;
  }

  update(dt, kimiWorldPos) {
    if (this.airbornePose?.length) {
      for (const [bone, rotation] of this.airbornePose) bone.quaternion.copy(rotation);
      this.airbornePose.length = 0;
    }
    this.time += dt;
    if (this.mixer) {
      this.mixer.update(dt);
      const interaction = this.interaction;
      if (interaction) {
        const { action, contactFraction } = interaction;
        const duration = action.getClip().duration;
        if (interaction.onContact && action.time >= duration * contactFraction) {
          const callback = interaction.onContact;
          interaction.onContact = null;
          callback();
        }
        if (action.time >= duration) this.interaction = null;
      }
      return;
    }
    if (!this.isAutoRigged) return;

    // In manual bone-editing mode, freeze procedural overrides so the user's Gizmo/sliders are exact!
    if (this.manualEditMode) return;

    const t = this.time;
    const b = this.bones;
    const lerp = THREE.MathUtils.lerp;
    const k = Math.min(1, dt * 8);
    const breath = Math.sin(t * 1.9);

    const lerpBone = (bone, arr, dx = 0, dy = 0, dz = 0) => {
      if (!bone || !arr) return;
      bone.rotation.x = lerp(bone.rotation.x, arr[0] + dx, k);
      bone.rotation.y = lerp(bone.rotation.y, arr[1] + dy, k);
      bone.rotation.z = lerp(bone.rotation.z, arr[2] + dz, k);
    };

    if (this.pose === 'idle') {
      const p = this.posePresets.idle;
      b.hips.position.y = lerp(b.hips.position.y, 0.47 * this.height + breath * 0.004, k);
      b.hips.rotation.y = lerp(b.hips.rotation.y, 0, k);
      lerpBone(b.spine, p.spine, breath * 0.012);
      lerpBone(b.chest, p.chest, breath * 0.01);
      lerpBone(b.lUpperArm, p.lUpperArm, 0, 0, breath * 0.014);
      lerpBone(b.lForearm, p.lForearm);
      lerpBone(b.lHand, p.lHand);
      lerpBone(b.rUpperArm, p.rUpperArm, Math.sin(t * 1.2) * 0.02);
      lerpBone(b.rForearm, p.rForearm);
      lerpBone(b.rHand, p.rHand);

      b.lThigh.rotation.x = lerp(b.lThigh.rotation.x, 0.02, k);
      b.lShin.rotation.x = lerp(b.lShin.rotation.x, 0.03, k);
      b.rThigh.rotation.x = lerp(b.rThigh.rotation.x, -0.02, k);
      b.rShin.rotation.x = lerp(b.rShin.rotation.x, 0.03, k);
    } else if (this.pose === 'walk') {
      const p = this.posePresets.idle;
      const phase = t * 4.2;
      const swing = Math.sin(phase);
      const liftL = Math.max(0, Math.cos(phase));
      const liftR = Math.max(0, -Math.cos(phase));

      b.hips.position.y = lerp(b.hips.position.y, 0.466 * this.height + Math.abs(Math.sin(phase)) * 0.022, k);
      b.hips.rotation.y = lerp(b.hips.rotation.y, swing * 0.055, k);
      lerpBone(b.spine, p.spine, 0.04);
      lerpBone(b.chest, p.chest, 0, -swing * 0.08);

      b.lThigh.rotation.x = lerp(b.lThigh.rotation.x, swing * 0.34, k);
      b.lShin.rotation.x = lerp(b.lShin.rotation.x, liftL * 0.42 + 0.04, k);
      b.rThigh.rotation.x = lerp(b.rThigh.rotation.x, -swing * 0.34, k);
      b.rShin.rotation.x = lerp(b.rShin.rotation.x, liftR * 0.42 + 0.04, k);

      lerpBone(b.lUpperArm, p.lUpperArm, -swing * 0.28);
      lerpBone(b.lForearm, p.lForearm);
      lerpBone(b.lHand, p.lHand);
      lerpBone(b.rUpperArm, p.rUpperArm, swing * 0.05);
      lerpBone(b.rForearm, p.rForearm);
      lerpBone(b.rHand, p.rHand);
    } else if (this.pose === 'carry') {
      const p = this.posePresets.carry;
      b.hips.position.y = lerp(b.hips.position.y, 0.468 * this.height + breath * 0.004, k);
      b.hips.rotation.y = lerp(b.hips.rotation.y, 0, k);
      lerpBone(b.spine, p.spine, breath * 0.01);
      lerpBone(b.chest, p.chest);
      lerpBone(b.lUpperArm, p.lUpperArm);
      lerpBone(b.lForearm, p.lForearm);
      lerpBone(b.lHand, p.lHand);
      lerpBone(b.rUpperArm, p.rUpperArm);
      lerpBone(b.rForearm, p.rForearm);
      lerpBone(b.rHand, p.rHand);

      b.lThigh.rotation.x = lerp(b.lThigh.rotation.x, 0.02, k);
      b.lShin.rotation.x = lerp(b.lShin.rotation.x, 0.05, k);
      b.rThigh.rotation.x = lerp(b.rThigh.rotation.x, -0.02, k);
      b.rShin.rotation.x = lerp(b.rShin.rotation.x, 0.05, k);
    }

    // Head tracking in Showcase mode (disabled in FP body mode)
    if (!this.fpBodyMode) {
      if (kimiWorldPos && this.pose !== 'carry') {
        const localK = this.root.worldToLocal(kimiWorldPos.clone());
        const targetYaw = THREE.MathUtils.clamp(Math.atan2(localK.x, Math.max(0.45, localK.z)), -0.52, 0.52);
        b.neck.rotation.y = lerp(b.neck.rotation.y, targetYaw * 0.35, dt * 4);
        b.head.rotation.y = lerp(b.head.rotation.y, targetYaw * 0.45, dt * 4);
        b.head.rotation.x = lerp(b.head.rotation.x, (this.posePresets.idle.head?.[0] ?? 0.08) + breath * 0.02, dt * 4);
      } else {
        b.neck.rotation.y = lerp(b.neck.rotation.y, 0, dt * 4);
        b.head.rotation.y = lerp(b.head.rotation.y, 0, dt * 4);
        b.head.rotation.x = lerp(b.head.rotation.x, this.posePresets.carry.head?.[0] ?? 0.22, dt * 4);
      }
    }
  }
}

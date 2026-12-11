import * as THREE from 'three';
import { createShadowedFaceTexture, createUndersuitTextures } from './textures.js';

/**
 * Amnesiac Sci-Fi Horror Protagonist (Androgynous / Gender-Neutral):
 *  - Short dark-black choppy hair with VERY LONG layered bangs draping over the eyes
 *  - Upper half of face directly masked in pitch-black shadow underneath the bangs
 *  - Dressed in an Astronaut Inner Liquid-Cooling / Pressure Undersuit (LCVG):
 *      rib-knit matte ash-white fabric, dark compression side panels, fine cooling micro-tubes,
 *      anodized gunmetal EVA helmet neck-disconnect ring, wrist seal rings, utility belt & boots
 *  - Holds an industrial Phase Flashlight (with volumetric beam cone) and can cradle the Kimi Orb
 */
export class PlayerCharacter {
  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'AmnesiacProtagonist';
    this.pose = 'idle'; // 'idle' | 'walk' | 'carry'
    this.time = 0;
    this.flashlightOn = true;

    const suitTex = createUndersuitTextures();
    this.suitMat = new THREE.MeshStandardMaterial({
      map: suitTex.map,
      bumpMap: suitTex.bumpMap,
      bumpScale: 0.012,
      roughnessMap: suitTex.roughnessMap,
      roughness: 0.88,
      metalness: 0.04,
    });

    this.darkPanelMat = new THREE.MeshStandardMaterial({
      color: 0x262b33,
      roughness: 0.86,
      metalness: 0.08,
    });

    this.tubeMat = new THREE.MeshStandardMaterial({
      color: 0x354d59,
      roughness: 0.45,
      metalness: 0.25,
    });

    this.metalRingMat = new THREE.MeshStandardMaterial({
      color: 0x3b424c,
      roughness: 0.36,
      metalness: 0.82,
    });

    this.gloveMat = new THREE.MeshStandardMaterial({
      color: 0x1b1f26,
      roughness: 0.78,
      metalness: 0.12,
    });

    this.hairMat = new THREE.MeshStandardMaterial({
      color: 0x0b0c10,
      roughness: 0.78,
      metalness: 0.06,
    });

    this.faceMat = new THREE.MeshStandardMaterial({
      map: createShadowedFaceTexture(),
      roughness: 0.82,
      metalness: 0.02,
    });

    this._buildBody();
    this._buildHeadAndHair();
    this._buildFlashlight();
  }

  _buildBody() {
    this.pelvis = new THREE.Group();
    this.pelvis.position.set(0, 0.88, 0);
    this.root.add(this.pelvis);

    // Sculpted pelvis / hip block
    const hipGeo = new THREE.CapsuleGeometry(0.115, 0.06, 12, 20);
    const hipMesh = new THREE.Mesh(hipGeo, this.suitMat);
    hipMesh.scale.set(1.16, 0.85, 0.86);
    hipMesh.castShadow = true;
    hipMesh.receiveShadow = true;
    this.pelvis.add(hipMesh);

    // Dark compression shorts / groin harness panel
    const harnessGeo = new THREE.CylinderGeometry(0.128, 0.112, 0.12, 20);
    const harness = new THREE.Mesh(harnessGeo, this.darkPanelMat);
    harness.position.y = -0.02;
    harness.scale.set(1.06, 1, 0.84);
    this.pelvis.add(harness);

    // Utility waist belt + side telemetry pouch
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.017, 10, 28), this.gloveMat);
    belt.rotation.x = Math.PI / 2;
    belt.scale.set(1.1, 0.84, 1);
    belt.position.y = 0.055;
    this.pelvis.add(belt);

    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.036, 0.026), this.metalRingMat);
    buckle.position.set(0, 0.055, 0.112);
    this.pelvis.add(buckle);

    const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.078, 0.042), this.darkPanelMat);
    pouch.position.set(-0.14, 0.025, 0.02);
    this.pelvis.add(pouch);

    // Torso pivot (breathes gently)
    this.torso = new THREE.Group();
    this.torso.position.set(0, 0.07, 0);
    this.pelvis.add(this.torso);

    // Lower waist -> upper chest smooth lathe profile (androgynous slim fit)
    const torsoProfile = [
      new THREE.Vector2(0.115, 0.0),
      new THREE.Vector2(0.106, 0.09),
      new THREE.Vector2(0.122, 0.21),
      new THREE.Vector2(0.146, 0.34),
      new THREE.Vector2(0.132, 0.42),
      new THREE.Vector2(0.075, 0.465),
    ];
    const torsoGeo = new THREE.LatheGeometry(torsoProfile, 24);
    const torsoMesh = new THREE.Mesh(torsoGeo, this.suitMat);
    torsoMesh.scale.set(1.05, 1, 0.72);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    this.torso.add(torsoMesh);

    // Dark side compression ribs on torso
    for (const side of [-1, 1]) {
      const rib = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.26, 8, 12), this.darkPanelMat);
      rib.position.set(side * 0.128, 0.22, 0);
      rib.scale.set(0.6, 1, 1.35);
      this.torso.add(rib);
    }

    // Chest LCVG umbilical connector manifold + tiny dim amber status LED
    const manifold = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.072, 0.028), this.metalRingMat);
    manifold.position.set(-0.03, 0.26, 0.102);
    this.torso.add(manifold);

    const led = new THREE.Mesh(
      new THREE.SphereGeometry(0.0065, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xf59e42 })
    );
    led.position.set(0.002, 0.275, 0.117);
    this.torso.add(led);

    // Iconic Liquid Cooling micro-tubes curving over chest & ribs into manifold
    const tubePaths = [
      [
        new THREE.Vector3(-0.06, 0.41, 0.088),
        new THREE.Vector3(-0.085, 0.33, 0.105),
        new THREE.Vector3(-0.045, 0.26, 0.108),
      ],
      [
        new THREE.Vector3(0.07, 0.41, 0.088),
        new THREE.Vector3(0.09, 0.32, 0.106),
        new THREE.Vector3(0.01, 0.26, 0.108),
      ],
      [
        new THREE.Vector3(-0.03, 0.23, 0.106),
        new THREE.Vector3(-0.06, 0.14, 0.098),
        new THREE.Vector3(-0.09, 0.05, 0.085),
      ],
      [
        new THREE.Vector3(0.0, 0.23, 0.106),
        new THREE.Vector3(0.05, 0.14, 0.098),
        new THREE.Vector3(0.085, 0.05, 0.085),
      ],
    ];
    for (const pts of tubePaths) {
      const curve = new THREE.CatmullRomCurve3(pts);
      const tMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.0055, 7, false), this.tubeMat);
      this.torso.add(tMesh);
    }

    // Back spine cooling pack strip
    const backPack = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.22, 0.036), this.darkPanelMat);
    backPack.position.set(0, 0.27, -0.105);
    this.torso.add(backPack);

    // Iconic EVA Helmet Neck Disconnect Metal Collar Ring
    const neckCollar = new THREE.Mesh(new THREE.TorusGeometry(0.086, 0.018, 12, 28), this.metalRingMat);
    neckCollar.rotation.x = Math.PI / 2 + 0.12;
    neckCollar.position.set(0, 0.455, 0.006);
    this.torso.add(neckCollar);

    const innerCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.075, 0.045, 20), this.darkPanelMat);
    innerCollar.position.set(0, 0.468, 0.002);
    this.torso.add(innerCollar);

    // Carry anchor right in front of chest for cradling the Kimi Orb!
    this.carryAnchor = new THREE.Group();
    this.carryAnchor.position.set(0, 0.27, 0.34);
    this.torso.add(this.carryAnchor);

    // Arms
    this.leftArm = this._buildArm(-1);
    this.rightArm = this._buildArm(1);
    this.torso.add(this.leftArm.shoulder, this.rightArm.shoulder);

    // Legs
    this.leftLeg = this._buildLeg(-1);
    this.rightLeg = this._buildLeg(1);
    this.pelvis.add(this.leftLeg.hip, this.rightLeg.hip);
  }

  _buildArm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.168, 0.39, 0);

    // Shoulder cap
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.056, 14, 14), this.darkPanelMat);
    shoulder.add(cap);

    // Upper arm
    const upperGeo = new THREE.CapsuleGeometry(0.044, 0.20, 10, 14);
    const upper = new THREE.Mesh(upperGeo, this.suitMat);
    upper.position.y = -0.12;
    upper.castShadow = true;
    shoulder.add(upper);

    // Elbow pad
    const elbow = new THREE.Group();
    elbow.position.y = -0.255;
    shoulder.add(elbow);

    const elbowPad = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 12), this.darkPanelMat);
    elbow.add(elbowPad);

    // Forearm
    const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.19, 10, 14), this.suitMat);
    fore.position.y = -0.12;
    fore.castShadow = true;
    elbow.add(fore);

    // Gunmetal EVA wrist disconnect ring
    const wristRing = new THREE.Mesh(new THREE.TorusGeometry(0.039, 0.009, 10, 20), this.metalRingMat);
    wristRing.rotation.x = Math.PI / 2;
    wristRing.position.y = -0.23;
    elbow.add(wristRing);

    // Neutral dark utility glove hand
    const hand = new THREE.Group();
    hand.position.y = -0.265;
    elbow.add(hand);

    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.068, 0.034), this.gloveMat);
    palm.castShadow = true;
    hand.add(palm);

    const fingers = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.032, 6, 10), this.gloveMat);
    fingers.position.set(0, -0.042, 0.008);
    fingers.scale.set(1.1, 1, 0.72);
    hand.add(fingers);

    return { shoulder, elbow, hand };
  }

  _buildLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.088, -0.04, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.064, 0.30, 10, 16), this.suitMat);
    thigh.position.y = -0.19;
    thigh.castShadow = true;
    thigh.receiveShadow = true;
    hip.add(thigh);

    // Side thigh dark compression stripe
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.28, 0.052), this.darkPanelMat);
    stripe.position.set(side * 0.056, -0.19, 0);
    hip.add(stripe);

    const knee = new THREE.Group();
    knee.position.y = -0.39;
    hip.add(knee);

    const kneePad = new THREE.Mesh(new THREE.SphereGeometry(0.058, 12, 12), this.darkPanelMat);
    kneePad.position.z = 0.015;
    kneePad.scale.set(0.95, 1.15, 0.85);
    knee.add(kneePad);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.30, 10, 16), this.suitMat);
    shin.position.y = -0.19;
    shin.castShadow = true;
    knee.add(shin);

    // Heavy matte EVA inner traction boot
    const bootCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.058, 0.11, 16), this.gloveMat);
    bootCollar.position.y = -0.36;
    knee.add(bootCollar);

    const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.115, 8, 14), this.gloveMat);
    foot.rotation.x = Math.PI / 2;
    foot.position.set(0, -0.415, 0.045);
    foot.scale.set(1.0, 1.0, 0.72);
    foot.castShadow = true;
    knee.add(foot);

    return { hip, knee };
  }

  _buildHeadAndHair() {
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.50, 0.008);
    this.torso.add(this.headGroup);

    // Neck
    const neck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.046, 0.054, 0.095, 16),
      new THREE.MeshStandardMaterial({ color: 0xc2b8b0, roughness: 0.84 })
    );
    neck.position.y = 0.015;
    this.headGroup.add(neck);

    // Sculpted slightly delicate head (phiStart = -PI/2 puts UV u=0.5 squarely on +Z front!)
    const headGeo = new THREE.SphereGeometry(0.118, 32, 28, -Math.PI / 2, Math.PI * 2);
    // Subtle chin taper on lower front vertices
    const pos = headGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      // Slightly narrower cheeks, delicate chin
      x *= 0.88;
      if (y < -0.02) {
        const t = Math.min(1, (-y - 0.02) / 0.1);
        x *= 1 - t * 0.24;
        z *= 1 - t * 0.12;
        y -= t * 0.016;
      }
      pos.setXYZ(i, x, y, z);
    }
    headGeo.computeVertexNormals();

    const headMesh = new THREE.Mesh(headGeo, this.faceMat);
    headMesh.position.y = 0.145;
    headMesh.castShadow = true;
    this.headGroup.add(headMesh);

    // Subtle delicate nose tip emerging just below the darkened upper-face shadow
    const nose = new THREE.Mesh(
      new THREE.ConeGeometry(0.011, 0.028, 10),
      new THREE.MeshStandardMaterial({ color: 0xd0c6be, roughness: 0.85 })
    );
    nose.rotation.x = Math.PI * 0.44;
    nose.position.set(0, 0.118, 0.114);
    this.headGroup.add(nose);

    // --- SCULPTED BLACK SHORT HAIR WITH VERY LONG LAYERED BANGS ---
    this.hairGroup = new THREE.Group();
    this.hairGroup.position.set(0, 0.148, 0);
    this.headGroup.add(this.hairGroup);

    // 1. Fitted dark hair skull cap covering crown, back, and upper sides (no bald gaps!)
    const capGeo = new THREE.SphereGeometry(0.126, 28, 22, 0, Math.PI * 2, 0, Math.PI * 0.62);
    const capMesh = new THREE.Mesh(capGeo, this.hairMat);
    capMesh.scale.set(0.92, 1.03, 1.04);
    capMesh.position.set(0, 0.008, -0.008);
    capMesh.castShadow = true;
    this.hairGroup.add(capMesh);

    // Helper to build a tapered, sculpted curved hair lock (organic horror silhouette)
    const addHairLock = (points, baseRadius, tipRadius = 0.004) => {
      const curve = new THREE.CatmullRomCurve3(points);
      const segments = 14;
      const radialSegments = 8;
      const geo = new THREE.TubeGeometry(curve, segments, baseRadius, radialSegments, false);
      const pAttr = geo.attributes.position;
      const v = new THREE.Vector3();
      for (let s = 0; s <= segments; s++) {
        const t = s / segments;
        const center = curve.getPointAt(t);
        // Thick in middle, tapered sharply at tip
        const widthFactor =
          t < 0.25 ? 0.72 + t * 1.12 : Math.max(tipRadius / baseRadius, 1.0 - Math.pow((t - 0.25) / 0.75, 1.35));
        for (let r = 0; r <= radialSegments; r++) {
          const idx = s * (radialSegments + 1) + r;
          v.fromBufferAttribute(pAttr, idx);
          v.sub(center);
          // Flatten ribbon slightly along Z/radial for silky lock look
          v.multiplyScalar(widthFactor);
          v.add(center);
          pAttr.setXYZ(idx, v.x, v.y, v.z);
        }
      }
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, this.hairMat);
      mesh.castShadow = true;
      this.hairGroup.add(mesh);
      return mesh;
    };

    // 2. VERY LONG layered front bangs draping down past eyes to nose/cheekbone level!
    this.bangLocks = [];
    const bangSpecs = [
      // Center-left heavy curtain bang
      { x0: -0.015, x1: -0.028, x2: -0.022, yEnd: -0.068, zMid: 0.132, zEnd: 0.118, r: 0.029 },
      // Center overhanging shadowy strand
      { x0: 0.006, x1: 0.004, x2: -0.002, yEnd: -0.062, zMid: 0.136, zEnd: 0.121, r: 0.027 },
      // Center-right bang
      { x0: 0.025, x1: 0.036, x2: 0.030, yEnd: -0.072, zMid: 0.130, zEnd: 0.114, r: 0.028 },
      // Mid-left long sweeping lock
      { x0: -0.042, x1: -0.064, x2: -0.056, yEnd: -0.078, zMid: 0.118, zEnd: 0.098, r: 0.029 },
      // Mid-right long sweeping lock
      { x0: 0.045, x1: 0.068, x2: 0.060, yEnd: -0.082, zMid: 0.115, zEnd: 0.094, r: 0.029 },
      // Side-framing left cheek strand
      { x0: -0.068, x1: -0.098, x2: -0.088, yEnd: -0.092, zMid: 0.082, zEnd: 0.066, r: 0.028 },
      // Side-framing right cheek strand
      { x0: 0.068, x1: 0.098, x2: 0.086, yEnd: -0.096, zMid: 0.080, zEnd: 0.064, r: 0.028 },
      // Outer left temple lock
      { x0: -0.085, x1: -0.115, x2: -0.104, yEnd: -0.084, zMid: 0.038, zEnd: 0.022, r: 0.026 },
      // Outer right temple lock
      { x0: 0.085, x1: 0.115, x2: 0.104, yEnd: -0.086, zMid: 0.036, zEnd: 0.020, r: 0.026 },
    ];

    for (const b of bangSpecs) {
      const lock = addHairLock(
        [
          new THREE.Vector3(b.x0, 0.118, 0.035),
          new THREE.Vector3(b.x1 * 0.92, 0.055, b.zMid),
          new THREE.Vector3(b.x1, -0.008, b.zMid * 0.98),
          new THREE.Vector3(b.x2, b.yEnd, b.zEnd),
        ],
        b.r
      );
      this.bangLocks.push(lock);
    }

    // 3. Short choppy bob locks around the back & nape of the neck (clearly SHORT hair at back!)
    const backCount = 11;
    for (let i = 0; i < backCount; i++) {
      const angle = Math.PI * 0.48 + (i / (backCount - 1)) * Math.PI * 1.04; // wraps left-back to right-back
      const sx = Math.sin(angle);
      const sz = Math.cos(angle);
      const jitter = ((i % 3) - 1) * 0.014;
      addHairLock(
        [
          new THREE.Vector3(sx * 0.055, 0.112, sz * 0.055 - 0.01),
          new THREE.Vector3(sx * 0.122, 0.038, sz * 0.126 - 0.012),
          new THREE.Vector3(sx * 0.118, -0.042, sz * 0.122 - 0.014),
          new THREE.Vector3(sx * 0.095, -0.092 + jitter, sz * 0.096 - 0.015),
        ],
        0.031
      );
    }
  }

  _buildFlashlight() {
    this.flashlightGroup = new THREE.Group();
    this.flashlightGroup.position.set(0, -0.025, 0.045);
    this.flashlightGroup.rotation.x = Math.PI / 2;

    // Industrial dark gunmetal body
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.021, 0.16, 14), this.metalRingMat);
    this.flashlightGroup.add(body);

    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.02, 0.045, 16), this.metalRingMat);
    head.position.y = 0.09;
    this.flashlightGroup.add(head);

    this.lensMat = new THREE.MeshBasicMaterial({ color: 0xf2faff });
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.024, 16), this.lensMat);
    lens.rotation.x = -Math.PI / 2;
    lens.position.y = 0.113;
    this.flashlightGroup.add(lens);

    // Nozzle anchor used by the world-space TacticalFlashlightRig (no duplicate flat cone!)
    this.beamEmitterPivot = new THREE.Group();
    this.beamEmitterPivot.position.set(0, 0.118, 0);
    this.flashlightGroup.add(this.beamEmitterPivot);
    this.spotTarget = new THREE.Object3D();
    this.spotTarget.position.set(0, 0, 4.0);
    this.beamEmitterPivot.add(this.spotTarget);
    this.spotLight = null;
    this.beamCone = null;

    this.rightArm.hand.add(this.flashlightGroup);
  }

  /**
   * Build matching First-Person hands rig (LCVG sleeves + metal wrist rings + dark gloves + flashlight)
   */
  createFirstPersonRig() {
    const fpRoot = new THREE.Group();
    fpRoot.name = 'FirstPersonHands';

    const makeSleeveHand = (side) => {
      const g = new THREE.Group();
      const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.28, 10, 14), this.suitMat);
      fore.rotation.x = Math.PI / 2;
      fore.position.set(0, 0, 0.16);
      g.add(fore);

      // Fine cooling tube along sleeve
      const tCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.036, 0.015, 0.28),
        new THREE.Vector3(side * 0.038, 0.02, 0.15),
        new THREE.Vector3(side * 0.034, 0.012, 0.04),
      ]);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(tCurve, 10, 0.0055, 6, false), this.tubeMat));

      // Metal wrist ring
      const wrist = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.0095, 10, 20), this.metalRingMat);
      wrist.position.set(0, 0, 0.015);
      g.add(wrist);

      // Dark glove hand
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.045, 0.088), this.gloveMat);
      palm.position.set(0, -0.005, -0.042);
      g.add(palm);

      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 0.036, 6, 8), this.gloveMat);
      thumb.rotation.z = side * 0.6;
      thumb.rotation.x = 0.4;
      thumb.position.set(-side * 0.038, 0.01, -0.035);
      g.add(thumb);

      return g;
    };

    const leftHand = makeSleeveHand(-1);
    leftHand.position.set(-0.26, -0.34, -0.38);

    const rightHand = makeSleeveHand(1);
    rightHand.position.set(0.24, -0.22, -0.40);

    // FP flashlight mounted in right hand
    const fpTorch = new THREE.Group();
    fpTorch.position.set(0, 0.015, -0.06);
    fpTorch.rotation.x = -Math.PI / 2;
    const tBody = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.17, 14), this.metalRingMat);
    const tHead = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.02, 0.048, 16), this.metalRingMat);
    tHead.position.y = 0.095;
    fpTorch.add(tBody, tHead);

    const fpSpot = new THREE.SpotLight(0xffe1b0, 11.5, 13.5, Math.PI * 0.25, 0.62, 1.35);
    fpSpot.position.set(0, 0.12, 0);
    fpSpot.castShadow = true;
    fpSpot.shadow.mapSize.set(1024, 1024);
    const fpTarget = new THREE.Object3D();
    fpTarget.position.set(0, 4.0, 0);
    fpTorch.add(fpTarget);
    fpSpot.target = fpTarget;
    fpTorch.add(fpSpot);
    rightHand.add(fpTorch);

    // Anchor where Kimi Orb sits right in front of your face when carried in FP!
    const fpCarryAnchor = new THREE.Group();
    fpCarryAnchor.position.set(0, -0.18, -0.54);

    fpRoot.add(leftHand, rightHand, fpCarryAnchor);

    return {
      root: fpRoot,
      leftHand,
      rightHand,
      fpTorch,
      fpSpot,
      fpCarryAnchor,
    };
  }

  setPose(pose) {
    this.pose = pose;
  }

  setFlashlight(on) {
    this.flashlightOn = on;
    if (this.spotLight) this.spotLight.visible = on;
    if (this.beamCone) this.beamCone.visible = on;
    if (this.lensMat) this.lensMat.color.setHex(on ? 0xf2faff : 0x262a30);
  }

  aimScannerAt(worldPoint) {
    if (!this.beamEmitterPivot || !worldPoint) return;
    this.beamEmitterPivot.lookAt(worldPoint);
  }

  getScannerRay() {
    if (!this.beamEmitterPivot || !this.spotTarget) return null;
    const origin = new THREE.Vector3();
    const target = new THREE.Vector3();
    this.beamEmitterPivot.getWorldPosition(origin);
    this.spotTarget.getWorldPosition(target);
    return { origin, direction: target.sub(origin).normalize() };
  }

  getCarryWorldPosition(outVec = new THREE.Vector3()) {
    this.carryAnchor.getWorldPosition(outVec);
    return outVec;
  }

  update(dt, kimiWorldPos) {
    this.time += dt;
    const t = this.time;

    // Gentle horror-protagonist breathing
    const breath = Math.sin(t * 1.9);
    this.torso.position.y = 0.07 + breath * 0.006;

    if (this.pose === 'idle') {
      this.pelvis.position.y = THREE.MathUtils.lerp(this.pelvis.position.y, 0.88, dt * 8);
      this.torso.rotation.x = THREE.MathUtils.lerp(this.torso.rotation.x, 0.04 + breath * 0.015, dt * 6);

      // Left arm hangs subtly tense
      this.leftArm.shoulder.rotation.set(0.06, 0, 0.1 + breath * 0.015);
      this.leftArm.elbow.rotation.set(-0.22, 0, 0);

      // Right arm holds flashlight raised forward cautiously!
      this.rightArm.shoulder.rotation.set(-0.68 + Math.sin(t * 1.1) * 0.03, -0.08, -0.12);
      this.rightArm.elbow.rotation.set(-0.65, 0, 0);

      // Legs calm stance
      this.leftLeg.hip.rotation.set(0.03, 0, 0.04);
      this.leftLeg.knee.rotation.set(0.04, 0, 0);
      this.rightLeg.hip.rotation.set(-0.03, 0, -0.04);
      this.rightLeg.knee.rotation.set(0.04, 0, 0);
    } else if (this.pose === 'walk') {
      const phase = t * 4.4;
      const swing = Math.sin(phase);
      const liftL = Math.max(0, Math.cos(phase));
      const liftR = Math.max(0, -Math.cos(phase));

      this.pelvis.position.y = 0.875 + Math.abs(Math.sin(phase)) * 0.025;
      this.torso.rotation.x = 0.1 + Math.abs(swing) * 0.02;
      this.torso.rotation.y = -swing * 0.06;

      this.leftLeg.hip.rotation.set(swing * 0.36, 0, 0.03);
      this.leftLeg.knee.rotation.set(liftL * 0.42 + 0.05, 0, 0);

      this.rightLeg.hip.rotation.set(-swing * 0.36, 0, -0.03);
      this.rightLeg.knee.rotation.set(liftR * 0.42 + 0.05, 0, 0);

      this.leftArm.shoulder.rotation.set(-swing * 0.28, 0, 0.1);
      this.leftArm.elbow.rotation.set(-0.28, 0, 0);

      // Keep flashlight steady while walking
      this.rightArm.shoulder.rotation.set(-0.74 + swing * 0.06, -0.06, -0.1);
      this.rightArm.elbow.rotation.set(-0.62, 0, 0);
    } else if (this.pose === 'carry') {
      // Both arms lift forward to cradle the struggling Kimi Orb!
      this.pelvis.position.y = THREE.MathUtils.lerp(this.pelvis.position.y, 0.875, dt * 8);
      this.torso.rotation.x = THREE.MathUtils.lerp(this.torso.rotation.x, -0.04, dt * 6);
      this.torso.rotation.y = THREE.MathUtils.lerp(this.torso.rotation.y, 0, dt * 6);

      this.leftArm.shoulder.rotation.set(-0.78, 0.28, -0.14);
      this.leftArm.elbow.rotation.set(-0.92, 0, 0);

      this.rightArm.shoulder.rotation.set(-0.78, -0.28, 0.14);
      this.rightArm.elbow.rotation.set(-0.92, 0, 0);

      this.leftLeg.hip.rotation.set(0.02, 0, 0.05);
      this.leftLeg.knee.rotation.set(0.06, 0, 0);
      this.rightLeg.hip.rotation.set(-0.02, 0, -0.05);
      this.rightLeg.knee.rotation.set(0.06, 0, 0);
    }

    // Subtle head glance down toward Kimi Orb when it's nearby
    if (kimiWorldPos && this.pose !== 'carry') {
      const localKimi = this.root.worldToLocal(kimiWorldPos.clone());
      const yaw = THREE.MathUtils.clamp(Math.atan2(localKimi.x, Math.max(0.4, localKimi.z)), -0.55, 0.55);
      this.headGroup.rotation.y = THREE.MathUtils.lerp(this.headGroup.rotation.y, yaw * 0.55, dt * 3.5);
      this.headGroup.rotation.x = THREE.MathUtils.lerp(this.headGroup.rotation.x, 0.12 + breath * 0.02, dt * 3.5);
    } else {
      this.headGroup.rotation.y = THREE.MathUtils.lerp(this.headGroup.rotation.y, 0, dt * 4);
      this.headGroup.rotation.x = THREE.MathUtils.lerp(this.headGroup.rotation.x, 0.18, dt * 4);
    }
  }
}

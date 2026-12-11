import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const PIPE_RADIUS = 0.43;

export function createDuctGlassMaterial() {
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x8f999f,
    roughness: 0.22,
    envMapIntensity: 0.65,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });
  glass.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float edge = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
      diffuseColor.a *= mix(0.14, 1.0, edge);
      outgoingLight += vec3(0.032, 0.039, 0.045) * edge;
      #include <opaque_fragment>
    `);
  };
  return glass;
}

// Ease the elbows of the visible track without rounding far off Kimi's waypoint path.
export function makeDuctRun(points) {
  const path = new THREE.CurvePath();
  let start = points[0];
  for (let i = 1; i < points.length - 1; i++) {
    const corner = points[i];
    const before = corner.clone().lerp(points[i - 1], 0.28 / corner.distanceTo(points[i - 1]));
    const after = corner.clone().lerp(points[i + 1], 0.28 / corner.distanceTo(points[i + 1]));
    path.add(new THREE.LineCurve3(start, before));
    path.add(new THREE.QuadraticBezierCurve3(before, corner, after));
    start = after;
  }
  path.add(new THREE.LineCurve3(start, points.at(-1)));
  return path;
}

function makeShell(frames, radius, length) {
  const radialSteps = 24;
  const positions = [];
  const uvs = [];
  const indices = [];
  const stride = radialSteps + 1;
  const point = new THREE.Vector3();
  for (let i = 0; i < frames.length; i++) {
    const { center, up, side } = frames[i];
    for (let j = 0; j <= radialSteps; j++) {
      const angle = (j / radialSteps * 2 - 1) * Math.PI;
      point.copy(center)
        .addScaledVector(up, radius * Math.cos(angle))
        .addScaledVector(side, radius * Math.sin(angle));
      positions.push(point.x, point.y, point.z);
      uvs.push(length * i / (frames.length - 1) / 2, angle * radius / 1.1);
      if (i && j) {
        const a = (i - 1) * stride + j - 1;
        const b = a + stride;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addFlanges(group, frames, length, startOffset, material, fastenerMat) {
  const radius = PIPE_RADIUS;
  const frameCount = frames.length - 1;
  const intervals = Math.max(1, Math.round((length - startOffset) / 1.65));
  const count = intervals + 1;
  const sleeveGeometry = (outerRadius, width) =>
    new THREE.CylinderGeometry(outerRadius, outerRadius, width, 24, 1, true).rotateX(Math.PI / 2);
  const collars = new THREE.InstancedMesh(sleeveGeometry(radius + 0.055, 0.062), material, count);
  const seals = new THREE.InstancedMesh(sleeveGeometry(radius + 0.019, 0.106), fastenerMat, count);
  const lip = new THREE.RingGeometry(radius - 0.014, radius + 0.055, 24);
  const flangeFaces = new THREE.InstancedMesh(lip, material, count * 2);
  const bolts = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.018, 0), fastenerMat, count * 6);
  const plug = new THREE.Object3D();
  const basis = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    const along = THREE.MathUtils.lerp(startOffset / length, 1, i / intervals);
    const frame = frames[Math.round(along * frameCount)];
    const { center, up, side, tangent } = frame;
    plug.quaternion.setFromRotationMatrix(basis.makeBasis(side, up, tangent));
    plug.position.copy(center);
    plug.updateMatrix();
    collars.setMatrixAt(i, plug.matrix);
    seals.setMatrixAt(i, plug.matrix);
    for (let face = 0; face < 2; face++) {
      plug.position.copy(center).addScaledVector(tangent, face ? 0.031 : -0.031);
      plug.updateMatrix();
      flangeFaces.setMatrixAt(i * 2 + face, plug.matrix);
    }
    for (let j = 0; j < 6; j++) {
      const angle = (j + 0.5) * Math.PI / 3;
      plug.position.copy(center)
        .addScaledVector(tangent, 0.035)
        .addScaledVector(up, (radius + 0.022) * Math.cos(angle))
        .addScaledVector(side, (radius + 0.022) * Math.sin(angle));
      plug.updateMatrix();
      bolts.setMatrixAt(i * 6 + j, plug.matrix);
    }
  }
  group.add(collars, seals, flangeFaces, bolts);
}

export function addServiceDuct(parent, curve, { shellMat, flangeMat, railMat }, options = {}) {
  const { endClearance = 0, guideRails = true, collarOffset = 0 } = options;
  const totalLength = curve.getLength();
  const length = totalLength - endClearance;
  const steps = Math.max(8, Math.ceil(length * 6));
  const frames = [];
  const turn = new THREE.Quaternion();
  for (let i = 0; i <= steps; i++) {
    const fraction = i / steps * length / totalLength;
    const center = curve.getPointAt(fraction);
    // Waypoints locate the base of the orb. The cross section is centred on its body.
    center.y += 0.22;
    const tangent = curve.getTangentAt(fraction).normalize();
    const previous = frames.at(-1);
    const up = previous
      ? previous.up.clone().applyQuaternion(turn.setFromUnitVectors(previous.tangent, tangent))
      : (Math.abs(tangent.y) > 0.95 ? new THREE.Vector3(-1, 0, 0) : UP.clone());
    const side = new THREE.Vector3().crossVectors(up, tangent).normalize();
    up.crossVectors(tangent, side).normalize();
    frames.push({ center, tangent, up, side });
  }

  const group = new THREE.Group();
  const shell = new THREE.Mesh(makeShell(frames, PIPE_RADIUS, length), shellMat);
  group.add(shell);
  addFlanges(group, frames, length, collarOffset, flangeMat, railMat);

  if (guideRails) {
    for (const sideOffset of [-0.19, 0.19]) {
      const railPoints = frames.map(({ center, up, side }) =>
        center.clone().addScaledVector(up, -0.155).addScaledVector(side, sideOffset)
      );
      const railPath = new THREE.CatmullRomCurve3(railPoints);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(railPath, steps, 0.015, 6, false), railMat));
    }
  }

  parent.add(group);
}

import * as THREE from 'three';

const FORWARD_FOV = 68;
const OVERHEAD_FOV = 84;
const OVERHEAD_PITCH = THREE.MathUtils.degToRad(55);
const OVERHEAD_HEADINGS = { north: Math.PI, east: Math.PI / 2, south: 0, west: -Math.PI / 2 };

function formatPhotoTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

function drawWrappedText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 3) {
  const chars = [...String(text || '')];
  let line = '';
  let lineIndex = 0;
  for (let i = 0; i < chars.length; i++) {
    const candidate = line + chars[i];
    if (ctx.measureText(candidate).width > maxWidth && line) {
      lineIndex += 1;
      if (lineIndex >= maxLines) {
        ctx.fillText(`${line.slice(0, -1)}…`, x, y);
        return y + lineHeight;
      }
      ctx.fillText(line, x, y);
      y += lineHeight;
      line = chars[i];
    } else {
      line = candidate;
    }
  }
  if (line) ctx.fillText(line, x, y);
  return y + lineHeight;
}

export class KimiPhotoSystem {
  constructor(renderer, scene, orb, { visionLayer = null, ventGroup = null, width = 768, height = 576 } = {}) {
    this.renderer = renderer;
    this.scene = scene;
    this.orb = orb;
    this.ventGroup = ventGroup;
    this.width = width;
    this.height = height;
    this.camera = new THREE.PerspectiveCamera(FORWARD_FOV, width / height, 0.035, 48);
    if (Number.isInteger(visionLayer)) this.camera.layers.enable(visionLayer);
    this.target = new THREE.WebGLRenderTarget(width, height, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
    });
    this.target.texture.colorSpace = THREE.SRGBColorSpace;
    this.photos = [];
    this.lastCaptureAt = -Infinity;
    this.sequence = 0;
    this._origin = new THREE.Vector3();
    this._forward = new THREE.Vector3();
    this._lookTarget = new THREE.Vector3();
    this._orientation = new THREE.Quaternion();
  }

  capture({ simTime = 0, node = 'unknown', reason = '', save = true, finale = false, force = false, direction = 'current', heading } = {}) {
    if (!force && simTime - this.lastCaptureAt < 1.2) {
      return { ok: false, reason: '光学镜头正在完成上一次曝光，请稍等约一秒' };
    }
    const overhead = direction === 'down';
    if (overhead && this.orb.level !== 'vent') {
      return { ok: false, reason: '只有处于通风管道层时才能使用广角俯拍' };
    }
    if (direction !== 'current' && direction !== 'down') {
      return { ok: false, reason: `未知的观察方向：${direction}` };
    }
    if (overhead && heading != null && !Object.hasOwn(OVERHEAD_HEADINGS, heading)) {
      return { ok: false, reason: '请选择北、东、南、西的有效方位（north / east / south / west）' };
    }
    this.lastCaptureAt = simTime;

    try {
      this.orb.root.updateWorldMatrix(true, true);
      const pivot = this.orb.bodyPivot || this.orb.root;
      if (overhead) {
        // Keep the camera under the orb, independently of how its shell rolls.
        pivot.getWorldPosition(this._origin);
        this._origin.y = Math.max(0.12, this._origin.y - this.orb.radius - 0.07);
        const yaw = OVERHEAD_HEADINGS[heading] ?? this.orb.facingYaw;
        const horizontal = Math.cos(OVERHEAD_PITCH);
        this._forward.set(Math.sin(yaw) * horizontal, -Math.sin(OVERHEAD_PITCH), Math.cos(yaw) * horizontal);
      } else {
        this._origin.set(0, this.orb.radius * 0.12, this.orb.radius * 1.08);
        this._forward.set(0, 0, 1);
        pivot.localToWorld(this._origin);
        pivot.getWorldQuaternion(this._orientation);
        this._forward.applyQuaternion(this._orientation).normalize();
      }
      const fov = overhead ? OVERHEAD_FOV : FORWARD_FOV;
      if (this.camera.fov !== fov) {
        this.camera.fov = fov;
        this.camera.updateProjectionMatrix();
      }
      this.camera.position.copy(this._origin);
      this._lookTarget.copy(this._origin).add(this._forward);
      if (!overhead) this._lookTarget.y += 0.12;
      this.camera.lookAt(this._lookTarget);
      this.camera.updateMatrixWorld(true);

      const previousTarget = this.renderer.getRenderTarget();
      const vent = overhead ? this.ventGroup : null;
      const previousVentVisibility = vent?.visible;
      const pixels = new Uint8Array(this.width * this.height * 4);
      try {
        if (vent) vent.visible = false;
        this.renderer.setRenderTarget(this.target);
        this.renderer.clear();
        this.renderer.render(this.scene, this.camera);
        this.renderer.readRenderTargetPixels(this.target, 0, 0, this.width, this.height, pixels);
      } finally {
        if (vent) vent.visible = previousVentVisibility;
        this.renderer.setRenderTarget(previousTarget);
      }

      const canvas = document.createElement('canvas');
      canvas.width = this.width;
      canvas.height = this.height;
      const ctx = canvas.getContext('2d');
      const image = ctx.createImageData(this.width, this.height);
      const rowBytes = this.width * 4;
      for (let y = 0; y < this.height; y++) {
        const source = (this.height - 1 - y) * rowBytes;
        image.data.set(pixels.subarray(source, source + rowBytes), y * rowBytes);
      }
      ctx.putImageData(image, 0, 0);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
      const cleanReason = String(reason || '').trim().slice(0, 80);
      const id = finale ? 'finale' : `photo_${++this.sequence}`;
      const canKeep = finale || this.photos.filter((photo) => !photo.finale).length < 2;
      const shouldKeep = (save || finale) && canKeep;

      if (shouldKeep) {
        this.photos.push({
          id,
          dataUrl,
          observedAt: simTime,
          node,
          reason: cleanReason || (finale ? '我们一起走到了出口。' : '值得留下的一次共同观察。'),
          finale,
        });
      }

      return {
        ok: true,
        photo_id: id,
        saved: shouldKeep,
        kept_count: this.photos.length,
        observed_at: simTime,
        node,
        direction,
        ...(overhead && heading ? { heading } : {}),
        imageDataUrl: dataUrl,
        ...((save || finale) && !canKeep ? { note: '两张纪念底片已满，这张照片仅用于本轮观察' } : {}),
      };
    } catch (error) {
      return { ok: false, reason: `镜头曝光失败：${error.message || '未知图形错误'}` };
    }
  }

  captureFinale(simTime, node = 'airlock_door') {
    return this.capture({
      simTime,
      node,
      reason: '我们一起走到了出口。',
      save: true,
      finale: true,
      force: true,
    });
  }

  renderGallery(container) {
    if (!container) return;
    container.replaceChildren();
    for (const [index, photo] of this.photos.entries()) {
      const figure = document.createElement('figure');
      figure.className = `memory-photo${photo.finale ? ' finale' : ''}`;
      const image = document.createElement('img');
      image.src = photo.dataUrl;
      image.alt = photo.reason;
      const caption = document.createElement('figcaption');
      const heading = document.createElement('strong');
      heading.textContent = `${photo.finale ? '逃生记录' : `底片 ${index + 1}`} · ${formatPhotoTime(photo.observedAt)}`;
      const reason = document.createElement('span');
      reason.textContent = photo.reason;
      caption.append(heading, reason);
      figure.append(image, caption);
      container.appendChild(figure);
    }
  }

  async exportKeepsake({ aiName = 'Kimi', callName = '搭档', quote = '', timeLabel = '' } = {}) {
    if (!this.photos.length) return false;
    const images = await Promise.all(this.photos.map((photo) => loadImage(photo.dataUrl)));
    const canvas = document.createElement('canvas');
    const width = 1400;
    const photoWidth = 610;
    const photoHeight = 458;
    const gap = 32;
    const rows = Math.ceil(this.photos.length / 2);
    const cardHeight = 300 + rows * (photoHeight + 118) + 100;
    canvas.width = width;
    canvas.height = cardHeight;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#080e13';
    ctx.fillRect(0, 0, width, cardHeight);
    ctx.strokeStyle = '#30414a';
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 28, width - 56, cardHeight - 56);
    ctx.fillStyle = '#b86f3d';
    ctx.fillRect(64, 68, 74, 5);
    ctx.fillStyle = '#8299a3';
    ctx.font = '20px monospace';
    ctx.fillText('B-09 // JOINT OPTICAL RECORD', 64, 112);
    ctx.fillStyle = '#e4ecec';
    ctx.font = '600 42px system-ui, sans-serif';
    ctx.fillText(`${callName} & ${aiName}`, 64, 172);
    ctx.fillStyle = '#8299a3';
    ctx.font = '22px system-ui, sans-serif';
    ctx.fillText(`共同记录 · ${timeLabel}`, 64, 214);

    for (const [index, photo] of this.photos.entries()) {
      const col = index % 2;
      const row = Math.floor(index / 2);
      const x = 64 + col * (photoWidth + gap);
      const y = 264 + row * (photoHeight + 118);
      ctx.drawImage(images[index], x, y, photoWidth, photoHeight);
      ctx.strokeStyle = photo.finale ? '#b86f3d' : '#40545e';
      ctx.strokeRect(x, y, photoWidth, photoHeight);
      ctx.fillStyle = '#d9e3e5';
      ctx.font = '600 20px system-ui, sans-serif';
      const label = photo.finale ? '逃生记录' : `底片 ${index + 1}`;
      ctx.fillText(`${label}  ${formatPhotoTime(photo.observedAt)}  ${photo.node}`, x, y + photoHeight + 34);
      ctx.fillStyle = '#9fb1b7';
      ctx.font = '20px system-ui, sans-serif';
      drawWrappedText(ctx, photo.reason, x, y + photoHeight + 68, photoWidth, 28, 2);
    }

    if (quote) {
      ctx.fillStyle = '#c8d4d6';
      ctx.font = 'italic 21px system-ui, sans-serif';
      drawWrappedText(ctx, `“${quote}” —— ${aiName}`, 64, cardHeight - 64, width - 128, 28, 1);
    }

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return false;
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `B-09共同记录-${new Date().toISOString().slice(0, 10)}.png`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  }
}

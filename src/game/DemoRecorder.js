function createRecorder(stream, width, height) {
  const withAudio = stream.getAudioTracks().length > 0;
  const formats = [
    withAudio ? 'video/mp4;codecs=avc1,mp4a.40.2' : 'video/mp4;codecs=avc1',
    'video/mp4',
    withAudio ? 'video/webm;codecs=vp9,opus' : 'video/webm;codecs=vp9',
    'video/webm',
  ];
  const videoBitsPerSecond = Math.round(Math.max(12e6, Math.min(64e6, 22e6 * width * height / (1920 * 1080))));
  for (const mimeType of formats) {
    if (!MediaRecorder.isTypeSupported(mimeType)) continue;
    try {
      return new MediaRecorder(stream, { mimeType, videoBitsPerSecond, audioBitsPerSecond: 192000 });
    } catch (error) {
      if (error.name !== 'NotSupportedError') throw error;
    }
  }
  throw new Error('浏览器找不到可用的视频编码器。');
}

function recordingName(mimeType) {
  const date = new Date();
  const time = [date.getHours(), date.getMinutes(), date.getSeconds()]
    .map(value => String(value).padStart(2, '0')).join('');
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(value => String(value).padStart(2, '0')).join('-');
  return `B09-demo-${day}-${time}.${mimeType.startsWith('video/mp4') ? 'mp4' : 'webm'}`;
}

export class DemoRecorder {
  constructor({ surface, startButton, tools, status, stopButton, downloadLink, onBeforeShare, onQualityLock }) {
    this.surface = surface;
    this.startButton = startButton;
    this.tools = tools;
    this.status = status;
    this.stopButton = stopButton;
    this.downloadLink = downloadLink;
    this.onBeforeShare = onBeforeShare;
    this.onQualityLock = onQualityLock;
    this.state = 'idle';
    this.stream = null;
    this.recorder = null;
    this.downloadUrl = '';
    this.qualityLocked = false;
    this.restrictionTarget = globalThis.RestrictionTarget?.fromElement(surface).catch(() => null);

    startButton.addEventListener('click', () => this.start());
    stopButton.addEventListener('click', () => this.stop());
  }

  showStatus(message, { recording = false, download = false } = {}) {
    this.tools.classList.remove('hidden');
    this.tools.classList.toggle('recording', recording);
    this.stopButton.classList.toggle('hidden', !recording);
    this.downloadLink.classList.toggle('hidden', !download);
    this.status.textContent = message;
  }

  toggle() {
    if (this.state === 'recording') this.stop();
    else if (this.state === 'idle') this.start();
  }

  async start() {
    if (this.state !== 'idle') return;
    const devices = navigator.mediaDevices;
    if (!devices?.getDisplayMedia || !devices.setCaptureHandleConfig || !globalThis.MediaRecorder) {
      this.showStatus('请用电脑上的 Chrome 或 Edge 打开游戏录制。');
      return;
    }

    this.state = 'requesting';
    this.startButton.disabled = true;
    this.showStatus('请选择当前游戏标签页，并开启「共享标签页音频」。');
    try {
      const handle = crypto.randomUUID();
      devices.setCaptureHandleConfig({ handle, permittedOrigins: [location.origin] });
      this.onBeforeShare();
      this.stream = await devices.getDisplayMedia({
        video: { displaySurface: 'browser', frameRate: { ideal: 60, max: 60 } },
        audio: { suppressLocalAudioPlayback: false },
        preferCurrentTab: true,
        selfBrowserSurface: 'include',
        surfaceSwitching: 'exclude',
        monitorTypeSurfaces: 'exclude',
        systemAudio: 'exclude',
      });

      const track = this.stream.getVideoTracks()[0];
      if (track?.getCaptureHandle?.()?.handle !== handle) {
        this.reset();
        this.showStatus('请选择当前游戏标签页，再开始录制。', { download: Boolean(this.downloadUrl) });
        return;
      }

      const restrictionTarget = await this.restrictionTarget;
      if (restrictionTarget && track.restrictTo) {
        // Keep the live stop button outside the recorded game surface.
        await track.restrictTo(restrictionTarget).catch(() => {});
      }
      track.contentHint = 'detail';
      this.qualityLocked = true;
      this.surface.classList.add('is-demo-recording');
      this.onQualityLock(true);
      // Make sure the game presents a frame at the new render scale before starting the encoder.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (track.readyState !== 'live') throw new Error('标签页共享已结束。');

      const { width = window.innerWidth, height = window.innerHeight } = track.getSettings();
      const recorder = createRecorder(this.stream, width, height);
      this.recorder = recorder;
      const chunks = [];
      let failed = false;
      recorder.addEventListener('dataavailable', event => {
        if (event.data.size) chunks.push(event.data);
      });
      recorder.addEventListener('error', () => {
        failed = true;
        this.stop();
      });
      recorder.addEventListener('stop', () => {
        const type = recorder.mimeType || chunks[0]?.type || 'video/webm';
        this.reset();
        if (failed || !chunks.length) {
          this.showStatus('录制没有生成视频，可以重试。', { download: Boolean(this.downloadUrl) });
          return;
        }
        this.save(new Blob(chunks, { type }));
      }, { once: true });

      track.addEventListener('ended', () => this.stop(), { once: true });
      track.addEventListener('capturehandlechange', () => {
        if (track.getCaptureHandle()?.handle !== handle) {
          failed = true;
          this.stop();
        }
      });
      recorder.start(1000);
      this.state = 'recording';
      const silent = this.stream.getAudioTracks().length === 0;
      this.showStatus(`正在录制 · ${width} × ${height}${silent ? ' · 静音' : ''}`, { recording: true });
    } catch (error) {
      this.reset();
      const message = error.name === 'NotAllowedError' ? '已取消录制，或浏览器未授权共享。'
        : error.name === 'NotReadableError' ? '浏览器无法读取标签页画面，请重试。'
        : `无法开始录制。 ${error.message}`;
      this.showStatus(message, { download: Boolean(this.downloadUrl) });
    }
  }

  stop() {
    if (this.state !== 'recording') return;
    this.state = 'saving';
    this.showStatus('正在导出视频…');
    if (this.recorder.state !== 'inactive') this.recorder.stop();
  }

  reset() {
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = null;
    this.recorder = null;
    this.state = 'idle';
    this.startButton.disabled = false;
    this.surface.classList.remove('is-demo-recording');
    if (this.qualityLocked) {
      this.qualityLocked = false;
      this.onQualityLock(false);
    }
    navigator.mediaDevices.setCaptureHandleConfig({ handle: '', permittedOrigins: [] });
  }

  save(blob) {
    if (this.downloadUrl) URL.revokeObjectURL(this.downloadUrl);
    this.downloadUrl = URL.createObjectURL(blob);
    this.downloadLink.href = this.downloadUrl;
    this.downloadLink.download = recordingName(blob.type);
    const format = blob.type.startsWith('video/mp4') ? 'MP4' : 'WebM';
    this.showStatus(`${format} 已生成`, { download: true });
    this.downloadLink.click();
  }
}

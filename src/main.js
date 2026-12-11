import './style.css';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { KimiOrb } from './assets/KimiOrb.js';
import { PlayerCharacter } from './assets/PlayerCharacter.js';
import { AutoRiggedGLBPlayer } from './assets/AutoRigGLB.js';
import { AudioEngine } from './assets/AudioEngine.js';
import {
  SpaceStationRoom,
  WAYPOINTS,
  PUZZLE_SEQUENCE,
  VENT_INTAKE_CURVE,
  VENT_TRUNK_PATH,
  VENT_LOWER_PATH,
  VENT_NODE_IDS,
  VENT_POWER_REACH,
  VENT_SOUND_DEVICES,
  VENT_TAP_RANGE,
  VENT_RETURN_SLIDE_POINTS,
  VENT_EAST_DROP_POINTS,
} from './game/SpaceStationRoom.js';
import { ScannerSystem } from './game/ScannerSystem.js';
import { B09_ACCESS_SOURCE, readB09AccessSource } from './game/B09Access.js';
import { AIAgent2P, VoiceInput, getDefault2PConfig, isMoonshotEndpoint, list2PModels } from './game/AIAgent2P.js';
import { Depressurized, KIMI_VISION_LAYER } from './game/Depressurized.js';
import { SpatialMemory } from './game/SpatialMemory.js';
import { SpatialObservation, mapBearingFromYaw, mapHeading } from './game/SpatialObservation.js';
import { PlayerSocialGaze } from './game/PlayerSocialGaze.js';
import { KimiPhotoSystem } from './game/KimiPhotoSystem.js';
import { KimiMindDebugView } from './game/KimiMindDebugView.js';
import { DemoRecorder } from './game/DemoRecorder.js';
import {
  createMoodyIndustrialEnv,
  createTacticalFlashlightRig,
  LittleNightmaresGradeShader,
} from './game/VolumetricEffects.js';

// --- DOM Refs ---
const rootEl = document.getElementById('canvas-root');
const gameSurface = document.getElementById('game-surface');
const hudObjective = document.getElementById('hud-objective');
const scannerPill = document.getElementById('scanner-pill');
const scannerLabel = document.getElementById('scanner-label');
const interactPrompt = document.getElementById('interact-prompt');
const visionPulse = document.getElementById('vision-pulse');
const visionPulseLabel = document.getElementById('vision-pulse-label');
const commDockWrap = document.getElementById('comm-dock-wrap');
const commOrbCore = document.getElementById('comm-orb-core');
const commOrbRipple = document.getElementById('comm-orb-ripple');
const commToast = document.getElementById('comm-toast');
const commShell = document.getElementById('comm-shell');
const kimiSubtitle = document.getElementById('kimi-subtitle');
const subtitleSpeaker = document.getElementById('subtitle-speaker');
const subtitleText = document.getElementById('subtitle-text');
const commDot = document.getElementById('comm-dot');
const commAiName = document.getElementById('comm-ai-name');
const commStatus = document.getElementById('comm-status');
const commLog = document.getElementById('comm-log');
const commForm = document.getElementById('comm-form');
const commInput = document.getElementById('comm-input');
const btnVoice = document.getElementById('btn-voice');
const btnToggleLog = document.getElementById('btn-toggle-log');
const btnCollapseComm = document.getElementById('btn-collapse-comm');
const btnRestoreComm = document.getElementById('btn-restore-comm');
const btnOpenMind = document.getElementById('btn-open-mind');
const btnOpen2P = document.getElementById('btn-open-2p');
const btnToggleAudio = document.getElementById('btn-toggle-audio');
const renderQualitySelect = document.getElementById('render-quality');
const tpsCrosshair = document.getElementById('tps-crosshair');
const camHintEl = document.getElementById('cam-hint');
const compassEl = document.getElementById('heading-compass');
const compassNeedle = document.getElementById('compass-needle');
const compassHeading = document.getElementById('compass-heading');

function syncAudioBtnUI(on) {
  btnToggleAudio?.classList.toggle('muted', !on);
}

function setOrbMoodColor(colorHex) {
  if (!colorHex) return;
  document.documentElement.style.setProperty('--orb-color', colorHex);
  if (commDot) {
    commDot.style.background = colorHex;
    commDot.style.boxShadow = `0 0 8px ${colorHex}`;
  }
  if (commOrbCore) {
    commOrbCore.style.background = colorHex;
    commOrbCore.style.boxShadow = `0 0 10px ${colorHex}, 0 0 3px rgba(255,255,255,0.7)`;
  }
}

let commToastFadeTimer = null;
let commToastHideTimer = null;

function pulseCommOrb() {
  if (!commOrbRipple) return;
  commOrbRipple.classList.remove('pulse');
  void commOrbRipple.offsetWidth;
  commOrbRipple.classList.add('pulse');
}

function showSystemToast(text) {
  if (!commToast || !commShell.classList.contains('hidden')) return;
  if (commDockWrap) commDockWrap.classList.remove('hidden');

  clearTimeout(commToastFadeTimer);
  clearTimeout(commToastHideTimer);

  commToast.classList.remove('hidden', 'fading');
  commToast.textContent = text;
  commToastFadeTimer = setTimeout(() => {
    commToast.classList.add('fading');
    commToastHideTimer = setTimeout(() => commToast.classList.add('hidden'), 460);
  }, 4200);
}

let subtitleTimer;
function showKimiSubtitle(sender, text) {
  clearTimeout(subtitleTimer);
  subtitleSpeaker.textContent = sender;
  subtitleText.textContent = text;
  kimiSubtitle.classList.remove('hidden');
  pulseCommOrb();
  const readTime = THREE.MathUtils.clamp(4000 + text.length * 90, 6400, 16000);
  subtitleTimer = setTimeout(() => kimiSubtitle.classList.add('hidden'), readTime);
}

new ResizeObserver(() => {
  const height = commShell.offsetHeight;
  kimiSubtitle.style.setProperty('--comm-subtitle-clearance', height ? `${height + 36}px` : '0px');
}).observe(commShell);

let wasPointerLockedBeforeComm = false;

function openCommDrawer() {
  updateCommStatus();
  wasPointerLockedBeforeComm = isPointerLocked;
  suspendGameInput();
  commDockWrap?.classList.add('hidden');
  commToast?.classList.add('hidden');
  commShell.classList.remove('hidden');
  commLog.scrollTop = commLog.scrollHeight;
  commInput.focus();
}

function closeCommDrawer(restorePointerLock = false) {
  if (document.activeElement === commInput) commInput.blur();
  commShell.classList.add('hidden');
  if (game.kimiAwake) {
    commDockWrap?.classList.remove('hidden');
  }
  if (game.editingTerminal) {
    crtSource.focus();
  } else if (restorePointerLock && wasPointerLockedBeforeComm && !game.modalOpen) {
    requestCameraLock();
  }
  wasPointerLockedBeforeComm = false;
}

// Modals
const modal2P = document.getElementById('modal-2p');
const modalButtons = document.getElementById('modal-buttons');
const modalVictory = document.getElementById('modal-victory');

// 2P Config fields
const cfgAiName = document.getElementById('cfg-ai-name');
const cfgPlayerName = document.getElementById('cfg-player-name');
const cfgMemory = document.getElementById('cfg-memory');
const cfgMemoryFile = document.getElementById('cfg-memory-file');
const cfgBaseUrl = document.getElementById('cfg-base-url');
const cfgModel = document.getElementById('cfg-model');
const cfgApiKey = document.getElementById('cfg-api-key');
const modelCatalog = document.getElementById('cfg-model-catalog');
const modelCatalogStatus = document.getElementById('cfg-model-status');
const cfgChatStatus = document.getElementById('cfg-chat-status');
const btnFetchModels = document.getElementById('btn-fetch-models');
const default2PConfig = getDefault2PConfig();

// --- 1. Renderer, Moody PMREM Environment & Cinema Little Nightmares Camera ---
// The scene renders offscreen. The canvas only receives the final full-screen color pass.
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
function pixelRatioForBudget(pixels) {
  return Math.sqrt(pixels / (window.innerWidth * window.innerHeight));
}
function maxRenderPixelRatio() {
  const maxTextureSize = renderer.capabilities.maxTextureSize;
  return Math.min(
    window.devicePixelRatio,
    pixelRatioForBudget(3840 * 2160),
    maxTextureSize / Math.max(window.innerWidth, window.innerHeight)
  );
}
function minRenderPixelRatio() {
  return Math.min(window.devicePixelRatio, 0.52, pixelRatioForBudget(300_000));
}
function initialAutoPixelRatio() {
  return Math.min(1, pixelRatioForBudget(1_800_000), maxRenderPixelRatio());
}
function fixedPixelRatio(mode) {
  const native = maxRenderPixelRatio();
  if (mode === 'high') return native;
  if (mode === 'balanced') return Math.min(native * 0.85, 1, pixelRatioForBudget(1_150_000));
  if (mode === 'performance') return Math.min(native * 0.65, 0.65, pixelRatioForBudget(420_000));
  return null;
}
const QUALITY_STORAGE_KEY = 'b09-render-quality';
try {
  renderQualitySelect.value = localStorage.getItem(QUALITY_STORAGE_KEY) ?? 'auto';
} catch {
  // Quality selection still works in this session if storage is unavailable.
}
let renderQualityMode = renderQualitySelect.value || 'auto';
let preDemoRenderScale = null;
renderQualitySelect.value = renderQualityMode;
let renderPixelRatio = fixedPixelRatio(renderQualityMode) ?? initialAutoPixelRatio();
renderer.setPixelRatio(renderPixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.info.autoReset = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
rootEl.appendChild(renderer.domElement);

const scene = new THREE.Scene();
// Deep obsidian-slate space-station darkness (matches Codex Cryo-Sanctuary lighting!)
scene.background = new THREE.Color('#05080d');
scene.fog = new THREE.FogExp2('#070b11', 0.021);
scene.environment = createMoodyIndustrialEnv(renderer);

// Over-the-Shoulder Third-Person Camera — opens framing our tiny protagonist & Kimi facing the colossal Dark Moon!
const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.1, 120);
camera.position.set(-6.2, 1.9, 0.55);
const showKimiVision = new URLSearchParams(window.location.search).has('kimiVision');
if (showKimiVision) {
  camera.layers.enable(KIMI_VISION_LAYER);
}

const composer = new EffectComposer(renderer);
composer.setPixelRatio(renderPixelRatio);
composer.setSize(window.innerWidth, window.innerHeight);
composer.addPass(new RenderPass(scene, camera));
// Bloom is deliberately soft. Start its blur pyramid at a quarter of the scene dimensions.
class LowResolutionBloomPass extends UnrealBloomPass {
  setSize(width, height) {
    super.setSize(Math.max(2, Math.floor(width / 2)), Math.max(2, Math.floor(height / 2)));
  }
}
const bloomPass = new LowResolutionBloomPass(new THREE.Vector2(2, 2), 0.2, 0.54, 0.84);
composer.addPass(bloomPass);
const gradePass = new ShaderPass(LittleNightmaresGradeShader);
composer.addPass(gradePass);
updateRenderGrade();

// --- 2. Build Giant-Scale Little Nightmares Abandoned Space Station Bay + Invisible Depressurized ---
const room = new SpaceStationRoom(scene);
const audio = new AudioEngine();
const depressurized = new Depressurized(scene, showKimiVision);
const spatialMemory = new SpatialMemory();
const spatialObs = new SpatialObservation(room, spatialMemory);
const playerSocialGaze = new PlayerSocialGaze();

const mindDebugView = new KimiMindDebugView({
  mount: gameSurface,
  onToggle: (open) => btnOpenMind?.classList.toggle('on', open),
  onLatencyChange: (mode) => {
    aiAgent.setLatencySim(mode);
    updateObjectiveHint();
  },
});
btnOpenMind?.addEventListener('click', () => mindDebugView.toggle());
const urlParams = new URLSearchParams(window.location.search);
if (urlParams.has('debugVision') || urlParams.has('debugMind')) {
  mindDebugView.setVisible(true);
}

// --- 3. Protagonist + Subtle Character Rim Light + Dormant Kimi Orb (Codex Cryo-Sanctuary Opening Frame!) ---
const fallbackProtagonist = new PlayerCharacter();
fallbackProtagonist.root.scale.setScalar(1.0);
fallbackProtagonist.root.position.set(-9.8, 0, 0.0);
fallbackProtagonist.root.rotation.y = -Math.PI * 0.5;
fallbackProtagonist.setFlashlight(false);
scene.add(fallbackProtagonist.root);

let player = fallbackProtagonist;
const playerPos = new THREE.Vector3(-9.8, 0, 0.0);
let playerYaw = -Math.PI * 0.5;

// Subtle cool lunar rim light following protagonist so silhouette reads cleanly in dark shadows
const playerRimLight = new THREE.PointLight(0x8ec4e6, 1.15, 3.8, 1.65);
scene.add(playerRimLight);

// AAA World-Space Tactical Flashlight & Optical Scanner Illumination Rig (gobo SpotLight + spill + bounce + dust cone)
const flashlightRig = createTacticalFlashlightRig(scene);

const gltfLoader = new GLTFLoader();
fetch('/models/player.glb', { method: 'HEAD' })
  .then((res) => {
    const ct = res.headers.get('content-type') || '';
    if (res.ok && !ct.includes('text/html')) {
      gltfLoader.load('/models/player.glb', (gltf) => {
        const rigged = new AutoRiggedGLBPlayer(gltf);
        rigged.root.position.copy(playerPos);
        rigged.root.rotation.y = playerYaw;
        rigged.setScannerEquipped(game.hasScanner);
        rigged.setFlashlight(scanner.active);
        rigged.setPose(
          game.isCarrying
            ? 'carry'
            : game.hasScanner
              ? scanner.active
                ? 'idle'
                : 'scanner_lowered'
              : 'explore_idle'
        );
        scene.add(rigged.root);

        fallbackProtagonist.root.visible = false;
        fallbackProtagonist.setFlashlight(false);
        scene.remove(fallbackProtagonist.root);
        player = rigged;
      });
    }
  })
  .catch(() => { });

// Dormant frosted-blue Kimi Orb resting right beside protagonist on the reflective floor circle!
const kimi = new KimiOrb();
let shownOrbMood = null;
kimi.root.position.set(-10.25, 0, -0.68);
kimi.canOccupyFloor = (x, z) => room.canOccupy(x, z, 0.22);
kimi.setWander(false);
kimi.powerOff();
const kimiPhotos = new KimiPhotoSystem(renderer, scene, kimi, {
  visionLayer: KIMI_VISION_LAYER,
  ventGroup: room.ventGroup,
});
scene.add(kimi.root);

// --- 4. Core Game State ---
const game = {
  kimiAwake: false,
  hasScanner: false,
  isCarrying: false,
  buttonIndex: 0,
  buttonsSolved: false,
  airlockPanelSeen: false,
  ventEntryObserved: false,
  ventMoveTarget: null,
  ventReturnObserved: false,
  editingTerminal: false,
  crtNoiseAt: Infinity,
  crtApproachObserved: false,
  leftWakeArea: false,
  visitedRightSide: false,
  victoryTriggered: false,
  modalOpen: false,
  playerAlive: true,
};

let pulseTimer = 0;
function triggerVisionPulse(name) {
  pulseTimer = 3.3;
  const syncStatus = aiAgent.canRequestModel ? '已同步给搭档' : '扫描已记录 · 2P 暂无回复';
  visionPulseLabel.textContent = `${name} · ${syncStatus}`;
  visionPulse.classList.remove('hidden');
}

function appendChat(role, sender, text) {
  const div = document.createElement('div');
  div.className = `chat-msg ${role}`;
  if (role === 'sys') {
    div.textContent = text;
  } else {
    const who = document.createElement('span');
    who.className = 'who';
    who.textContent = `${sender}：`;
    div.appendChild(who);
    const snippet = role === 'ai' && /(?:^|\n)(const airlockProfiles = \[[^\n]*\];)$/.exec(text);
    if (snippet) {
      div.appendChild(document.createTextNode(text.slice(0, snippet.index)));
      const code = document.createElement('code');
      code.className = 'terminal-reply-code';
      code.textContent = snippet[1];
      div.appendChild(code);
      showKimiSubtitle(sender, text.slice(0, snippet.index).trim() || snippet[1]);
    } else {
      div.appendChild(document.createTextNode(text));
      if (role === 'ai') showKimiSubtitle(sender, text);
    }
  }
  commLog.appendChild(div);
  commLog.scrollTop = commLog.scrollHeight;
  if (role === 'sys' && game.kimiAwake) showSystemToast(text);
  return div;
}

function updateObjectiveHint() {
  if (game.victoryTriggered) {
    hudObjective.textContent = '气闸门后，是无尽的深空长廊。';
  } else if (room.airlockStage === 2) {
    hudObjective.textContent = '气闸门开了……向右走出这间舱室吧。';
  } else if (room.airlockStage === 1) {
    hudObjective.textContent =
      kimi.level === 'vent'
        ? '主锁已开！让搭档滚到头顶通风管东侧终点管道，它滚进去就会自己顺着管子掉下来！'
        : '门只弹开了一半，右下角那个低矮接口亮了——让搭档滚过去（或按 E 抱它贴过去）。';
  } else if (game.buttonIndex === PUZZLE_SEQUENCE.length) {
    hudObjective.textContent = spatialMemory.objectFacts.has('broken_console')
      ? 'B-09 拒绝开闸。按 Enter 和搭档核对检修日志。'
      : 'B-09 拒绝开闸。用扫描仪找找门控留下的检修记录。';
  } else if (kimi.level === 'vent' && !room.eastPowerOn) {
    const status = !aiAgent.hasApiConfig ? '2P 未连接'
      : !aiAgent.canRequestModel ? '2P 正在模拟无回复'
      : aiAgent.telemetry.lastStatus === '接口失败' ? '2P 接口请求失败'
      : '你可以透过玻璃跟上它。';
    hudObjective.textContent = `Kimi 已进入头顶的通风管 · ${status}`;
  } else if (!game.kimiAwake) {
    hudObjective.textContent = 'WASD 走近脚边的蓝色探测球，按 E 唤醒。';
  } else if (!game.hasScanner) {
    hudObjective.textContent = '朝地上的青色光圈走，按 E 拾取扫描仪。';
  } else if (room.eastPowerOn) {
    hudObjective.textContent = '东区已通电。检查气闸按钮台，扫描沿路设备，与搭档核对线索（Enter）。';
  } else if (game.visitedRightSide) {
    hudObjective.textContent = '东区断电。回西侧下弯管口，按 E 抱起搭档，再按 E 送它进管道。';
  } else if (game.leftWakeArea) {
    hudObjective.textContent = '穿过检修区，去看 B-09 气闸。C 躲进掩体 · Enter 问搭档看到什么。';
  } else if (spatialMemory.objectFacts.has('cryo_wake_log') || spatialMemory.objectFacts.has('cryo_quarantine_log')) {
    hudObjective.textContent = '按 Enter 和搭档核对记录。从隔断两侧进入检修区。';
  } else if (game.isCarrying) {
    hudObjective.textContent = '按 E 放下搭档，再把扫描仪对准休眠舱亮着青灯的记录器。';
  } else {
    hudObjective.textContent = '扫描仪（F）对准任一休眠舱的青灯记录器，停半秒。';
  }
}

function getNearestWaypointLabel(pos) {
  let best = '废弃空间站舱室中';
  let bestD = Infinity;
  for (const [, wp] of Object.entries(WAYPOINTS)) {
    const d = Math.hypot(pos.x - wp.pos.x, pos.z - wp.pos.z);
    if (d < bestD) {
      bestD = d;
      best = wp.label;
    }
  }
  return best;
}

function getCreatureSightDesc() {
  if (!game.kimiAwake) return '';
  const dbg = spatialObs.lastDebugState;
  const perc = dbg?.perception;
  if (!perc?.creatureObserved) return '';

  const cPos = dbg.truth.creature;
  const distToKimi = perc.creatureDist ?? Math.hypot(cPos.x - kimi.root.position.x, cPos.z - kimi.root.position.z);
  const dx = cPos.x - playerPos.x;
  const distToPlayer = Math.hypot(dx, cPos.z - playerPos.z);
  const sideText =
    distToPlayer < 0.9
      ? '几乎紧贴在搭档身边'
      : dx > 0
        ? `在搭档右侧约 ${distToPlayer.toFixed(1)} 米（距你 ${distToKimi.toFixed(1)} 米）`
        : `在搭档左侧约 ${distToPlayer.toFixed(1)} 米（距你 ${distToKimi.toFixed(1)} 米）`;

  if (cPos.state === 'windup' || cPos.state === 'execution') {
    return `中舱有一团由黑灰构成的高大人形「失压者」(creature_01)，它正抬起长臂朝搭档抓去！（${sideText}，人类肉眼完全看不见）`;
  }
  if (cPos.state === 'creeping') {
    return `黑灰正顺着搭档的衣服往上爬！中舱的「失压者」(creature_01) 已经摸到搭档了！（${sideText}）`;
  }
  if (cPos.state === 'listen' || cPos.state === 'patrol_wait') {
    return `你看见一团黑灰人形「失压者」(creature_01) 停在原地（${sideText}），人类肉眼看不见它。`;
  }
  return `你看见一团由黑灰构成、一只手臂拖过膝盖的高大人形「失压者」(creature_01) 正在中舱徘徊（${sideText}），人类肉眼完全看不见它。`;
}

function getPlayerZone() {
  if (playerPos.x < -5.55) return 'west_shelter';
  if (playerPos.x > 7.25) return 'east_safe';
  return 'mid_bay';
}

let lastVentLureAt = -999;
const VENT_LURE_COOLDOWN = 10.0;

function getVentLureCooldown() {
  return Math.max(0, lastVentLureAt + VENT_LURE_COOLDOWN - clock.elapsedTime);
}

function getObservedAirlockPanel() {
  if (!game.airlockPanelSeen) return null;
  const accepted = game.buttonIndex === PUZZLE_SEQUENCE.length;
  const phase = room.airlockStage === 2 ? 'open'
    : room.airlockStage === 1 ? 'aux_lock_pending'
      : accepted ? 'authorization_pending' : 'sequence_pending';
  return {
    phase,
    powered: room.eastPowerOn,
    buttons_entered: game.buttonIndex,
    buttons_total: PUZZLE_SEQUENCE.length,
    sequence_accepted: accepted,
  };
}

function captureKimiObservation(trigger = 'tick', playerSaid = null, eventsSinceLast = [], actionResult = null) {
  const isCrouchingNow = !game.isCarrying && (isCrouchToggled || isCrouchHeld());
  const scannerLiveNow =
    game.hasScanner && scanner.active && !game.isCarrying && !game.modalOpen && !game.editingTerminal && !depressurized.isGrabbing;
  return spatialObs.capture({
    simTime: clock.elapsedTime,
    trigger,
    playerSaid,
    kimiAwake: game.kimiAwake,
    kimiPos: kimi.root.position,
    kimiYaw: game.isCarrying ? playerYaw : kimi.facingYaw,
    kimiCarried: game.isCarrying,
    kimiLevel: kimi.level,
    kimiVentBranch: kimi.ventBranch,
    kimiInFlight: kimi.isFlying,
    ventMovingTo: game.ventMoveTarget,
    ventReturnObserved: game.ventReturnObserved,
    ventEntryObserved: game.ventEntryObserved,
    ventLureCooldown: getVentLureCooldown(),
    airlockPanel: getObservedAirlockPanel(),
    playerPos,
    playerViewBearing: mapBearingFromYaw(camYaw),
    playerAlive: game.playerAlive,
    playerCrouching: isCrouchingNow,
    scannerActive: scannerLiveNow,
    scannerAimPoint: scannerLiveNow ? smoothAimPoint : null,
    creaturePos: depressurized.position,
    creatureState: depressurized.state,
    eventsSinceLast,
    actionResult,
  });
}

function triggerEastPowerOn(sourceLabel) {
  if (room.eastPowerOn) return;
  room.setEastPower(true);
  if (!['alert', 'scared'].includes(kimi.mood)) kimi.playExpression('smug', { interrupt: true });
  audio.playPowerUp();
  audio.playSuccessChime();
  appendChat('sys', '', `⚡ ${sourceLabel} 合上了管道应急总闸！东区灯光、终端和四键按钮台恢复供电！`);
  spatialMemory.recordEvent(clock.elapsedTime, `${sourceLabel} 在通风管东段合上总闸，东区恢复供电`, 'unlock');
  updateObjectiveHint();
}

function triggerAuxLockUnlock(sourceLabel) {
  room.setAirlockStage(2);
  if (!['alert', 'scared'].includes(kimi.mood)) kimi.playExpression('relieved', { interrupt: true });
  audio.playSuccessChime();
  audio.playAirlockRumble();
  appendChat('sys', '', `⚡ ${sourceLabel} 释放了气闸副锁！大门正在升起`);
  spatialMemory.recordEvent(clock.elapsedTime, `${sourceLabel} 接通 aux_port 释放了气闸副锁`, 'unlock');
  updateObjectiveHint();
}

function triggerUpperReturnFlush() {
  if (kimi.level !== 'vent' || kimi.isFlying) return;
  const aiName = aiAgent.config.aiName || 'Kimi';
  audio.playVentClang();
  audio.playKimiChirp('scared');
  appendChat('sys', '', `💨 一股强风卷走了 ${aiName}！`);
  kimi.slideAlongCurve(VENT_RETURN_SLIDE_POINTS, {
    duration: 1.55,
    targetLevel: 'floor',
    mood: 'scared',
    landMood: 'angry',
    onLanded: () => {
      game.ventReturnObserved = true;
      audio.playVentClang();
      audio.playKimiChirp('angry');
      spatialMemory.recordEvent(clock.elapsedTime, `${aiName} 在上岔道被气流带回了西侧地面`, 'oops');
      updateObjectiveHint();
      if (game.kimiAwake) {
        aiAgent.pushWorldEvent(
          '你亲身经过上岔道的气流，刚落回西侧地面。',
          true
        );
      }
    },
  });
}

function triggerEastAutoDrop() {
  if (kimi.level !== 'vent' || kimi.isFlying) return;
  const aiName = aiAgent.config.aiName || 'Kimi';
  const poweredAtDrop = room.eastPowerOn;
  audio.playVentClang();
  kimi.slideAlongCurve(VENT_EAST_DROP_POINTS, {
    duration: 0.78,
    targetLevel: 'floor',
    mood: 'smug',
    landMood: poweredAtDrop ? 'smug' : 'scared',
    onLanded: () => {
      audio.playClick();
      updateObjectiveHint();
      if (poweredAtDrop) {
        appendChat('sys', '', `⬇ ${aiName} 滚进东侧终点管道，顺着管子稳稳滑回了地面！`);
        spatialMemory.recordEvent(clock.elapsedTime, `${aiName} 滚进东侧终点管道自动滑回地面与搭档重逢`, 'coop');
        if (game.kimiAwake) {
          aiAgent.pushWorldEvent('你沿着向下延伸的管道滑到了亮起灯的东区地面。', true);
        }
      } else {
        appendChat('sys', '', `😅 ${aiName} 还没合上红色总闸就直接滚进终点管掉回地面了！东区依然断电…`);
        spatialMemory.recordEvent(clock.elapsedTime, `${aiName} 忘了合总闸就直接滚进终点管道掉回了断电的东侧地面`, 'oops');
        if (game.kimiAwake) {
          aiAgent.pushWorldEvent(
            '你沿通风管滑回了东侧地面。这里的设备依然断电。',
            true
          );
        }
      }
    },
  });
}

function isKimiKnownLocation(locationId) {
  if (['player', 'wake_area', 'rusty_table', 'cargo_crate'].includes(locationId)) return true;
  if (spatialObs.lastSnapshot?.self?.node === locationId) return true;
  return spatialMemory.isPoiDiscovered(locationId);
}

function isKimiKnownDevice(deviceId) {
  const poiId = { aux_lock: 'aux_port', vent_drop: 'vent_chute' }[deviceId] || deviceId;
  return spatialMemory.isPoiDiscovered(poiId);
}

function getProviderLabel() {
  const base = aiAgent.config.apiBaseUrl || '';
  if (base.includes('deepseek.com')) return 'DeepSeek';
  if (base.includes('openai.com')) return 'OpenAI';
  if (isMoonshotEndpoint(base)) return 'Kimi API';
  return '自定义 API';
}

function updateCommStatus() {
  commStatus.title = aiAgent.telemetry.lastApiError || '';
  if (!aiAgent.hasApiConfig) commStatus.textContent = '未连接';
  else if (!aiAgent.canRequestModel) commStatus.textContent = '模拟无回复';
  else if (aiAgent.isBusy) commStatus.textContent = '思考中…';
  else if (aiAgent.telemetry.lastStatus === '接口失败') commStatus.textContent = '接口失败';
  else commStatus.textContent = getProviderLabel();
}

function focusKimiOnPlayer(duration = 3.2) {
  const playerObserved = spatialObs.lastDebugState?.perception?.playerObserved;
  if (!game.kimiAwake || game.isCarrying || !playerObserved || kimi.targetPos) return;
  if (kimi.attentionPlayer && kimi.attentionRemaining > 0.5) return;
  const result = spatialObs.focusLookAt('player', clock.elapsedTime, kimi.root.position);
  if (result.ok) kimi.attendTo(result.yaw, { player: true, duration });
}

function ventPathToX(track, fromX, toX) {
  const x = THREE.MathUtils.clamp(toX, track[0].x, track.at(-1).x);
  const next = track.findIndex(point => point.x >= x);
  const destination = next === 0 ? track[0] : track[next - 1].clone().lerp(
    track[next], (x - track[next - 1].x) / (track[next].x - track[next - 1].x)
  );
  const points = track.filter(point => point.x > Math.min(fromX, x) && point.x < Math.max(fromX, x));
  if (x < fromX) points.reverse();
  return [...points, destination];
}

const ventTracks = {
  trunk: VENT_TRUNK_PATH,
  up: [WAYPOINTS.vent_fork.pos, WAYPOINTS.vent_branch_up.pos],
  down: VENT_LOWER_PATH,
};
const ventWaypointsByNode = Object.fromEntries(Object.entries(VENT_NODE_IDS).map(([waypoint, id]) => [id, waypoint]));

function ventMovementInProgress() {
  return game.ventMoveTarget && kimi.targetPos
    ? { ok: false, level: 'vent', moving: true, target: game.ventMoveTarget, reason: '仍在沿导轨滚动，抵达后会更新观察。' }
    : null;
}

function moveOnVent(target, toX, branch) {
  const nodeId = VENT_NODE_IDS[target] || target;
  const fromX = kimi.root.position.x;
  const currentBranch = kimi.ventBranch;
  if (currentBranch === branch && Math.abs(fromX - toX) < 0.09) {
    return { ok: false, level: 'vent', target: nodeId, reason: '已经在该位置。可选择视野中的其他节点。' };
  }
  const forkX = WAYPOINTS.vent_fork.pos.x;
  const path = currentBranch === branch
    ? ventPathToX(ventTracks[branch], fromX, toX)
    : [...ventPathToX(ventTracks[currentBranch], fromX, forkX), ...ventPathToX(ventTracks[branch], forkX, toX)];
  const started = kimi.rollAlongPath(path, () => {
    game.ventMoveTarget = null;
    kimi.ventBranch = branch;
    if (target === 'vent_branch_up') {
      triggerUpperReturnFlush();
    } else if (target === 'vent_chute') {
      triggerEastAutoDrop();
    } else {
      const label = VENT_NODE_IDS[target] ? `导轨节点 ${nodeId}` : target === 'above_player' ? '搭档上方的管段' : '这段导轨的目标位置';
      spatialMemory.recordEvent(clock.elapsedTime, `Kimi 已抵达${label}`, 'move');
      aiAgent.pushWorldEvent(`你已抵达${label}，当前光学观察已更新。`, true, 'vent_arrival');
    }
  });
  if (!started) return { ok: false, level: 'vent', reason: '当前无法沿导轨滚动。' };
  game.ventMoveTarget = nodeId;
  return { ok: true, level: 'vent', target: nodeId, moving: true };
}

function rollOnVent(dx, dz, distance) {
  const branch = kimi.ventBranch;
  const track = ventTracks[branch];
  const x = kimi.root.position.x;
  const ahead = track.findIndex(point => point.x > x);
  const index = ahead > 0 ? ahead : ahead === 0 ? 1 : track.length - 1;
  const from = track[index - 1];
  const to = track[index];
  const length = from.distanceTo(to);
  const tangentX = (to.x - from.x) / length;
  const along = dx * tangentX + dz * (to.z - from.z) / length;
  if (Math.abs(along) < 0.3) return { ok: false, level: 'vent', reason: '这一方向偏离导轨。可以沿管滚动或选择可见的路标。' };
  const destination = THREE.MathUtils.clamp(x + distance * Math.sign(along) * tangentX, track[0].x, track.at(-1).x);
  if (branch !== 'trunk' && destination === track[0].x) {
    return moveOnVent('vent_fork', destination, 'trunk');
  }
  const atEnd = destination === track.at(-1).x;
  const endTarget = { trunk: 'vent_fork', up: 'vent_branch_up', down: 'vent_chute' };
  return moveOnVent(atEnd ? endTarget[branch] : 'along_rail', destination, branch);
}

// --- 5. AI Player-2 Sandbox Agent (Stage B/C: Structured Observation + SSE Streaming + Latency Resilience) ---
const aiAgent = new AIAgent2P({
  onSpeak: (text) => {
    focusKimiOnPlayer();
    playerSocialGaze.request();
    audio.playKimiChirp(kimi.mood);
    appendChat('ai', aiAgent.config.aiName || 'Kimi', text);
  },
  onThinking: (busy) => {
    updateCommStatus();
    if (busy && game.kimiAwake && !game.isCarrying && !kimi.targetPos) kimi.playExpression('thinking');
  },
  onApiError: (message) => {
    updateObjectiveHint();
    appendChat('sys', '', `2P 接口 · ${message}`);
  },
  onMoveTo: async (locId) => {
    if (!game.kimiAwake) return { ok: false, reason: '探测球尚未开机' };
    if (kimi.isFlying) return { ok: false, reason: '正在空中飞行或沿滑道滑落中' };
    if (game.isCarrying) {
      return { ok: false, reason: '当前正被搭档抱在怀里，无法自行滚动', observed_state: 'carried=true' };
    }
    let ventObservation;
    if (kimi.level === 'vent') {
      const moving = ventMovementInProgress();
      if (moving) return moving;
      // A tool call can arrive between regular perception ticks, including just after landing.
      ventObservation = captureKimiObservation('tool_result');
    }
    if (locId === 'player') {
      if (kimi.level === 'vent') {
        // Follow the current rail toward the player instead of cutting through the duct walls.
        const pSeen = spatialObs.lastDebugState?.perception?.playerObserved;
        const lastP = spatialMemory.getEntityLastSeen('player', clock.elapsedTime);
        const rawX = pSeen ? playerPos.x : lastP ? lastP.x : null;
        if (rawX == null) return { ok: false, reason: '当前视线和记忆中均无搭档位置' };
        const branch = kimi.ventBranch;
        const track = ventTracks[branch];
        const minX = branch === 'down' ? WAYPOINTS.vent_branch_down.pos.x : track[0].x;
        const maxX = branch === 'trunk' ? track.at(-1).x : track.at(-1).x - 0.75;
        const clampedX = THREE.MathUtils.clamp(rawX, minX, maxX);
        const target = branch === 'trunk' && clampedX === maxX ? 'vent_fork' : 'above_player';
        return moveOnVent(target, clampedX, branch);
      }
      const pSeen = spatialObs.lastDebugState?.perception?.playerObserved;
      const lastP = spatialMemory.getEntityLastSeen('player', clock.elapsedTime);
      const targetBase = pSeen ? playerPos : lastP ? new THREE.Vector3(lastP.x, 0, lastP.z) : null;
      if (!targetBase) return { ok: false, reason: '当前视线和记忆中均无搭档位置' };
      const offsetX = targetBase.x > 10.5 ? -0.9 : 0.9;
      const tx = THREE.MathUtils.clamp(targetBase.x + offsetX, -13.2, 13.2);
      const tz = THREE.MathUtils.clamp(targetBase.z + 0.45, -8.2, 8.2);
      const path = room.findFloorPath(kimi.root.position.x, kimi.root.position.z, tx, tz, 0.24);
      kimi.rollAlongPath(path);
      spatialMemory.recordEvent(clock.elapsedTime, 'Kimi 自主滚向搭档附近', 'move');
      return { ok: true, target: 'player', level: 'floor', moving: true };
    }
    if (ventObservation) {
      const waypointId = ventWaypointsByNode[locId] || (isKimiKnownLocation(locId) ? locId : null);
      const nodeId = VENT_NODE_IDS[waypointId];
      if (!ventObservation.vent_navigation?.nodes?.some(node => node.id === nodeId)) {
        return { ok: false, level: 'vent', reason: '请选择当前观察里列出的可达导轨节点。' };
      }
      const waypoint = WAYPOINTS[waypointId];
      return moveOnVent(waypointId, waypoint.pos.x, waypoint.branch);
    }
    if (!isKimiKnownLocation(locId)) {
      return { ok: false, reason: '尚未实际观察或记住这个地点，不能凭空规划路线' };
    }
    const wp = WAYPOINTS[locId];
    if (!wp) return { ok: false, reason: `未知地标 ID：${locId}` };
    const wpLevel = wp.level || 'floor';
    if (wpLevel !== kimi.level) {
      return {
        ok: false,
        reason:
          wpLevel === 'vent'
            ? `目标 ${locId} 位于头顶管道层，你目前在地面层无法自行爬上去`
            : `目标 ${locId} 在地面层，你目前位于头顶管道层，当前无法直接到达`,
        observed_state: `self_level=${kimi.level}`,
      };
    }

    const floorPath = room.findFloorPath(kimi.root.position.x, kimi.root.position.z, wp.pos.x, wp.pos.z, 0.24);
    kimi.rollAlongPath(floorPath);
    spatialMemory.recordEvent(clock.elapsedTime, `Kimi 自主滚向 ${wp.label}`, 'move');
    return { ok: true, target: locId, label: wp.label, level: kimi.level, moving: true };
  },
  onRollRelative: async (direction, distance) => {
    if (!game.kimiAwake) return { ok: false, reason: '探测球尚未开机' };
    if (kimi.isFlying) return { ok: false, reason: '正在空中飞行或沿滑道滑落中' };
    if (game.isCarrying) return { ok: false, reason: '当前正被搭档抱在怀里，无法自行滚动' };
    if (kimi.level === 'vent') {
      const moving = ventMovementInProgress();
      if (moving) return moving;
      captureKimiObservation('tool_result');
    }
    const distanceM = Number(distance);
    if (!Number.isFinite(distanceM) || distanceM < 0.5 || distanceM > 3) {
      return { ok: false, reason: '相对滚动距离必须在 0.5～3 米之间' };
    }

    let dx = 0;
    let dz = 0;
    const cardinal = {
      north: [0, -1],
      south: [0, 1],
      east: [1, 0],
      west: [-1, 0],
    };
    if (cardinal[direction]) {
      [dx, dz] = cardinal[direction];
    } else if (direction === 'toward_player' || direction === 'away_from_player') {
      const pSeen = spatialObs.lastDebugState?.perception?.playerObserved;
      const lastP = spatialMemory.getEntityLastSeen('player', clock.elapsedTime);
      const targetBase = pSeen ? playerPos : lastP;
      if (!targetBase) return { ok: false, reason: '当前视线和记忆中均无搭档位置' };
      dx = targetBase.x - kimi.root.position.x;
      dz = targetBase.z - kimi.root.position.z;
      const length = Math.hypot(dx, dz);
      if (length < 0.001) return { ok: false, reason: '搭档就在当前位置，无法确定相对滚动方向' };
      dx /= length;
      dz /= length;
      if (direction === 'away_from_player') {
        dx *= -1;
        dz *= -1;
      }
    } else {
      const sin = Math.sin(kimi.facingYaw);
      const cos = Math.cos(kimi.facingYaw);
      const relative = {
        forward: [sin, cos],
        backward: [-sin, -cos],
        left: [cos, -sin],
        right: [-cos, sin],
      };
      if (!relative[direction]) return { ok: false, reason: `未知的相对滚动方向：${direction}` };
      [dx, dz] = relative[direction];
    }

    if (kimi.level === 'vent') return rollOnVent(dx, dz, distanceM);
    const tx = kimi.root.position.x + dx * distanceM;
    const tz = kimi.root.position.z + dz * distanceM;
    if (!room.canOccupy(tx, tz, 0.24)) {
      return { ok: false, reason: '该方向的目标位置被墙体、设备或舱室边界挡住' };
    }
    const path = room.findFloorPath(kimi.root.position.x, kimi.root.position.z, tx, tz, 0.24);
    kimi.rollAlongPath(path);
    spatialMemory.recordEvent(clock.elapsedTime, `Kimi 自主选择向 ${direction} 滚动 ${distanceM.toFixed(1)} 米`, 'move');
    return { ok: true, direction, distance_m: distanceM, level: 'floor', moving: true };
  },
  onObserve: async (options = {}) => {
    if (!game.kimiAwake) return { ok: false, reason: '探测球尚未开机，光学镜头不可用' };
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const result = kimiPhotos.capture({
      simTime: clock.elapsedTime,
      node: spatialObs.lastSnapshot?.self?.node || 'unknown',
      reason: options.reason,
      save: options.save !== false,
      direction: options.direction || 'current',
      heading: options.heading,
    });
    if (result.ok) {
      const flash = document.getElementById('photo-flash');
      flash?.classList.remove('active');
      requestAnimationFrame(() => flash?.classList.add('active'));
      setTimeout(() => flash?.classList.remove('active'), 320);
      audio.playKimiChirp('normal');
      spatialMemory.recordEvent(
        clock.elapsedTime,
        result.saved ? 'Kimi 自主决定留下一张共同记忆底片' : 'Kimi 自主拍摄了一次光学观察',
        'photo'
      );
      if (result.saved) appendChat('sys', '', `${aiAgent.config.aiName || 'Kimi'} 自主留下了一张记忆底片。`);
    }
    return result;
  },
  onLookAt: async (targetId) => {
    if (!game.kimiAwake) return { ok: false, reason: '探测球尚未开机' };
    const res = spatialObs.focusLookAt(targetId, clock.elapsedTime, kimi.root.position);
    if (res.ok && typeof res.yaw === 'number' && !game.isCarrying) {
      kimi.attendTo(res.yaw, { player: res.target === 'player' });
    }
    if (res.ok) {
      spatialMemory.recordEvent(clock.elapsedTime, `Kimi 转向凝视 ${res.target}`, 'look');
    }
    return res;
  },
  onScan: async () => {
    if (!game.kimiAwake) return { ok: false, reason: '探测球尚未开机' };
    const res = spatialObs.triggerActiveScan(clock.elapsedTime);
    if (!res.ok) return res;

    audio.playCreatureCue('pulse');
    const bp = room.getSpatialBlueprint();
    const newlyFound = [];
    const sensorCenter = kimi.bodyPivot.getWorldPosition(new THREE.Vector3());
    for (const s of room.scannables) {
      if (s.requiresDirectedScan) continue;
      const d = sensorCenter.distanceTo(s.scanCenter);
      const los = spatialObs.hasLineOfSight(kimi.root.position.x, kimi.root.position.z, s.scanCenter.x, s.scanCenter.z, bp);
      if (d <= 4.5 && los && recordScanFact(s, 'active_scan')) {
        aiAgent.reportScan(s, false);
        newlyFound.push({ id: s.id, name: s.name, fact: s.hiddenAIData });
      }
    }
    if (newlyFound.length) {
      kimi.playExpression('curious', { interrupt: kimi.mood === 'thinking' });
      triggerVisionPulse(newlyFound.map(item => item.name).join('、'));
    } else {
      kimi.playExpression('thinking');
    }
    spatialMemory.recordEvent(clock.elapsedTime, 'Kimi 发射了 360° 主动光学扫描脉冲', 'scan');
    return { ...res, newly_discovered: newlyFound };
  },
  onSetExpression: (mood) => {
    if (!game.kimiAwake || !kimi.playExpression(mood, { interrupt: kimi.mood === 'thinking' })) {
      return { ok: false, reason: '当前表情无法切换，或同一表情正在播放。' };
    }
    return { ok: true, mood };
  },
  onOperateDevice: async (deviceId) => {
    if (kimi.isFlying) return { ok: false, reason: '目前随管道滑动中，暂时无法触及设备。' };
    if (kimi.level === 'vent') {
      const moving = ventMovementInProgress();
      if (moving) return moving;
      captureKimiObservation('tool_result');
      // Older model turns used the trunk ID for the eastern joint after restoring power.
      if (deviceId === 'vent_lure' && kimi.ventBranch === 'down' && room.eastPowerOn) deviceId = 'vent_east_coupling';
    }
    if (!isKimiKnownDevice(deviceId)) {
      return { ok: false, reason: '尚未实际观察或识别这个设备，不能凭空猜测它的用途' };
    }
    if (VENT_SOUND_DEVICES.has(deviceId)) {
      const joint = WAYPOINTS[deviceId];
      if (kimi.level !== 'vent' || kimi.ventBranch !== joint.branch) {
        return { ok: false, reason: '当前这段导轨够不到这个接头。' };
      }
      const cd = getVentLureCooldown();
      if (cd > 0) return { ok: false, reason: `接头还在震颤，约 ${cd.toFixed(1)} 秒后可再敲击。` };
      const source = joint.pos;
      const dist = kimi.root.position.distanceTo(source);
      if (dist > VENT_TAP_RANGE) {
        return {
          ok: false,
          reason: `离可敲击的管道接头还有 ${dist.toFixed(1)}m（有效范围 ${VENT_TAP_RANGE}m）`,
          target: deviceId,
          observed_state: `self_node=${spatialObs.lastSnapshot?.self?.node || 'vent'}`,
        };
      }
      lastVentLureAt = clock.elapsedTime;
      room.triggerVentLureVisual(source);
      audio.playVentClang();
      const duration = 8;
      const lured = depressurized.lureTo(source.x, source.z, duration);
      const sawReaction = lured && spatialObs.lastDebugState?.perception?.creatureObserved;
      const reaction = '敲击接头后，视野内的黑灰人影对这声金属响动有了反应。';
      if (sawReaction) {
        spatialMemory.recordObjectFact({
          objectId: deviceId, name: joint.label, node: deviceId,
          fact: reaction, observedAt: clock.elapsedTime, observedVia: 'visual',
        });
      }
      appendChat('sys', '', `🔔 ${aiAgent.config.aiName || 'Kimi'} 敲响了头顶的管道接头。`);
      spatialMemory.recordEvent(clock.elapsedTime, 'Kimi 敲响头顶管道接头', 'coop');
      return { ok: true, device: deviceId, sound: '清脆的金属敲击声', ...(sawReaction ? { lured_creature: true, observed_reaction: reaction } : {}) };
    }

    if (deviceId === 'vent_breaker') {
      if (kimi.level !== 'vent') return { ok: false, reason: 'vent_breaker 位于头顶通风管道东段，当前在地面无法触及' };
      if (kimi.ventBranch !== 'down') {
        return { ok: false, reason: '目前这段导轨够不到该设备。' };
      }
      if (room.eastPowerOn) return { ok: true, state: 'already_powered' };
      const dist = kimi.root.position.distanceTo(WAYPOINTS.vent_breaker.pos);
      if (dist > VENT_POWER_REACH) {
        return {
          ok: false,
          reason: `距离应急总闸过远（距 vent_breaker 约 ${dist.toFixed(1)}m，有效范围 ${VENT_POWER_REACH}m）`,
          observed_state: `self_node=${spatialObs.lastSnapshot?.self?.node || 'vent'}`,
        };
      }
      triggerEastPowerOn(aiAgent.config.aiName || 'Kimi');
      return { ok: true, device: 'vent_breaker', east_power_on: true };
    }

    if (deviceId === 'vent_drop') {
      if (kimi.level !== 'vent') return { ok: true, state: 'already_on_floor' };
      const moving = ventMovementInProgress();
      if (moving) return moving;
      return moveOnVent('vent_chute', WAYPOINTS.vent_chute.pos.x, 'down');
    }

    if (deviceId !== 'aux_lock') return { ok: false, reason: `未识别的设备 ID：${deviceId}` };
    if (kimi.level !== 'floor') {
      return { ok: false, reason: 'aux_port 位于地面墙脚，你目前在头顶通风管道内无法触及', observed_state: 'self_level=vent' };
    }
    if (room.airlockStage === 2) return { ok: true, state: 'already_open' };
    if (!game.buttonsSolved) {
      return { ok: false, reason: '主锁尚未解除，副锁处于机械互锁状态', observed_state: `button_progress=${game.buttonIndex}/4` };
    }
    const portPos = WAYPOINTS.aux_port.pos;
    const dist = Math.hypot(kimi.root.position.x - portPos.x, kimi.root.position.z - portPos.z);
    if (dist > 2.25) {
      return {
        ok: false,
        reason: `目标不在可操作范围内（当前距 aux_port 约 ${dist.toFixed(1)}m，有效范围 2.2m）`,
        observed_state: `self_node=${spatialObs.lastSnapshot?.self?.node || 'unknown'}`,
      };
    }
    triggerAuxLockUnlock(aiAgent.config.aiName || '2P');
    return { ok: true, device: 'aux_lock', airlock_stage: 2 };
  },
  getObservation: (trigger, playerSaid, eventsSinceLast, actionResult) =>
    captureKimiObservation(trigger, playerSaid, eventsSinceLast, actionResult),
  getFreshnessSnapshot: () => ({
    zone: getPlayerZone(),
    threatActive: ['listen', 'approach', 'windup', 'creeping'].includes(depressurized.state),
    airlockStage: room.airlockStage,
    buttonsSolved: game.buttonsSolved,
    buttonProgress: game.buttonIndex,
    airlockPanel: getObservedAirlockPanel(),
    ventReturnObserved: game.ventReturnObserved,
    ventEastObserved: spatialMemory.isPoiDiscovered('vent_breaker'),
    hasScanner: game.hasScanner,
    playerAlive: game.playerAlive,
  }),
  getRealTimeline: () => spatialMemory.eventLog,
  onTelemetry: (tel) => {
    mindDebugView.updateTelemetry(tel);
    updateCommStatus();
  },
});
mindDebugView.updateTelemetry(aiAgent.telemetry);

// --- 6. Automatic Passive Optical Scanner ---
function recordScanFact(scannable, observedVia) {
  const firstRead = !spatialMemory.objectFacts.has(scannable.id);
  spatialMemory.recordObjectFact({
    objectId: scannable.id,
    name: scannable.name,
    node: scannable.id,
    fact: scannable.hiddenAIData,
    observedAt: clock.elapsedTime,
    observedVia,
  });
  if (firstRead) {
    spatialMemory.recordEvent(clock.elapsedTime, `感知到「${scannable.name}」底层信息`, 'scan');
  }
  return firstRead;
}

const scanner = new ScannerSystem(room, (scannable, observedVia) => {
  if (!recordScanFact(scannable, observedVia)) return;
  kimi.playExpression('curious', { interrupt: kimi.mood === 'thinking' });
  audio.playScanPing();
  triggerVisionPulse(scannable.name);
  aiAgent.reportScan(scannable);
  updateObjectiveHint();
});

// --- 7. Voice Input (Hold V or Click Mic) ---
const voice = new VoiceInput(
  (interim) => {
    commInput.value = interim;
  },
  (finalTxt) => {
    commInput.value = finalTxt || '';
    if (finalTxt && submitPlayerChat(finalTxt)) commInput.value = '';
  },
  (recording) => {
    btnVoice.classList.toggle('recording', recording);
  }
);

function submitPlayerChat(text) {
  const clean = text.trim();
  if (!clean || !game.kimiAwake || !game.playerAlive) return false;
  if (!aiAgent.canRequestModel) {
    const status = aiAgent.hasApiConfig ? '当前为模拟无回复状态。' : 'Kimi 未连接，请在 2P 设置填写 API Key。';
    appendChat('sys', '', status);
    return false;
  }
  audio.ensureStarted();
  syncAudioBtnUI(true);
  appendChat('player', aiAgent.config.playerCallName || '我', clean);
  spatialMemory.recordEvent(clock.elapsedTime, `搭档对 Kimi 说：“${clean.slice(0, 32)}”`, 'chat');
  focusKimiOnPlayer(2.8);
  aiAgent.sendPlayerMessage(clean, clock.elapsedTime, getCrtReview(clean));
  return true;
}

commForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const txt = commInput.value;
  if (txt.trim() && !submitPlayerChat(txt)) return;
  commInput.value = '';
  // Press Enter to send (or empty Enter to close) -> smoothly collapse back to dot & re-lock camera!
  closeCommDrawer(true);
});

btnVoice.addEventListener('pointerdown', () => {
  audio.ensureStarted();
  syncAudioBtnUI(true);
  if (!voice.supported) {
    appendChat('sys', '', '当前浏览器不支持原生语音识别（建议 Chrome / Edge），请直接打字。');
    return;
  }
  voice.start();
});
window.addEventListener('pointerup', () => {
  if (voice.listening) voice.stop();
});

btnToggleLog.addEventListener('click', () => {
  const exp = commLog.classList.toggle('expanded');
  btnToggleLog.textContent = exp ? '收起' : '历史';
});

btnCollapseComm.addEventListener('click', () => {
  closeCommDrawer();
});

btnRestoreComm.addEventListener('click', () => {
  openCommDrawer();
});

// --- 8. 2P Wake-up & Memory Injection Modal Logic ---
const memoryOpsStat = document.getElementById('memory-ops-stat');
const memorySummaryPreview = document.getElementById('memory-summary-preview');
const btnCompactMemory = document.getElementById('btn-compact-memory');
const btnExportJson2P = document.getElementById('btn-export-json-2p');
const btnClearSummaries = document.getElementById('btn-clear-summaries');

let lastVictoryQuote = '';

function refreshMemoryOpsUI() {
  if (!memoryOpsStat || !memorySummaryPreview) return;
  const ctxN = aiAgent.messages.length;
  const trN = aiAgent.memoryManager.transcript.length;
  const eps = aiAgent.memoryManager.episodeSummaries;
  memoryOpsStat.textContent = `上下文 ${ctxN} 条 · 原文 ${trN} 句 · 梗概 ${eps.length} 段`;
  if (eps.length > 0) {
    const latest = eps[eps.length - 1];
    memorySummaryPreview.textContent = `【${latest.chapter}】${latest.summary_text}`;
  } else {
    memorySummaryPreview.textContent =
      '过关时会自动把旧地图 JSON 压缩成干净的经历梗概带入下一关；也可以随时手动整理或导出双方对话原文。';
  }
}

function downloadCompanionJSON() {
  const data = aiAgent.exportCompanionMemoryJSON(lastVictoryQuote);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  const safeAi = (aiAgent.config.aiName || 'Kimi').replace(/[^\w\u4e00-\u9fa5-]+/g, '_');
  const day = new Date().toISOString().slice(0, 10);
  const filename = `blindspot-memory-${safeAi}-${day}.json`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

btnCompactMemory?.addEventListener('click', async () => {
  if (!aiAgent.canRequestModel) {
    memorySummaryPreview.textContent = '请先连接 Kimi。已有原文仍可导出。';
    return;
  }
  btnCompactMemory.disabled = true;
  btnCompactMemory.textContent = '正在整理压缩…';
  try {
    const rec = await aiAgent.compactChapterMemory('B-09 废弃休眠舱');
    refreshMemoryOpsUI();
    if (rec) appendChat('sys', '', '已保存本关经历梗概。');
    else memorySummaryPreview.textContent = '本次未生成梗概。已有原文仍可导出。';
  } finally {
    btnCompactMemory.disabled = false;
    btnCompactMemory.textContent = '🧹 整理压缩本关记忆';
  }
});

btnExportJson2P?.addEventListener('click', () => {
  downloadCompanionJSON();
  btnExportJson2P.textContent = '已导出 .json ✓';
  setTimeout(() => {
    btnExportJson2P.textContent = '⬇ 导出原文 (.json)';
  }, 1600);
});

btnClearSummaries?.addEventListener('click', () => {
  aiAgent.memoryManager.clearSavedSummaries();
  spatialMemory.clearProgress();
  aiAgent._syncMemoryTelemetry();
  refreshMemoryOpsUI();
  appendChat('sys', '', '已清空跨关经历与地图探索进度。');
});

function sync2PModalFields() {
  const c = aiAgent.config;
  cfgAiName.value = c.aiName || 'Kimi';
  cfgPlayerName.value = c.playerCallName || '搭档';
  cfgMemory.value = c.memoryText || '';
  cfgBaseUrl.value = c.apiBaseUrl || default2PConfig.apiBaseUrl;
  const retiredDefault = isMoonshotEndpoint(cfgBaseUrl.value) && c.modelName?.trim() === 'kimi-k2-0905-preview';
  cfgModel.value = retiredDefault ? default2PConfig.modelName : c.modelName || default2PConfig.modelName;
  cfgChatStatus.textContent = retiredDefault
    ? '原默认模型已下线，已预填新模型。保存后生效，也可以从列表另选。'
    : aiAgent.telemetry.lastApiError || '';
  cfgApiKey.value = c.apiKey || '';
  refreshMemoryOpsUI();
}

let modelCatalogRequest = null;
function resetModelCatalog() {
  modelCatalogRequest?.abort();
  modelCatalogRequest = null;
  modelCatalog.replaceChildren();
  modelCatalog.classList.add('hidden');
  modelCatalogStatus.textContent = '';
  btnFetchModels.disabled = false;
}

function syncCatalogSelection() {
  modelCatalog.value = cfgModel.value.trim();
  if (modelCatalog.selectedIndex < 0) modelCatalog.selectedIndex = 0;
}

btnFetchModels.addEventListener('click', async () => {
  resetModelCatalog();
  const apiKey = cfgApiKey.value.trim();
  if (!apiKey) {
    modelCatalogStatus.textContent = '先填写 API Key。';
    cfgApiKey.focus();
    return;
  }
  const controller = new AbortController();
  modelCatalogRequest = controller;
  btnFetchModels.disabled = true;
  modelCatalogStatus.textContent = '正在获取模型…';
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const models = await list2PModels(cfgBaseUrl.value, apiKey, controller.signal);
    if (modelCatalogRequest !== controller) return;
    if (!models.length) {
      modelCatalogStatus.textContent = '接口没有返回可选的对话模型。仍可手动填写模型 ID。';
      return;
    }
    modelCatalog.append(new Option('选择一个模型', ''), ...models.map(id => new Option(id, id)));
    if (!cfgModel.value.trim()) cfgModel.value = models[0];
    syncCatalogSelection();
    modelCatalog.classList.remove('hidden');
    modelCatalogStatus.textContent = `获取到 ${models.length} 个模型。`;
  } catch (error) {
    if (modelCatalogRequest !== controller) return;
    const message = controller.signal.aborted ? '获取模型列表超时。'
      : error instanceof TypeError ? '无法连接模型接口。请检查 API 地址及浏览器跨域权限。'
      : error.message;
    modelCatalogStatus.textContent = `${message} 仍可手动填写模型 ID。`;
  } finally {
    clearTimeout(timeout);
    if (modelCatalogRequest === controller) {
      modelCatalogRequest = null;
      btnFetchModels.disabled = false;
    }
  }
});
modelCatalog.addEventListener('change', () => {
  if (modelCatalog.value) cfgModel.value = modelCatalog.value;
  else syncCatalogSelection();
});
cfgModel.addEventListener('input', syncCatalogSelection);
cfgBaseUrl.addEventListener('input', resetModelCatalog);
cfgApiKey.addEventListener('input', resetModelCatalog);

const API_PRESETS = {
  kimi: { url: default2PConfig.apiBaseUrl, model: default2PConfig.modelName },
  deepseek: { url: 'https://api.deepseek.com/v1', model: 'deepseek-flash' },
  openai: { url: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
};
document.querySelectorAll('[data-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const p = API_PRESETS[btn.dataset.preset];
    if (!p) return;
    resetModelCatalog();
    cfgBaseUrl.value = p.url;
    cfgModel.value = p.model;
  });
});

cfgMemoryFile.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    cfgMemory.value = String(reader.result || '');
  };
  reader.readAsText(file, 'utf-8');
});

function open2PModal() {
  suspendGameInput();
  sync2PModalFields();
  game.modalOpen = true;
  modal2P.classList.remove('hidden');
}

function close2PModal() {
  resetModelCatalog();
  game.modalOpen = false;
  modal2P.classList.add('hidden');
}

btnOpen2P.addEventListener('click', open2PModal);
document.getElementById('btn-close-2p').addEventListener('click', close2PModal);

document.getElementById('btn-confirm-2p').addEventListener('click', () => {
  audio.ensureStarted();
  syncAudioBtnUI(true);

  const connectedBefore = aiAgent.hasApiConfig;
  const apiKey = cfgApiKey.value.trim();
  aiAgent.updateConfig({
    mode: apiKey ? 'api' : 'disconnected',
    aiName: cfgAiName.value.trim() || 'Kimi',
    playerCallName: cfgPlayerName.value.trim() || '搭档',
    memoryText: cfgMemory.value,
    apiBaseUrl: cfgBaseUrl.value.trim() || default2PConfig.apiBaseUrl,
    modelName: cfgModel.value.trim() || default2PConfig.modelName,
    apiKey,
  });

  commAiName.textContent = aiAgent.config.aiName;
  updateCommStatus();
  // Stay collapsed to a single serene breathing orb dot by default (click dot or press Enter to chat!)
  commShell.classList.add('hidden');
  commDockWrap?.classList.remove('hidden');
  close2PModal();

  if (!game.kimiAwake) {
    game.kimiAwake = true;
    kimi.powerOn();
    audio.playKimiChirp('boot');
    appendChat('sys', '', `已唤醒 ${aiAgent.config.aiName}`);
    updateObjectiveHint();
    if (aiAgent.canRequestModel) setTimeout(() => aiAgent.requestWakeGreeting(), 850);
  } else {
    updateObjectiveHint();
    appendChat('sys', '', aiAgent.hasApiConfig ? '2P 连接设置已保存。' : 'Kimi 未连接。');
    if (!connectedBefore && aiAgent.canRequestModel) {
      aiAgent.pushWorldEvent('搭档重新启用了与你之间的通信。');
    }
  }
});

// --- 9. Abandoned 4-Button Console Modal Logic ---
const modalLedEls = Array.from(document.querySelectorAll('#modal-leds .led-lamp'));
const buttonPanelMsg = document.getElementById('button-panel-msg');
const COLOR_LABELS = { red: '红色', blue: '蓝色', yellow: '黄色', green: '绿色' };
const AUTHORIZATION_REQUIRED = '开闸请求已挂起 · AUTHORIZATION DENIED · 当前身份没有通行权限。';

function syncModalLeds(count, isErr = false) {
  modalLedEls.forEach((el, idx) => {
    el.classList.remove('ok', 'err');
    if (isErr) el.classList.add('err');
    else if (idx < count) el.classList.add('ok');
  });
}

function openButtonsModal() {
  suspendGameInput();
  game.airlockPanelSeen = true;
  game.modalOpen = true;
  syncModalLeds(game.buttonIndex);
  if (!room.eastPowerOn) {
    buttonPanelMsg.textContent = '东区供电中断 · 检修线路标记通向头顶管道。';
    if (game.kimiAwake) {
      aiAgent.pushWorldEvent('搭档尝试操作气闸四键按钮台，但东区处于断电黑屏状态，按钮毫无反应。', true);
    }
  } else {
    buttonPanelMsg.textContent = game.buttonsSolved
      ? '主锁已解除，请让 2P 搭档接入气闸右下角低矮接口。'
      : game.buttonIndex === PUZZLE_SEQUENCE.length ? AUTHORIZATION_REQUIRED : `进度：${game.buttonIndex} / 4`;
  }
  modalButtons.classList.remove('hidden');
}

function closeButtonsModal() {
  game.modalOpen = false;
  modalButtons.classList.add('hidden');
}

document.getElementById('btn-close-buttons').addEventListener('click', closeButtonsModal);

document.querySelectorAll('.hw-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.ensureStarted();
    syncAudioBtnUI(true);
    if (!room.eastPowerOn) {
      audio.playErrorBuzz();
      buttonPanelMsg.textContent = '气闸按钮台无响应 · 检修线路标记通向头顶管道。';
      return;
    }
    if (game.buttonIndex === PUZZLE_SEQUENCE.length) return;
    const color = btn.dataset.color;
    const expected = PUZZLE_SEQUENCE[game.buttonIndex];

    if (color === expected) {
      game.buttonIndex += 1;
      audio.playClick();
      syncModalLeds(game.buttonIndex, false);
      room.updateButtonLeds(game.buttonIndex, false);

      if (game.buttonIndex === PUZZLE_SEQUENCE.length) {
        audio.playErrorBuzz();
        buttonPanelMsg.textContent = AUTHORIZATION_REQUIRED;
        spatialMemory.recordEvent(clock.elapsedTime, '四色序列通过，气闸因通行权限不足挂起开闸请求', 'unlock');
        updateObjectiveHint();
        if (game.kimiAwake) {
          aiAgent.pushWorldEvent('搭档通过了四色序列，但气闸面板显示 AUTHORIZATION DENIED：当前身份没有通行权限。', true);
        }
      } else {
        buttonPanelMsg.textContent = `【${COLOR_LABELS[color]}】绿灯亮起（${game.buttonIndex}/4）`;
        if (game.kimiAwake) {
          aiAgent.pushWorldEvent(
            `搭档在门边按下了【${COLOR_LABELS[color]}】按钮，第 ${game.buttonIndex} 颗绿灯亮了！`,
            false
          );
        }
      }
    } else {
      game.buttonIndex = 0;
      audio.playErrorBuzz();
      syncModalLeds(0, true);
      room.updateButtonLeds(0, true);
      buttonPanelMsg.textContent = `✖ 【${COLOR_LABELS[color]}】报错重置`;
      if (game.kimiAwake) {
        aiAgent.pushWorldEvent(
          `搭档在门边按下了【${COLOR_LABELS[color]}】按钮，控制台发出刺耳报错并重置了！`,
          true
        );
      }
      setTimeout(() => {
        syncModalLeds(game.buttonIndex);
        room.updateButtonLeds(game.buttonIndex);
      }, 650);
    }
  });
});

const crtEditor = document.getElementById('crt-editor');
const crtSource = document.getElementById('crt-source');
const crtStatus = document.getElementById('crt-status');
const btnUndoCrt = document.getElementById('btn-undo-crt');
const btnResetCrt = document.getElementById('btn-reset-crt');
crtSource.value = B09_ACCESS_SOURCE;

const crtUndo = [];
const crtRedo = [];
let crtDraft = readCrtDraft();

function readCrtDraft() {
  return { value: crtSource.value, start: crtSource.selectionStart, end: crtSource.selectionEnd };
}

function updateCrtEditButtons() {
  btnUndoCrt.disabled = crtUndo.length === 0;
  btnResetCrt.disabled = crtSource.value === B09_ACCESS_SOURCE;
}

function keepCrtUndo(previous) {
  crtUndo.push(previous);
  if (crtUndo.length > 100) crtUndo.shift();
  crtRedo.length = 0;
}

function setCrtDraft(draft) {
  crtSource.value = draft.value;
  crtSource.focus();
  crtSource.setSelectionRange(draft.start, draft.end);
  crtDraft = draft;
  updateCrtEditButtons();
}

function changeCrtHistory(redo = false) {
  const from = redo ? crtRedo : crtUndo;
  const to = redo ? crtUndo : crtRedo;
  if (!from.length) return;
  to.push(readCrtDraft());
  setCrtDraft(from.pop());
  crtStatus.textContent = redo ? '已重做。' : '已撤销。';
}

function getCrtReview(text) {
  if (/\b(?:activeProfile|airlockProfiles|canOpenAirlock)\s*=/.test(text)) return { file: 'door-access.js' };
  if (!game.editingTerminal || !/(?:代码|权限|语法|名单|activeProfile|airlockProfiles|怎么[改修写填办]|帮我看)/.test(text)) return null;
  const draft = crtSource.value;
  const result = readB09AccessSource(draft);
  return {
    file: 'door-access.js',
    draft,
    diagnostic: result.error || (result.canOpenAirlock ? '当前稿通过权限检查，尚未应用。' : '当前身份没有通行权限。'),
  };
}

function nearCrtTerminal() {
  const { x, z } = WAYPOINTS.broken_console.pos;
  return Math.hypot(playerPos.x - x, playerPos.z - z) < 1.55;
}

function openCrtTerminal() {
  if (depressurized.state === 'creeping') return;
  if (!room.eastPowerOn || game.buttonIndex !== PUZZLE_SEQUENCE.length || game.buttonsSolved) {
    const status = room.eastPowerOn ? (game.buttonsSolved ? '开闸请求已批准。' : '无待处理的开闸请求。') : '终端断电。';
    appendChat('sys', '', `CRT · ${status}`);
    return;
  }
  game.editingTerminal = true;
  game.crtNoiseAt = clock.elapsedTime + 3.25;
  game.crtApproachObserved = false;
  isCrouchToggled = false;
  suspendGameInput();
  crtStatus.textContent = 'AUTHORIZATION DENIED · 当前开闸请求等待审核。';
  crtEditor.classList.remove('hidden');
  crtSource.focus();
  audio.playClick();
}

function closeCrtTerminal() {
  crtEditor.classList.add('hidden');
  game.editingTerminal = false;
  game.crtNoiseAt = Infinity;
  if (crtEditor.contains(document.activeElement)) document.activeElement.blur();
}

function applyCrtAccess() {
  if (!game.editingTerminal || !nearCrtTerminal() || game.buttonsSolved || !room.eastPowerOn ||
    game.buttonIndex !== PUZZLE_SEQUENCE.length || depressurized.isGrabbing || depressurized.state === 'creeping') return;
  const result = readB09AccessSource(crtSource.value);
  if (!result.canOpenAirlock) {
    crtStatus.textContent = result.error || 'AUTHORIZATION DENIED · 当前身份仍没有通行权限。';
    audio.playErrorBuzz();
    return;
  }

  game.buttonsSolved = true;
  room.setAirlockStage(1);
  closeCrtTerminal();
  audio.playSuccessChime();
  audio.playAirlockRumble();
  appendChat('sys', '', '✔ 通行权限已更新，挂起的开闸请求已通过。主锁解除，副锁仍锁定。');
  spatialMemory.recordEvent(clock.elapsedTime, '搭档修复了 CRT 的 B-09 权限名单，挂起的开闸请求通过，主锁解除', 'unlock');
  updateObjectiveHint();
  if (game.kimiAwake) {
    aiAgent.pushWorldEvent(
      '搭档按对了全部 4 个按钮并从 CRT 修复了门控权限。主锁已解除，右下角低矮副锁接口 aux_port 指示灯亮起。',
      true
    );
  }
}

document.getElementById('btn-close-crt').addEventListener('click', closeCrtTerminal);
document.getElementById('btn-apply-crt').addEventListener('click', applyCrtAccess);
btnUndoCrt.addEventListener('click', () => changeCrtHistory());
btnResetCrt.addEventListener('click', () => {
  keepCrtUndo(readCrtDraft());
  setCrtDraft({ value: B09_ACCESS_SOURCE, start: 0, end: 0 });
  crtStatus.textContent = '已恢复原稿。';
});
crtEditor.addEventListener('keydown', (event) => {
  if (event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey)) return;
  const key = event.key.toLowerCase();
  if (key !== 'z' && key !== 'y') return;
  event.preventDefault();
  changeCrtHistory(key === 'y' || event.shiftKey);
});
crtSource.addEventListener('beforeinput', (event) => {
  if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
    if (event.cancelable) {
      event.preventDefault();
      changeCrtHistory(event.inputType === 'historyRedo');
    }
  } else if (crtDraft.value === crtSource.value) {
    crtDraft = readCrtDraft();
  }
});
crtSource.addEventListener('input', () => {
  const next = readCrtDraft();
  if (crtDraft.value !== next.value) keepCrtUndo(crtDraft);
  crtDraft = next;
  updateCrtEditButtons();
});
document.getElementById('btn-copy-crt').addEventListener('click', async () => {
  crtSource.focus();
  try {
    await navigator.clipboard.writeText(crtSource.value);
    crtStatus.textContent = '代码已复制。';
  } catch {
    crtSource.select();
    crtStatus.textContent = '代码已选中，按 Ctrl+C 复制。';
  }
});

// --- 10. Victory Keepsake Card + Automatic Chapter Memory Compaction & JSON Export ---
let lastMemoryExportText = '';
let lastVictoryTimeLabel = '';

async function triggerVictory() {
  if (game.victoryTriggered) return;
  suspendGameInput();
  game.victoryTriggered = true;
  game.modalOpen = true;
  updateObjectiveHint();
  audio.playSuccessChime();

  const elapsedSec = Math.max(1, Math.round((Date.now() - aiAgent.stats.startedAt) / 1000));
  const mins = Math.floor(elapsedSec / 60);
  const secs = elapsedSec % 60;
  const timeLabel = `${mins}分${secs.toString().padStart(2, '0')}秒`;
  lastVictoryTimeLabel = timeLabel;
  const aiName = aiAgent.config.aiName || 'Kimi';
  const callName = aiAgent.config.playerCallName || '你';
  kimiPhotos.captureFinale(clock.elapsedTime, spatialObs.lastSnapshot?.self?.node || 'airlock_door');
  kimiPhotos.renderGallery(document.getElementById('victory-photos'));

  document.getElementById('victory-title').textContent = `${callName} & ${aiName} · 逃出废弃休眠舱`;
  const quoteEl = document.getElementById('victory-quote');
  const summaryEl = document.getElementById('victory-summary');
  const noSummary = '本关经历梗概尚未生成。原文记录可导出。';
  quoteEl.classList.toggle('hidden', !aiAgent.canRequestModel);
  quoteEl.textContent = aiAgent.canRequestModel ? `正在等待 ${aiName} 写下通关感言…` : '';
  summaryEl.textContent = aiAgent.canRequestModel ? '正在整理本关共同经历…' : noSummary;
  document.getElementById('victory-stats').innerHTML = `
    <div class="stat-box"><div class="num">${timeLabel}</div><div class="lbl">本局用时</div></div>
    <div class="stat-box"><div class="num">${aiAgent.memoryManager.transcript.length} 句</div><div class="lbl">原文对话</div></div>
    <div class="stat-box"><div class="num">${aiAgent.stats.scanCount} 处</div><div class="lbl">共享视野</div></div>
  `;
  modalVictory.classList.remove('hidden');

  // Run quote + chapter-end memory compaction (strips raw spatial JSON into clean story summary for next level!)
  const [quote, compacted] = await Promise.all([
    aiAgent.requestVictoryQuote(),
    aiAgent.compactChapterMemory('B-09 废弃休眠舱'),
  ]);
  lastVictoryQuote = quote;
  quoteEl.classList.toggle('hidden', !quote);
  quoteEl.textContent = quote ? `“${quote}” —— ${aiName}` : '';
  summaryEl.textContent = compacted?.summary_text || noSummary;
  lastMemoryExportText = aiAgent.exportCompanionMemoryMarkdown(quote);
  refreshMemoryOpsUI();
}

document.getElementById('btn-export-photos')?.addEventListener('click', async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  button.textContent = '正在冲洗共同记录…';
  try {
    const exported = await kimiPhotos.exportKeepsake({
      aiName: aiAgent.config.aiName || 'Kimi',
      callName: aiAgent.config.playerCallName || '搭档',
      quote: lastVictoryQuote,
      timeLabel: lastVictoryTimeLabel,
    });
    button.textContent = exported ? '共同记录已导出' : '暂时没有可导出的底片';
  } catch {
    button.textContent = '导出失败，请再试一次';
  } finally {
    setTimeout(() => {
      button.disabled = false;
      button.textContent = '导出共同记录 (.png)';
    }, 1800);
  }
});

document.getElementById('btn-export-json-victory')?.addEventListener('click', () => {
  downloadCompanionJSON();
  const btn = document.getElementById('btn-export-json-victory');
  if (btn) {
    btn.textContent = '已下载 .json ✓';
    setTimeout(() => {
      btn.textContent = '⬇ 导出对话原文 (.json)';
    }, 1800);
  }
});

document.getElementById('btn-copy-memory').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(lastMemoryExportText || aiAgent.exportCompanionMemoryMarkdown(lastVictoryQuote));
    document.getElementById('btn-copy-memory').textContent = '已复制梗概 ✓';
  } catch {
    console.log(lastMemoryExportText);
  }
});

document.getElementById('btn-replay').addEventListener('click', () => {
  spatialMemory.saveProgress();
  window.location.reload();
});

btnToggleAudio.addEventListener('click', () => {
  const on = audio.toggle();
  syncAudioBtnUI(on);
});

// --- 11. Over-the-Shoulder Third-Person Camera, Pointer-Lock Look & Center-Reticle Aiming ---
const keys = new Set();
const controlKeyFallbacks = {
  w: 'KeyW', a: 'KeyA', s: 'KeyS', d: 'KeyD',
  arrowup: 'ArrowUp', arrowdown: 'ArrowDown', arrowleft: 'ArrowLeft', arrowright: 'ArrowRight',
  shift: 'ShiftLeft', control: 'ControlLeft',
};
const controlCodes = new Set([...Object.values(controlKeyFallbacks), 'ShiftRight', 'ControlRight']);
const MAX_POINTER_DELTA = 180;
let isCrouchToggled = false;
let camYaw = -Math.PI * 0.5;
let camPitch = 0.04;
let lastCompassBearing = -1;

function updateCompass() {
  const bearing = mapBearingFromYaw(camYaw);
  if (bearing === lastCompassBearing) return;
  lastCompassBearing = bearing;
  const { label } = mapHeading(bearing);
  compassEl.setAttribute('aria-label', `北朝上的指南针，前方是${label}，${bearing}度`);
  compassNeedle.style.setProperty('--bearing', `${bearing}deg`);
  compassHeading.textContent = `${label} ${bearing}°`;
}
let curShoulderH = 1.44;
let curCamFov = 56;
let curCamDist = 2.85;
let isPointerLocked = false;
let dragPointerId = null;
let isRightAiming = false;
let lastPointerX = 0;
let lastPointerY = 0;
let ignorePointerMotionUntil = 0;

function controlCode(event) {
  if (event.code && event.code !== 'Unidentified') return event.code;
  return controlKeyFallbacks[event.key.toLowerCase()];
}

function isCrouchHeld() {
  return keys.has('ControlLeft') || keys.has('ControlRight');
}

function stopCameraDrag() {
  dragPointerId = null;
  isRightAiming = false;
}

function resetGameInput() {
  keys.clear();
  stopCameraDrag();
}

function suspendGameInput() {
  resetGameInput();
  if (document.pointerLockElement === renderer.domElement) document.exitPointerLock?.();
}

function requestCameraLock() {
  try {
    renderer.domElement.requestPointerLock?.()?.catch(() => {});
  } catch {
    // Drag-look is available when the browser denies pointer lock.
  }
}

const centerNDC = new THREE.Vector2(0, 0);
const camRaycaster = new THREE.Raycaster();
const aimRaycaster = new THREE.Raycaster();
const _camNeckOrigin = new THREE.Vector3();
const _camRightDir = new THREE.Vector3();
const _camPivot = new THREE.Vector3();
const _camLookDir = new THREE.Vector3();
const _camBackDir = new THREE.Vector3();
const _camDesiredPos = new THREE.Vector3();
const aimPoint = new THREE.Vector3(-2.5, 1.4, 0.2);
const smoothAimPoint = new THREE.Vector3(-2.5, 1.4, 0.2);
let scannerWasOnBeforeCarry = true;

// Whisper-subtle surface-aligned circular optical scan-zone indicator (barely-there clean ring!)
const aimDotGroup = new THREE.Group();
const aimCoreDot = new THREE.Mesh(
  new THREE.CircleGeometry(0.014, 16),
  new THREE.MeshBasicMaterial({
    color: 0xdaf6ff,
    transparent: true,
    opacity: 0.44,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
);
const aimInnerRingMat = new THREE.MeshBasicMaterial({
  color: 0x8ce2ff,
  transparent: true,
  opacity: 0.12,
  side: THREE.DoubleSide,
  depthWrite: false,
});
const aimOuterRing = new THREE.Mesh(new THREE.RingGeometry(0.085, 0.095, 32), aimInnerRingMat);

// Whisper-thin outer circular scan coverage boundary ring
const aimScanZoneMat = new THREE.MeshBasicMaterial({
  color: 0x88dcff,
  transparent: true,
  opacity: 0.13,
  side: THREE.DoubleSide,
  depthWrite: false,
});
const aimScanZoneRing = new THREE.Mesh(new THREE.RingGeometry(0.56, 0.574, 56), aimScanZoneMat);

// Ultra-faint fill inside the circular scan boundary
const aimScanFillMat = new THREE.MeshBasicMaterial({
  color: 0x88dcff,
  transparent: true,
  opacity: 0.012,
  side: THREE.DoubleSide,
  depthWrite: false,
});
const aimScanFill = new THREE.Mesh(new THREE.CircleGeometry(0.56, 56), aimScanFillMat);

aimDotGroup.add(aimScanFill, aimScanZoneRing, aimOuterRing, aimCoreDot);
aimDotGroup.visible = false;
scene.add(aimDotGroup);

const _aimHitNormal = new THREE.Vector3(0, 0, 1);
const _aimSmoothNormal = new THREE.Vector3(0, 0, 1);
const _aimLookPos = new THREE.Vector3();
const _aimNormalMat = new THREE.Matrix3();

document.addEventListener('pointerlockchange', () => {
  isPointerLocked = document.pointerLockElement === renderer.domElement;
  camHintEl?.classList.toggle('hidden', isPointerLocked);
  ignorePointerMotionUntil = performance.now() + 70;
  stopCameraDrag();
  if (!isPointerLocked) keys.clear();
  else if (document.hidden || isTypingInUI()) suspendGameInput();
});

renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.button !== 2) return;
  if (!commShell.classList.contains('hidden')) {
    closeCommDrawer();
  }
  if (game.modalOpen || game.editingTerminal) return;
  audio.ensureStarted();
  syncAudioBtnUI(true);

  dragPointerId = e.pointerId;
  isRightAiming = e.button === 2;
  lastPointerX = e.clientX;
  lastPointerY = e.clientY;
  if (e.button === 0 && !isPointerLocked) requestCameraLock();
});

window.addEventListener('pointerup', (e) => {
  if (e.pointerId === dragPointerId && !(e.buttons & 3)) stopCameraDrag();
  else if (e.pointerId === dragPointerId && e.button === 2) isRightAiming = false;
});

window.addEventListener('pointercancel', (e) => {
  if (e.pointerId === dragPointerId) stopCameraDrag();
});

window.addEventListener('pointermove', (e) => {
  if (document.hidden || isTypingInUI()) return;
  // A release can be missed when the pointer leaves the tab or a native menu opens.
  if (e.pointerId === dragPointerId) {
    if (!(e.buttons & 3)) stopCameraDrag();
    else isRightAiming = Boolean(e.buttons & 2);
  }
  if (!isPointerLocked && e.pointerId !== dragPointerId) return;

  let dx = e.movementX;
  let dy = e.movementY;
  if (!isPointerLocked) {
    dx = e.clientX - lastPointerX;
    dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
  }
  // Pointer lock can relocate the pointer and emit a spurious large delta.
  if (performance.now() < ignorePointerMotionUntil || !Number.isFinite(dx) || !Number.isFinite(dy) ||
      Math.abs(dx) > MAX_POINTER_DELTA || Math.abs(dy) > MAX_POINTER_DELTA) return;
  camYaw -= dx * (isPointerLocked ? 0.0024 : 0.0045);
  camPitch = THREE.MathUtils.clamp(camPitch - dy * (isPointerLocked ? 0.0022 : 0.0038), -0.68, 1.12);
});

scannerPill.addEventListener('click', () => {
  toggleScanner();
});

function isTypingInUI() {
  const tag = document.activeElement?.tagName;
  return game.modalOpen || game.editingTerminal || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function updateScannerPillUI() {
  if (!game.hasScanner) {
    if (scannerLabel) scannerLabel.textContent = '未拾取';
    scannerPill.classList.remove('on');
  } else if (game.isCarrying) {
    if (scannerLabel) scannerLabel.textContent = '抱球中';
    scannerPill.classList.remove('on');
  } else if (scanner.active) {
    if (scannerLabel) scannerLabel.textContent = '扫描 · F';
    scannerPill.classList.add('on');
  } else {
    if (scannerLabel) scannerLabel.textContent = '扫描 · 关';
    scannerPill.classList.remove('on');
  }
}

function setScannerPower(on) {
  if (!game.hasScanner || game.isCarrying) return;
  scanner.setActive(on);
  player.setScannerEquipped?.(true);
  player.setFlashlight(on);
  updateScannerPillUI();
  updateObjectiveHint();
}

function toggleScanner() {
  if (game.editingTerminal) return;
  if (!game.hasScanner) {
    appendChat('sys', '', '先去左边休眠舱旁按 E 拾取扫描仪。');
    return;
  }
  if (game.isCarrying) {
    appendChat('sys', '', '先按 E 把搭档放下才能开扫描仪。');
    return;
  }
  audio.ensureStarted();
  syncAudioBtnUI(true);
  const nextOn = !scanner.active;
  player.cancelInteraction?.();
  const played = player.playInteraction?.(nextOn ? 'scanner_raise' : 'scanner_lower', 0.45, () => {
    setScannerPower(nextOn);
    audio.playClick();
  });
  if (!played) {
    setScannerPower(nextOn);
    audio.playClick();
  }
}

function handleInteractE() {
  if (depressurized.isGrabbing) return;
  audio.ensureStarted();
  syncAudioBtnUI(true);

  // 1. Carrying Kimi -> check Vent Toss (west intake) OR aux_port dock OR normal put-down!
  if (game.isCarrying) {
    const intakeEntry = WAYPOINTS.vent_intake.floorEntry;
    const distIntake = Math.hypot(playerPos.x - intakeEntry.x, playerPos.z - intakeEntry.z);
    if (distIntake < 2.35) {
      const fromPos = kimi.bodyPivot.getWorldPosition(new THREE.Vector3());
      fromPos.y -= kimi.radius; // The flying root sits one radius below the orb's visual center.
      game.isCarrying = false;
      player.cancelInteraction?.();
      player.setPose(game.hasScanner ? (scannerWasOnBeforeCarry ? 'idle' : 'scanner_lowered') : 'explore_idle');
      if (game.hasScanner) setScannerPower(scannerWasOnBeforeCarry);
      else updateScannerPillUI();

      audio.playKimiChirp('scared');
      kimi.tossIntoVent(fromPos, VENT_INTAKE_CURVE, () => {
        game.ventEntryObserved = true;
        audio.playVentClang();
        appendChat('sys', '', `⬆ 你把 ${aiAgent.config.aiName || 'Kimi'} 一把抛进了头顶通风管道！（接下来靠它自己滚过岔道！）`);
        spatialMemory.recordEvent(clock.elapsedTime, `搭档把 ${aiAgent.config.aiName || 'Kimi'} 一把抛进了西侧高墙通风管道`, 'coop');
        updateObjectiveHint();
        if (game.kimiAwake) {
          aiAgent.pushWorldEvent('搭档把你抛进了西侧玻璃管口。你借着惯性在直轨上滚了一小段，脚下仍是玻璃。', true, 'vent_arrival');
        }
      });
      return;
    }

    const portPos = WAYPOINTS.aux_port.pos;
    const distPort = Math.hypot(playerPos.x - portPos.x, playerPos.z - portPos.z);
    const shouldDockAux = room.airlockStage === 1 && distPort < 2.45;

    game.isCarrying = false;
    kimi.setCarried(false);
    let dropX = shouldDockAux
      ? 12.6
      : THREE.MathUtils.clamp(playerPos.x + Math.sin(playerYaw) * 0.65, -13.2, 13.2);
    let dropZ = shouldDockAux
      ? 2.75
      : THREE.MathUtils.clamp(playerPos.z + Math.cos(playerYaw) * 0.65, -8.2, 8.2);
    if (!shouldDockAux && !room.canOccupy(dropX, dropZ, 0.24)) {
      dropX = playerPos.x;
      dropZ = playerPos.z;
    }
    kimi.root.position.set(dropX, 0, dropZ);
    player.cancelInteraction?.();
    player.setPose(game.hasScanner ? (scannerWasOnBeforeCarry ? 'idle' : 'scanner_lowered') : 'explore_idle');
    if (game.hasScanner) {
      setScannerPower(scannerWasOnBeforeCarry);
    } else {
      updateScannerPillUI();
    }
    audio.playClick();

    if (shouldDockAux) {
      triggerAuxLockUnlock(`你抱着 ${aiAgent.config.aiName || 'Kimi'} 贴近接口`);
      if (game.kimiAwake) {
        aiAgent.pushWorldEvent('搭档把你抱到 aux_port 低矮接口前，你已物理接通并释放了气闸副锁！大门正在打开！', true);
      }
      return;
    }

    spatialMemory.recordEvent(clock.elapsedTime, '搭档把 Kimi 放回地板上', 'carry');
    if (game.kimiAwake) aiAgent.pushWorldEvent('搭档把你放下了，放回到地板上。', true);
    return;
  }

  // 2. Wake up dormant Kimi Orb
  const distKimi = Math.hypot(playerPos.x - kimi.root.position.x, playerPos.z - kimi.root.position.z);
  if (!game.kimiAwake && distKimi < 1.9) {
    open2PModal();
    return;
  }

  // 3. Pick up dropped Optical Scanner
  if (!game.hasScanner) {
    const distScan = Math.hypot(
      playerPos.x - room.scannerPickup.position.x,
      playerPos.z - room.scannerPickup.position.z
    );
    if (distScan < 1.85) {
      game.hasScanner = true;
      const finishPickup = () => {
        room.scannerPickup.visible = false;
        scanner.setHasScanner(true);
        scannerWasOnBeforeCarry = true;
        setScannerPower(true);
        audio.playSuccessChime();
        if (game.kimiAwake) {
          appendChat('sys', '', '已拾取扫描仪 · 鼠标瞄准即可自动将画面同步给 2P');
          aiAgent.pushWorldEvent('搭档捡起了地上的手持光谱扫描仪并打开了它！', false);
        }
      };
      player.cancelInteraction?.();
      const played = player.playInteraction?.('scanner_pickup', 0.48, finishPickup);
      if (!played) finishPickup();
      return;
    }
  }

  // 4. Open Abandoned 4-Button Console near Airlock (East wall North of door)
  const btnPos = WAYPOINTS.button_panel.pos;
  const distBtn = Math.hypot(playerPos.x - btnPos.x, playerPos.z - btnPos.z);
  if (distBtn < 2.35) {
    openButtonsModal();
    return;
  }

  if (nearCrtTerminal()) {
    openCrtTerminal();
    return;
  }

  // 5. Pick up awake Kimi Orb (only when on floor!)
  if (game.kimiAwake && kimi.level === 'floor' && !kimi.isFlying && distKimi < 1.9) {
    scannerWasOnBeforeCarry = scanner.active || true;
    game.isCarrying = true;
    isCrouchToggled = false;
    aiAgent.stats.carryCount += 1;
    kimi.setCarried(true);
    scanner.setActive(false);
    player.setFlashlight(false);
    player.cancelInteraction?.();
    player.setPose('carry');
    updateScannerPillUI();
    audio.playKimiChirp('smug');
    spatialMemory.recordEvent(clock.elapsedTime, '搭档抱起了 Kimi', 'carry');
    aiAgent.pushWorldEvent('搭档直接把你抱起来放进怀里走了！', true);
  }
}

window.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.isComposing || e.repeat || document.hidden) return;
  if (e.code === 'F9' && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    e.preventDefault();
    demoRecorder.toggle();
    return;
  }
  if (e.target === renderQualitySelect) return;
  const k = e.key.toLowerCase();
  if (k === 'enter' && e.target.closest?.('#btn-demo-record, #demo-record-tools')) return;
  if (k === 'escape') {
    resetGameInput();
    if (game.editingTerminal) {
      if (commShell.classList.contains('hidden')) closeCrtTerminal();
      else closeCommDrawer();
      return;
    }
    if (!modal2P.classList.contains('hidden')) close2PModal();
    if (!modalButtons.classList.contains('hidden')) closeButtonsModal();
    if (!commShell.classList.contains('hidden')) closeCommDrawer();
    return;
  }

  if (k === 'enter') {
    const inCrtSource = game.editingTerminal && e.target === crtSource;
    if (inCrtSource && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      applyCrtAccess();
      return;
    }
    const commHidden = commShell.classList.contains('hidden');
    const crtChatShortcut = inCrtSource && commHidden && !e.shiftKey && !e.altKey;
    if (game.kimiAwake && !game.modalOpen && (crtChatShortcut || !isTypingInUI())) {
      e.preventDefault();
      if (commHidden) openCommDrawer();
      else closeCommDrawer(true);
      return;
    }
  }

  if (isTypingInUI()) return;

  const code = controlCode(e);
  if (controlCodes.has(code) && !e.altKey && !e.metaKey) keys.add(code);
  if (k === 'c' && !game.isCarrying) isCrouchToggled = !isCrouchToggled;
  if (k === 'm') mindDebugView.toggle();
  if (k === 'f') toggleScanner();
  if (k === 'e') {
    e.preventDefault();
    handleInteractE();
  }
  if (k === 'v' && game.kimiAwake && !voice.listening) {
    audio.ensureStarted();
    syncAudioBtnUI(true);
    voice.start();
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(controlCode(e));
  if ((e.code === 'KeyV' || e.key.toLowerCase() === 'v') && voice.listening) voice.stop();
}, true);

window.addEventListener('blur', suspendGameInput);
window.addEventListener('pagehide', suspendGameInput);
document.addEventListener('focusin', () => {
  if (isTypingInUI()) resetGameInput();
});

function applyRenderPixelRatio(ratio) {
  if (ratio === renderPixelRatio) return;
  renderPixelRatio = ratio;
  renderer.setPixelRatio(ratio);
  composer.setPixelRatio(ratio);
  updateRenderGrade();
}

function updateRenderGrade() {
  const { width, height } = composer.readBuffer;
  gradePass.uniforms.uTexel.value.set(1 / width, 1 / height);
  gradePass.uniforms.uSharpen.value = 0.28 * THREE.MathUtils.smoothstep(1 - renderPixelRatio / window.devicePixelRatio, 0.06, 0.55);
}

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const mode = preDemoRenderScale === null ? renderQualityMode : 'high';
  const ratio = fixedPixelRatio(mode) ?? THREE.MathUtils.clamp(renderPixelRatio, minRenderPixelRatio(), maxRenderPixelRatio());
  applyRenderPixelRatio(ratio);
  renderer.setSize(w, h);
  composer.setSize(w, h);
  updateRenderGrade();
  qualitySettlesAt = performance.now() + 700;
  qualityHeadroomMs = 0;
});

// --- 12. Main Render & Simulation Loop ---
const clock = new THREE.Clock();
const tmpVec = new THREE.Vector3();
const fallbackRayOrigin = new THREE.Vector3();
const fallbackRayDir = new THREE.Vector3();
const fallbackRayObj = { origin: fallbackRayOrigin, direction: fallbackRayDir };
const camLookTarget = new THREE.Vector3(-10.0, 1.8, 0.0);
let lastCreatureAlertAt = -999;
let lastWindupAlertAt = -999;
let lastCreatureExpressionAt = -999;
let lastDragAudioAt = -999;
let footstepDistAccum = 0;
let lastSpatialCaptureMs = -999;
let prevKimiSawCreature = false;
const perfStats = { fps: 60, triangles: 0, calls: 0, renderScale: renderPixelRatio };
let fpsFrames = 0;
let fpsWindowStart = performance.now();
let renderedTriangles = 0;
let renderedCalls = 0;
let qualitySettlesAt = fpsWindowStart + 1050;
let qualityHeadroomMs = 0;
let lastQualityIncreaseAt = -Infinity;
let nextQualityIncreaseAt = 0;
let lastPromptText = '';
const cameraHits = [];
const aimHits = [];
const IDLE_WAKEUP_MS = Math.max(10, Number(urlParams.get('idleSec') || 60)) * 1000;

document.addEventListener('visibilitychange', () => {
  if (document.hidden) suspendGameInput();
  else resetGameInput();
  fpsWindowStart = performance.now();
  fpsFrames = renderedTriangles = renderedCalls = qualityHeadroomMs = 0;
  qualitySettlesAt = fpsWindowStart + 700;
});

renderQualitySelect.addEventListener('change', () => {
  if (preDemoRenderScale !== null) return;
  renderQualityMode = renderQualitySelect.value;
  try {
    localStorage.setItem(QUALITY_STORAGE_KEY, renderQualityMode);
  } catch {
    // Keep the selected mode active when persistence is unavailable.
  }
  applyRenderPixelRatio(fixedPixelRatio(renderQualityMode) ?? initialAutoPixelRatio());
  resetQualityAdaptation();
});

function resetQualityAdaptation() {
  qualitySettlesAt = performance.now() + 700;
  qualityHeadroomMs = nextQualityIncreaseAt = 0;
  lastQualityIncreaseAt = -Infinity;
}

const demoRecorder = new DemoRecorder({
  surface: gameSurface,
  startButton: document.getElementById('btn-demo-record'),
  tools: document.getElementById('demo-record-tools'),
  status: document.getElementById('demo-record-status'),
  stopButton: document.getElementById('btn-demo-stop'),
  downloadLink: document.getElementById('demo-record-download'),
  onBeforeShare: suspendGameInput,
  onQualityLock: (locked) => {
    renderQualitySelect.disabled = locked;
    if (locked) {
      preDemoRenderScale = renderPixelRatio;
      renderQualitySelect.value = 'high';
      applyRenderPixelRatio(fixedPixelRatio('high'));
    } else {
      const autoRatio = THREE.MathUtils.clamp(preDemoRenderScale, minRenderPixelRatio(), maxRenderPixelRatio());
      preDemoRenderScale = null;
      renderQualitySelect.value = renderQualityMode;
      applyRenderPixelRatio(fixedPixelRatio(renderQualityMode) ?? autoRatio);
    }
    resetQualityAdaptation();
  },
});

function updateRenderQuality(fps, elapsed, now) {
  if (preDemoRenderScale !== null || renderQualityMode !== 'auto' || document.hidden || now < qualitySettlesAt) return;
  const maxRatio = maxRenderPixelRatio();
  const minRatio = minRenderPixelRatio();
  let nextRatio = renderPixelRatio;
  if (fps < 47) {
    nextRatio = Math.max(minRatio, renderPixelRatio * (fps < 31 ? 0.69 : 0.85));
    qualityHeadroomMs = 0;
    if (now - lastQualityIncreaseAt < 2500) nextQualityIncreaseAt = now + 6500;
  } else {
    qualityHeadroomMs = fps >= 56 && now >= nextQualityIncreaseAt ? qualityHeadroomMs + elapsed : 0;
    if (qualityHeadroomMs >= 1400) {
      const increase = fps >= 68 ? 1.34 : 1.23;
      nextRatio = Math.min(maxRatio, renderPixelRatio * increase);
      qualityHeadroomMs = 0;
      if (nextRatio > renderPixelRatio) lastQualityIncreaseAt = now;
    }
  }
  if (nextRatio === renderPixelRatio) return;
  applyRenderPixelRatio(nextRatio);
  qualitySettlesAt = now + 800;
}

function canOccupyRoom(x, z, r = 0.26) {
  return room.canOccupy(x, z, r);
}

const findCreaturePath = (x, z, targetX, targetZ, radius) => room.findFloorPath(x, z, targetX, targetZ, radius);

function resolveTargetPose(isMoving, isJogging, isCrouching) {
  if (depressurized.isGrabbing) return 'creature_recoil';
  if (game.isCarrying) return isMoving && player.actions?.carry_move ? 'carry_move' : 'carry';
  if (!game.hasScanner) {
    if (isCrouching) return isMoving ? 'crouch_move' : 'crouch_idle';
    if (isMoving) return isJogging ? 'explore_jog' : 'explore_walk';
    return 'explore_idle';
  }
  if (scanner.active) {
    if (isCrouching) return isMoving ? 'scanner_crouch_move' : 'scanner_crouch_idle';
    if (isMoving) return isJogging ? 'scanner_jog' : 'scanner_walk';
    return 'idle';
  }
  if (isCrouching) return isMoving ? 'scanner_lowered_crouch_move' : 'scanner_lowered_crouch_idle';
  if (isMoving) return isJogging ? 'scanner_lowered_jog' : 'scanner_lowered_walk';
  return 'scanner_lowered';
}

function computePrompt() {
  if (game.modalOpen || game.editingTerminal || depressurized.isGrabbing) return '';
  const aiName = aiAgent.config.aiName || 'Kimi';
  if (game.isCarrying) {
    const intake = WAYPOINTS.vent_intake.floorEntry;
    if (Math.hypot(playerPos.x - intake.x, playerPos.z - intake.z) < 2.35) {
      return `[E] 把 ${aiName} 抛进头顶通风管道！`;
    }
    if (room.airlockStage === 1) {
      const p = WAYPOINTS.aux_port.pos;
      if (Math.hypot(playerPos.x - p.x, playerPos.z - p.z) < 2.45) {
        return `[E] 将 ${aiName} 贴近接口释放副锁`;
      }
    }
    return `[E] 放下 ${aiName}`;
  }

  const distKimi = Math.hypot(playerPos.x - kimi.root.position.x, playerPos.z - kimi.root.position.z);
  if (!game.kimiAwake && distKimi < 1.9) return '[E] 唤醒蓝色探测球';

  if (!game.hasScanner) {
    const distScan = Math.hypot(
      playerPos.x - room.scannerPickup.position.x,
      playerPos.z - room.scannerPickup.position.z
    );
    if (distScan < 1.85) return '[E] 拾取扫描仪';
  }

  const btnPos = WAYPOINTS.button_panel.pos;
  const distBtn = Math.hypot(playerPos.x - btnPos.x, playerPos.z - btnPos.z);
  if (distBtn < 2.35) {
    if (!room.eastPowerOn) return '[E] 检查断电的按钮台';
    return game.buttonsSolved ? '[E] 查看按钮台' : '[E] 操作废弃按钮台';
  }

  if (nearCrtTerminal()) return '[E] 查看 CRT 检修终端';

  if (game.kimiAwake && kimi.level === 'floor' && !kimi.isFlying && distKimi < 1.9) {
    return `[E] 抱起 ${aiName}`;
  }
  return '';
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  gradePass.uniforms.uTime.value = t;

  const isCrouching = !game.isCarrying && (isCrouchToggled || isCrouchHeld());
  const blueprintNow = room.getSpatialBlueprint();
  const canSeePlayer = spatialObs.hasLineOfSight(
    depressurized.position.x, depressurized.position.z, playerPos.x, playerPos.z, blueprintNow
  );

  // 0. Invisible Creature ("失压者") Update — Fair Local Audio Telegraph + Cover Stealth + 2P Sight Warnings
  const creatureEvt = depressurized.update(dt, playerPos, {
    paused: game.modalOpen || game.victoryTriggered,
    canGrab: !game.modalOpen && !game.victoryTriggered,
    canOccupy: canOccupyRoom,
    canSeePlayer,
    isPlayerHidden: isCrouching && !canSeePlayer,
    terminalNoise: game.editingTerminal && t >= game.crtNoiseAt ? playerPos : null,
    findFloorPath: findCreaturePath,
  });

  // Fair local dragging audio telegraph + continuous spatial horror audio (whispers, vacuum howl, rare echoes, 3D Kimi!)
  const distPlayerToCreature = Math.hypot(
    playerPos.x - depressurized.position.x,
    playerPos.z - depressurized.position.z
  );
  const creatureState = depressurized.state;
  const creatureWalking = creatureState === 'patrol' || creatureState === 'approach' || creatureState === 'lured';
  if (!game.modalOpen && creatureWalking && distPlayerToCreature < 3.6 && t - lastDragAudioAt > 1.85) {
    lastDragAudioAt = t;
    audio.playCreatureCue('drag');
  }

  // Compute true stereo left/right pan relative to camera right vector (-cos(camYaw), sin(camYaw))
  const camRX = -Math.cos(camYaw);
  const camRZ = Math.sin(camYaw);
  const toCX = depressurized.position.x - playerPos.x;
  const toCZ = depressurized.position.z - playerPos.z;
  const creaturePan = distPlayerToCreature > 0.05 ? (toCX * camRX + toCZ * camRZ) / distPlayerToCreature : 0;

  const toKX = kimi.root.position.x - playerPos.x;
  const toKY = kimi.root.position.y - 1.1;
  const toKZ = kimi.root.position.z - playerPos.z;
  const kimiDist3D = game.isCarrying ? 0.45 : Math.hypot(toKX, toKY, toKZ);
  const kimiHoriz = Math.hypot(toKX, toKZ);
  const kimiPan = game.isCarrying || kimiHoriz < 0.05 ? 0 : (toKX * camRX + toKZ * camRZ) / kimiHoriz;

  audio.updateSpatialAudio(dt, {
    creatureDist: distPlayerToCreature,
    creaturePan,
    creatureState: depressurized.state,
    kimiDist: kimiDist3D,
    kimiPan,
    kimiInVent: kimi.level === 'vent',
    paused: game.modalOpen || game.victoryTriggered,
  });

  if (creatureEvt === 'windup') {
    audio.playCreatureCue('windup');
    if (game.kimiAwake && spatialObs.lastDebugState?.perception?.creatureObserved) {
      // Immediate ReflexLayer physical alert (never speaks scripted directional answers!)
      if (kimi.playExpression('alert', { interrupt: true })) {
        lastCreatureExpressionAt = t;
        audio.playKimiChirp('alert');
      }
      if (t - lastWindupAlertAt > 6) {
        lastWindupAlertAt = t;
        lastCreatureAlertAt = t;
        aiAgent.pushWorldEvent('视野内的失压者(creature_01)刚抬起长臂！', true, 'threat_change');
      }
    }
  } else if (creatureEvt === 'creeping') {
    if (game.editingTerminal) {
      closeCrtTerminal();
      closeCommDrawer();
    }
    audio.playErrorBuzz();
  } else if (creatureEvt === 'execution') {
    game.playerAlive = false;
    appendChat('sys', '', '你死了。生命信号已中断，正在等待西侧重生……');
    spatialMemory.recordEvent(clock.elapsedTime, '搭档被失压者处决，生命信号中断', 'death');
    if (game.kimiAwake) {
      aiAgent.pushWorldEvent(
        '搭档刚刚被失压者处决，已经死亡。player.alive=false。停止催促搭档按控制台或进行任何操作，先回应死亡并等待重生。',
        true,
        'player_death'
      );
    }
    if (game.isCarrying) {
      game.isCarrying = false;
      kimi.setCarried(false);
      const dropX = THREE.MathUtils.clamp(playerPos.x - 0.6, -13.2, 13.2);
      const dropZ = THREE.MathUtils.clamp(playerPos.z + 0.4, -8.2, 8.2);
      if (room.canOccupy(dropX, dropZ, 0.24)) {
        kimi.root.position.set(dropX, 0, dropZ);
      } else {
        kimi.root.position.set(playerPos.x, 0, playerPos.z);
      }
      updateScannerPillUI();
    }
    player.cancelInteraction?.();
    player.setPose('creature_recoil');
  } else if (creatureEvt === 'release') {
    resetGameInput();
    game.playerAlive = true;
    playerPos.set(-7.1, 0, 1.25);
    playerYaw = Math.PI * 0.5;
    camYaw = Math.PI * 0.5;
    camPitch = -0.05;
    appendChat('sys', '', '你已在西侧重生。按 C 蹲在铁桌或承重柱后，可以躲开失压者并和搭档重新确认情况。');
    spatialMemory.recordEvent(clock.elapsedTime, '搭档死亡后在中舱西侧重生', 'respawn');
    if (game.kimiAwake) {
      aiAgent.pushWorldEvent(
        '搭档刚刚在中舱西侧重生，player.alive=true。先确认搭档已经回来，再基于当前观察继续合作。',
        true,
        'player_respawn'
      );
    }
  }

  // ReflexLayer + first-sight alert strictly gated by SpatialObservation LoS (ZERO wall-hack!)
  const kimiSeesCreatureNow = !!spatialObs.lastDebugState?.perception?.creatureObserved;
  if (game.kimiAwake && !game.modalOpen && !game.victoryTriggered) {
    if (kimiSeesCreatureNow && spatialObs.lastDebugState.perception.playerObserved && game.editingTerminal &&
      t >= game.crtNoiseAt && !game.crtApproachObserved && depressurized.trackingTerminal && aiAgent.canRequestModel &&
      (depressurized.state === 'listen' || depressurized.state === 'approach')) {
      game.crtApproachObserved = true;
      const reaction = depressurized.state === 'listen' ? '停住并转向那边' : '正朝那边移动';
      aiAgent.pushWorldEvent(`检修终端传来断续的操作声，你看见黑灰人影${reaction}。`, true, 'threat_change');
    }
    if (kimiSeesCreatureNow && !prevKimiSawCreature) {
      if (t - lastCreatureExpressionAt >= 8 && kimi.playExpression('alert', { interrupt: true })) {
        lastCreatureExpressionAt = t;
        audio.playKimiChirp('alert');
      }
      if (t - lastCreatureAlertAt > 18) {
        lastCreatureAlertAt = t;
        aiAgent.pushWorldEvent('视野内刚刚出现一团黑灰人形「失压者」(creature_01)。', true, 'threat_change');
      }
    } else if (aiAgent.canRequestModel && !aiAgent.isBusy && !isTypingInUI() && Date.now() - aiAgent.lastActivityAt >= IDLE_WAKEUP_MS) {
      // Periodic idle wakeup (default 60s, override via ?idleSec=15 for quick testing)
      aiAgent.triggerIdleWakeup((Date.now() - aiAgent.lastActivityAt) / 1000);
    }
  } else if (game.modalOpen) {
    // Don't fire idle wakeups while the player is configuring settings or viewing modals
    aiAgent.lastActivityAt = Date.now();
  }
  prevKimiSawCreature = kimiSeesCreatureNow;

  // 1. Camera-Relative Third-Person Movement (WASD + Shift Jog + C/Ctrl Crouch)
  let inputFwd = 0;
  let inputRight = 0;
  if (!isTypingInUI() && !depressurized.isGrabbing) {
    if (keys.has('ArrowLeft')) camYaw += dt * 1.9;
    if (keys.has('ArrowRight')) camYaw -= dt * 1.9;
    if (keys.has('ArrowUp')) camPitch = THREE.MathUtils.clamp(camPitch + dt * 1.35, -0.68, 1.12);
    if (keys.has('ArrowDown')) camPitch = THREE.MathUtils.clamp(camPitch - dt * 1.35, -0.68, 1.12);
    if (keys.has('KeyW')) inputFwd += 1;
    if (keys.has('KeyS')) inputFwd -= 1;
    if (keys.has('KeyD')) inputRight += 1;
    if (keys.has('KeyA')) inputRight -= 1;
  }
  updateCompass();

  const fwdX = Math.sin(camYaw);
  const fwdZ = Math.cos(camYaw);
  const rightX = -Math.cos(camYaw);
  const rightZ = Math.sin(camYaw);

  let moveX = fwdX * inputFwd + rightX * inputRight;
  let moveZ = fwdZ * inputFwd + rightZ * inputRight;

  const isJogging = !game.isCarrying && !isCrouching && !isRightAiming && (keys.has('ShiftLeft') || keys.has('ShiftRight'));
  const isMoving = (inputFwd !== 0 || inputRight !== 0) && !depressurized.isGrabbing;
  const scannerLive =
    game.hasScanner && scanner.active && !game.isCarrying && !game.modalOpen && !game.editingTerminal && !depressurized.isGrabbing;

  if (isMoving) {
    const len = Math.hypot(moveX, moveZ) || 1;
    moveX /= len;
    moveZ /= len;
    const baseSpeed = game.isCarrying
      ? 2.65
      : isCrouching
        ? 1.95
        : isRightAiming
          ? 2.25
          : isJogging
            ? 5.35
            : 3.5;
    const speed = baseSpeed * depressurized.movementScale;
    const stepDist = speed * dt;
    const candX = playerPos.x + moveX * stepDist;
    const candZ = playerPos.z + moveZ * stepDist;

    const canStep = (nx, nz) =>
      canOccupyRoom(nx, nz, 0.26) && !depressurized.blocksMove(playerPos.x, playerPos.z, nx, nz);

    const prevStepX = playerPos.x;
    const prevStepZ = playerPos.z;

    if (canStep(candX, candZ)) {
      playerPos.x = candX;
      playerPos.z = candZ;
    } else if (canStep(candX, playerPos.z)) {
      playerPos.x = candX;
    } else if (canStep(playerPos.x, candZ)) {
      playerPos.z = candZ;
    } else {
      // Gentle automatic corner-glide nudge so brushing the edge of a pillar or baffle NEVER snags!
      const perpX = -moveZ;
      const perpZ = moveX;
      const nudge = stepDist * 0.72;
      if (canStep(playerPos.x + perpX * nudge, playerPos.z + perpZ * nudge)) {
        playerPos.x += perpX * nudge;
        playerPos.z += perpZ * nudge;
      } else if (canStep(playerPos.x - perpX * nudge, playerPos.z - perpZ * nudge)) {
        playerPos.x -= perpX * nudge;
        playerPos.z -= perpZ * nudge;
      }
    }

    // Metal-deck footsteps synced cleanly to real walked distance & crouch/walk/jog cadence!
    const movedStep = Math.hypot(playerPos.x - prevStepX, playerPos.z - prevStepZ);
    if (movedStep > 0.0005) {
      footstepDistAccum += movedStep;
      const strideLen = isCrouching ? 0.68 : isJogging ? 1.18 : 0.94;
      if (footstepDistAccum >= strideLen) {
        footstepDistAccum %= strideLen;
        audio.playFootstep(isCrouching ? 'crouch' : isJogging ? 'jog' : 'walk');
      }
    }

    if (playerPos.x > -5.55 && !game.leftWakeArea) {
      game.leftWakeArea = true;
      updateObjectiveHint();
    }
    if (playerPos.x > 6.5 && !game.visitedRightSide) {
      game.visitedRightSide = true;
      updateObjectiveHint();
    }
  } else {
    footstepDistAccum = Math.min(footstepDistAccum, 0.35);
  }

  // Smooth character facing: face camera forward when aiming/scanning, otherwise face movement direction!
  if (!depressurized.isGrabbing) {
    let desiredYaw = null;
    if (scannerLive || isRightAiming) {
      desiredYaw = camYaw;
    } else if (isMoving) {
      desiredYaw = Math.atan2(moveX, moveZ);
    }
    if (desiredYaw !== null) {
      let diff = desiredYaw - playerYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      playerYaw += diff * Math.min(1, dt * (scannerLive || isRightAiming ? 14 : 10));
    }
  }

  // 2. Over-the-Shoulder Third-Person Spring-Arm Camera (computed BEFORE aim raycast so reticle & beam stay 100% locked!)
  const basePlayerY = depressurized.isGrabbing ? depressurized.lift : 0;
  const targetShoulderH = isCrouching ? 1.02 : 1.46;
  curShoulderH = THREE.MathUtils.lerp(curShoulderH, targetShoulderH, Math.min(1, dt * 8));

  const aimFocus = isRightAiming || (scannerLive && isPointerLocked);
  const targetFov = isRightAiming ? 44 : scannerLive ? 50 : 56;
  curCamFov = THREE.MathUtils.lerp(curCamFov, targetFov, Math.min(1, dt * 8));
  if (Math.abs(camera.fov - curCamFov) > 0.05) {
    camera.fov = curCamFov;
    camera.updateProjectionMatrix();
  }

  // Pull the camera slightly closer when tilting up to watch Kimi through the glass.
  const lookUpFactor = Math.max(0, (camPitch - 0.18) / 0.9);
  const baseDist = isRightAiming ? 1.62 : scannerLive ? 2.12 : 2.85;
  const targetDist = Math.max(1.32, baseDist - lookUpFactor * 0.65);
  curCamDist = THREE.MathUtils.lerp(curCamDist, targetDist, Math.min(1, dt * 9));

  const shoulderOffset = isRightAiming ? 0.52 : 0.44;
  _camNeckOrigin.set(playerPos.x, basePlayerY + curShoulderH, playerPos.z);
  _camRightDir.set(rightX, 0, rightZ);
  let safeShoulder = shoulderOffset;
  camRaycaster.set(_camNeckOrigin, _camRightDir);
  camRaycaster.near = 0.02;
  camRaycaster.far = shoulderOffset + 0.25;
  const shoulderHits = camRaycaster.intersectObjects(room.cameraColliders || [], false);
  if (shoulderHits.length > 0) {
    safeShoulder = Math.max(0.08, shoulderHits[0].distance - 0.22);
  }
  _camPivot.copy(_camNeckOrigin).addScaledVector(_camRightDir, safeShoulder);

  const cosP = Math.cos(camPitch);
  _camLookDir.set(Math.sin(camYaw) * cosP, Math.sin(camPitch), Math.cos(camYaw) * cosP).normalize();
  _camBackDir.copy(_camLookDir).negate();

  let finalCamDist = curCamDist;
  camRaycaster.set(_camPivot, _camBackDir);
  camRaycaster.near = 0.05;
  camRaycaster.far = curCamDist + 0.22;
  cameraHits.length = 0;
  camRaycaster.intersectObjects(room.cameraColliders, false, cameraHits);
  if (cameraHits.length > 0) {
    finalCamDist = Math.max(0.48, cameraHits[0].distance - 0.22);
  }

  _camDesiredPos.copy(_camPivot).addScaledVector(_camBackDir, finalCamDist);
  _camDesiredPos.y = THREE.MathUtils.clamp(_camDesiredPos.y, 0.34, 9.15);
  camera.position.lerp(_camDesiredPos, Math.min(1, dt * 18));
  camLookTarget.copy(_camPivot).addScaledVector(_camLookDir, 12.0);
  camera.lookAt(camLookTarget);
  camera.updateMatrixWorld(true);

  // 3. Center-Reticle 3D Scanner Aiming + Surface-Hugging Circular Scan Coverage Ring!
  if (scannerLive) {
    aimRaycaster.setFromCamera(centerNDC, camera);
    aimHits.length = 0;
    aimRaycaster.intersectObjects(room.aimSurfaces, false, aimHits);
    const hit = aimHits[0];
    if (hit && hit.distance > 0.65) {
      aimPoint.copy(hit.point);
      if (hit.face) {
        _aimNormalMat.getNormalMatrix(hit.object.matrixWorld);
        _aimHitNormal.copy(hit.face.normal).applyMatrix3(_aimNormalMat).normalize();
        // Flip normal toward camera if DoubleSide back-face was hit
        if (_aimHitNormal.dot(aimRaycaster.ray.direction) > 0) _aimHitNormal.negate();
      } else {
        _aimHitNormal.copy(aimRaycaster.ray.direction).negate();
      }
    } else {
      aimPoint.copy(camera.position).addScaledVector(aimRaycaster.ray.direction, 16.0);
      _aimHitNormal.copy(aimRaycaster.ray.direction).negate();
    }
    smoothAimPoint.lerp(aimPoint, Math.min(1, dt * 22));
    _aimSmoothNormal.lerp(_aimHitNormal, Math.min(1, dt * 18)).normalize();

    const sweepingNow = !!scanner.currentlySweeping;
    const hitDistNow = camera.position.distanceTo(smoothAimPoint);
    // Scale the surface-hugging circular scan ring naturally with distance (matches real scanner aperture!)
    const zoneScale = THREE.MathUtils.clamp(hitDistNow * 0.145, 0.42, 1.55);

    aimDotGroup.visible = true;
    aimDotGroup.position.copy(smoothAimPoint).addScaledVector(_aimSmoothNormal, 0.028);
    _aimLookPos.copy(aimDotGroup.position).add(_aimSmoothNormal);
    aimDotGroup.lookAt(_aimLookPos);
    aimDotGroup.scale.setScalar(zoneScale);

    aimOuterRing.rotation.z = t * (sweepingNow ? 3.8 : 1.2);
    aimScanZoneMat.opacity = THREE.MathUtils.lerp(aimScanZoneMat.opacity, sweepingNow ? 0.36 : 0.13, Math.min(1, dt * 10));
    aimScanFillMat.opacity = THREE.MathUtils.lerp(aimScanFillMat.opacity, sweepingNow ? 0.04 : 0.012, Math.min(1, dt * 10));
    aimInnerRingMat.opacity = THREE.MathUtils.lerp(aimInnerRingMat.opacity, sweepingNow ? 0.42 : 0.12, Math.min(1, dt * 10));
  } else {
    aimDotGroup.visible = false;
  }

  tpsCrosshair?.classList.toggle('scanner-on', scannerLive);
  tpsCrosshair?.classList.toggle('aiming', aimFocus);
  tpsCrosshair?.classList.toggle('sweeping', !!(scannerLive && scanner.currentlySweeping));

  playerSocialGaze.begin();
  player.root.position.set(playerPos.x, basePlayerY, playerPos.z);
  player.root.rotation.y = playerYaw;
  const targetPose = resolveTargetPose(isMoving, isJogging, isCrouching);
  if (player.pose !== targetPose) player.setPose(targetPose);
  player.update(dt, kimi.root.position);
  if (depressurized.isGrabbing) {
    player.struggleInAir?.(depressurized.execution);
  }
  playerSocialGaze.update(dt, player, kimi.root.position, {
    enabled:
      game.kimiAwake &&
      !game.modalOpen &&
      !game.victoryTriggered &&
      !isMoving &&
      !isCrouching &&
      !scannerLive &&
      !depressurized.isGrabbing &&
      !player.interaction,
    carrying: game.isCarrying,
  });
  if (scannerLive) {
    player.root.updateMatrixWorld(true);
    player.aimScannerAt?.(smoothAimPoint);
  }

  depressurized.updateVisuals(playerPos, player.root);

  // Keep subtle cool rim light near tiny protagonist so dark bangs & undersuit always read cleanly
  playerRimLight.position.set(playerPos.x - 0.35, 1.38 + (depressurized.isGrabbing ? depressurized.lift : 0), playerPos.z + 1.15);

  // 2. Kimi Orb sync
  if (game.isCarrying) {
    player.getCarryWorldPosition(kimi.root.position);
    // Leave room for the orb's carried idle motion and its shell to clear the suit.
    kimi.root.position.x += Math.sin(playerYaw) * 0.018;
    kimi.root.position.z += Math.cos(playerYaw) * 0.018;
    kimi.root.quaternion.copy(player.root.quaternion);
  } else {
    kimi.root.quaternion.identity();
  }
  kimi.update(dt, playerPos, camera.position);
  if (kimi.mood !== shownOrbMood) {
    shownOrbMood = kimi.mood;
    setOrbMoodColor(kimi.getPreset().dotColor);
  }

  // 3. Automatic Passive Optical Scanner Perception + REAL Tactical Flashlight Illumination Rig
  let ray = scannerLive ? player.getScannerRay?.() : null;
  if (scannerLive && !ray) {
    fallbackRayOrigin.set(playerPos.x, 1.18, playerPos.z);
    fallbackRayDir.subVectors(smoothAimPoint, fallbackRayOrigin).normalize();
    ray = fallbackRayObj;
  }
  scanner.update(
    dt,
    t,
    ray?.origin ?? null,
    ray?.direction ?? null,
    scannerLive ? smoothAimPoint : null,
    kimi.bodyPivot.getWorldPosition(tmpVec),
    game.kimiAwake
  );
  flashlightRig.update(
    scannerLive,
    ray?.origin,
    smoothAimPoint,
    !!(scannerLive && scanner.currentlySweeping),
    dt,
    t
  );

  // 3.5. Embodied Dual-Level Spatial Perception & Kimi Mind Debug Window
  // Throttled cleanly (~8Hz when Mind Window open, ~3.5Hz when closed; AI turns always trigger an instant fresh capture!)
  const nowPerfMs = performance.now();
  const captureIntervalMs = mindDebugView.visible ? 120 : 280;
  if (nowPerfMs - lastSpatialCaptureMs >= captureIntervalMs || !spatialObs.lastSnapshot) {
    lastSpatialCaptureMs = nowPerfMs;
    const latestObs = spatialObs.capture({
      simTime: t,
      trigger: 'tick',
      kimiAwake: game.kimiAwake,
      kimiPos: kimi.root.position,
      kimiYaw: game.isCarrying ? playerYaw : kimi.facingYaw,
      kimiCarried: game.isCarrying,
      kimiLevel: kimi.level,
      kimiVentBranch: kimi.ventBranch,
      kimiInFlight: kimi.isFlying,
      ventMovingTo: game.ventMoveTarget,
      ventReturnObserved: game.ventReturnObserved,
      ventEntryObserved: game.ventEntryObserved,
      ventLureCooldown: getVentLureCooldown(),
      airlockPanel: getObservedAirlockPanel(),
      playerPos,
      playerViewBearing: mapBearingFromYaw(camYaw),
      playerAlive: game.playerAlive,
      playerCrouching: isCrouching,
      scannerActive: scannerLive,
      scannerAimPoint: scannerLive ? smoothAimPoint : null,
      creaturePos: depressurized.position,
      creatureState: depressurized.state,
      needDebugPolygon: mindDebugView.visible,
    });
    if (mindDebugView.visible) {
      mindDebugView.update(latestObs, spatialObs.lastDebugState, spatialMemory, nowPerfMs);
    }
  }

  if (pulseTimer > 0) {
    pulseTimer -= dt;
    if (pulseTimer <= 0) visionPulse.classList.add('hidden');
  }

  // 5. Update Room (including colossal Dark Moon camera-parallax!) & Prompt & Exit Check
  room.update(dt, t, camera.position);

  const promptTxt = computePrompt();
  if (promptTxt !== lastPromptText) {
    lastPromptText = promptTxt;
    interactPrompt.textContent = promptTxt;
    interactPrompt.classList.toggle('hidden', !promptTxt);
  }

  if (room.airlockStage === 2 && playerPos.x > 13.75 && !game.victoryTriggered) {
    triggerVictory();
  }

  renderer.info.reset();
  composer.render();

  // Lightweight live FPS / Triangle / DrawCall telemetry for Mind Window & __KIMI_BRAIN__.perf
  fpsFrames += 1;
  renderedTriangles += renderer.info.render.triangles;
  renderedCalls += renderer.info.render.calls;
  const elapsedPerf = nowPerfMs - fpsWindowStart;
  if (elapsedPerf >= 350) {
    perfStats.fps = (fpsFrames * 1000) / elapsedPerf;
    perfStats.triangles = Math.round(renderedTriangles / fpsFrames);
    perfStats.calls = Math.round(renderedCalls / fpsFrames);
    perfStats.renderScale = renderPixelRatio;
    fpsFrames = renderedTriangles = renderedCalls = 0;
    fpsWindowStart = nowPerfMs;
    updateRenderQuality(perfStats.fps, elapsedPerf, nowPerfMs);
    mindDebugView.updatePerf(perfStats);
  }
}

// Expose clean debug handle for Stage A/B/C inspection & 5-tier latency testing (never injected into LLM prompt!)
window.__KIMI_BRAIN__ = {
  memory: spatialMemory,
  observer: spatialObs,
  agent: aiAgent,
  game,
  kimi,
  creature: depressurized,
  photos: kimiPhotos,
  socialGaze: playerSocialGaze,
  debugView: mindDebugView,
  perf: perfStats,
  setLatencySim: (mode) => aiAgent.setLatencySim(mode),
  getObservation: () => spatialObs.lastSnapshot,
  getDebugState: () => spatialObs.lastDebugState,
};

updateObjectiveHint();
animate();

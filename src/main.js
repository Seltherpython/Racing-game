import * as THREE from 'three';
import './styles.css';
import { City } from './City.js';
import { MaterialLibrary } from './Materials.js';
import { Vehicle } from './Vehicle.js';
import { WetReflections } from './WetReflections.js';
import { PostPipeline } from './PostPipeline.js';
import { LightBeams } from './LightBeams.js';
import { ParticleEffects } from './ParticleEffects.js';
import { PhysicsWorld } from './PhysicsWorld.js';
import { TrafficSystem } from './TrafficSystem.js';
import { AudioSystem } from './AudioSystem.js';
import { UIController } from './UIController.js';
import { clamp, damp } from './utils.js';

const app = document.querySelector('#app');

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
// The city uses baked-style ambient, emissive windows and local lights; disabling per-frame
// shadow maps keeps the densely-instanced skyline responsive on integrated GPUs.
renderer.shadowMap.enabled = false;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x06111d);
scene.fog = new THREE.FogExp2(0x0b1624, .0095);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, .1, 680);
camera.position.set(2.75, 5, 106);

const ambient = new THREE.HemisphereLight(0x6f96c7, 0x151a25, 2.05);
scene.add(ambient);
const moon = new THREE.DirectionalLight(0xa9ceff, 1.8);
moon.position.set(-55, 88, 23);
moon.castShadow = false;
scene.add(moon);

const materials = new MaterialLibrary(renderer);
const city = new City(materials, scene);
const player = new Vehicle(materials, { color: '#d92750' });
scene.add(player.group);
const wetReflections = new WetReflections(renderer, scene, city, player, materials);
const post = new PostPipeline(renderer, scene, camera);
const lightBeams = new LightBeams(scene, city, player);
const particles = new ParticleEffects(scene, city);
const physics = new PhysicsWorld(city, player);
const audio = new AudioSystem();
let traffic = null;
physics.init().then(() => {
  traffic = new TrafficSystem(scene, materials, city, physics);
}).catch((error) => {
  // A graceful kinematic fallback keeps the city driveable if WebAssembly is unavailable.
  console.error('Physics failed to initialise; using fallback drive model.', error);
});

const hud = document.createElement('div');
hud.className = 'hud';
hud.innerHTML = `
  <div class="speed-card visible"><div><span class="speed-number">000</span><span class="speed-unit"> KM/H</span></div><div class="speed-gear">GEAR 1 · NIGHT RUN</div></div>
  <div class="hint-bar"><kbd>↑</kbd>/<kbd>↓</kbd> DRIVE &nbsp; <kbd>←</kbd>/<kbd>→</kbd> STEER &nbsp; <kbd>SPACE</kbd> DRIFT &nbsp; <kbd>R</kbd> RESET &nbsp; <kbd>G</kbd> GRADE</div>
  <div class="vignette"></div>`;
app.appendChild(hud);
const speedEl = hud.querySelector('.speed-number');
const gearEl = hud.querySelector('.speed-gear');

const input = { forward: false, backward: false, left: false, right: false, brake: false };
let gameState = 'menu';
let gradeEnabled = true;
const preventKeys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
window.addEventListener('keydown', (event) => {
  if (preventKeys.has(event.code)) event.preventDefault();
  if (event.code === 'Escape' && !event.repeat) {
    if (gameState === 'playing') pauseGame();
    else if (gameState === 'paused') resumeGame();
    return;
  }
  if (gameState === 'playing') {
    if (event.code === 'ArrowUp') input.forward = true;
    if (event.code === 'ArrowDown') input.backward = true;
    if (event.code === 'ArrowLeft') input.left = true;
    if (event.code === 'ArrowRight') input.right = true;
    if (event.code === 'Space') input.brake = true;
    if (event.code === 'KeyR' && !event.repeat) restartDrive();
  }
  if (event.code === 'KeyG' && !event.repeat) {
    gradeEnabled = !gradeEnabled;
    post.setGrade(gradeEnabled);
  }
});
window.addEventListener('keyup', (event) => {
  if (event.code === 'ArrowUp') input.forward = false;
  if (event.code === 'ArrowDown') input.backward = false;
  if (event.code === 'ArrowLeft') input.left = false;
  if (event.code === 'ArrowRight') input.right = false;
  if (event.code === 'Space') input.brake = false;
});
window.addEventListener('blur', () => Object.keys(input).forEach((key) => { input[key] = false; }));
// Browsers require a gesture before any sound can begin.
window.addEventListener('pointerdown', () => audio.start(), { once: true });

const cameraTarget = new THREE.Vector3();
const cameraGoal = new THREE.Vector3();
const offset = new THREE.Vector3();
const cameraRight = new THREE.Vector3();
const motionDirection = new THREE.Vector2(0, .8);
let cameraShakeEnabled = localStorage.getItem('night-drive-shake') !== 'false';
let impactShake = 0;
let elapsed = 0;
let frameCounter = 0;
let last = performance.now();

function triggerCameraShake(strength = 1) {
  impactShake = Math.max(impactShake, clamp(strength, 0, 1.5));
}

function setCameraShake(enabled) {
  cameraShakeEnabled = enabled;
  localStorage.setItem('night-drive-shake', String(enabled));
}

const gameSettings = {
  quality: localStorage.getItem('night-drive-quality') || 'high',
  volume: audio.volume,
  shake: cameraShakeEnabled,
};
const speedCard = hud.querySelector('.speed-card');

function applyQuality(quality) {
  gameSettings.quality = quality;
  localStorage.setItem('night-drive-quality', quality);
  const pixelRatio = quality === 'low' ? 1 : quality === 'medium' ? Math.min(window.devicePixelRatio, 1.35) : Math.min(window.devicePixelRatio, 1.75);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  post.setSize(window.innerWidth, window.innerHeight, pixelRatio);
  post.setQuality(quality);
  wetReflections.setQuality(quality);
  lightBeams.setQuality(quality);
  particles.setQuality(quality);
}

function startGame() {
  gameState = 'playing';
  Object.keys(input).forEach((key) => { input[key] = false; });
  speedCard.classList.add('visible');
  ui.hide();
  audio.start();
}
function pauseGame() {
  if (gameState !== 'playing') return;
  gameState = 'paused';
  Object.keys(input).forEach((key) => { input[key] = false; });
  speedCard.classList.remove('visible');
  post.setMotion(0, motionDirection);
  ui.showPause();
}
function resumeGame() {
  if (gameState !== 'paused') return;
  gameState = 'playing';
  speedCard.classList.add('visible');
  ui.hide();
  audio.start();
}
function restartDrive() {
  physics.resetPlayer();
  player.repair();
  triggerCameraShake(.16);
  ui.showToast('CAR RESET');
}
function quitToMenu() {
  Object.keys(input).forEach((key) => { input[key] = false; });
  physics.resetPlayer();
  player.repair();
  gameState = 'menu';
  speedCard.classList.remove('visible');
  ui.showMenu();
}

const savedColor = localStorage.getItem('night-drive-car-color');
if (savedColor) player.setColor(savedColor);
const ui = new UIController(app, gameSettings, {
  play: startGame,
  resume: resumeGame,
  restart: restartDrive,
  quit: quitToMenu,
  color: (color) => { player.setColor(color); localStorage.setItem('night-drive-car-color', color); },
  quality: applyQuality,
  volume: (volume) => { gameSettings.volume = volume; audio.setVolume(volume); },
  shake: (enabled) => { gameSettings.shake = enabled; setCameraShake(enabled); },
});
applyQuality(gameSettings.quality);
ui.showMenu();
speedCard.classList.remove('visible');

function updateCamera(dt) {
  const speedFactor = clamp(Math.abs(player.speed) / 38, 0, 1);
  player.getForward(offset);
  player.getRight(cameraRight);
  cameraGoal.copy(player.group.position)
    .addScaledVector(offset, -8.4 - speedFactor * 2.6)
    .add(new THREE.Vector3(0, 3.7 + speedFactor * .45, 0));
  camera.position.lerp(cameraGoal, 1 - Math.exp(-dt * 4.8));
  impactShake = damp(impactShake, 0, 9, dt);
  if (cameraShakeEnabled) {
    const speedShake = speedFactor * speedFactor * .075;
    const hit = impactShake * .38;
    const lateral = Math.sin(elapsed * 48.3) * (speedShake + hit);
    const vertical = Math.cos(elapsed * 62.7) * (speedShake * .52 + hit * .7);
    camera.position.addScaledVector(cameraRight, lateral);
    camera.position.y += vertical;
  }
  cameraTarget.copy(player.group.position).addScaledVector(offset, 4 + speedFactor * 2).add(new THREE.Vector3(0, .75, 0));
  camera.lookAt(cameraTarget);
  const fov = 62 + speedFactor * 13;
  if (Math.abs(camera.fov - fov) > .01) {
    camera.fov = damp(camera.fov, fov, 4.5, dt);
    camera.updateProjectionMatrix();
  }
  post.setMotion(speedFactor > .35 ? (speedFactor - .35) * .011 : 0, motionDirection);
}

function updateMenuCamera(dt) {
  const orbit = elapsed * .075;
  const radius = 92;
  cameraGoal.set(Math.cos(orbit) * radius, 18 + Math.sin(orbit * .7) * 5, Math.sin(orbit) * radius);
  camera.position.lerp(cameraGoal, 1 - Math.exp(-dt * 1.25));
  cameraTarget.set(-14 + Math.sin(orbit * .4) * 18, 8, -12 + Math.cos(orbit * .4) * 18);
  camera.lookAt(cameraTarget);
  camera.fov = damp(camera.fov, 58, 2.5, dt);
  camera.updateProjectionMatrix();
  post.setMotion(0, motionDirection);
}

function tick(now) {
  frameCounter++;
  const dt = Math.min(.05, (now - last) / 1000 || .016);
  last = now;
  elapsed += dt;
  if (gameState === 'playing') {
    if (physics.ready) {
      physics.drivePlayer(input, dt);
      traffic?.updateAI(dt, elapsed, player);
      physics.step(dt);
      physics.syncPlayer(dt);
      traffic?.sync(dt);
      physics.getImpacts().forEach((impact) => {
        player.registerImpact(impact.strength);
        particles.sparks(impact.position, impact.strength);
        triggerCameraShake(impact.strength);
        audio.crash(impact.strength);
      });
    } else {
      player.driveKinematic(input, dt);
    }
  }
  city.update(elapsed, gameSettings.quality);
  wetReflections.update(elapsed);
  lightBeams.update(elapsed, Math.abs(player.speed));
  const drifting = gameState === 'playing' && input.brake && Math.abs(player.speed) > 10 && (input.left || input.right);
  particles.update(elapsed, dt, player, drifting);
  if (gameState === 'playing') updateCamera(dt);
  else if (gameState === 'menu') updateMenuCamera(dt);
  if (gameState === 'playing') audio.update(player, camera, traffic, drifting);
  const kph = Math.round(Math.abs(player.speed) * 3.6);
  speedEl.textContent = `${kph}`.padStart(3, '0');
  gearEl.textContent = `GEAR ${Math.min(6, Math.max(1, Math.floor(kph / 30) + 1))} · ${gradeEnabled ? 'GRADE ON' : 'GRADE OFF'}`;
  post.render(elapsed, dt);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  const pixelRatio = gameSettings.quality === 'low' ? 1 : gameSettings.quality === 'medium' ? Math.min(window.devicePixelRatio, 1.35) : Math.min(window.devicePixelRatio, 1.75);
  renderer.setSize(window.innerWidth, window.innerHeight);
  post.setSize(window.innerWidth, window.innerHeight, pixelRatio);
});

window.__nightDrive = { renderer, scene, camera, city, player, triggerCameraShake, setCameraShake, particles, audio, physics, getDebugState: () => ({ elapsed, frameCounter, gameState }) };

import * as THREE from 'three';
import { clamp } from './utils.js';

const ParticleShader = {
  transparent: true,
  depthWrite: false,
  vertexColors: true,
  blending: THREE.AdditiveBlending,
  uniforms: {},
  vertexShader: /* glsl */`
    attribute float size;
    attribute float alpha;
    varying vec3 vColor;
    varying float vAlpha;
    void main() {
      vColor = color;
      vAlpha = alpha;
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = size * (190.0 / max(1.0, -mvPosition.z));
      gl_Position = projectionMatrix * mvPosition;
    }
  `,
  fragmentShader: /* glsl */`
    varying vec3 vColor;
    varying float vAlpha;
    void main() {
      float d = length(gl_PointCoord - vec2(.5));
      float mask = smoothstep(.5, .05, d);
      gl_FragColor = vec4(vColor, vAlpha * mask);
    }
  `,
};

class PointPool {
  constructor(max) {
    this.max = max;
    this.cursor = 0;
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.kind = new Uint8Array(max);
    this.vel = new Float32Array(max * 3);
    this.pos = new Float32Array(max * 3);
    this.colors = new Float32Array(max * 3);
    this.sizes = new Float32Array(max);
    this.alphas = new Float32Array(max);
    for (let i = 0; i < max; i++) this.pos[i * 3 + 1] = -9999;
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('size', new THREE.BufferAttribute(this.sizes, 1).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('alpha', new THREE.BufferAttribute(this.alphas, 1).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial(ParticleShader);
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
  }

  emit(position, velocity, color, size, life, kind = 0, alpha = 1) {
    let index = this.cursor;
    for (let attempt = 0; attempt < this.max; attempt++) {
      index = (this.cursor + attempt) % this.max;
      if (this.life[index] <= 0) break;
    }
    this.cursor = (index + 1) % this.max;
    this.life[index] = life;
    this.maxLife[index] = life;
    this.kind[index] = kind;
    const i3 = index * 3;
    this.pos[i3] = position.x; this.pos[i3 + 1] = position.y; this.pos[i3 + 2] = position.z;
    this.vel[i3] = velocity.x; this.vel[i3 + 1] = velocity.y; this.vel[i3 + 2] = velocity.z;
    this.colors[i3] = color.r; this.colors[i3 + 1] = color.g; this.colors[i3 + 2] = color.b;
    this.sizes[index] = size;
    this.alphas[index] = alpha;
  }

  update(dt) {
    let changed = false;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      changed = true;
      const i3 = i * 3;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.pos[i3 + 1] = -9999;
        this.alphas[i] = 0;
        continue;
      }
      const type = this.kind[i];
      if (type === 1) { // smoke
        this.vel[i3] *= Math.pow(.86, dt * 60);
        this.vel[i3 + 2] *= Math.pow(.86, dt * 60);
        this.vel[i3 + 1] += .6 * dt;
        this.sizes[i] += dt * 10;
      } else if (type === 2) { // steam
        this.vel[i3] *= Math.pow(.9, dt * 60);
        this.vel[i3 + 2] *= Math.pow(.9, dt * 60);
        this.vel[i3 + 1] += .22 * dt;
        this.sizes[i] += dt * 8;
      } else if (type === 3) { // spark
        this.vel[i3 + 1] -= 13 * dt;
        this.vel[i3] *= Math.pow(.96, dt * 60);
        this.vel[i3 + 2] *= Math.pow(.96, dt * 60);
      } else if (type === 4) { // splash
        this.vel[i3 + 1] -= 8 * dt;
        this.sizes[i] += dt * 2;
      }
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      this.alphas[i] = clamp(this.life[i] / this.maxLife[i] * (type === 3 ? 1.25 : .82), 0, 1);
    }
    if (changed) {
      this.geometry.attributes.position.needsUpdate = true;
      this.geometry.attributes.color.needsUpdate = true;
      this.geometry.attributes.size.needsUpdate = true;
      this.geometry.attributes.alpha.needsUpdate = true;
    }
  }

  dispose() { this.geometry.dispose(); this.material.dispose(); }
}

class RainField {
  constructor(count = 760) {
    this.count = count;
    this.positions = new Float32Array(count * 6);
    this.drops = new Float32Array(count * 3);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.LineBasicMaterial({ color: 0xa8d4e9, transparent: true, opacity: .49, blending: THREE.AdditiveBlending, depthWrite: false });
    this.lines = new THREE.LineSegments(this.geometry, this.material);
    this.lines.frustumCulled = false;
    this.initialized = false;
  }

  _reset(i, center, high = false) {
    const i3 = i * 3;
    this.drops[i3] = center.x + (Math.random() - .5) * 52;
    this.drops[i3 + 1] = center.y + (high ? Math.random() * 30 + 5 : Math.random() * 28 - 1);
    this.drops[i3 + 2] = center.z + (Math.random() - .5) * 52;
  }

  update(player, speed, dt) {
    const center = player.group.position;
    if (!this.initialized) {
      for (let i = 0; i < this.count; i++) this._reset(i, center, true);
      this.initialized = true;
    }
    const speedFactor = clamp(speed / 42, 0, 1);
    const fall = 21 + speedFactor * 31;
    const vx = player.velocity.x * .48;
    const vz = player.velocity.z * .48;
    const streakX = -vx * .09;
    const streakZ = -vz * .09;
    const length = .6 + speedFactor * 1.9;
    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3;
      const i6 = i * 6;
      this.drops[i3 + 1] -= fall * dt;
      this.drops[i3] -= vx * dt;
      this.drops[i3 + 2] -= vz * dt;
      const dx = this.drops[i3] - center.x;
      const dz = this.drops[i3 + 2] - center.z;
      if (this.drops[i3 + 1] < -.15 || Math.abs(dx) > 31 || Math.abs(dz) > 31) this._reset(i, center, true);
      this.positions[i6] = this.drops[i3];
      this.positions[i6 + 1] = this.drops[i3 + 1];
      this.positions[i6 + 2] = this.drops[i3 + 2];
      this.positions[i6 + 3] = this.drops[i3] + streakX;
      this.positions[i6 + 4] = this.drops[i3 + 1] - length;
      this.positions[i6 + 5] = this.drops[i3 + 2] + streakZ;
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.material.opacity = .35 + speedFactor * .3;
  }

  setQuality(quality) {
    this.lines.visible = quality !== 'low';
    this.material.opacity = quality === 'medium' ? .4 : .55;
  }

  dispose() { this.geometry.dispose(); this.material.dispose(); }
}

/** Rain is a persistent field; all transient effects allocate from one reusable point pool. */
export class ParticleEffects {
  constructor(scene, city, quality = 'high') {
    this.scene = scene;
    this.city = city;
    this.quality = quality;
    this.pool = new PointPool(quality === 'low' ? 340 : quality === 'medium' ? 520 : 760);
    this.rain = new RainField(quality === 'low' ? 360 : quality === 'medium' ? 560 : 820);
    scene.add(this.pool.points, this.rain.lines);
    this.splashClock = 0;
    this.smokeClock = 0;
    this.steamClock = 0;
    this.steamCursor = 0;
    this.tmp = new THREE.Vector3();
    this.setQuality(quality);
  }

  setQuality(quality) {
    this.quality = quality;
    this.rain.setQuality(quality);
  }

  splash(position, amount = 1) {
    const color = new THREE.Color(0xb9e7ff);
    const max = Math.ceil(2 + amount * 2);
    for (let i = 0; i < max; i++) {
      this.tmp.set((Math.random() - .5) * 2.2, .5 + Math.random() * 1.25, (Math.random() - .5) * 2.2);
      this.pool.emit(position, this.tmp, color, 3 + Math.random() * 4, .28 + Math.random() * .2, 4, .75);
    }
  }

  smoke(position, velocity) {
    const color = new THREE.Color(0x7a848b);
    const v = velocity.clone().multiplyScalar(-.07).add(new THREE.Vector3((Math.random() - .5) * 1.3, .65 + Math.random() * .9, (Math.random() - .5) * 1.3));
    this.pool.emit(position, v, color, 8 + Math.random() * 9, .85 + Math.random() * .55, 1, .32);
  }

  steam(position) {
    const color = new THREE.Color(0xc6e5ee);
    const v = new THREE.Vector3((Math.random() - .5) * .35, .9 + Math.random() * .7, (Math.random() - .5) * .35);
    this.pool.emit(position, v, color, 11 + Math.random() * 11, 1.3 + Math.random(), 2, .22);
  }

  sparks(position, strength = 1) {
    const color = new THREE.Color().setHSL(.09 + Math.random() * .05, 1, .58);
    const count = Math.min(26, Math.ceil(6 + strength * 13));
    for (let i = 0; i < count; i++) {
      const v = new THREE.Vector3((Math.random() - .5) * (4 + strength * 3), Math.random() * (4 + strength * 3), (Math.random() - .5) * (4 + strength * 3));
      this.pool.emit(position, v, color, 2.2 + Math.random() * 3.5, .22 + Math.random() * .38, 3, 1);
    }
  }

  update(time, dt, player, isDrifting = false) {
    const speed = Math.abs(player.speed);
    this.rain.update(player, speed, dt);
    this.splashClock -= dt;
    if (speed > 3 && this.splashClock <= 0) {
      const right = player.getRight(this.tmp);
      const forward = player.getForward(new THREE.Vector3());
      const rear = player.group.position.clone().addScaledVector(forward, 1.3);
      this.splash(rear.addScaledVector(right, Math.random() > .5 ? .93 : -.93), clamp(speed / 30, .35, 1));
      this.splashClock = Math.max(.035, .17 - speed * .0028);
    }
    this.smokeClock -= dt;
    if (isDrifting && speed > 10 && this.smokeClock <= 0) {
      const forward = player.getForward(new THREE.Vector3());
      const right = player.getRight(new THREE.Vector3());
      const rear = player.group.position.clone().addScaledVector(forward, 1.45);
      this.smoke(rear.addScaledVector(right, .96), player.velocity);
      this.smoke(rear.addScaledVector(right, -.96), player.velocity);
      this.smokeClock = .055;
    }
    this.steamClock -= dt;
    if (this.steamClock <= 0 && this.city.vents.length) {
      const vent = this.city.vents[this.steamCursor++ % this.city.vents.length];
      this.steam(vent.userData.steamPosition.clone().add(new THREE.Vector3(0, .08, 0)));
      this.steamClock = this.quality === 'low' ? .26 : .13;
    }
    this.pool.update(dt);
  }

  dispose() {
    this.scene.remove(this.pool.points, this.rain.lines);
    this.pool.dispose(); this.rain.dispose();
  }
}

import * as THREE from 'three';
import { makeCanvasTexture, makeDataNoiseTexture, seededRandom } from './utils.js';

function configure(texture, repeatX, repeatY, anisotropy = 8) {
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = anisotropy;
  return texture;
}

function pseudoNormalTexture(draw, repeatX = 1, repeatY = 1) {
  const texture = makeCanvasTexture((ctx, size) => {
    ctx.fillStyle = '#8080ff';
    ctx.fillRect(0, 0, size, size);
    draw(ctx, size);
  }, 512, THREE.NoColorSpace);
  return configure(texture, repeatX, repeatY);
}

function roughnessTexture(draw, repeatX = 1, repeatY = 1) {
  const texture = makeCanvasTexture(draw, 512, THREE.NoColorSpace);
  return configure(texture, repeatX, repeatY);
}

function asphaltSet() {
  const random = seededRandom(4920);
  const color = makeCanvasTexture((ctx, s) => {
    ctx.fillStyle = '#252a2d';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 10500; i++) {
      const v = 29 + Math.floor(random() * 28);
      const a = .1 + random() * .31;
      ctx.fillStyle = `rgba(${v},${v + 2},${v + 2},${a})`;
      const x = random() * s; const y = random() * s;
      const r = random() * 1.8 + .15;
      ctx.fillRect(x, y, r, r);
    }
    ctx.strokeStyle = 'rgba(12, 13, 14, .76)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 16; i++) {
      let x = random() * s; let y = random() * s;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let j = 0; j < 6; j++) {
        x += (random() - .5) * 90; y += (random() - .5) * 42;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }, 1024);
  const normal = pseudoNormalTexture((ctx, s) => {
    const randomN = seededRandom(4919);
    ctx.strokeStyle = '#7070e5'; ctx.lineWidth = 1;
    for (let i = 0; i < 28; i++) {
      ctx.beginPath();
      ctx.moveTo(randomN() * s, randomN() * s);
      ctx.lineTo(randomN() * s, randomN() * s);
      ctx.stroke();
    }
  });
  const roughness = roughnessTexture((ctx, s) => {
    ctx.fillStyle = '#565656'; ctx.fillRect(0, 0, s, s);
    const r = seededRandom(118);
    for (let i = 0; i < 5200; i++) {
      const v = 50 + Math.floor(r() * 62);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(r() * s, r() * s, 1.2, 1.2);
    }
  });
  return { color, normal, roughness };
}

function brickSet() {
  const random = seededRandom(1147);
  const color = makeCanvasTexture((ctx, s) => {
    ctx.fillStyle = '#60413b'; ctx.fillRect(0, 0, s, s);
    const rows = 16; const h = s / rows;
    for (let row = 0; row < rows; row++) {
      const offset = row % 2 ? -s / 8 : 0;
      for (let x = offset; x < s; x += s / 4) {
        const hue = 12 + Math.floor(random() * 16);
        const sat = 25 + Math.floor(random() * 22);
        const light = 26 + Math.floor(random() * 15);
        ctx.fillStyle = `hsl(${hue} ${sat}% ${light}%)`;
        ctx.fillRect(x + 1, row * h + 1, s / 4 - 3, h - 3);
        ctx.fillStyle = 'rgba(255, 173, 110, .07)';
        ctx.fillRect(x + 4, row * h + 4, s / 4 - 10, 2);
      }
    }
  });
  const normal = pseudoNormalTexture((ctx, s) => {
    ctx.strokeStyle = '#6565e1'; ctx.lineWidth = 4;
    for (let y = 0; y <= s; y += s / 16) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y); ctx.stroke(); }
    for (let row = 0; row < 16; row++) {
      const offset = row % 2 ? 0 : s / 8;
      for (let x = offset; x <= s; x += s / 4) { ctx.beginPath(); ctx.moveTo(x, row * s / 16); ctx.lineTo(x, (row + 1) * s / 16); ctx.stroke(); }
    }
  });
  const roughness = roughnessTexture((ctx, s) => {
    ctx.fillStyle = '#b0b0b0'; ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#e2e2e2';
    for (let y = 0; y <= s; y += s / 16) ctx.fillRect(0, y, s, 2);
  });
  return { color, normal, roughness };
}

function concreteSet() {
  const random = seededRandom(751);
  const color = makeCanvasTexture((ctx, s) => {
    ctx.fillStyle = '#5e6568'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 6500; i++) {
      const v = 72 + Math.floor(random() * 48);
      ctx.fillStyle = `rgba(${v},${v + 3},${v + 4},${.08 + random() * .2})`;
      const r = random() * 3 + .3;
      ctx.fillRect(random() * s, random() * s, r, r);
    }
    ctx.strokeStyle = 'rgba(25, 30, 33, .25)'; ctx.lineWidth = 1;
    for (let i = 0; i < 12; i++) {
      let x = random() * s; let y = random() * s;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let j = 0; j < 4; j++) { x += (random() - .5) * 70; y += (random() - .5) * 55; ctx.lineTo(x, y); }
      ctx.stroke();
    }
  });
  const normal = pseudoNormalTexture((ctx, s) => {
    const r = seededRandom(324);
    ctx.fillStyle = 'rgba(116,116,244,.4)';
    for (let i = 0; i < 2600; i++) ctx.fillRect(r() * s, r() * s, 1, 1);
  });
  const roughness = roughnessTexture((ctx, s) => {
    ctx.fillStyle = '#c9c9c9'; ctx.fillRect(0, 0, s, s);
    const r = seededRandom(623);
    ctx.fillStyle = '#999';
    for (let i = 0; i < 1600; i++) ctx.fillRect(r() * s, r() * s, 2, 2);
  });
  return { color, normal, roughness };
}

function metalScratchSet() {
  const color = makeCanvasTexture((ctx, s) => {
    ctx.fillStyle = '#b8c5ce'; ctx.fillRect(0, 0, s, s);
    const r = seededRandom(48);
    for (let i = 0; i < 400; i++) {
      const a = .03 + r() * .15;
      ctx.strokeStyle = `rgba(255,255,255,${a})`; ctx.lineWidth = .45 + r() * .8;
      const y = r() * s; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y + (r() - .5) * 4); ctx.stroke();
    }
  });
  const normal = pseudoNormalTexture((ctx, s) => {
    const r = seededRandom(71); ctx.strokeStyle = '#8888ff'; ctx.lineWidth = 1;
    for (let i = 0; i < 180; i++) { const y = r() * s; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y + (r() - .5) * 6); ctx.stroke(); }
  });
  const roughness = roughnessTexture((ctx, s) => { ctx.fillStyle = '#6a6a6a'; ctx.fillRect(0, 0, s, s); });
  return { color, normal, roughness };
}

export class MaterialLibrary {
  constructor(renderer) {
    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    this.anisotropy = Math.min(8, maxAnisotropy);
    this.textures = {
      asphalt: asphaltSet(),
      brick: brickSet(),
      concrete: concreteSet(),
      metal: metalScratchSet(),
    };
    Object.values(this.textures).forEach((set) => Object.values(set).forEach((texture) => {
      texture.anisotropy = this.anisotropy;
    }));
    this._build();
  }

  _standardFrom(set, options = {}) {
    return new THREE.MeshStandardMaterial({
      map: set.color,
      normalMap: set.normal,
      normalScale: new THREE.Vector2(.35, .35),
      roughnessMap: set.roughness,
      ...options,
    });
  }

  _build() {
    const { asphalt, brick, concrete, metal } = this.textures;
    configure(asphalt.color, .125, .125); configure(asphalt.normal, .125, .125); configure(asphalt.roughness, .125, .125);
    this.road = this._standardFrom(asphalt, { color: 0x596167, roughness: .27, metalness: .08 });
    this.roadWet = this._standardFrom(asphalt, { color: 0x657076, roughness: .18, metalness: .22 });
    this.dryAsphalt = this._standardFrom(asphalt, { color: 0x30373b, roughness: .68, metalness: .02 });
    configure(concrete.color, .42, .42); configure(concrete.normal, .42, .42); configure(concrete.roughness, .42, .42);
    this.pavement = this._standardFrom(concrete, { color: 0x959da0, roughness: .7, metalness: .02 });
    this.concrete = this._standardFrom(concrete, { color: 0x767e80, roughness: .72, metalness: .03, emissive: 0x070a10, emissiveIntensity: .22 });
    configure(brick.color, .34, .34); configure(brick.normal, .34, .34); configure(brick.roughness, .34, .34);
    this.brick = this._standardFrom(brick, { color: 0xa6827a, roughness: .76, emissive: 0x0b080a, emissiveIntensity: .24 });
    this.darkBrick = this._standardFrom(brick, { color: 0x5c5963, roughness: .79, emissive: 0x070b12, emissiveIntensity: .3 });
    this.rubber = new THREE.MeshStandardMaterial({ color: 0x101419, roughness: .92, metalness: .02, normalMap: concrete.normal, normalScale: new THREE.Vector2(.14, .14) });
    this.lane = new THREE.MeshStandardMaterial({ color: 0xefe5b7, roughness: .52, metalness: .03 });
    this.yellowLane = new THREE.MeshStandardMaterial({ color: 0xd8ab3a, roughness: .46, metalness: .05 });
    this.curb = new THREE.MeshStandardMaterial({ color: 0xb8c0c0, roughness: .7, normalMap: concrete.normal, normalScale: new THREE.Vector2(.22, .22) });
    this.glass = new THREE.MeshPhysicalMaterial({ color: 0x4c7895, metalness: .28, roughness: .18, transmission: .03, thickness: .15, clearcoat: .65, clearcoatRoughness: .16, envMapIntensity: 1.1 });
    this.darkGlass = new THREE.MeshPhysicalMaterial({ color: 0x0b2235, metalness: .56, roughness: .17, clearcoat: .9, clearcoatRoughness: .12, envMapIntensity: 1.45 });
    this.windowLit = new THREE.MeshStandardMaterial({ color: 0xffcc89, emissive: 0xff8c39, emissiveIntensity: 1.7, roughness: .46, metalness: .05 });
    this.windowCool = new THREE.MeshStandardMaterial({ color: 0xa6ddff, emissive: 0x499cd2, emissiveIntensity: 1.25, roughness: .42, metalness: .05 });
    this.lightMetal = this._standardFrom(metal, { color: 0xa6b7bf, metalness: .94, roughness: .31 });
    this.darkMetal = this._standardFrom(metal, { color: 0x273138, metalness: .82, roughness: .34 });
    this.signBack = new THREE.MeshStandardMaterial({ color: 0x11161e, roughness: .47, metalness: .35 });
    this.headlight = new THREE.MeshStandardMaterial({ color: 0xe9f8ff, emissive: 0xbdeeff, emissiveIntensity: 8, roughness: .16, metalness: .15 });
    this.tailLight = new THREE.MeshStandardMaterial({ color: 0xff1825, emissive: 0xff0812, emissiveIntensity: 7, roughness: .2, metalness: .16 });
    this.dent = new THREE.MeshStandardMaterial({ color: 0x11161d, roughness: .64, metalness: .72, transparent: true, opacity: .6 });
    this.carScratchNormal = metal.normal;
  }

  carPaint(color = '#dd234b') {
    return new THREE.MeshPhysicalMaterial({
      color,
      metalness: .74,
      roughness: .22,
      normalMap: this.textures.metal.normal,
      normalScale: new THREE.Vector2(.16, .16),
      roughnessMap: this.textures.metal.roughness,
      clearcoat: 1,
      clearcoatRoughness: .1,
      envMapIntensity: 1.45,
    });
  }

  neon(color, intensity = 5) {
    return new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, roughness: .25, metalness: .15 });
  }

  dispose() {
    const seen = new Set();
    Object.values(this).forEach((value) => {
      if (value && value.isMaterial && !seen.has(value)) { value.dispose(); seen.add(value); }
    });
  }
}

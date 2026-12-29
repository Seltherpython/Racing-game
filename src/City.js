import * as THREE from 'three';
import { seededRandom, hash2, clamp } from './utils.js';

export const CITY = {
  block: 46,
  road: 12,
  halfGrid: 3,
  laneOffset: 2.75,
};

const UP = new THREE.Vector3(0, 1, 0);

function makeTextTexture(text, color, background = '#09131d') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 22;
  ctx.font = '700 94px Arial Black, Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 84);
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, 504, 152);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function addToBuckets(buckets, key, entry) {
  if (!buckets[key]) buckets[key] = [];
  buckets[key].push(entry);
}

function createInstancedBoxes(entries, material, castShadow = true, receiveShadow = true) {
  if (!entries || !entries.length) return null;
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const mesh = new THREE.InstancedMesh(geometry, material, entries.length);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  entries.forEach((entry, index) => {
    matrix.compose(entry.position, entry.rotation || new THREE.Quaternion(), entry.scale);
    mesh.setMatrixAt(index, matrix);
    if (entry.color) {
      color.set(entry.color);
      mesh.setColorAt(index, color);
    }
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

function createInstancedPlanes(entries, material) {
  if (!entries || !entries.length) return null;
  const geometry = new THREE.PlaneGeometry(1, 1);
  const mesh = new THREE.InstancedMesh(geometry, material, entries.length);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  const matrix = new THREE.Matrix4();
  entries.forEach((entry, index) => {
    matrix.compose(entry.position, entry.rotation, entry.scale);
    mesh.setMatrixAt(index, matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * Procedural night city. Most repeated architecture lives in InstancedMeshes;
 * only individual signs, lamps and special pieces remain regular meshes.
 */
export class City {
  constructor(materials, scene) {
    this.materials = materials;
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'Procedural City';
    scene.add(this.group);
    this.buildingColliders = [];
    this.signs = [];
    this.neonLights = [];
    this.trafficLights = [];
    this.puddles = [];
    this.streetLampBulbs = [];
    this.vents = [];
    this.roadCenters = [];
    for (let i = -CITY.halfGrid; i <= CITY.halfGrid; i++) this.roadCenters.push(i * CITY.block);
    this._buildGroundAndStreets();
    this._buildBlocks();
    this._buildStreetFurniture();
    this._buildSigns();
    this._buildTrafficSignals();
    this._buildVents();
  }

  _add(object) { this.group.add(object); return object; }

  _buildGroundAndStreets() {
    const extent = CITY.block * (CITY.halfGrid * 2 + 2);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(extent, extent), this.materials.concrete);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -.44;
    ground.receiveShadow = true;
    this._add(ground);

    const roadEntries = [];
    const pavementEntries = [];
    const dryEntries = [];
    const laneEntries = [];
    const yellowEntries = [];
    const roadLength = extent;
    const pavementWidth = CITY.road + 5.8;
    for (const c of this.roadCenters) {
      roadEntries.push({ position: new THREE.Vector3(c, -.27, 0), scale: new THREE.Vector3(CITY.road, .10, roadLength) });
      roadEntries.push({ position: new THREE.Vector3(0, -.27, c), scale: new THREE.Vector3(roadLength, .10, CITY.road) });
      pavementEntries.push({ position: new THREE.Vector3(c, -.34, 0), scale: new THREE.Vector3(pavementWidth, .12, roadLength) });
      pavementEntries.push({ position: new THREE.Vector3(0, -.34, c), scale: new THREE.Vector3(roadLength, .12, pavementWidth) });

      // Broken center-line and lane delineation: dimensions are in metres.
      for (let p = -roadLength / 2 + 6; p < roadLength / 2 - 6; p += 9) {
        laneEntries.push({ position: new THREE.Vector3(c - .08, -.212, p), scale: new THREE.Vector3(.13, .018, 3.5) });
        laneEntries.push({ position: new THREE.Vector3(p, -.212, c - .08), scale: new THREE.Vector3(3.5, .018, .13) });
      }
      for (const side of [-1, 1]) {
        yellowEntries.push({ position: new THREE.Vector3(c + side * (CITY.road / 2 - .55), -.212, 0), scale: new THREE.Vector3(.13, .018, roadLength) });
        yellowEntries.push({ position: new THREE.Vector3(0, -.212, c + side * (CITY.road / 2 - .55)), scale: new THREE.Vector3(roadLength, .018, .13) });
      }
    }
    // Pavement lives beneath roads, then wet road surface masks its center.
    const pavement = createInstancedBoxes(pavementEntries, this.materials.pavement, false, true);
    const road = createInstancedBoxes(roadEntries, this.materials.roadWet, false, true);
    const lanes = createInstancedBoxes(laneEntries, this.materials.lane, false, true);
    const yellow = createInstancedBoxes(yellowEntries, this.materials.yellowLane, false, true);
    [pavement, road, lanes, yellow].forEach((m) => m && this._add(m));

    // Irregular drier scars prevent the wet road from becoming a perfect mirror.
    const dryGeometry = new THREE.PlaneGeometry(1, 1);
    for (const c of this.roadCenters) {
      for (let n = -3; n <= 3; n++) {
        const d = hash2(c, n * 13);
        const z = n * CITY.block + (d - .5) * 18;
        dryEntries.push({
          position: new THREE.Vector3(c + (d - .5) * 3, -.201, z),
          rotation: new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, d * 4, 0)),
          scale: new THREE.Vector3(2.5 + d * 4.7, 1.1 + d * 2.3, 1),
        });
        dryEntries.push({
          position: new THREE.Vector3(z, -.201, c + (d - .5) * 3),
          rotation: new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, d * 4, 0)),
          scale: new THREE.Vector3(2.4 + d * 4.4, 1.2 + d * 1.8, 1),
        });
      }
    }
    const dry = new THREE.InstancedMesh(dryGeometry, this.materials.dryAsphalt, dryEntries.length);
    const dm = new THREE.Matrix4();
    dryEntries.forEach((entry, i) => { dm.compose(entry.position, entry.rotation, entry.scale); dry.setMatrixAt(i, dm); });
    dry.instanceMatrix.needsUpdate = true;
    dry.frustumCulled = false;
    this._add(dry);
  }

  _buildBlocks() {
    const buildingBuckets = {};
    const roofBuckets = {};
    const windowBuckets = { lit: [], cool: [], dark: [] };
    const roofUnits = [];
    const halfBlock = (CITY.block - CITY.road) / 2;
    const buildingMaterials = ['brick', 'concrete', 'darkBrick'];
    for (let gx = -CITY.halfGrid; gx < CITY.halfGrid; gx++) {
      for (let gz = -CITY.halfGrid; gz < CITY.halfGrid; gz++) {
        const random = seededRandom((gx + 24) * 1103 + (gz + 16) * 779);
        const cx = (gx + .5) * CITY.block;
        const cz = (gz + .5) * CITY.block;
        const style = Math.floor(random() * 4);
        const count = style === 0 ? 1 : style === 1 ? 2 : style === 2 ? 3 : 4;
        const lot = Math.sqrt(count);
        for (let b = 0; b < count; b++) {
          const localX = ((b % Math.ceil(lot)) / Math.max(1, Math.ceil(lot) - 1) - .5) * (halfBlock * .95) + (random() - .5) * 1.6;
          const localZ = (Math.floor(b / Math.ceil(lot)) / Math.max(1, Math.ceil(lot) - 1) - .5) * (halfBlock * .95) + (random() - .5) * 1.6;
          const wide = clamp(halfBlock / Math.ceil(lot) - .7 + random() * 2, 6, 18);
          const deep = clamp(halfBlock / Math.ceil(lot) - .7 + random() * 2, 6, 18);
          let height = 11 + random() * 48;
          if (style === 0) height += 22;
          if ((gx + gz + b) % 7 === 0) height *= .58;
          const materialKey = buildingMaterials[(Math.floor(random() * 3) + style) % 3];
          const position = new THREE.Vector3(cx + localX, height / 2 - .25, cz + localZ);
          const tint = materialKey === 'brick'
            ? [0xc78573, 0xa3736b, 0xbd9274][Math.floor(random() * 3)]
            : materialKey === 'concrete'
              ? [0x899398, 0x6e7c85, 0x92988e][Math.floor(random() * 3)]
              : [0x4e5261, 0x3f5361, 0x5b4e58][Math.floor(random() * 3)];
          addToBuckets(buildingBuckets, materialKey, {
            position, scale: new THREE.Vector3(wide, height, deep), color: tint,
          });
          // Thin roof cap visually separates each building profile.
          addToBuckets(roofBuckets, 'roof', {
            position: new THREE.Vector3(position.x, height - .13, position.z),
            scale: new THREE.Vector3(wide + .38, .28, deep + .38), color: 0x202a31,
          });
          this.buildingColliders.push({ x: position.x, z: position.z, width: wide, depth: deep, height });

          const columnsX = Math.max(2, Math.floor(wide / 2.2));
          const rows = Math.min(17, Math.max(2, Math.floor(height / 3.25)));
          const winW = Math.min(1.1, wide / (columnsX * 1.45));
          const winH = Math.min(1.7, height / (rows * 1.45));
          for (let r = 0; r < rows; r++) {
            for (let col = 0; col < columnsX; col++) {
              const wx = position.x - wide / 2 + (col + .5) * wide / columnsX;
              const wy = 2.1 + r * ((height - 3.2) / rows);
              const litChance = random();
              const key = litChance > .68 ? 'dark' : litChance > .31 ? 'lit' : 'cool';
              const scale = new THREE.Vector3(winW, winH, 1);
              // Front facade
              windowBuckets[key].push({
                position: new THREE.Vector3(wx, wy, position.z - deep / 2 - .012),
                rotation: new THREE.Quaternion(), scale,
              });
              // Side facade, only some windows to retain varied rhythm.
              if (col < Math.max(2, Math.floor(deep / 2.25))) {
                const wz = position.z - deep / 2 + (col + .5) * deep / Math.max(2, Math.floor(deep / 2.25));
                windowBuckets[key].push({
                  position: new THREE.Vector3(position.x + wide / 2 + .012, wy, wz),
                  rotation: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0)), scale: new THREE.Vector3(winW, winH, 1),
                });
              }
            }
          }
          if (height > 22 && random() > .38) {
            roofUnits.push({
              position: new THREE.Vector3(position.x + (random() - .5) * wide * .36, height + .55, position.z + (random() - .5) * deep * .36),
              scale: new THREE.Vector3(1.4 + random() * 2.1, 1.1 + random() * 1.4, 1.4 + random() * 2.1),
              color: 0x2b3b43,
            });
          }
        }
      }
    }
    const materialsByKey = { brick: this.materials.brick, concrete: this.materials.concrete, darkBrick: this.materials.darkBrick, roof: this.materials.darkMetal };
    Object.entries(buildingBuckets).forEach(([key, entries]) => this._add(createInstancedBoxes(entries, materialsByKey[key])));
    this._add(createInstancedBoxes(roofBuckets.roof, materialsByKey.roof));
    this._add(createInstancedBoxes(roofUnits, this.materials.darkMetal));
    this._add(createInstancedPlanes(windowBuckets.lit, this.materials.windowLit));
    this._add(createInstancedPlanes(windowBuckets.cool, this.materials.windowCool));
    this._add(createInstancedPlanes(windowBuckets.dark, this.materials.darkGlass));
  }

  _buildStreetFurniture() {
    const posts = [];
    const arms = [];
    const bases = [];
    const bulbs = [];
    const pavementSize = CITY.block * (CITY.halfGrid * 2 + 1);
    let seed = 289;
    for (const c of this.roadCenters) {
      for (let p = -pavementSize / 2; p <= pavementSize / 2; p += 17) {
        for (const side of [-1, 1]) {
          const x = c + side * (CITY.road / 2 + 2.5);
          const z = p;
          // vertical road lamps
          posts.push({ position: new THREE.Vector3(x, 3.1, z), scale: new THREE.Vector3(.13, 6.2, .13), color: 0x61747a });
          bases.push({ position: new THREE.Vector3(x, .02, z), scale: new THREE.Vector3(.62, .18, .62), color: 0x394a50 });
          arms.push({ position: new THREE.Vector3(x - side * .54, 6.05, z), scale: new THREE.Vector3(1.16, .10, .10), color: 0x7b8b91 });
          bulbs.push({ position: new THREE.Vector3(x - side * 1.08, 5.9, z), scale: new THREE.Vector3(.31, .17, .31), color: 0xffdca2 });
          // horizontal road lamps, staggered to avoid perfect overlap
          if ((Math.round((p + 200) / 17) + (c / CITY.block)) % 2 === 0) {
            const hx = p + 4.7;
            const hz = c + side * (CITY.road / 2 + 2.5);
            posts.push({ position: new THREE.Vector3(hx, 3.1, hz), scale: new THREE.Vector3(.13, 6.2, .13), color: 0x61747a });
            bases.push({ position: new THREE.Vector3(hx, .02, hz), scale: new THREE.Vector3(.62, .18, .62), color: 0x394a50 });
            arms.push({ position: new THREE.Vector3(hx, 6.05, hz - side * .54), scale: new THREE.Vector3(.10, .10, 1.16), color: 0x7b8b91 });
            bulbs.push({ position: new THREE.Vector3(hx, 5.9, hz - side * 1.08), scale: new THREE.Vector3(.31, .17, .31), color: 0xffdca2 });
          }
          seed++;
        }
      }
    }
    const postMesh = createInstancedBoxes(posts, this.materials.lightMetal);
    const armMesh = createInstancedBoxes(arms, this.materials.lightMetal);
    const baseMesh = createInstancedBoxes(bases, this.materials.darkMetal);
    const bulbMesh = createInstancedBoxes(bulbs, this.materials.windowLit, false, false);
    [postMesh, armMesh, baseMesh, bulbMesh].forEach((m) => m && this._add(m));
    this.streetLampBulbs = bulbs.map((b, index) => ({ position: b.position, phase: index * .48 }));

    // Curb edges use a small amount of geometry but visually define the driveable road.
    const curbEntries = [];
    const cityExtent = CITY.block * (CITY.halfGrid + 1);
    for (const c of this.roadCenters) {
      for (const side of [-1, 1]) {
        curbEntries.push({ position: new THREE.Vector3(c + side * (CITY.road / 2 + .35), -.12, 0), scale: new THREE.Vector3(.25, .35, cityExtent * 2) });
        curbEntries.push({ position: new THREE.Vector3(0, -.12, c + side * (CITY.road / 2 + .35)), scale: new THREE.Vector3(cityExtent * 2, .35, .25) });
      }
    }
    this._add(createInstancedBoxes(curbEntries, this.materials.curb, true, true));
  }

  _buildSigns() {
    const labels = [
      ['NOVA', '#00e7ff'], ['OPEN', '#ff3e9d'], ['LATE', '#ffbd55'], ['KITE', '#9d6cff'], ['24H', '#55ffd3'], ['MOTEL', '#ff4b61'], ['VOLT', '#9dd6ff'], ['RAMEN', '#ff8758'],
    ];
    const signSlots = [
      [-19, 10, -20, 0], [20, 13, -67, Math.PI], [-66, 9, 21, Math.PI / 2], [68, 16, 66, -Math.PI / 2],
      [-111, 11, -69, 0], [110, 12, 24, Math.PI], [21, 10, 112, Math.PI], [-66, 15, -112, 0],
      [111, 9, -21, Math.PI / 2], [-21, 11, 68, -Math.PI / 2], [67, 10, -19, Math.PI], [-112, 12, 111, 0],
    ];
    signSlots.forEach((slot, index) => {
      const [x, y, z, rotation] = slot;
      const [text, color] = labels[index % labels.length];
      const group = new THREE.Group();
      group.position.set(x, y, z);
      group.rotation.y = rotation;
      const back = new THREE.Mesh(new THREE.BoxGeometry(7.1, 2.55, .24), this.materials.signBack);
      const faceMat = new THREE.MeshStandardMaterial({
        map: makeTextTexture(text, color), color: 0xffffff, emissive: new THREE.Color(color), emissiveIntensity: 2.7, roughness: .28, metalness: .1,
      });
      const face = new THREE.Mesh(new THREE.PlaneGeometry(6.65, 2.1), faceMat);
      face.position.z = .14;
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(.13, 4.4, .13), this.materials.lightMetal);
      bracket.position.set(0, -3.4, -.05);
      group.add(back, face, bracket);
      this._add(group);
      const light = new THREE.PointLight(color, 7, 14, 2.2);
      light.position.set(x, y - .5, z + Math.cos(rotation) * .8);
      this.scene.add(light);
      this.neonLights.push(light);
      this.signs.push({ group, faceMat, light, phase: index * 1.73, base: color });
    });
  }

  _buildTrafficSignals() {
    const shape = new THREE.BoxGeometry(.34, 1.35, .34);
    const poleGeo = new THREE.CylinderGeometry(.06, .09, 3.1, 7);
    const greenMat = this.materials.neon(0x29ffc5, 3);
    const redMat = this.materials.neon(0xff273b, 4);
    const dark = this.materials.darkMetal;
    const intersections = [-2, -1, 0, 1, 2];
    intersections.forEach((xi) => intersections.forEach((zi) => {
      const x = xi * CITY.block;
      const z = zi * CITY.block;
      const signalGroup = new THREE.Group();
      const heads = [];
      [[-1, -1], [1, 1]].forEach(([sx, sz], index) => {
        const pole = new THREE.Mesh(poleGeo, dark);
        pole.position.set(x + sx * 5, 1.3, z + sz * 5);
        const body = new THREE.Mesh(shape, dark);
        body.position.set(x + sx * 5, 3.05, z + sz * 5);
        const red = new THREE.Mesh(new THREE.SphereGeometry(.09, 8, 6), redMat);
        const green = new THREE.Mesh(new THREE.SphereGeometry(.09, 8, 6), greenMat);
        red.position.set(x + sx * 5, 3.32, z + sz * 5 + .19);
        green.position.set(x + sx * 5, 2.83, z + sz * 5 + .19);
        signalGroup.add(pole, body, red, green);
        heads.push({ red, green, orient: index });
      });
      this._add(signalGroup);
      this.trafficLights.push({ x, z, heads, phase: (xi * 3 + zi * 5) % 6 });
    }));
  }

  _buildVents() {
    const ventMat = this.materials.darkMetal;
    const r = seededRandom(884);
    for (let i = 0; i < 18; i++) {
      const road = this.roadCenters[Math.floor(r() * this.roadCenters.length)];
      const along = (r() - .5) * CITY.block * 6.2;
      const isVertical = r() > .5;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.15, .08, .74), ventMat);
      mesh.position.set(isVertical ? road + 4.5 : along, -.18, isVertical ? along : road + 4.5);
      mesh.rotation.y = isVertical ? Math.PI / 2 : 0;
      this._add(mesh);
      mesh.userData.isVent = true;
      mesh.userData.steamPhase = r() * 10;
      mesh.userData.steamPosition = mesh.position.clone();
      this.vents.push(mesh);
    }
  }

  createPuddles(envMap) {
    const puddleMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x24333e,
      metalness: .64,
      roughness: .055,
      envMap,
      envMapIntensity: 1.85,
      clearcoat: 1,
      clearcoatRoughness: .035,
      transparent: true,
      opacity: .84,
      side: THREE.DoubleSide,
    });
    const shapes = [
      [-2.4, -19, 3.6, 1.18, .12], [2.1, 20, 4.5, 1.4, -.3], [-1.8, 67, 3.4, 1.08, .4], [1.7, -67, 4.2, 1.2, .1],
      [-2.1, -112, 3.2, 1.1, -.2], [2.3, 112, 4.8, 1.25, .27],
    ];
    const geometry = new THREE.CircleGeometry(1, 32);
    for (const c of this.roadCenters) {
      shapes.forEach(([offset, along, sx, sz, rot], index) => {
        const vertical = (index + Math.round(c / CITY.block)) % 2 === 0;
        const puddle = new THREE.Mesh(geometry, puddleMaterial);
        puddle.rotation.x = -Math.PI / 2;
        puddle.rotation.z = rot;
        puddle.scale.set(sx, sz, 1);
        puddle.position.set(vertical ? c + offset : along, -.198, vertical ? along : c + offset);
        puddle.renderOrder = 2;
        this._add(puddle);
        this.puddles.push(puddle);
      });
    }
    this.puddleMaterial = puddleMaterial;
  }

  getRoadPaths() {
    const e = CITY.block * CITY.halfGrid - 8;
    const paths = [];
    // Each loop uses a travel lane on all four sides. Traffic can traverse these continually.
    for (const inset of [0, CITY.block, CITY.block * 2]) {
      const d = e - inset;
      if (d < CITY.block * .7) continue;
      const o = CITY.laneOffset;
      paths.push([
        new THREE.Vector3(-d, .36, -d + o), new THREE.Vector3(d, .36, -d + o),
        new THREE.Vector3(d - o, .36, -d), new THREE.Vector3(d - o, .36, d),
        new THREE.Vector3(d, .36, d - o), new THREE.Vector3(-d, .36, d - o),
        new THREE.Vector3(-d + o, .36, d), new THREE.Vector3(-d + o, .36, -d),
      ]);
    }
    // Long cross-town routes add variety to local loops.
    paths.push([
      new THREE.Vector3(-e, .36, -CITY.laneOffset), new THREE.Vector3(e, .36, -CITY.laneOffset),
      new THREE.Vector3(e - CITY.laneOffset, .36, 0), new THREE.Vector3(e - CITY.laneOffset, .36, e),
      new THREE.Vector3(-e, .36, e - CITY.laneOffset), new THREE.Vector3(-e, .36, e - CITY.laneOffset),
      new THREE.Vector3(-e + CITY.laneOffset, .36, e), new THREE.Vector3(-e + CITY.laneOffset, .36, -e),
    ]);
    return paths;
  }

  isTrafficRed(position, heading, time) {
    // Signals alternate horizontally / vertically every six seconds at intersections.
    const nearestX = Math.round(position.x / CITY.block) * CITY.block;
    const nearestZ = Math.round(position.z / CITY.block) * CITY.block;
    const dx = Math.abs(position.x - nearestX);
    const dz = Math.abs(position.z - nearestZ);
    if (dx > 8 || dz > 8) return false;
    const phase = ((Math.floor(time / 6) + Math.round(nearestX / CITY.block) + Math.round(nearestZ / CITY.block)) % 2 + 2) % 2;
    const horizontal = Math.abs(heading.x) > Math.abs(heading.z);
    return horizontal ? phase === 0 : phase === 1;
  }

  update(time, quality = 'high') {
    this.signs.forEach((sign) => {
      const pulse = .82 + Math.sin(time * 2.1 + sign.phase) * .16;
      sign.faceMat.emissiveIntensity = 2.2 * pulse;
      sign.light.intensity = (quality === 'low' ? 3.2 : 6.6) * pulse;
    });
    this.neonLights.forEach((light, index) => { light.visible = quality !== 'low' || index % 2 === 0; });
    this.trafficLights.forEach((signal) => {
      const horizontalGreen = ((Math.floor(time / 6) + signal.phase) % 2) === 0;
      signal.heads.forEach((head) => {
        head.red.material.emissiveIntensity = horizontalGreen ? 1.4 : 5;
        head.green.material.emissiveIntensity = horizontalGreen ? 4.2 : .55;
      });
    });
    this.puddles.forEach((puddle, index) => {
      puddle.material.envMapIntensity = 1.55 + Math.sin(time * 1.8 + index) * .14;
    });
  }
}

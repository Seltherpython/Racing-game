import * as THREE from 'three';
import { clamp, damp } from './utils.js';

const FORWARD = new THREE.Vector3(0, 0, -1);

function box(width, height, depth, material, x = 0, y = 0, z = 0, bevel = false) {
  const geometry = bevel
    ? new THREE.BoxGeometry(width, height, depth, 2, 2, 2)
    : new THREE.BoxGeometry(width, height, depth);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export class Vehicle {
  constructor(materials, { color = '#dc244b', kind = 'sport', name = 'Player Car' } = {}) {
    this.materials = materials;
    this.kind = kind;
    this.name = name;
    this.group = new THREE.Group();
    this.group.name = name;
    this.group.position.set(2.75, .35, 92);
    this.group.rotation.y = 0;
    this.group.userData.vehicle = this;
    this.velocity = new THREE.Vector3();
    this.speed = 0;
    this.yaw = 0;
    this.steer = 0;
    this.throttle = 0;
    this.damage = 0;
    this.bodyMaterial = materials.carPaint(color);
    this.wheels = [];
    this.dents = [];
    this.headlights = [];
    this.tailLights = [];
    this.crackMeshes = [];
    this._build();
  }

  _build() {
    const root = this.group;
    const body = new THREE.Group();
    body.name = 'Painted body';
    root.add(body);
    this.body = body;

    const lower = box(2.08, .42, 4.35, this.bodyMaterial, 0, .45, 0, true);
    const hood = box(1.96, .20, 1.33, this.bodyMaterial, 0, .73, -1.25, true);
    const roof = box(1.72, .30, 1.63, this.materials.darkGlass, 0, 1.08, .22, true);
    roof.scale.y = 1.45;
    const roofPaint = box(1.8, .12, 1.72, this.bodyMaterial, 0, 1.38, .24, true);
    const bumperFront = box(2.11, .22, .21, this.materials.darkMetal, 0, .36, -2.14);
    const bumperRear = box(2.11, .22, .21, this.materials.darkMetal, 0, .36, 2.14);
    const splitter = box(1.72, .08, .25, this.materials.darkMetal, 0, .17, -2.24);
    body.add(lower, hood, roof, roofPaint, bumperFront, bumperRear, splitter);

    // Windshield and rear glass help the car reflect the rain-lit city.
    const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.64, .74), this.materials.darkGlass);
    windshield.position.set(0, 1.13, -.5);
    windshield.rotation.x = -.48;
    body.add(windshield);
    const rearGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.64, .58), this.materials.darkGlass);
    rearGlass.position.set(0, 1.13, 1.0);
    rearGlass.rotation.x = .48;
    body.add(rearGlass);
    this.glassPanels = [windshield, rearGlass];

    const lightGeo = new THREE.BoxGeometry(.57, .15, .11);
    [-.62, .62].forEach((x) => {
      const lamp = new THREE.Mesh(lightGeo, this.materials.headlight);
      lamp.position.set(x, .72, -2.09);
      body.add(lamp);
      this.headlights.push(lamp);
      const tail = new THREE.Mesh(lightGeo, this.materials.tailLight);
      tail.position.set(x, .7, 2.08);
      body.add(tail);
      this.tailLights.push(tail);
    });

    // Headlight cones are functional spotlights. Targets live under the car so they turn with it.
    [-.57, .57].forEach((x) => {
      const light = new THREE.SpotLight(0xd7efff, 60, 37, .31, .46, 1.25);
      light.position.set(x, .83, -2.02);
      light.castShadow = false;
      const target = new THREE.Object3D();
      target.position.set(x * .8, -.25, -27);
      root.add(light, target);
      light.target = target;
      this.headlights.push(light);
    });

    const wheelGeometry = new THREE.CylinderGeometry(.43, .43, .28, 18, 1);
    wheelGeometry.rotateZ(Math.PI / 2);
    const rimGeometry = new THREE.CylinderGeometry(.23, .23, .294, 12, 1);
    rimGeometry.rotateZ(Math.PI / 2);
    [[-1.1, -1.42], [1.1, -1.42], [-1.1, 1.42], [1.1, 1.42]].forEach(([x, z], index) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, .38, z);
      const tire = new THREE.Mesh(wheelGeometry, this.materials.rubber);
      tire.castShadow = true;
      const rim = new THREE.Mesh(rimGeometry, this.materials.lightMetal);
      rim.rotation.x = Math.PI / 2;
      pivot.add(tire, rim);
      root.add(pivot);
      this.wheels.push({ pivot, tire, front: index < 2 });
    });

    // Warm underside glow gives the wet road something bright to collect.
    const underglow = new THREE.PointLight(0x1fb5ff, 4, 6, 2);
    underglow.position.set(0, .25, 0);
    root.add(underglow);
    this.underglow = underglow;
  }

  setColor(color) {
    this.bodyMaterial.color.set(color);
    this.bodyMaterial.needsUpdate = true;
  }

  getColor() { return `#${this.bodyMaterial.color.getHexString()}`; }

  getForward(target = new THREE.Vector3()) {
    return target.copy(FORWARD).applyQuaternion(this.group.quaternion).normalize();
  }

  getRight(target = new THREE.Vector3()) {
    return target.set(1, 0, 0).applyQuaternion(this.group.quaternion).normalize();
  }

  getPosition(target = new THREE.Vector3()) { return target.copy(this.group.position); }

  setTransform(position, yaw) {
    this.group.position.copy(position);
    this.yaw = yaw;
    this.group.rotation.y = yaw;
  }

  /** Simple fallback controller used while physics is loading and for AI visual props. */
  driveKinematic(input, dt) {
    const forward = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
    const braking = input.brake ? 1 : 0;
    const maxForward = 39;
    const maxReverse = -12;
    const acceleration = forward > 0 ? 24 : 16;
    if (forward !== 0) this.speed += forward * acceleration * dt;
    else this.speed = damp(this.speed, 0, braking ? 11 : 1.15, dt);
    if (braking && this.speed > 0) this.speed = damp(this.speed, 0, 15, dt);
    this.speed = clamp(this.speed, maxReverse, maxForward);
    const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const steerRate = 2.4 * clamp(Math.abs(this.speed) / 7, .25, 1);
    this.steer = damp(this.steer, steerInput, 8, dt);
    this.yaw += this.steer * steerRate * (this.speed >= 0 ? 1 : -1) * dt;
    const forwardV = this.getForward();
    this.velocity.copy(forwardV).multiplyScalar(this.speed);
    this.group.position.addScaledVector(this.velocity, dt);
    this.group.position.y = .35;
    this.group.rotation.y = this.yaw;
    this.updateVisuals(dt);
  }

  syncFromPhysics(position, rotation, velocity, dt) {
    this.group.position.copy(position);
    this.group.quaternion.copy(rotation);
    this.group.position.y = Math.max(.35, this.group.position.y);
    this.yaw = this.group.rotation.y;
    this.velocity.copy(velocity);
    this.speed = velocity.length();
    this.updateVisuals(dt);
  }

  updateVisuals(dt, steering = this.steer) {
    const spin = this.speed * dt / .43;
    this.wheels.forEach((wheel) => {
      wheel.tire.rotation.x -= spin;
      if (wheel.front) wheel.pivot.rotation.y = steering * .48;
    });
    const fast = clamp(Math.abs(this.speed) / 42, 0, 1);
    this.underglow.intensity = 2.5 + fast * 3.5;
    this.headlights.forEach((lamp) => { if (lamp.isSpotLight) lamp.intensity = 38 + fast * 32; });
  }

  registerImpact(strength = 1, localPoint = null) {
    this.damage = clamp(this.damage + strength * .09, 0, 1);
    this.bodyMaterial.roughness = .22 + this.damage * .3;
    this.bodyMaterial.clearcoatRoughness = .1 + this.damage * .25;
    if (this.dents.length < 6) {
      const dent = new THREE.Mesh(new THREE.CircleGeometry(.21 + strength * .08, 16), this.materials.dent);
      const side = localPoint?.x || (Math.random() > .5 ? 1.05 : -1.05);
      dent.position.set(Math.sign(side || 1) * 1.065, .62 + Math.random() * .28, localPoint?.z || (Math.random() - .5) * 3);
      dent.rotation.y = Math.sign(side || 1) * Math.PI / 2;
      this.body.add(dent);
      this.dents.push(dent);
    }
    if (strength > .65 && this.crackMeshes.length < 2) this._addGlassCrack();
  }

  _addGlassCrack() {
    const points = [];
    const r = Math.random;
    for (let i = 0; i < 7; i++) {
      const a = (i / 6) * Math.PI * 2;
      points.push(new THREE.Vector3(0, 0, .012), new THREE.Vector3(Math.cos(a) * (.17 + r() * .28), Math.sin(a) * (.17 + r() * .28), .012));
    }
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const material = new THREE.LineBasicMaterial({ color: 0xd8f1ff, transparent: true, opacity: .72 });
    const lines = new THREE.LineSegments(geometry, material);
    lines.position.set((Math.random() - .5) * .55, 1.15, -.89);
    lines.rotation.x = -.48;
    this.body.add(lines);
    this.crackMeshes.push(lines);
  }

  reset(position = new THREE.Vector3(2.75, .35, 92), yaw = 0) {
    this.group.position.copy(position);
    this.group.rotation.set(0, yaw, 0);
    this.yaw = yaw;
    this.velocity.set(0, 0, 0);
    this.speed = 0;
    this.steer = 0;
  }

  repair() {
    this.damage = 0;
    this.bodyMaterial.roughness = .22;
    this.bodyMaterial.clearcoatRoughness = .1;
    this.dents.forEach((dent) => { this.body.remove(dent); dent.geometry.dispose(); });
    this.dents.length = 0;
    this.crackMeshes.forEach((crack) => { this.body.remove(crack); crack.geometry.dispose(); crack.material.dispose(); });
    this.crackMeshes.length = 0;
  }
}

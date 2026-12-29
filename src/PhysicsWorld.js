import * as THREE from 'three';
import { clamp, damp } from './utils.js';

const v3 = (vector) => ({ x: vector.x, y: vector.y, z: vector.z });
const q4 = (quaternion) => ({ x: quaternion.x, y: quaternion.y, z: quaternion.z, w: quaternion.w });
const moveTowards = (value, target, delta) => value < target ? Math.min(target, value + delta) : Math.max(target, value - delta);

/**
 * Rapier owns all collision bodies. The car controller deliberately writes only
 * desired velocity; when a contact happens it releases control briefly so mass,
 * restitution and relative speed can determine the crash response.
 */
export class PhysicsWorld {
  constructor(city, player) {
    this.city = city;
    this.player = player;
    this.ready = false;
    this.bodiesByCollider = new Map();
    this.trafficBodies = [];
    this.impacts = [];
    this.playerYaw = player.yaw;
    this.playerCrashTimer = 0;
    this.lastPlayerVelocity = new THREE.Vector3();
    this.tmpForward = new THREE.Vector3();
    this.tmpRight = new THREE.Vector3();
    this.tmpVelocity = new THREE.Vector3();
  }

  async init() {
    // Keep the sizeable WASM compatibility bundle out of the menu's first paint.
    const { default: RAPIER } = await import('@dimforge/rapier3d-compat');
    await RAPIER.init();
    this.R = RAPIER;
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    this.world.integrationParameters.dt = 1 / 60;
    this.world.integrationParameters.numSolverIterations = 8;
    this.eventQueue = new RAPIER.EventQueue(true);
    this._createCityColliders();
    this._createPlayer();
    this.ready = true;
    return this;
  }

  _createCityColliders() {
    const staticDesc = this.R.RigidBodyDesc.fixed();
    this.staticBody = this.world.createRigidBody(staticDesc);
    this.city.buildingColliders.forEach((building) => {
      const desc = this.R.ColliderDesc.cuboid(building.width / 2, building.height / 2, building.depth / 2)
        .setTranslation(building.x, building.height / 2, building.z)
        .setFriction(.72)
        .setRestitution(.09);
      const collider = this.world.createCollider(desc, this.staticBody);
      this.bodiesByCollider.set(collider.handle, { type: 'wall', collider });
    });
    // City edge walls catch high-speed runs before the player leaves the generated world.
    const edge = 168;
    [[0, edge, 174, 8], [0, -edge, 174, 8], [edge, 0, 8, 174], [-edge, 0, 8, 174]].forEach(([x, z, width, depth]) => {
      const desc = this.R.ColliderDesc.cuboid(width / 2, 6, depth / 2)
        .setTranslation(x, 6, z).setFriction(.76).setRestitution(.12);
      const collider = this.world.createCollider(desc, this.staticBody);
      this.bodiesByCollider.set(collider.handle, { type: 'wall', collider });
    });
  }

  _createPlayer() {
    const start = this.player.group.position;
    const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, this.player.yaw, 0));
    const rbDesc = this.R.RigidBodyDesc.dynamic()
      .setTranslation(start.x, .38, start.z)
      .setRotation(q4(rotation))
      .setAdditionalMass(1180)
      .setLinearDamping(.15)
      .setAngularDamping(3)
      .enabledTranslations(true, false, true)
      .enabledRotations(false, false, false)
      .setCcdEnabled(true)
      .setCanSleep(false);
    this.playerBody = this.world.createRigidBody(rbDesc);
    const colDesc = this.R.ColliderDesc.roundCuboid(1.0, .32, 2.08, .16)
      .setFriction(.93)
      .setRestitution(.16)
      .setActiveEvents(this.R.ActiveEvents.COLLISION_EVENTS);
    this.playerCollider = this.world.createCollider(colDesc, this.playerBody);
    this.bodiesByCollider.set(this.playerCollider.handle, { type: 'player', body: this.playerBody, collider: this.playerCollider, owner: this.player });
  }

  createTrafficBody({ position, yaw = 0, mass = 1400, width = 1.05, length = 2.2, owner }) {
    const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
    const rbDesc = this.R.RigidBodyDesc.dynamic()
      .setTranslation(position.x, .38, position.z)
      .setRotation(q4(rotation))
      .setAdditionalMass(mass)
      .setLinearDamping(.22)
      .setAngularDamping(3)
      .enabledTranslations(true, false, true)
      .enabledRotations(false, false, false)
      .setCcdEnabled(true)
      .setCanSleep(false);
    const body = this.world.createRigidBody(rbDesc);
    const colDesc = this.R.ColliderDesc.roundCuboid(width, .33, length, .15)
      .setFriction(.88)
      .setRestitution(.14)
      .setActiveEvents(this.R.ActiveEvents.COLLISION_EVENTS);
    const collider = this.world.createCollider(colDesc, body);
    const record = { type: 'traffic', body, collider, owner, mass, yaw, crashed: 0 };
    this.bodiesByCollider.set(collider.handle, record);
    this.trafficBodies.push(record);
    return record;
  }

  drivePlayer(input, dt) {
    if (!this.ready) return;
    this.playerCrashTimer = Math.max(0, this.playerCrashTimer - dt);
    const velocity = this.playerBody.linvel();
    this.tmpVelocity.set(velocity.x, 0, velocity.z);
    this.lastPlayerVelocity.copy(this.tmpVelocity);
    const currentSpeed = this.tmpVelocity.length();
    const forwardInput = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
    const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const direction = this.tmpForward.set(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.playerYaw);
    const right = this.tmpRight.set(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.playerYaw);
    const longitudinal = this.tmpVelocity.dot(direction);
    let lateral = this.tmpVelocity.dot(right);
    this.player.steer = damp(this.player.steer, steerInput, 8, dt);
    const steeringRate = (1.8 + clamp(Math.abs(longitudinal) / 18, 0, 1) * .9) * (input.brake ? 1.23 : 1);
    if (this.playerCrashTimer <= 0 && Math.abs(longitudinal) > .45) {
      this.playerYaw += this.player.steer * steeringRate * Math.sign(longitudinal) * dt;
    }
    const quaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, this.playerYaw, 0));
    this.playerBody.setRotation(q4(quaternion), true);
    if (this.playerCrashTimer > 0) return;

    let desired = forwardInput > 0 ? 42 : forwardInput < 0 ? -12 : 0;
    if (input.brake && forwardInput >= 0) desired = 0;
    const acceleration = forwardInput !== 0 ? (forwardInput > 0 ? 20 : 15) : input.brake ? 34 : 3.2;
    let nextLongitudinal = moveTowards(longitudinal, desired, acceleration * dt);
    if (!forwardInput && !input.brake) nextLongitudinal = moveTowards(nextLongitudinal, 0, 2.8 * dt);
    const grip = input.brake ? 1.6 : 9.5;
    lateral = damp(lateral, 0, grip, dt);
    // Drift leaves a controlled amount of lateral velocity for smoke and tire squeal.
    if (input.brake && Math.abs(longitudinal) > 10 && steerInput !== 0) lateral += steerInput * Math.abs(longitudinal) * .012;
    const output = direction.multiplyScalar(nextLongitudinal).add(right.multiplyScalar(lateral));
    this.playerBody.setLinvel({ x: output.x, y: 0, z: output.z }, true);
  }

  setTrafficVelocity(record, velocity, yaw, dt) {
    if (!this.ready || record.crashed > 0) return;
    record.yaw = yaw;
    const quaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
    record.body.setRotation(q4(quaternion), true);
    record.body.setLinvel(v3(velocity), true);
  }

  step(dt) {
    if (!this.ready) return;
    this.world.integrationParameters.dt = Math.min(1 / 30, Math.max(1 / 120, dt));
    this.world.step(this.eventQueue);
    this.eventQueue.drainCollisionEvents((handle1, handle2, started) => {
      if (!started) return;
      const a = this.bodiesByCollider.get(handle1);
      const b = this.bodiesByCollider.get(handle2);
      if (!a || !b) return;
      if (a.type !== 'player' && b.type !== 'player') return;
      const playerMeta = a.type === 'player' ? a : b;
      const other = a.type === 'player' ? b : a;
      const otherVelocity = other.body ? other.body.linvel() : { x: 0, y: 0, z: 0 };
      const relative = this.lastPlayerVelocity.distanceTo(new THREE.Vector3(otherVelocity.x, 0, otherVelocity.z));
      const strength = clamp(relative / 19, .25, 1.45);
      if (this.playerCrashTimer < .1) {
        const p = this.playerBody.translation();
        this.impacts.push({
          position: new THREE.Vector3(p.x, .55, p.z),
          strength,
          other: other.type,
          relativeSpeed: relative,
        });
      }
      this.playerCrashTimer = Math.max(this.playerCrashTimer, .26 + strength * .38);
      if (other.type === 'traffic') other.crashed = Math.max(other.crashed, .55 + strength * .85);
    });
  }

  syncPlayer(dt) {
    if (!this.ready) return;
    const p = this.playerBody.translation();
    const r = this.playerBody.rotation();
    const v = this.playerBody.linvel();
    const position = new THREE.Vector3(p.x, .38, p.z);
    const rotation = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    const velocity = new THREE.Vector3(v.x, 0, v.z);
    this.player.syncFromPhysics(position, rotation, velocity, dt);
  }

  getImpacts() {
    const impacts = this.impacts;
    this.impacts = [];
    return impacts;
  }

  resetPlayer(position = new THREE.Vector3(2.75, .38, 92), yaw = 0) {
    if (!this.ready) {
      this.player.reset(position, yaw);
      return;
    }
    this.playerYaw = yaw;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
    this.playerBody.setTranslation(v3(position), true);
    this.playerBody.setRotation(q4(q), true);
    this.playerBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.playerBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.playerCrashTimer = 0;
    this.player.reset(position, yaw);
  }

  dispose() {
    if (this.world) this.world.free();
    this.ready = false;
  }
}

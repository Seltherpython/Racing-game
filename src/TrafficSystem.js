import * as THREE from 'three';
import { Vehicle } from './Vehicle.js';
import { clamp, distanceXZ } from './utils.js';

function yawFromDirection(direction) {
  return Math.atan2(-direction.x, -direction.z);
}

const VEHICLE_TYPES = [
  { name: 'sedan', mass: 1280, width: 1.02, length: 2.13, scale: [1, 1, 1] },
  { name: 'truck', mass: 2850, width: 1.17, length: 2.86, scale: [1.08, 1.05, 1.3] },
  { name: 'bus', mass: 7800, width: 1.27, length: 3.45, scale: [1.1, 1.2, 1.63] },
];
const COLORS = ['#e8e6df', '#2d77c7', '#f2b544', '#25313d', '#aa334d', '#5d756d', '#d6d1c8', '#3d4e76'];

/** Lane-following traffic with red-light, headway and player-avoidance rules. */
export class TrafficSystem {
  constructor(scene, materials, city, physics, count = 16) {
    this.scene = scene;
    this.materials = materials;
    this.city = city;
    this.physics = physics;
    this.traffic = [];
    this.paths = city.getRoadPaths();
    this.tmp = new THREE.Vector3();
    this._spawn(count);
  }

  _spawn(count) {
    for (let i = 0; i < count; i++) {
      const path = this.paths[i % this.paths.length];
      const index = (i * 2 + Math.floor(i / this.paths.length)) % path.length;
      const start = path[index].clone();
      const next = path[(index + 1) % path.length];
      const direction = next.clone().sub(start).setY(0).normalize();
      const type = VEHICLE_TYPES[i % VEHICLE_TYPES.length];
      const vehicle = new Vehicle(this.materials, { color: COLORS[i % COLORS.length], kind: type.name, name: `Traffic ${i + 1}` });
      vehicle.group.scale.set(...type.scale);
      vehicle.group.position.copy(start);
      vehicle.group.rotation.y = yawFromDirection(direction);
      vehicle.yaw = vehicle.group.rotation.y;
      vehicle.headlights.forEach((lamp) => { if (lamp.isSpotLight) lamp.visible = false; });
      vehicle.underglow.visible = false;
      this.scene.add(vehicle.group);
      const record = {
        vehicle,
        path,
        waypoint: (index + 1) % path.length,
        cruise: 8.5 + (i % 5) * 1.7,
        type,
        crashed: 0,
        brake: 0,
      };
      record.physics = this.physics.createTrafficBody({
        position: start,
        yaw: vehicle.yaw,
        mass: type.mass,
        width: type.width,
        length: type.length,
        owner: record,
      });
      this.traffic.push(record);
    }
  }

  updateAI(dt, time, player) {
    const playerPos = player.group.position;
    this.traffic.forEach((car, index) => {
      const rb = car.physics.body;
      const p = rb.translation();
      const position = this.tmp.set(p.x, .38, p.z);
      car.crashed = Math.max(0, car.physics.crashed - dt);
      car.physics.crashed = car.crashed;
      if (car.crashed > 0) {
        const vel = rb.linvel();
        rb.setLinvel({ x: vel.x * Math.pow(.9, dt * 60), y: 0, z: vel.z * Math.pow(.9, dt * 60) }, true);
        return;
      }
      let target = car.path[car.waypoint];
      if (position.distanceToSquared(target) < 10) {
        car.waypoint = (car.waypoint + 1) % car.path.length;
        target = car.path[car.waypoint];
      }
      const heading = target.clone().sub(position).setY(0);
      if (heading.lengthSq() < .001) return;
      heading.normalize();
      let desired = car.cruise;
      // Wait before an intersection when this lane has a red signal.
      if (this.city.isTrafficRed(position, heading, time) && position.distanceTo(target) < 13) desired = 0;
      // Keep a safe moving headway from traffic sharing the route.
      for (let j = 0; j < this.traffic.length; j++) {
        if (j === index) continue;
        const other = this.traffic[j];
        const op = other.physics.body.translation();
        const offset = new THREE.Vector3(op.x - position.x, 0, op.z - position.z);
        const distance = offset.length();
        if (distance < 12 && offset.normalize().dot(heading) > .55) {
          desired = Math.min(desired, clamp((distance - 3.7) * 1.9, 0, car.cruise));
        }
      }
      // Treat the player as a more conservative obstacle to avoid scripted pileups.
      const toPlayer = playerPos.clone().sub(position).setY(0);
      const playerDistance = toPlayer.length();
      if (playerDistance < 15 && toPlayer.normalize().dot(heading) > .3) {
        desired = Math.min(desired, clamp((playerDistance - 4.4) * 1.45, 0, car.cruise));
      }
      const vel = rb.linvel();
      const existing = new THREE.Vector3(vel.x, 0, vel.z).length();
      const adjusted = THREE.MathUtils.damp(existing, desired, desired < existing ? 8 : 2.2, dt);
      const velocity = heading.multiplyScalar(adjusted);
      car.brake = desired + .3 < existing ? 1 : 0;
      this.physics.setTrafficVelocity(car.physics, velocity, yawFromDirection(heading), dt);
    });
  }

  sync(dt) {
    this.traffic.forEach((car) => {
      const p = car.physics.body.translation();
      const r = car.physics.body.rotation();
      const v = car.physics.body.linvel();
      car.vehicle.syncFromPhysics(
        new THREE.Vector3(p.x, .38, p.z),
        new THREE.Quaternion(r.x, r.y, r.z, r.w),
        new THREE.Vector3(v.x, 0, v.z),
        dt,
      );
      car.vehicle.tailLights.forEach((lamp) => { lamp.material.emissiveIntensity = car.brake ? 9 : 4.5; });
    });
  }

  reset() {
    // The player resets separately; persistent traffic is intentionally kept in motion.
  }

  dispose() {
    this.traffic.forEach((car) => this.scene.remove(car.vehicle.group));
    this.traffic.length = 0;
  }
}

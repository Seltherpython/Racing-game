import * as THREE from 'three';

const BeamShader = {
  uniforms: {
    color: { value: new THREE.Color(0xffdda4) },
    opacity: { value: .1 },
    time: { value: 0 },
    phase: { value: 0 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    varying vec3 vPosition;
    void main() {
      vUv = uv; vPosition = position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */`
    uniform vec3 color;
    uniform float opacity;
    uniform float time;
    uniform float phase;
    varying vec2 vUv;
    varying vec3 vPosition;
    void main() {
      float side = pow(max(0.0, 1.0 - abs(vUv.x - .5) * 2.0), 1.4);
      float shaft = smoothstep(0.0, .22, vUv.y) * smoothstep(1.0, .55, vUv.y);
      float flutter = .83 + .17 * sin(time * 1.4 + phase + vUv.y * 8.0);
      gl_FragColor = vec4(color, side * shaft * opacity * flutter);
    }
  `,
};

function makeBeamMaterial(color, opacity, phase) {
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.clone(BeamShader.uniforms),
    vertexShader: BeamShader.vertexShader,
    fragmentShader: BeamShader.fragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  material.uniforms.color.value.set(color);
  material.uniforms.opacity.value = opacity;
  material.uniforms.phase.value = phase;
  return material;
}

/** Light-volume cones sell the idea of beams passing through the light rain/fog. */
export class LightBeams {
  constructor(scene, city, player, quality = 'high') {
    this.scene = scene;
    this.city = city;
    this.player = player;
    this.quality = quality;
    this.materials = [];
    this.streetBeams = [];
    this._buildStreetBeams();
    this._buildHeadlightBeams();
  }

  _addMaterial(color, opacity, phase) {
    const material = makeBeamMaterial(color, opacity, phase);
    this.materials.push(material);
    return material;
  }

  _buildStreetBeams() {
    const count = this.quality === 'low' ? 14 : this.quality === 'medium' ? 24 : 38;
    const geometry = new THREE.ConeGeometry(3.35, 6.2, 16, 1, true);
    cityLoop: for (let i = 0; i < this.city.streetLampBulbs.length; i += 1) {
      if (this.streetBeams.length >= count) break cityLoop;
      // Spread selected lamp beams across all roads rather than clustering at the origin.
      const lamp = this.city.streetLampBulbs[(i * 7) % this.city.streetLampBulbs.length];
      const beam = new THREE.Mesh(geometry, this._addMaterial(0xffd69a, .072, lamp.phase));
      beam.position.copy(lamp.position).add(new THREE.Vector3(0, -3.06, 0));
      beam.renderOrder = 4;
      this.scene.add(beam);
      this.streetBeams.push(beam);
      if (i % 3 === 0) {
        const light = new THREE.PointLight(0xffc878, 5.2, 12, 2);
        light.position.copy(lamp.position);
        this.scene.add(light);
        this.streetBeams.push(light);
      }
    }
  }

  _buildHeadlightBeams() {
    const geometry = new THREE.ConeGeometry(3.2, 18, 20, 1, true);
    this.headlightBeams = [-.58, .58].map((x, index) => {
      const beam = new THREE.Mesh(geometry, this._addMaterial(0xa9dfff, .11, index * 2.4));
      // Cone apex is at +Y. After this rotation it sits at the car nose; wide end projects forward.
      beam.rotation.x = Math.PI / 2;
      beam.position.set(x, .64, -11.2);
      beam.renderOrder = 4;
      this.player.group.add(beam);
      return beam;
    });
  }

  setQuality(quality) {
    this.quality = quality;
    const visibleStreetCount = quality === 'low' ? 15 : quality === 'medium' ? 28 : Infinity;
    let used = 0;
    this.streetBeams.forEach((beam) => {
      if (beam.isMesh) { beam.visible = used++ < visibleStreetCount; }
      else beam.visible = quality !== 'low';
    });
  }

  update(time, speed) {
    this.materials.forEach((material) => { material.uniforms.time.value = time; });
    const headlightStrength = .075 + Math.min(speed / 45, 1) * .075;
    this.headlightBeams.forEach((beam) => { beam.material.uniforms.opacity.value = headlightStrength; });
  }

  dispose() {
    this.streetBeams.forEach((beam) => this.scene.remove(beam));
    this.headlightBeams.forEach((beam) => this.player.group.remove(beam));
    this.materials.forEach((material) => material.dispose());
  }
}

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0 },
    intensity: { value: 1 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float time;
    uniform float intensity;
    varying vec2 vUv;
    float rand(vec2 co) { return fract(sin(dot(co.xy, vec2(12.9898,78.233))) * 43758.5453); }
    void main() {
      vec4 source = texture2D(tDiffuse, vUv);
      vec3 c = source.rgb;
      // Cinematic split tone: shadows lean blue, clean highlights retain warm sodium.
      float luma = dot(c, vec3(.2126, .7152, .0722));
      vec3 coolShadow = c * vec3(.82, .94, 1.13);
      vec3 warmHigh = c * vec3(1.09, 1.005, .89);
      c = mix(coolShadow, warmHigh, smoothstep(.18, .78, luma));
      c = mix(source.rgb, c, intensity);
      float d = distance(vUv, vec2(.5));
      float vignette = smoothstep(.3, .74, d);
      c *= 1.0 - vignette * .32 * intensity;
      float grain = (rand(vUv * vec2(1280., 720.) + time * 13.7) - .5) * .035 * intensity;
      c += grain;
      gl_FragColor = vec4(c, source.a);
    }
  `,
};

const MotionShader = {
  uniforms: {
    tDiffuse: { value: null },
    direction: { value: new THREE.Vector2(0, 0) },
    strength: { value: 0 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform vec2 direction;
    uniform float strength;
    varying vec2 vUv;
    void main() {
      vec2 d = direction * strength;
      vec4 c = texture2D(tDiffuse, vUv) * .28;
      c += texture2D(tDiffuse, vUv - d * .18) * .19;
      c += texture2D(tDiffuse, vUv - d * .42) * .17;
      c += texture2D(tDiffuse, vUv - d * .68) * .15;
      c += texture2D(tDiffuse, vUv - d) * .11;
      c += texture2D(tDiffuse, vUv + d * .32) * .10;
      gl_FragColor = c;
    }
  `,
};

export class PostPipeline {
  constructor(renderer, scene, camera, quality = 'high') {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.quality = quality;
    this.composer = new EffectComposer(renderer);
    this.renderPass = new RenderPass(scene, camera);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 1.04, .47, .72);
    this.motion = new ShaderPass(MotionShader);
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.motion);
    this.composer.addPass(this.grade);
    this.gradeEnabled = true;
    this.setQuality(quality);
  }

  setQuality(quality) {
    this.quality = quality;
    if (quality === 'low') {
      this.bloom.strength = .62;
      this.bloom.radius = .32;
      this.bloom.threshold = .88;
      this.bloom.enabled = false;
      this.motion.enabled = false;
    } else if (quality === 'medium') {
      this.bloom.enabled = true;
      this.bloom.strength = .88;
      this.bloom.radius = .4;
      this.bloom.threshold = .78;
    } else {
      this.bloom.enabled = true;
      this.bloom.strength = 1.04;
      this.bloom.radius = .47;
      this.bloom.threshold = .72;
    }
  }

  setGrade(enabled) {
    this.gradeEnabled = enabled;
    this.grade.enabled = enabled;
  }

  setMotion(amount, direction) {
    this.motion.enabled = this.quality !== 'low' && amount > .003;
    this.motion.uniforms.strength.value = amount;
    this.motion.uniforms.direction.value.copy(direction);
  }

  render(time, dt) {
    this.grade.uniforms.time.value = time;
    this.composer.render(dt);
  }

  setSize(width, height, pixelRatio) {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
  }

  dispose() { this.composer.dispose(); }
}

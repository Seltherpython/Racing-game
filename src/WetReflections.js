import * as THREE from 'three';

/**
 * A local dynamic cube probe gives puddles and the car a live image of nearby
 * buildings, neon and lamps without rendering dozens of expensive planar mirrors.
 */
export class WetReflections {
  constructor(renderer, scene, city, player, materials, quality = 'high') {
    this.renderer = renderer;
    this.scene = scene;
    this.city = city;
    this.player = player;
    this.materials = materials;
    this.quality = quality;
    this.lastUpdate = -Infinity;
    this.interval = quality === 'high' ? .18 : quality === 'medium' ? .42 : 1.15;
    this.target = new THREE.WebGLCubeRenderTarget(quality === 'high' ? 192 : 96, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      colorSpace: THREE.SRGBColorSpace,
    });
    this.camera = new THREE.CubeCamera(.4, 115, this.target);
    this.camera.layers.enableAll();
    scene.add(this.camera);
    city.createPuddles(this.target.texture);
    [materials.glass, materials.darkGlass, player.bodyMaterial].forEach((material) => {
      material.envMap = this.target.texture;
      material.envMapIntensity = Math.max(material.envMapIntensity || 1, 1.15);
      material.needsUpdate = true;
    });
  }

  setQuality(quality) {
    this.quality = quality;
    this.interval = quality === 'high' ? .18 : quality === 'medium' ? .42 : 1.15;
  }

  update(time) {
    // Low quality deliberately favors frame time over real-time probe updates.
    if (this.quality === 'low') return;
    if (time - this.lastUpdate < this.interval) return;
    this.lastUpdate = time;
    const wasCarVisible = this.player.group.visible;
    const puddles = this.city.puddles.map((puddle) => puddle.visible);
    this.player.group.visible = false;
    this.city.puddles.forEach((puddle) => { puddle.visible = false; });
    this.camera.position.copy(this.player.group.position).add(new THREE.Vector3(0, 1.6, 0));
    this.camera.update(this.renderer, this.scene);
    this.player.group.visible = wasCarVisible;
    this.city.puddles.forEach((puddle, index) => { puddle.visible = puddles[index]; });
  }

  dispose() {
    this.scene.remove(this.camera);
    this.target.dispose();
  }
}

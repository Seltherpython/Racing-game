import * as THREE from 'three';
import { clamp } from './utils.js';

function noiseBuffer(context, seconds = 2) {
  const buffer = context.createBuffer(1, context.sampleRate * seconds, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function setParam(param, value, time, smoothing = .04) {
  if (!param) return;
  param.cancelScheduledValues(time);
  param.setTargetAtTime(value, time, smoothing);
}

/** Procedural Web Audio soundscape — no downloaded audio files required. */
export class AudioSystem {
  constructor() {
    this.context = null;
    this.master = null;
    this.started = false;
    this.volume = Number(localStorage.getItem('night-drive-volume') ?? .72);
    this.trafficChannels = [];
    this.listenerPosition = new THREE.Vector3();
    this.lastGear = 1;
  }

  start() {
    if (this.started) {
      if (this.context?.state === 'suspended') this.context.resume();
      return;
    }
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    this.context = new Context();
    this.master = this.context.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.context.destination);
    const context = this.context;

    this.engineFilter = context.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 450;
    this.engineGain = context.createGain();
    this.engineGain.gain.value = .0001;
    this.engineFilter.connect(this.engineGain).connect(this.master);
    this.engineOsc = context.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 46;
    this.engineHarmonic = context.createOscillator();
    this.engineHarmonic.type = 'triangle';
    this.engineHarmonic.frequency.value = 95;
    const harmonicGain = context.createGain();
    harmonicGain.gain.value = .32;
    this.engineOsc.connect(this.engineFilter);
    this.engineHarmonic.connect(harmonicGain).connect(this.engineFilter);
    this.engineOsc.start(); this.engineHarmonic.start();

    const loopNoise = noiseBuffer(context, 2);
    this.rainGain = context.createGain(); this.rainGain.gain.value = .012;
    this.rainFilter = context.createBiquadFilter(); this.rainFilter.type = 'highpass'; this.rainFilter.frequency.value = 1100;
    this.rainSource = context.createBufferSource(); this.rainSource.buffer = loopNoise; this.rainSource.loop = true;
    this.rainSource.connect(this.rainFilter).connect(this.rainGain).connect(this.master); this.rainSource.start();
    this.windGain = context.createGain(); this.windGain.gain.value = .0001;
    this.windFilter = context.createBiquadFilter(); this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 650; this.windFilter.Q.value = .6;
    this.windSource = context.createBufferSource(); this.windSource.buffer = loopNoise; this.windSource.loop = true;
    this.windSource.playbackRate.value = .72;
    this.windSource.connect(this.windFilter).connect(this.windGain).connect(this.master); this.windSource.start();
    this.squealGain = context.createGain(); this.squealGain.gain.value = .0001;
    this.squealFilter = context.createBiquadFilter(); this.squealFilter.type = 'bandpass'; this.squealFilter.frequency.value = 1700; this.squealFilter.Q.value = 4;
    this.squealSource = context.createBufferSource(); this.squealSource.buffer = loopNoise; this.squealSource.loop = true;
    this.squealSource.connect(this.squealFilter).connect(this.squealGain).connect(this.master); this.squealSource.start();
    this.started = true;
  }

  setVolume(value) {
    this.volume = clamp(Number(value), 0, 1);
    localStorage.setItem('night-drive-volume', String(this.volume));
    if (this.master && this.context) setParam(this.master.gain, this.volume, this.context.currentTime, .05);
  }

  update(player, camera, traffic, drifting) {
    if (!this.started || !this.context) return;
    const time = this.context.currentTime;
    const speed = Math.abs(player.speed);
    const kph = speed * 3.6;
    const gear = Math.min(6, Math.max(1, Math.floor(kph / 31) + 1));
    const gearBase = [0, 0, 28, 42, 52, 61, 70][gear];
    const rpm = gearBase + (kph % 31) * (1.3 + gear * .12);
    setParam(this.engineOsc.frequency, rpm, time, .025);
    setParam(this.engineHarmonic.frequency, rpm * 2.02, time, .025);
    setParam(this.engineFilter.frequency, 360 + rpm * 7.3, time, .06);
    setParam(this.engineGain.gain, .025 + clamp(speed / 45, 0, 1) * .11, time, .045);
    setParam(this.rainGain.gain, .016 + clamp(speed / 45, 0, 1) * .018, time, .1);
    setParam(this.windGain.gain, clamp((speed - 8) / 44, 0, 1) * .075, time, .1);
    setParam(this.squealGain.gain, drifting ? .08 + clamp(speed / 42, 0, 1) * .08 : .0001, time, .03);
    setParam(this.squealFilter.frequency, 1150 + speed * 28, time, .04);
    this.lastGear = gear;
    this._updateListener(camera);
    this._updateTraffic(traffic);
  }

  _updateListener(camera) {
    const listener = this.context.listener;
    const time = this.context.currentTime;
    const position = camera.position;
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    if (listener.positionX) {
      setParam(listener.positionX, position.x, time); setParam(listener.positionY, position.y, time); setParam(listener.positionZ, position.z, time);
      setParam(listener.forwardX, forward.x, time); setParam(listener.forwardY, forward.y, time); setParam(listener.forwardZ, forward.z, time);
      setParam(listener.upX, up.x, time); setParam(listener.upY, up.y, time); setParam(listener.upZ, up.z, time);
    } else if (listener.setPosition) {
      listener.setPosition(position.x, position.y, position.z);
      listener.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
    }
  }

  _createTrafficChannel() {
    const context = this.context;
    const panner = context.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 4;
    panner.maxDistance = 65;
    panner.rolloffFactor = 1.25;
    const gain = context.createGain(); gain.gain.value = .0001;
    const osc = context.createOscillator(); osc.type = 'triangle'; osc.frequency.value = 68;
    const filter = context.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 480;
    osc.connect(filter).connect(gain).connect(panner).connect(this.master);
    osc.start();
    return { panner, gain, osc, filter };
  }

  _updateTraffic(traffic) {
    if (!traffic?.traffic) return;
    const time = this.context.currentTime;
    const cars = traffic.traffic.slice(0, 5);
    while (this.trafficChannels.length < cars.length) this.trafficChannels.push(this._createTrafficChannel());
    this.trafficChannels.forEach((channel, index) => {
      const car = cars[index];
      if (!car) { setParam(channel.gain.gain, .0001, time); return; }
      const position = car.vehicle.group.position;
      const speed = Math.abs(car.vehicle.speed);
      if (channel.panner.positionX) {
        setParam(channel.panner.positionX, position.x, time); setParam(channel.panner.positionY, position.y, time); setParam(channel.panner.positionZ, position.z, time);
      } else channel.panner.setPosition(position.x, position.y, position.z);
      setParam(channel.osc.frequency, 38 + speed * 5.2, time, .1);
      setParam(channel.filter.frequency, 270 + speed * 32, time, .1);
      setParam(channel.gain.gain, .006 + clamp(speed / 24, 0, 1) * .013, time, .12);
    });
  }

  crash(strength = 1) {
    if (!this.started || !this.context) return;
    const context = this.context;
    const time = context.currentTime;
    const osc = context.createOscillator();
    const gain = context.createGain();
    const filter = context.createBiquadFilter();
    osc.type = 'square'; osc.frequency.setValueAtTime(160 + strength * 130, time); osc.frequency.exponentialRampToValueAtTime(35, time + .18 + strength * .12);
    gain.gain.setValueAtTime(.0001, time); gain.gain.exponentialRampToValueAtTime(.1 * clamp(strength, .3, 1.3), time + .01); gain.gain.exponentialRampToValueAtTime(.0001, time + .28 + strength * .15);
    filter.type = 'lowpass'; filter.frequency.value = 900;
    osc.connect(filter).connect(gain).connect(this.master); osc.start(time); osc.stop(time + .5);
    const source = context.createBufferSource(); source.buffer = noiseBuffer(context, .25);
    const noiseGain = context.createGain(); noiseGain.gain.setValueAtTime(.06 * strength, time); noiseGain.gain.exponentialRampToValueAtTime(.0001, time + .19);
    source.connect(noiseGain).connect(this.master); source.start(time);
  }

  dispose() {
    if (!this.context) return;
    this.context.close();
    this.started = false;
  }
}

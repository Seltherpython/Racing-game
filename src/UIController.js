const COLOR_CHOICES = [
  ['Crimson', '#d92750'], ['Ice', '#c7e8ff'], ['Volt', '#d7bd32'], ['Cobalt', '#276fca'], ['Violet', '#7752cb'], ['Onyx', '#17212e'],
];

/** DOM shell for the game menu; all driving input remains handled by the scene. */
export class UIController {
  constructor(root, settings, callbacks) {
    this.root = root;
    this.callbacks = callbacks;
    this.settings = settings;
    this.state = 'menu';
    this.el = document.createElement('div');
    this.el.className = 'ui-layer';
    this.el.innerHTML = `
      <div class="top-mark"><span></span> AFTER RAIN <i>01:17</i></div>
      <section class="menu-panel home-panel" data-panel="home">
        <div class="eyebrow">METEOROLOGICAL NIGHT DRIVE</div>
        <h1>AFTER<br><em>RAIN</em></h1>
        <p class="lead">A wet city. A fast car. No route home.</p>
        <div class="menu-actions">
          <button class="primary" data-action="play"><b>PLAY</b><span>ENTER THE CITY</span></button>
          <button data-action="garage"><b>GARAGE</b><span>SELECT FINISH</span></button>
          <button data-action="settings"><b>SETTINGS</b><span>GRAPHICS &amp; AUDIO</span></button>
        </div>
        <div class="menu-foot">ARROW KEYS TO DRIVE &nbsp; · &nbsp; ESC TO PAUSE</div>
      </section>
      <section class="menu-panel sub-panel" data-panel="garage" hidden>
        <button class="back" data-action="home">← BACK</button>
        <div class="eyebrow">PRIVATE COLLECTION</div>
        <h2>GARAGE</h2>
        <p>Choose a finish. The city will remember it.</p>
        <div class="paint-swatches">${COLOR_CHOICES.map(([label, color], index) => `<button class="swatch ${index === 0 ? 'selected' : ''}" data-color="${color}" aria-label="${label}" title="${label}" style="--swatch:${color}"><i></i><span>${label}</span></button>`).join('')}</div>
        <button class="primary compact" data-action="play"><b>DRIVE</b><span>TAKE THIS CAR OUT</span></button>
      </section>
      <section class="menu-panel sub-panel" data-panel="settings" hidden>
        <button class="back" data-action="home">← BACK</button>
        <div class="eyebrow">SYSTEMS</div>
        <h2>SETTINGS</h2>
        <div class="setting-row"><label for="graphics-quality">GRAPHICS QUALITY</label><select id="graphics-quality"><option value="low">LOW — FAST</option><option value="medium">MEDIUM</option><option value="high">HIGH — CINEMATIC</option></select></div>
        <div class="setting-row"><label for="master-volume">MASTER VOLUME <output id="volume-output"></output></label><input id="master-volume" type="range" min="0" max="100" step="1" /></div>
        <label class="toggle-row"><span>CAMERA SHAKE</span><input id="camera-shake" type="checkbox" /><i></i></label>
        <div class="settings-note">G toggles the cinematic grade. Your settings save locally.</div>
      </section>
      <section class="menu-panel pause-panel" data-panel="pause" hidden>
        <div class="eyebrow">CITY DRIVE PAUSED</div>
        <h2>PAUSED</h2>
        <div class="menu-actions">
          <button class="primary" data-action="resume"><b>RESUME</b><span>BACK TO THE WHEEL</span></button>
          <button data-action="settings"><b>SETTINGS</b><span>GRAPHICS &amp; AUDIO</span></button>
          <button data-action="restart"><b>RESET CAR</b><span>RETURN TO START</span></button>
          <button data-action="quit"><b>QUIT TO MENU</b><span>LEAVE THE DRIVE</span></button>
        </div>
      </section>
      <div class="toast" role="status" aria-live="polite"></div>
    `;
    root.appendChild(this.el);
    this.panels = Object.fromEntries([...this.el.querySelectorAll('[data-panel]')].map((panel) => [panel.dataset.panel, panel]));
    this.toast = this.el.querySelector('.toast');
    this.quality = this.el.querySelector('#graphics-quality');
    this.volume = this.el.querySelector('#master-volume');
    this.volumeOutput = this.el.querySelector('#volume-output');
    this.shake = this.el.querySelector('#camera-shake');
    this._populateSettings();
    this._bind();
  }

  _populateSettings() {
    this.quality.value = this.settings.quality;
    this.volume.value = Math.round(this.settings.volume * 100);
    this.volumeOutput.textContent = `${this.volume.value}%`;
    this.shake.checked = this.settings.shake;
  }

  _bind() {
    this.el.addEventListener('click', (event) => {
      const action = event.target.closest('[data-action]')?.dataset.action;
      const color = event.target.closest('[data-color]')?.dataset.color;
      if (color) {
        this.el.querySelectorAll('.swatch').forEach((item) => item.classList.toggle('selected', item.dataset.color === color));
        this.callbacks.color(color);
        this.showToast('FINISH APPLIED');
      }
      if (!action) return;
      if (action === 'play') this.callbacks.play();
      if (action === 'resume') this.callbacks.resume();
      if (action === 'garage') this.showPanel('garage');
      if (action === 'settings') this.showPanel('settings');
      if (action === 'home') this.showPanel(this.state === 'paused' ? 'pause' : 'home');
      if (action === 'restart') this.callbacks.restart();
      if (action === 'quit') this.callbacks.quit();
    });
    this.quality.addEventListener('change', () => {
      this.settings.quality = this.quality.value;
      this.callbacks.quality(this.quality.value);
      this.showToast(`${this.quality.value.toUpperCase()} QUALITY`);
    });
    this.volume.addEventListener('input', () => {
      const value = Number(this.volume.value) / 100;
      this.volumeOutput.textContent = `${this.volume.value}%`;
      this.settings.volume = value;
      this.callbacks.volume(value);
    });
    this.shake.addEventListener('change', () => {
      this.settings.shake = this.shake.checked;
      this.callbacks.shake(this.shake.checked);
    });
  }

  showPanel(name) {
    Object.values(this.panels).forEach((panel) => { panel.hidden = true; });
    if (this.panels[name]) this.panels[name].hidden = false;
  }

  showMenu() {
    this.state = 'menu';
    this.el.classList.remove('hidden');
    this.showPanel('home');
  }

  showPause() {
    this.state = 'paused';
    this.el.classList.remove('hidden');
    this.showPanel('pause');
  }

  hide() {
    this.el.classList.add('hidden');
    Object.values(this.panels).forEach((panel) => { panel.hidden = true; });
  }

  showToast(message) {
    this.toast.textContent = message;
    this.toast.classList.remove('show');
    // Reflow so repeated messages still animate.
    void this.toast.offsetWidth;
    this.toast.classList.add('show');
  }
}

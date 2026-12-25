// Mud wrestling sound player. No dependencies. Works as a plain <script> or an ES import via window.createMudAudio.
//   const sfx = createMudAudio({ baseUrl: 'audio/' });
//   button.onclick = () => sfx.unlock();          // first tap; iPhones stay silent without it
//   sfx.play('hit_heavy', { power: 0.8, pan: -0.4 });
//   const beat = sfx.play('heartbeat'); beat.stop();
//   sfx.say('clive', 'win');  sfx.duck(180);
(function () {
  // Extra live-made body blow under impacts, scaled by power: [volume, start Hz, end Hz, seconds]
  const THUMP = {
    shove: [0.45, 210, 85, 0.16], grab: [0.3, 160, 80, 0.12], hit_light: [0.35, 230, 100, 0.1],
    hit_heavy: [0.75, 220, 70, 0.24], slam: [0.85, 200, 60, 0.32], clash: [0.6, 260, 90, 0.18],
    clash_double: [0.7, 260, 80, 0.25], ko: [1, 220, 50, 0.6], giant_step: [0.8, 180, 65, 0.4], giant_slam: [1, 210, 50, 0.7],
  };
  const LOOPS = { ambience: 0.5, heartbeat: 0.6, giant_near: 0.8 }; // loudness of each loop at full level
  const GAP = 35; // ms: the same sound asked for twice within this counts once

  window.createMudAudio = function ({ baseUrl = '', volume = 1 } = {}) {
    let ctx, master, sfxBus, voiceBus, bed, curve;
    let index = null;
    const buffers = {}, last = {}, lastAt = {}, loops = {};
    let talking = null;
    const url = (f) => baseUrl.replace(/\/?$/, baseUrl ? '/' : '') + f + (window.BUILD ? '?v=' + window.BUILD : '');

    function build() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
      ctx = new AC({ latencyHint: 'interactive' });
      master = ctx.createGain(); master.gain.value = volume;
      const glue = ctx.createDynamicsCompressor(); // lets hits stack without crackling
      glue.threshold.value = -10; glue.ratio.value = 5; glue.attack.value = 0.002; glue.release.value = 0.12;
      master.connect(glue); glue.connect(ctx.destination);
      sfxBus = ctx.createGain(); voiceBus = ctx.createGain(); bed = ctx.createGain();
      for (const b of [sfxBus, voiceBus, bed]) b.connect(master);
      curve = new Float32Array(257).map((_, i) => Math.tanh(3 * (i / 128 - 1)));
      const wake = () => { if (!document.hidden && ctx.state !== 'running') ctx.resume().catch(() => {}); };
      document.addEventListener('visibilitychange', wake);
      window.addEventListener('pageshow', wake);
      window.addEventListener('pointerdown', wake, true); // iPhones may pause sound after a call or Siri
      return true;
    }

    // MP3s can decode with a sliver of silence in front; skip it so hits land on the frame.
    function onset(buf) {
      const d = buf.getChannelData(0), n = Math.min(d.length, ctx.sampleRate * 0.12);
      for (let i = 0; i < n; i++) if (Math.abs(d[i]) > 0.012) return Math.max(0, i / ctx.sampleRate - 0.001);
      return 0;
    }

    async function load(info) {
      try {
        const res = await fetch(url(info.file));
        if (!res.ok) throw new Error(res.status);
        const data = await res.arrayBuffer();
        const buf = await new Promise((ok, no) => ctx.decodeAudioData(data, ok, no));
        buffers[info.file] = { buf, start: info.loop ? 0 : onset(buf), loop: info.loop, text: info.text };
      } catch (e) { console.warn('mud audio: could not load', info.file, e); }
    }

    let loading = null;
    function unlock() {
      if (!ctx && !build()) return Promise.resolve(false);
      const resumed = ctx.resume(); // must be called inside the tap itself
      const tick = ctx.createBufferSource(); tick.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      tick.connect(ctx.destination); tick.start();
      loading = loading || (async () => {
        index = await (await fetch(url('sounds.json'))).json();
        const all = Object.values(index.sfx).flat();
        for (const who of Object.values(index.voice || {})) all.push(...Object.values(who).flat());
        await Promise.all(all.map(load));
      })().catch((e) => { console.warn('mud audio: no sounds.json', e); loading = null; });
      return Promise.all([loading, resumed]).then(() => true, () => false);
    }

    const ready = () => ctx && index && ctx.state === 'running';

    // Shuffle without playing the same take twice in a row.
    function pick(key, list) {
      const ok = (list || []).filter((x) => buffers[x.file]);
      const fresh = ok.filter((x) => x.file !== last[key]);
      const got = (fresh.length ? fresh : ok)[Math.floor(Math.random() * (fresh.length || ok.length))];
      if (got) last[key] = got.file;
      return got && buffers[got.file];
    }

    function voiceOf(sound, bus, { gain, rate, pan, when }) {
      const src = ctx.createBufferSource(); src.buffer = sound.buf; src.playbackRate.value = rate;
      const g = ctx.createGain(); g.gain.value = gain; src.connect(g);
      let out = g, panner = null;
      if (pan && ctx.createStereoPanner) { out = panner = ctx.createStereoPanner(); out.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(out); }
      out.connect(bus);
      if (sound.loop) { src.loop = true; [src.loopStart, src.loopEnd] = sound.loop; src.start(when, sound.loop[0]); }
      else src.start(when, sound.start);
      return { src, g, panner };
    }

    function thump(name, power, when) {
      const [vol, f0, f1, len] = THUMP[name];
      const o = ctx.createOscillator(), sh = ctx.createWaveShaper(), g = ctx.createGain();
      sh.curve = curve;
      o.frequency.setValueAtTime(f0 * (0.9 + 0.2 * Math.random()), when);
      o.frequency.exponentialRampToValueAtTime(f1, when + len * 0.5);
      g.gain.setValueAtTime(vol * power * 0.5, when);
      g.gain.exponentialRampToValueAtTime(0.001, when + len);
      o.connect(sh); sh.connect(g); g.connect(sfxBus);
      o.start(when); o.stop(when + len);
    }

    const silent = { stop() {}, set() {} };

    function play(name, { power, pan = 0, delay = 0 } = {}) {
      if (!ready()) return silent;
      const now = performance.now();
      if (!LOOPS[name] && delay === 0) {
        if (now - (lastAt[name] || -1e9) < GAP) return silent;
        lastAt[name] = now;
      }
      if (loops[name]) { if (power !== undefined) loops[name].set(power, pan); return loops[name]; }
      const sound = pick(name, index.sfx[name]);
      if (!sound) return silent;
      const p = Math.max(0, Math.min(1, power === undefined ? 0.7 : power)), when = ctx.currentTime + delay;
      if (sound.loop) {
        const v = voiceOf(sound, bed, { gain: 0, rate: 1, pan: pan || 1e-6, when });
        const loop = (loops[name] = {
          // set(0..1, pan): change a loop while it plays, e.g. every frame as a giant gets closer
          set(level, side) {
            if (loops[name] !== loop) return;
            const t = ctx.currentTime;
            v.g.gain.setTargetAtTime(Math.max(0, Math.min(1, level)) * (LOOPS[name] || 0.5), t, 0.15);
            if (side !== undefined && v.panner) v.panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, side)), t, 0.1);
          },
          stop() {
            if (loops[name] !== loop) return;
            delete loops[name];
            v.g.gain.cancelScheduledValues(ctx.currentTime);
            v.g.gain.setTargetAtTime(0, ctx.currentTime, 0.1); v.src.stop(ctx.currentTime + 0.6);
          },
        });
        loop.set(power === undefined ? 1 : power);
        return loop;
      }
      // Harder means louder and a touch deeper; plus a little random pitch so repeats never sound stamped.
      const rate = (1.08 - 0.14 * p) * (0.95 + Math.random() * 0.1);
      const v = voiceOf(sound, sfxBus, { gain: 0.35 + 0.65 * p, rate, pan, when });
      if (THUMP[name]) thump(name, p, when);
      return { stop() { v.g.gain.setTargetAtTime(0, ctx.currentTime, 0.02); } };
    }

    // One character talks at a time; a new line cuts the old one off. Returns false if there is no line.
    function say(who, moment, { pan = 0 } = {}) {
      if (!ready()) return false;
      const lines = index.voice && index.voice[who] && index.voice[who][moment];
      return speak(pick(who + moment, lines), pan);
    }

    function sayFile(file, { pan = 0 } = {}) { return ready() ? speak(buffers[file], pan) : false; }

    function speak(sound, pan) {
      if (!sound) return false;
      if (talking) talking.g.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
      const v = voiceOf(sound, voiceBus, { gain: 1, rate: 1, pan, when: ctx.currentTime });
      talking = v; duck(sound.buf.duration * 1000, 0.45);
      v.src.onended = () => { if (talking === v) talking = null; };
      return { text: sound.text };
    }

    // Drop the ambience and heartbeat for a moment, e.g. during hit-stop.
    function duck(ms = 150, to = 0.05) {
      if (!ctx) return;
      const t = ctx.currentTime, g = bed.gain;
      g.cancelScheduledValues(t); g.setTargetAtTime(to, t, 0.008); g.setTargetAtTime(1, t + ms / 1000, 0.12);
    }

    return {
      unlock, play, say, sayFile, duck,
      stopAll() { Object.values(loops).forEach((l) => l.stop()); },
      setVolume(v) { volume = v; if (master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.02); },
      get ready() { return !!ready(); },
      get names() { return index ? Object.keys(index.sfx) : []; },
      get context() { return ctx; },
    };
  };
})();

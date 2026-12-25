/* MudNet: connects two phones for mud wrestling. No accounts, no server of our own, no build step.
 *
 * How it works: both phones connect out to free public MQTT relays and swap small messages on a
 * channel derived from the room code. Everything is encrypted with a key made from that code, which
 * travels in the link after the "#", so the relays can't read it. All relays are used at once, so the
 * game keeps going if one is down. Moves are sealed (hash first, move second) so neither phone learns
 * the other's move early.
 *
 *   const code = MudNet.codeFromUrl();
 *   const net = code ? await MudNet.join(code, me) : await MudNet.host(me);   // me = {name, character, ...}
 *   net.on('reveal', ({round, me, them}) => ...);
 * See README.md beside this file for every event.
 */
(function (root) {
  'use strict';

  const RELAYS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://test.mosquitto.org:8081/mqtt',
  ];
  const BEAT = 2500;      // say "still here" this often
  const RETRY = 900;      // resend unanswered messages this often
  const MOVE_GAP = 120;   // walking updates go out at most this often (about 8 a second)
  const QUIET = 9000;     // silence before we show "reconnecting"
  const LOST = 60000;     // silence before we show "lost" (it still keeps trying)
  const GIVE_UP_SEAT = 20000; // silence before a different phone may take the seat
  const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

  const enc = new TextEncoder(), dec = new TextDecoder();
  const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const sha = (text) => crypto.subtle.digest('SHA-256', enc.encode(text));
  const randomText = (n) => {
    let out = '';
    while (out.length < n) {
      for (const b of crypto.getRandomValues(new Uint8Array(n * 2))) {
        if (b < 248 && out.length < n) out += ALPHABET[b % 31];
      }
    }
    return out;
  };
  const cleanCode = (c) => String(c || '').toLowerCase().replace(/[^a-z0-9]/g, '');

  // ---------------------------------------------------------------- a tiny MQTT 3.1.1 client
  const str = (s) => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
  function packet(type, body) {
    const head = [type];
    let n = body.length;
    do { let b = n % 128; n = n >> 7; if (n) b |= 128; head.push(b); } while (n);
    const out = new Uint8Array(head.length + body.length);
    out.set(head); out.set(body, head.length);
    return out;
  }

  class Relay {
    constructor(url, topic, onData, onUp) {
      Object.assign(this, { url, topic, onData, onUp, up: false, tries: 0, closed: false });
      this.open();
    }
    open() {
      clearTimeout(this.again);
      if (this.closed) return;
      let ws;
      try { ws = new WebSocket(this.url, 'mqtt'); } catch (e) { return this.retry(); }
      this.ws = ws;
      this.up = false;
      this.heard = Date.now();
      let buf = new Uint8Array(0);
      ws.binaryType = 'arraybuffer';
      const giveUp = setTimeout(() => { if (ws === this.ws && !this.up) this.drop(); }, 8000);
      ws.onopen = () => ws.send(packet(0x10, [...str('MQTT'), 4, 2, 0, 40, ...str('mud' + randomText(16))]));
      ws.onmessage = (e) => {
        if (ws !== this.ws) return;
        this.heard = Date.now();
        const add = new Uint8Array(e.data), joined = new Uint8Array(buf.length + add.length);
        joined.set(buf); joined.set(add, buf.length); buf = joined;
        for (;;) {
          let len = 0, mul = 1, i = 1, b;
          do {
            if (i >= buf.length) return;
            b = buf[i++]; len += (b & 127) * mul; mul *= 128;
          } while (b & 128 && i < 5);
          if (buf.length < i + len) return;
          this.read(buf[0] >> 4, buf[0], buf.slice(i, i + len), ws);
          buf = buf.slice(i + len);
        }
      };
      ws.onclose = ws.onerror = () => { clearTimeout(giveUp); if (ws === this.ws) this.drop(); };
    }
    read(type, first, body, ws) {
      if (type === 2) {                                   // connected (or refused)
        if (body[1] !== 0) return this.drop();
        ws.send(packet(0x82, [0, 1, ...str(this.topic), 0]));
      } else if (type === 9) {                            // listening on our channel
        if (body[2] === 128) return this.drop();
        this.up = true; this.tries = 0;
        this.onUp();
      } else if (type === 3) {                            // a message
        const n = (body[0] << 8) | body[1];
        this.onData(body.slice(2 + n + ((first >> 1) & 3 ? 2 : 0)));
      }
    }
    tick(now) {
      if (!this.up) return;
      if (now - this.heard > 35000) return this.drop();
      if (now - this.heard > 15000 && now - (this.pinged || 0) > 10000) { this.pinged = now; this.raw(packet(0xc0, [])); }
    }
    raw(bytes) { try { if (this.ws.readyState === 1) this.ws.send(bytes); } catch (e) { /* it will reconnect */ } }
    publish(data) { if (this.up) this.raw(packet(0x30, [...str(this.topic), ...data])); }
    drop() {
      const ws = this.ws;
      this.ws = null; this.up = false;
      if (ws) { ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null; try { ws.close(); } catch (e) { /* gone */ } }
      this.retry();
    }
    retry() {
      if (this.closed) return;
      clearTimeout(this.again);
      this.again = setTimeout(() => this.open(), Math.min(8000, 400 * 2 ** this.tries++) * (0.7 + Math.random() * 0.6));
    }
    wake() { this.tries = 0; if (!this.up || Date.now() - this.heard > 4000) this.reopen(); }
    reopen() { const was = this.closed; this.closed = true; this.drop(); this.closed = was; this.open(); }
    close() { this.closed = true; clearTimeout(this.again); if (this.ws) { this.raw(packet(0xe0, [])); this.drop(); } }
  }

  // ---------------------------------------------------------------- events, shared by real and practice games
  class Emitter {
    constructor() { this.handlers = {}; this.held = {}; this.history = []; this.status = 'waiting'; }
    /** Listen. Anything that arrived before you started listening is delivered right away. */
    on(event, fn) {
      (this.handlers[event] = this.handlers[event] || []).push(fn);
      const held = this.held[event];
      delete this.held[event];
      if (event === 'status') setTimeout(() => fn(this.status), 0);
      else if (held) held.forEach((d) => setTimeout(() => fn(d), 0));
      return () => { this.handlers[event] = this.handlers[event].filter((f) => f !== fn); };
    }
    emit(event, data) {
      const list = this.handlers[event];
      if (!list || !list.length) { 
        if (event === 'opponentMove') this.held[event] = [data];      // only the latest one matters
        else if (event !== 'status') (this.held[event] = this.held[event] || []).push(data);
        return;
      }
      for (const fn of list) { try { fn(data); } catch (e) { setTimeout(() => { throw e; }, 0); } }
    }
    setStatus(s) { if (s !== this.status) { this.status = s; this.emit('status', s); } }
  }

  // ---------------------------------------------------------------- a real two-phone game
  class Net extends Emitter {
    constructor(code, profile, opts) {
      super();
      this.code = code;
      this.profile = profile || {};
      this.relayUrls = opts.relays || MudNet.relays;
      this.storeKey = 'mudnet:' + code + (opts.player ? ':' + opts.player : '');
      this.inst = Date.now() + Math.random();
      this.opponent = null;
      this.seed = 0;
      this.heardAt = 0;
      this.work = Promise.resolve();
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem(this.storeKey)); } catch (e) { /* private mode */ }
      // Creators sort before joiners, so the creator is always "host".
      this.s = saved && saved.id ? saved : { id: (opts.creator ? '0' : '1') + randomText(12), peer: null, ...this.fresh() };
      this.history = this.s.history;
      this.resumed = !!(saved && saved.live);
      if (this.s.peer) this.pair();
    }
    fresh() { return { sid: Date.now(), live: false, out: [], sent: 0, got: 0, round: 1, mine: null, theirs: null, history: [] }; }

    async start() {
      const keyBytes = await sha('mudnet key ' + this.code);
      this.key = await crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
      const topic = 'mudwrestle/' + hex(await sha('mudnet room ' + this.code)).slice(0, 32);
      this.relays = this.relayUrls.map((u) => new Relay(u, topic, (d) => this.queue(() => this.receive(d)), () => this.say()));
      this.timer = setInterval(() => this.tick(), 300);
      this.onShow = () => {
        if (document.visibilityState === 'hidden') { this.say(true); return; }
        this.relays.forEach((r) => r.wake());
        this.say();
      };
      this.onNet = () => this.relays.forEach((r) => r.wake());
      this.onHide = () => this.say(true);
      document.addEventListener('visibilitychange', this.onShow);
      addEventListener('online', this.onNet);
      addEventListener('pageshow', this.onShow);
      addEventListener('pagehide', this.onHide);
      this.save();
      return this;
    }

    get shareUrl() { return location.href.split('#')[0].split('?')[0] + '#room=' + this.code; }
    get side() { return !this.s.peer || this.s.id < this.s.peer.id ? 'host' : 'guest'; }
    get round() { return this.s.round; }
    get myPick() { return this.s.mine && this.s.mine.move; }

    /** Call from a tap. Opens the phone's share sheet, or copies the link. Resolves 'shared', 'copied', 'cancelled' or 'failed'. */
    async share(text) {
      const url = this.shareUrl;
      if (navigator.share) {
        try { await navigator.share({ title: 'Mud wrestling', text: text || 'Come mud wrestle me!', url }); return 'shared'; }
        catch (e) { if (e.name === 'AbortError') return 'cancelled'; }
      }
      try { await navigator.clipboard.writeText(url); return 'copied'; } catch (e) { return 'failed'; }
    }

    /** Lock in a move for this round. Can't be changed. Returns false if already picked, or nobody is here yet. */
    pick(move) {
      if (!this.s.live || this.s.mine || this.picking) return false;
      this.picking = true;
      const sid = this.s.sid, nonce = randomText(24), json = JSON.stringify(move);
      this.queue(async () => {
        const seal = hex(await sha(nonce + json));
        this.picking = false;
        if (this.s.sid !== sid) return;                   // the opponent changed meanwhile
        this.s.mine = { move, nonce, opened: false };
        this.post('seal', { round: this.s.round, seal });
        this.openSeal();
      });
      return true;
    }
    /** The winner's cosmetic changes. Both phones get 'makeover'. */
    pickMakeover(changes) {
      if (!this.s.live) return false;
      const { self = null, other = null } = changes || {};
      this.post('makeover', { self, other });
      this.record('makeover', { by: 'me', self, other });
      return true;
    }
    /** Reliable and in order: taunts, rematch, anything small. Your own phone does not get it back. */
    send(type, data = null) {
      if (!this.s.live) return false;
      this.post('msg', { type, data });
      this.s.history.push({ event: 'sent', data: { type, data } });
      this.save();
      return true;
    }
    /** Where your character is now: a small JSON object. Call it as often as you like. Only the latest
     *  value matters, so updates may be skipped, and nothing is stored. They get 'opponentMove'. */
    move(state) {
      const json = JSON.stringify(state);
      if (json === this.moveJson) return;
      this.moveJson = json;
      this.moveState = JSON.parse(json);
      this.moveN = Math.max(Date.now(), (this.moveN || 0) + 1);       // keeps rising across reloads
      if (!this.moveTimer) this.moveTimer = setTimeout(() => this.sayMove(), Math.max(0, (this.movedAt || 0) + MOVE_GAP - Date.now()));
    }
    /** Change what the other phone knows about you (name, character, looks). They get 'opponent' again. */
    setProfile(profile) { this.profile = { ...this.profile, ...profile }; this.say(); }

    close() {
      clearInterval(this.timer);
      clearTimeout(this.moveTimer);
      this.say(true);
      document.removeEventListener('visibilitychange', this.onShow);
      removeEventListener('online', this.onNet);
      removeEventListener('pageshow', this.onShow);
      removeEventListener('pagehide', this.onHide);
      this.closed = true;
      setTimeout(() => this.relays.forEach((r) => r.close()), 150);
    }

    // ---- internals
    queue(fn) { this.work = this.work.then(fn).catch((e) => console.error('MudNet', e)); return this.work; }
    save() { try { localStorage.setItem(this.storeKey, JSON.stringify(this.s)); } catch (e) { /* still playable */ } }
    record(event, data) { this.s.history.push({ event, data }); this.save(); this.emit(event, data); }
    post(kind, data) { this.s.out.push([++this.s.sent, kind, data]); this.save(); this.say(); }

    say(away) {
      if (this.closed || this.replaced || !this.key) return;
      const s = this.s;
      this.saidAt = Date.now();
      const body = JSON.stringify({
        id: s.id, inst: this.inst, sid: s.sid, pid: s.peer && s.peer.id, psid: s.peer && s.peer.sid,
        got: s.got, out: s.out, me: this.profile, away: !!away, relays: this.relayUrls.length,
        mv: this.moveState, mn: this.moveN,               // so a new or returning phone knows where we stand
      });
      this.seal(body);
    }
    sayMove() {
      this.moveTimer = null;
      this.movedAt = Date.now();
      const s = this.s;
      if (this.closed || this.replaced || !this.key || !s.live) return; // the next hello carries it instead
      this.seal(JSON.stringify({ id: s.id, inst: this.inst, sid: s.sid, psid: s.peer.sid, mv: this.moveState, mn: this.moveN, quick: 1 }));
    }
    seal(body) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, enc.encode(body)).then((c) => {
        const bytes = new Uint8Array(12 + c.byteLength);
        bytes.set(iv); bytes.set(new Uint8Array(c), 12);
        this.relays.forEach((r) => r.publish(bytes));
      });
    }

    tick() {
      const now = Date.now();
      this.relays.forEach((r) => r.tick(now));
      if (this.replaced) return;
      const waitingOnAck = this.s.live && this.s.out.length > 0;
      if (now - (this.saidAt || 0) > (waitingOnAck ? RETRY : BEAT) * (0.9 + Math.random() * 0.2)) this.say();
      if (this.s.peer && this.s.live) {
        const quiet = now - Math.max(this.heardAt, this.startedAt || (this.startedAt = now));
        if (quiet > LOST) this.setStatus('lost');
        else if (quiet > QUIET || (this.resumed && !this.heardAt)) this.setStatus('reconnecting');
      }
    }

    reset(peer) {
      Object.assign(this.s, this.fresh(), { peer });
      // Never reuse a session number, even if two resets land in the same millisecond.
      this.lastSid = this.s.sid = Math.max(this.s.sid, (this.lastSid || 0) + 1);
      this.history = this.s.history;
      this.picking = false;
      this.heardAt = 0;
      this.moveSeen = 0;
      this.save();
    }

    pair() {
      const s = this.s, ids = [s.id + s.sid, s.peer.id + s.peer.sid].sort().join('|') + this.code;
      let h = 2166136261;
      for (let i = 0; i < ids.length; i++) h = Math.imul(h ^ ids.charCodeAt(i), 16777619);
      this.seed = h >>> 0;
    }

    async receive(bytes) {
      let p;
      try {
        const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, this.key, bytes.slice(12));
        p = JSON.parse(dec.decode(plain));
      } catch (e) { return; }                             // not from our room
      const s = this.s, now = Date.now();
      if (p.id === s.id) {                                // our own echo, or this same phone in a newer tab
        if (p.inst > this.inst && !this.replaced) { this.replaced = true; this.setStatus('replaced'); }
        return;
      }
      if (this.replaced) return;
      if (p.quick) {                                      // a walking update from the opponent we know
        if (s.live && s.peer && p.id === s.peer.id && p.sid === s.peer.sid && p.psid === s.sid) { this.heardAt = now; this.moved(p); }
        return;
      }
      const seated = s.peer && s.peer.id === p.id;
      if (!seated) {
        const theyAreFree = !p.pid || p.pid === s.id;
        const seatFree = !s.peer || now - Math.max(this.heardAt, this.startedAt || 0) > GIVE_UP_SEAT;
        if (!theyAreFree) { if (!s.peer) this.setStatus('full'); return; }
        if (!seatFree) return;
        this.reset({ id: p.id, sid: p.sid });
      } else if (p.pid && p.pid !== s.id) {               // our opponent is now playing someone else
        if (p.sid < s.peer.sid) return;
        this.reset(null); this.opponent = null; this.setStatus('full');
        return;
      } else if (p.sid !== s.peer.sid) {
        if (p.sid < s.peer.sid) return;                   // an old message arriving late
        if (s.live) this.reset({ id: p.id, sid: p.sid }); // they started over, so we do too
        else s.peer.sid = p.sid;
      }
      if (p.psid !== s.sid) { this.say(); return; }       // they haven't heard our latest hello yet

      this.heardAt = now;
      const first = !s.live;
      if (first) { s.live = true; this.pair(); this.save(); this.say(); }
      const looks = JSON.stringify(p.me);
      if (first || !this.opponent || looks !== this.looks) {
        const event = { ...p.me, isNew: first };
        this.looks = looks; this.opponent = p.me;
        this.emit('opponent', event);
      }
      this.setStatus(p.away ? 'reconnecting' : 'connected');

      this.moved(p);

      const before = s.out.length;
      s.out = s.out.filter(([n]) => n > p.got);
      if (s.out.length !== before) this.save();
      let news = false;
      for (const [n, kind, data] of p.out) {
        if (n <= s.got) { news = true; continue; }        // they missed our "got it", so repeat it
        if (n !== s.got + 1) break;
        s.got = n; news = true;
        await this.handle(kind, data);
        this.save();
      }
      if (news) this.say();
    }

    moved(p) {
      if (!p.mn || p.mn <= (this.moveSeen || 0)) return;  // old, or the same one from a second relay
      this.moveSeen = p.mn;
      this.emit('opponentMove', p.mv);
    }

    async handle(kind, data) {
      const s = this.s;
      if (kind === 'seal') {
        s.theirs = { ...data };
        this.emit('theyPicked', { round: data.round });
        this.openSeal();
      } else if (kind === 'open') {
        const ok = s.theirs && hex(await sha(data.nonce + JSON.stringify(data.move))) === s.theirs.seal;
        if (!ok || !s.mine) return;
        const result = { round: s.round, me: s.mine.move, them: data.move };
        s.round++; s.mine = null; s.theirs = null;
        this.record('reveal', result);
      } else if (kind === 'makeover') {
        // Flip to this phone's point of view: "self" is always whoever made the choice.
        this.record('makeover', { by: 'them', self: data.self, other: data.other });
      } else if (kind === 'msg') {
        this.record('message', data);
      }
    }
    openSeal() {
      const { mine, theirs, round } = this.s;
      if (!mine || !theirs || mine.opened || theirs.round !== round) return;
      mine.opened = true;
      this.post('open', { round, move: mine.move, nonce: mine.nonce });
    }
  }

  // ---------------------------------------------------------------- practice against a bot, same shape
  const BEATEN_BY = { shove: 'dodge', grab: 'shove', dodge: 'grab' };
  class Practice extends Emitter {
    constructor(profile, opts) {
      super();
      Object.assign(this, { profile, code: null, side: 'host', shareUrl: null, local: true, round: 1, resumed: false });
      this.moves = opts.moves || ['shove', 'grab', 'dodge'];
      this.seed = (Math.random() * 2 ** 32) >>> 0;
      this.opponent = opts.opponent || { name: 'Mud Bot', character: 'thinker' };
      this.mine = this.theirs = null;
      setTimeout(() => { this.setStatus('connected'); this.emit('opponent', { ...this.opponent, isNew: true }); this.think(); }, 300);
    }
    get myPick() { return this.mine && this.mine.move; }
    think() {
      setTimeout(() => {
        if (this.closed) return;
        // Beatable on purpose: it often repeats its last move, and sometimes counters yours.
        const r = Math.random();
        const move = r < 0.35 && this.last ? this.last.them
          : r < 0.5 && this.last && BEATEN_BY[this.last.me] ? BEATEN_BY[this.last.me]
          : this.moves[Math.floor(Math.random() * this.moves.length)];
        this.theirs = { move };
        this.emit('theyPicked', { round: this.round });
        this.settle();
      }, 600 + Math.random() * 1400);
    }
    pick(move) {
      if (this.status !== 'connected' || this.mine) return false;
      this.mine = { move };
      setTimeout(() => this.settle(), 0);
      return true;
    }
    settle() {
      if (!this.mine || !this.theirs || this.closed) return;
      this.last = { round: this.round++, me: this.mine.move, them: this.theirs.move };
      this.mine = this.theirs = null;
      this.record('reveal', this.last);
      this.think();
    }
    record(event, data) { this.history.push({ event, data }); this.emit(event, data); }
    pickMakeover({ self = null, other = null } = {}) { this.record('makeover', { by: 'me', self, other }); return true; }
    /** Call when the bot wins: it "chooses" from [{self, other}, ...] after a pause. */
    botMakeover(choices) {
      const { self = null, other = null } = choices[Math.floor(Math.random() * choices.length)] || {};
      setTimeout(() => this.record('makeover', { by: 'them', self, other }), 1200 + Math.random() * 1300);
    }
    send(type) {
      if (type === 'rematch') setTimeout(() => this.record('message', { type: 'rematch', data: null }), 700);
      return true;
    }
    move() { /* the game moves the bot itself */ }
    setProfile(p) { this.profile = { ...this.profile, ...p }; }
    async share() { return 'failed'; }
    close() { this.closed = true; }
  }

  const MudNet = {
    relays: RELAYS,
    /** Make a new room. Puts the code in this page's address, so a reload comes back to it. */
    async host(profile, opts = {}) {
      const net = new Net(randomText(12), profile, { ...opts, creator: true });
      try { history.replaceState(null, '', '#room=' + net.code); } catch (e) { /* fine */ }
      return net.start();
    },
    /** Join from a link, or come back to a game after a reload. */
    async join(code, profile, opts = {}) { return new Net(cleanCode(code), profile, opts).start(); },
    /** The room code in this page's address, or null. */
    codeFromUrl(url) {
      const m = /[#?&]room=([a-z0-9]+)/i.exec(url || location.href);
      return m && cleanCode(m[1]).length >= 8 ? cleanCode(m[1]) : null;
    },
    /** Practice against a bot. */
    local(profile, opts = {}) { return Promise.resolve(new Practice(profile || {}, opts)); },
  };
  root.MudNet = MudNet;
})(typeof window !== 'undefined' ? window : globalThis);

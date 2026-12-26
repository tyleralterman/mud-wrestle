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
    constructor(url, topics, onData, onUp) {
      Object.assign(this, { url, topics, onData, onUp, up: false, tries: 0, closed: false });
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
        ws.send(packet(0x82, [0, 1, ...str('mudwrestle/hello'), 0, ...[...this.topics.keys()].flatMap((t) => [...str(t), 0])]));
      } else if (type === 9) {                            // listening on our channel
        if (this.up) return;                              // just an extra channel added later
        if (body[2] === 128) return this.drop();
        this.up = true; this.tries = 0;
        this.onUp();
      } else if (type === 3) {                            // a message
        const n = (body[0] << 8) | body[1];
        this.onData(dec.decode(body.slice(2, 2 + n)), body.slice(2 + n + ((first >> 1) & 3 ? 2 : 0)));
      }
    }
    tick(now) {
      if (!this.up) return;
      if (now - this.heard > 35000) return this.drop();
      if (now - this.heard > 15000 && now - (this.pinged || 0) > 10000) { this.pinged = now; this.raw(packet(0xc0, [])); }
    }
    raw(bytes) { try { if (this.ws.readyState === 1) this.ws.send(bytes); } catch (e) { /* it will reconnect */ } }
    publish(topic, data) { if (this.up) this.raw(packet(0x30, [...str(topic), ...data])); }
    listen(topic) { if (this.up) this.raw(packet(0x82, [0, 2, ...str(topic), 0])); }
    unlisten(topic) { if (this.up) this.raw(packet(0xa2, [0, 3, ...str(topic)])); }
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

  /** One set of relay connections, shared by everything on this phone that needs them. */
  class Hub {
    constructor(urls) {
      this.topics = new Map();
      this.relays = urls.map((u) => new Relay(u, this.topics, (t, d) => { const c = this.topics.get(t); if (c) c.onData(d); },
        () => this.topics.forEach((c) => c.onUp())));
      this.timer = setInterval(() => { const now = Date.now(); this.relays.forEach((r) => r.tick(now)); }, 1000);
      this.wake = () => { if (document.visibilityState !== 'hidden') this.relays.forEach((r) => r.wake()); };
      document.addEventListener('visibilitychange', this.wake);
      addEventListener('online', this.wake);
      addEventListener('pageshow', this.wake);
    }
    get up() { return this.relays.some((r) => r.up); }
    open(topic, onData, onUp) { this.topics.set(topic, { onData, onUp }); this.relays.forEach((r) => r.listen(topic)); if (this.up) onUp(); }
    shut(topic) { if (this.topics.delete(topic)) this.relays.forEach((r) => r.unlisten(topic)); }
    publish(topic, data) { this.relays.forEach((r) => r.publish(topic, data)); }
    close() {
      clearInterval(this.timer);
      document.removeEventListener('visibilitychange', this.wake);
      removeEventListener('online', this.wake);
      removeEventListener('pageshow', this.wake);
      this.relays.forEach((r) => r.close());
    }
  }

  // ---------------------------------------------------------------- never trust what a stranger's phone sends
  const ID = /^[a-z0-9][a-z0-9_-]{0,31}$/i;
  /** Keep only plain ids, sane numbers, true, false and null. No sentences, no markup, no odd keys. */
  function tame(v, depth = 0) {
    if (typeof v === 'number') return Number.isFinite(v) ? Math.max(-1e6, Math.min(1e6, v)) : null;
    if (typeof v === 'boolean') return v;
    if (typeof v === 'string') return ID.test(v) && !(v in {}) ? v : null;
    if (!v || typeof v !== 'object' || depth > 3) return null;
    if (Array.isArray(v)) return v.slice(0, 24).map((x) => tame(x, depth + 1));
    const out = {};
    for (const k of Object.keys(v).slice(0, 16)) if (ID.test(k) && !(k in {})) out[k] = tame(v[k], depth + 1);
    return out;
  }
  const among = (list, v) => (list && !list.includes(v) ? null : v);
  /** What a stranger may say about themselves: a listed character, listed parts, and a number for a name. */
  function tameProfile(p, known) {
    const parts = p && Array.isArray(p.parts) ? p.parts.slice(0, 24).map((x) => among(known.parts, tame(x))) : [];
    return {
      character: among(known.character, tame(p && p.character)),
      name: p && Number.isInteger(p.name) && p.name >= 0 && p.name < 1e5 ? p.name : 0,
      parts: parts.filter((x) => typeof x === 'string').slice(0, 6),
    };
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
        if (event === 'opponentMove' || event === 'players') this.held[event] = [data];      // only the latest one matters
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
      this.hub = opts.hub || null;
      this.known = opts.stranger ? opts.known || {} : null; // set only when playing someone we don't know
      this.storeKey = 'mudnet:' + code + (opts.player ? ':' + opts.player : '');
      this.inst = Date.now() + Math.random();
      this.opponent = null;
      this.seed = 0;
      this.heardAt = 0;
      this.work = Promise.resolve();
      let saved = null;
      try { if (!this.known) saved = JSON.parse(localStorage.getItem(this.storeKey)); } catch (e) { /* private mode */ }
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
      if (this.closed) return this;
      this.topic = 'mudwrestle/' + hex(await sha('mudnet room ' + this.code)).slice(0, 32);
      this.ownHub = !this.hub;
      if (this.ownHub) this.hub = new Hub(MudNet.relays);
      this.relays = this.hub.relays;
      this.bornAt = Date.now();
      this.hub.open(this.topic, (d) => { if (d.length < 60000) this.queue(() => this.receive(d)); }, () => this.say());
      this.timer = setInterval(() => this.tick(), 300);
      this.onShow = () => {
        this.say(document.visibilityState === 'hidden');
      };
      this.onHide = () => this.say(true);
      document.addEventListener('visibilitychange', this.onShow);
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
      if (this.closed) return;
      this.say(true, true);
      document.removeEventListener('visibilitychange', this.onShow);
      removeEventListener('pageshow', this.onShow);
      removeEventListener('pagehide', this.onHide);
      this.closed = true;
      setTimeout(() => { if (!this.hub) return; if (this.ownHub) this.hub.close(); else this.hub.shut(this.topic); }, 150);
      if (this.onClose) this.onClose();
    }

    // ---- internals
    queue(fn) { this.work = this.work.then(fn).catch((e) => console.error('MudNet', e)); return this.work; }
    save() { if (this.known) return; try { localStorage.setItem(this.storeKey, JSON.stringify(this.s)); } catch (e) { /* still playable */ } }
    record(event, data) { this.s.history.push({ event, data }); this.save(); this.emit(event, data); }
    post(kind, data) { this.s.out.push([++this.s.sent, kind, data]); this.save(); this.say(); }

    say(away, bye) {
      if (this.closed || this.replaced || !this.key) return;
      const s = this.s;
      this.saidAt = Date.now();
      const body = JSON.stringify({
        id: s.id, inst: this.inst, sid: s.sid, pid: s.peer && s.peer.id, psid: s.peer && s.peer.sid,
        got: s.got, out: s.out, me: this.profile, away: !!away, bye: !!bye,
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
        this.hub.publish(this.topic, bytes);
      });
    }

    tick() {
      const now = Date.now();
      if (this.replaced || this.status === 'left') return;
      if (this.known && now - Math.max(this.heardAt, this.bornAt) > (this.s.live ? 15000 : 5000)) return this.setStatus('left');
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
      if (this.replaced || this.status === 'left') return;
      if (this.known) p.me = tameProfile(p.me, this.known);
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
      if (this.known && p.bye) return this.setStatus('left');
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
      this.emit('opponentMove', this.known ? tame(p.mv) : p.mv);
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
        const them = this.known ? among(this.known.move, tame(data.move)) : data.move;
        const result = { round: s.round, me: s.mine.move, them };
        s.round++; s.mine = null; s.theirs = null;
        this.record('reveal', result);
      } else if (kind === 'makeover') {
        // Flip to this phone's point of view: "self" is always whoever made the choice.
        const part = (v) => (this.known ? among(this.known.parts, tame(v)) : v);
        this.record('makeover', { by: 'them', self: part(data.self), other: part(data.other) });
      } else if (kind === 'msg') {
        this.record('message', this.known ? tame(data) : data);
      }
    }
    openSeal() {
      const { mine, theirs, round } = this.s;
      if (!mine || !theirs || mine.opened || theirs.round !== round) return;
      mine.opened = true;
      this.post('open', { round, move: mine.move, nonce: mine.nonce });
    }
  }

  // ---------------------------------------------------------------- everyone who is walking about right now
  const WORLD = 'mudwrestle/world1/';
  const NEAR = 8;            // how many other players you see at once
  const GONE = 12000;        // drop a player after this much silence
  const CROWD = 40;          // never keep track of more than this many
  const SIGHT = 45;          // how far away you can see someone
  const LAND = { x: [-90, 90], z: [-204, 48] };
  const FREE = ['walk', 'pile']; // modes in which you can be bumped
  const MODES = [...FREE, 'puddle', 'fly', 'fight'];
  const ANSWER = 2000;       // how long a bumped player has to answer
  const REMATCH = 15000;     // the same two can't be thrown together again sooner
  const REACH = 4;           // you can only be bumped by someone this close
  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64 = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

  /** A stranger's position, checked. Null if it makes no sense. */
  function tameState(v) {
    const s = tame(v);
    if (!s || typeof s !== 'object') return null;
    const inside = (n, [lo, hi]) => typeof n === 'number' && n >= lo && n <= hi;
    if (!inside(s.x, LAND.x) || !inside(s.z, LAND.z)) return null;
    if (!MODES.includes(s.mode)) s.mode = 'walk';
    return s;
  }
  const canMeet = (s) => FREE.includes(s.mode || 'walk');

  /* The shared world is public: anyone can read these channels, so they carry only a character, parts, a name
   * number and a position, under an id made fresh on every visit. That id is a fingerprint of two public keys.
   * One signs every message, so nobody can speak or move as someone else. The other seals a bump for one player
   * alone, and lets the two phones work out a private match room that never travels over the relays. */
  class World extends Emitter {
    constructor(profile, opts) {
      super();
      this.known = opts.known || {};
      this.profile = tameProfile(profile, this.known);
      this.status = 'connecting';
      this.all = new Map();
      this.blocked = new Set();
      this.recent = new Map();
      this.state = null;
      this.id = null;
      this.n = 0;
      this.budget = 60;
      this.gate = opts.gate === undefined ? 'net/world.json' : opts.gate;
      this.open().catch((e) => { console.warn('MudNet world is off:', e && e.message); this.leave(); });
    }
    /** Set "open" to false in world.json to switch strangers off for everyone. Phones already playing notice within two minutes. */
    async allowed() {
      if (!this.gate) return true;
      try { return (await (await fetch(this.gate + '?' + Date.now(), { cache: 'no-store' })).json()).open === true; } catch (e) { return null; }
    }
    async open() {
      let ok;
      while ((ok = await this.allowed()) === null && !this.closed) await new Promise((done) => setTimeout(done, 8000));
      if (this.closed) return;
      if (!ok) throw new Error('closed in world.json');
      this.gateTimer = setInterval(() => this.allowed().then((still) => { if (still === false) this.leave(); }), 120000);
      this.keys = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
      const pub = await crypto.subtle.exportKey('raw', this.keys.publicKey);
      this.pub = b64(pub);
      this.pen = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
      this.penPub = b64(await crypto.subtle.exportKey('raw', this.pen.publicKey));
      const id = await World.idOf(this.pub, this.penPub);
      if (this.closed) return;
      this.id = id;
      this.hub = new Hub(MudNet.relays);
      const hear = (fn) => (d) => {                       // a flood can't tie up the phone
        if (d.length > 1500 || this.budget <= 0) return;
        this.budget--;
        let p; try { p = JSON.parse(dec.decode(d)); } catch (e) { return; }
        if (p && typeof p === 'object') fn(p);
      };
      this.hearSeen = hear((p) => this.seen(p));
      this.hub.open(WORLD + 'all', this.hearSeen, () => this.say(true));
      this.hub.open(WORLD + 'to/' + id, hear((p) => this.letter(p)), () => {});
      this.follow();
      this.timer = setInterval(() => this.tick(), 50);
      this.onHide = () => { if (document.visibilityState === 'hidden') this.bye(); else this.say(true); };
      this.onLeave = () => this.bye();
      document.addEventListener('visibilitychange', this.onHide);
      addEventListener('pagehide', this.onLeave);
    }
    static async idOf(k, w) { return hex(await sha('player' + k + w)).slice(0, 20); }

    /** Where you are: {x, z, q: place, ...}, numbers and ids only. Call it every frame if you like. */
    move(state) {
      const s = tame(state) || {}, json = JSON.stringify(s);
      if (json === this.json) return;
      this.json = json; this.state = s; this.changed = true;
      if (s.q !== this.place) { this.place = s.q; this.follow(); this.say(true); this.show(); }
    }
    setProfile(p) { this.profile = tameProfile({ ...this.profile, ...p }, this.known); this.say(true); }
    /** The nearest players in the same place. */
    get players() {
      const me = this.state;
      if (!me || !this.id) return [];
      const far = (p) => Math.hypot(p.state.x - me.x, p.state.z - me.z);
      return this.online.filter((p) => p.state.q === me.q && far(p) <= SIGHT).sort((a, b) => far(a) - far(b)).slice(0, NEAR);
    }
    /** Everyone out there, in any place. */
    get online() { return [...this.all.values()].filter((p) => !this.blocked.has(p.view.id)).map((p) => p.view); }
    /** You walked into someone. Ends in 'match' or 'nomatch'. Both phones may call it. */
    bump(id) {
      const p = this.all.get(id);
      if (this.asking && this.asking.id === id) return true;
      if (!p || !this.state || p.view.busy || !canMeet(p.view.state) || !canMeet(this.state) || this.busy || this.asking || this.resting(id)) return false;
      this.asking = { id, n: randomText(16), at: Date.now(), sent: 0 };
      this.ask();
      return true;
    }
    /** Never see or meet this player again on this visit. */
    block(id) { this.blocked.add(id); this.show(); }
    leave() {
      if (this.closed) return;
      this.bye();
      this.closed = true;
      clearInterval(this.timer);
      clearInterval(this.gateTimer);
      document.removeEventListener('visibilitychange', this.onHide);
      removeEventListener('pagehide', this.onLeave);
      this.all.clear();
      if (this.hub) {
        const end = () => setTimeout(() => this.hub.close(), 200);
        if (this.match) { const was = this.match.onClose; this.match.onClose = () => { was(); end(); }; } else end();
      }
      this.setStatus('off');
    }
    close() { this.leave(); }

    // ---- internals
    resting(id) { return Date.now() - (this.recent.get(id) || -Infinity) < REMATCH; }
    follow() {
      if (!this.hub) return;
      const topic = typeof this.place === 'string' ? WORLD + 'at/' + this.place : null;
      if (topic === this.topic) return;
      if (this.topic) this.hub.shut(this.topic);
      this.topic = topic;
      if (topic) this.hub.open(topic, this.hearSeen, () => {});
    }
    put(topic, data) { if (this.hub && !this.closed) this.hub.publish(topic, enc.encode(JSON.stringify(data))); }
    async body(bye) {
      this.n = Math.max(Date.now(), this.n + 1);
      const d = JSON.stringify({ n: this.n, me: this.profile, s: this.state, busy: this.busy ? 1 : 0, bye: bye ? 1 : 0 });
      const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, this.pen.privateKey, enc.encode('mudnet1' + d));
      return { v: 1, id: this.id, k: this.pub, w: this.penPub, d, sig: b64(sig) };
    }
    say(everyone) {
      if (!this.hub || !this.state || document.visibilityState === 'hidden') return;
      this.changed = false;
      this.saidAt = Date.now();
      if (everyone) this.toldAt = this.saidAt;
      const topic = everyone || !this.topic ? WORLD + 'all' : this.topic;
      this.body().then((b) => this.put(topic, b));
    }
    bye() { if (this.hub && this.state) this.body(true).then((b) => this.hub.publish(WORLD + 'all', enc.encode(JSON.stringify(b)))).catch(() => {}); }
    tick() {
      const now = Date.now(), here = this.all.size;
      this.budget = Math.min(120, this.budget + 12.5);     // at most about 250 messages a second
      this.setStatus(this.hub.up ? 'online' : 'connecting');
      // The busier it is, the less often everyone speaks, so the total stays about the same.
      if (now - (this.toldAt || 0) > Math.max(4000, here * 100) * (0.9 + Math.random() * 0.2)) this.say(true);
      else if (this.changed && now - (this.saidAt || 0) > Math.min(3000, 120 + Math.max(0, here - 4) * 30)) this.say(false);
      let lost = false;
      for (const [id, p] of this.all) if (now - p.heardAt > Math.max(GONE, here * 300)) { this.all.delete(id); lost = true; }
      if (lost) this.show();
      if (this.asking) {
        if (now - this.asking.at > ANSWER) { const id = this.asking.id; this.asking = null; this.emit('nomatch', { id }); }
        else if (now - this.asking.sent > 500) this.ask();
      }
    }
    show() {
      if (this.showing) return;                           // several changes in one go make one event
      this.showing = setTimeout(() => { this.showing = null; if (!this.closed) this.emit('players', this.players); }, 30);
    }
    async seen(m) {
      if (m.v !== 1 || m.id === this.id || ![[m.id, 20], [m.k, 87], [m.w, 87], [m.sig, 86]].every(([t, n]) => typeof t === 'string' && t.length === n)
        || typeof m.d !== 'string' || m.d.length > 900) return;
      const old = this.all.get(m.id);
      if (old && (old.k !== m.k || old.w !== m.w)) return;
      let p, pen;
      try {
        p = JSON.parse(m.d);
        if (!p || !Number.isFinite(p.n) || (old && p.n <= old.n) || Math.abs(p.n - Date.now()) > 600000) return;
        if (!old && await World.idOf(m.k, m.w) !== m.id) return;
        pen = old ? old.pen : await crypto.subtle.importKey('raw', unb64(m.w), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
        if (!await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pen, unb64(m.sig), enc.encode('mudnet1' + m.d))) return;
      } catch (e) { return; }
      if (this.closed) return;
      p.id = m.id;
      let was = this.all.get(p.id);
      if (was && p.n <= was.n) return;                    // old, or the same one from a second relay
      if (p.bye) { if (this.all.delete(p.id)) this.show(); return; }
      const now = Date.now();
      if (was) {                                          // no single player may talk more than about 12 times a second
        was.left = Math.min(12, was.left + (now - was.heardAt) * 0.012);
        if (was.left < 1) return;
      }
      const state = tameState(p.s), profile = tameProfile(p.me, this.known);
      if (!state) return;
      if (this.known.character && !profile.character) return;
      if (!was) {
        if (this.all.size >= CROWD && !this.makeRoom(state)) return;
        was = { left: 12 };
        // Say hello back soon, so a newcomer isn't left looking at an empty world. Slower when it's busy.
        this.toldAt = Math.min(this.toldAt || 0, now - Math.max(4000, this.all.size * 100) * 1.1 + 100 + Math.random() * this.all.size * 100);
        this.all.set(p.id, was);
      }
      Object.assign(was, { n: p.n, k: m.k, w: m.w, pen, heardAt: now, left: was.left - 1, view: { id: p.id, profile, state, busy: !!p.busy } });
      this.show();
    }
    /** When full, let go of the farthest player if the new one is closer. */
    makeRoom(state) {
      const me = this.state;
      if (!me) return false;
      const far = (s) => Math.hypot(s.x - me.x, s.z - me.z) + (s.q === me.q ? 0 : 1000);
      let worst = null;
      for (const p of this.all.values()) if (!worst || far(p.view.state) > far(worst.view.state)) worst = p;
      if (far(state) >= far(worst.view.state)) return false;
      return this.all.delete(worst.view.id);
    }
    /** A secret only this phone and that player can work out. */
    async bond(id, k) {
      const theirs = await crypto.subtle.importKey('raw', unb64(k), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
      const bits = b64(await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, this.keys.privateKey, 256));
      return bits + [id, this.id].sort().join('');
    }
    async proof(secret, from, kind, n) { return hex(await sha(['mudnet', secret, from, kind, n].join('|'))); }
    async write(id, kind, n) {
      const p = this.all.get(id);
      if (!p) return;
      const secret = await this.bond(id, p.k);
      this.put(WORLD + 'to/' + id, { v: 1, id: this.id, k: this.pub, kind, n, proof: await this.proof(secret, this.id, kind, n) });
    }
    ask() { this.asking.sent = Date.now(); this.write(this.asking.id, 'ask', this.asking.n).catch(() => {}); }
    async letter(m) {
      if (m.v !== 1 || typeof m.id !== 'string' || typeof m.n !== 'string' || !/^[a-z0-9]{16}$/.test(m.n) || this.blocked.has(m.id)) return;
      const p = this.all.get(m.id);
      if (!p || p.k !== m.k) return;
      if (m.kind === 'yes' && !(this.asking && this.asking.id === m.id && this.asking.n === m.n)) return;
      let secret;
      try { secret = await this.bond(m.id, p.k); if (await this.proof(secret, m.id, m.kind, m.n) !== m.proof) return; } catch (e) { return; }
      if (this.closed) return;
      if (m.kind === 'yes') {
        if (this.asking && this.asking.n === m.n) { this.asking = null; this.begin(p, secret, m.n, true); }
      } else if (m.kind === 'ask') {
        if (this.agreed === m.n) return void this.write(m.id, 'yes', m.n).catch(() => {}); // our yes got lost
        const near = this.state && canMeet(this.state) && p.view.state.q === this.state.q
          && Math.hypot(p.view.state.x - this.state.x, p.view.state.z - this.state.z) <= REACH;
        if (this.busy || !near || this.resting(m.id) || document.visibilityState === 'hidden') return;
        if (this.asking) {
          // Both bumped at once: the lower id's question counts. Asking someone else: let that finish.
          if (this.asking.id !== m.id || this.id < m.id) return;
          this.asking = null;
        }
        this.agreed = m.n;
        this.begin(p, secret, m.n, false);
        this.write(m.id, 'yes', m.n).catch(() => {});
      }
    }
    begin(p, secret, n, asked) {
      this.busy = true;
      this.recent.set(p.view.id, Date.now());
      const player = p.view;
      sha('match' + secret + n).then((h) => {
        if (this.closed) return;
        const net = new Net(hex(h).slice(0, 32), this.profile, { creator: asked, stranger: true, known: this.known, hub: this.hub });
        this.match = net;
        net.onClose = () => { this.busy = false; this.match = null; this.recent.set(player.id, Date.now()); this.say(true); };
        this.say(true);
        net.start().then(() => this.emit('match', { net, player }));
      });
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

  /** Made-up players for testing: MudNet.world(me, {fake: 3}). No network. A bump starts a practice match. */
  class FakeWorld extends Emitter {
    constructor(profile, opts) {
      super();
      Object.assign(this, { profile, status: 'online', id: 'me', state: null, busy: false, opts });
      const known = opts.known || {}, cast = known.character || ['clive', 'thinker'], parts = known.parts || [];
      this.folk = Array.from({ length: opts.fake }, (_, i) => ({
        id: 'fake' + i, busy: false, yaw: i * 2, turn: 0,
        profile: { character: cast[i % cast.length], name: i * 7 + 1, parts: parts.length ? [parts[i % parts.length]] : [] },
        state: null,
      }));
      this.timer = setInterval(() => this.walk(), 140);
    }
    get players() { return this.folk.filter((f) => f.state).slice(0, NEAR); }
    get online() { return this.players; }
    move(s) { this.state = s; }
    setProfile() {}
    walk() {
      const me = this.state;
      if (!me) return;
      this.folk.forEach((f, i) => {
        if (!f.state || f.state.q !== me.q) f.state = { ...me, x: me.x + 5 * Math.cos(i * 2), z: me.z + 5 * Math.sin(i * 2), h: 0, mode: 'walk' };
        if (f.busy) return;
        if (--f.turn < 0) { f.turn = 8 + Math.random() * 20; f.yaw = Math.random() < 0.6 ? Math.atan2(me.x - f.state.x, me.z - f.state.z) : Math.random() * 6.28; }
        f.state = { ...f.state, x: f.state.x + Math.sin(f.yaw) * 0.12, z: f.state.z + Math.cos(f.yaw) * 0.12, yaw: f.yaw, v: 0.6 };
      });
      this.emit('players', this.players);
    }
    bump(id) {
      const f = this.folk.find((x) => x.id === id);
      if (!f || f.busy || this.busy || Date.now() - (f.met || 0) < REMATCH) return false;
      this.busy = f.busy = true;
      setTimeout(() => {
        const net = new Practice(this.profile, { moves: (this.opts.known || {}).move, opponent: f.profile }), shut = net.close.bind(net);
        net.close = () => { shut(); this.busy = f.busy = false; f.met = Date.now(); };
        this.emit('match', { net, player: f });
      }, 300);
      return true;
    }
    block(id) { this.folk = this.folk.filter((f) => f.id !== id); }
    leave() { clearInterval(this.timer); this.setStatus('off'); }
    close() { this.leave(); }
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
    /** Walk among everyone who is online. Returns at once, never throws, and is simply empty when offline. */
    world(profile, opts = {}) { return opts.fake ? new FakeWorld(profile || {}, opts) : new World(profile || {}, opts); },
    /** Practice against a bot. */
    local(profile, opts = {}) { return Promise.resolve(new Practice(profile || {}, opts)); },
  };
  root.MudNet = MudNet;
})(typeof window !== 'undefined' ? window : globalThis);

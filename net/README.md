# MudNet: two phones, one link

`mudnet.js` is one plain script. `<script src="net/mudnet.js"></script>` gives you `MudNet`.
It needs an https page (or localhost) that is allowed to open outside WebSockets, so it can't run inside a Claude artifact.

```js
const me = { name: 'Mom', character: 'thinker' };       // plus any looks you want the other phone to know
const code = MudNet.codeFromUrl();                       // null when there is no room in the address
const net = code ? await MudNet.join(code, me)           // from a link, or back after a reload
                 : await MudNet.host(me);                // new room
const bot = await MudNet.local(me);                      // practice, same shape
```

## Do
| Call | What happens |
|---|---|
| `net.share()` | Call from a tap. Opens the phone's share sheet or copies the link. Resolves `shared`, `copied`, `cancelled` or `failed` (then show `net.shareUrl`). |
| `net.pick(move)` | Locks a move. `false` if already locked or nobody is here. Works again right after each `reveal`. Any JSON value works, such as `null` for "ran out of time". |
| `net.pickMakeover({self, other})` | Winner's changes. `self` is always the chooser. |
| `net.send(type, data)` | Reliable and in order. The sender does not hear it back. |
| `net.move(state)` | Where your character is, as a small JSON object. Call it as often as you like: it sends at most about 8 a second and skips repeats. Lossy, latest value only, never stored. Does nothing in practice mode. |
| `net.setProfile({...})` | Updates name or looks. The other phone gets `opponent` again. |
| `net.close()` | Leave. |

## Hear: `net.on(event, fn)`
| Event | Data |
|---|---|
| `status` | `waiting`, `connected`, `reconnecting`, `lost` (over a minute, still trying), `full` (two others are playing), `replaced` (this game is open in a newer tab) |
| `opponent` | `{...their profile, isNew}`. **`isNew: true` means start a fresh match**: scores, rounds, seed and history were reset. |
| `theyPicked` | `{round}`, never the move |
| `reveal` | `{round, me, them}`, mirrored on each phone |
| `makeover` | `{by: 'me' or 'them', self, other}` |
| `message` | `{type, data}` |
| `opponentMove` | The other phone's latest `move` state. Also arrives after they join, reload or reconnect. |

Read any time: `net.status`, `net.side` (`host` or `guest`, always opposite), `net.seed` (same on both phones; read after `opponent`), `net.round`, `net.myPick`, `net.opponent`.

## After a reload
Missed events arrive by themselves after a sleep or signal drop. After a page reload, `net.resumed` is `true` and `net.history` holds every past `{event, data}` (`reveal`, `makeover`, `message`, and `sent` for your own messages). Replay it silently to rebuild the score, then carry on. A move locked before the reload is in `net.myPick`.

Events arrive as fast as the network delivers them. If animations are still playing, queue them on your side.

## Practice bot
`MudNet.local(me, {opponent: {name, character}})`. When the bot wins, call `net.botMakeover([{self, other}, ...])` and it picks one. It answers `send('rematch')` with `rematch`.

## Everyone who is online: `MudNet.world`
```js
const world = MudNet.world({ character: 'clive', name: 12, parts: ['horns'] },
  { known: { character: ['clive', 'thinker'], parts: [...], move: ['shove', 'grab', 'dodge'] } });
```
Not a promise. It never throws, never waits, and is empty when offline. `{fake: 3}` gives made-up players and practice matches, with no network.

| Call | What happens |
|---|---|
| `world.move({x, z, q, yaw, v, h, mode})` | Call every frame. `q` is the place. `mode` is `walk`, `pile`, `puddle`, `fly` or `fight`; only `walk` and `pile` can be bumped. |
| `world.players` | The nearest 8 in your place: `{id, profile, state, busy}` |
| `world.online` | Everyone it knows about, in any place (at most 40) |
| `world.bump(id)` | Ask for a match. `false` if it can't happen now. Either phone or both may call it. |
| `world.block(id)`, `world.leave()`, `world.setProfile({...})` | |

Events: `players` (the list), `match` (`{net, player}`, on both phones), `nomatch` (`{id}`, after 2 seconds), `status` (`connecting`, `online`, `off`).

The `net` from a match works like any other. Call `net.close()` when the wrestle ends; until then you show as busy. Its status can become `left`: end the match, nobody is coming back. Unknown moves and parts arrive as `null`. A reload ends a stranger match.

**Off switch:** set `"open": false` in `world.json` and push. Every phone drops out of the shared world within a few minutes. Private links and solo play carry on.

### What strangers can and can't do
- They can see your character, parts, name number, place and position, under an id made fresh on each visit.
- They can't send words. Anything that isn't a listed id, a plain id or a sane number is thrown away, and there is no chat. The game must still show only its own names and text.
- They can't act as you. Every message is signed, and match rooms are agreed privately between the two phones.
- They can't grab you from afar (4 units), or again within 15 seconds.
- A flood is capped: 40 players tracked, about 250 messages a second read, about 12 a second from any one player. Someone determined could still fill the world with fakes, or crowd real players out. That is what the off switch is for.
- They never get your IP address. The relay companies see it, as any website does.

### Limits of the free relays
EMQX and HiveMQ offer these for testing, with no promises. They suit friends and a small crowd, not a post that goes viral. The same code could move to a relay of our own, such as Cloudflare's free plan, by replacing the `Relay` class.

## Things to know
- It uses free public relays, all at once, and needs only one of them. They come with no uptime promise. Checked 2026-12-25 from a desktop browser: EMQX and HiveMQ both worked, about 95 ms there and back. test.mosquitto.org did not answer and is only a spare.
- Messages are encrypted with a key made from the room code. Anyone with the link can join while a seat is empty.
- To test two players in one browser, use a private window for the second one, or pass `{player: '2'}` as the last argument.

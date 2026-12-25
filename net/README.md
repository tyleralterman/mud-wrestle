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

## Things to know
- It uses free public relays, all at once, and needs only one of them. They come with no uptime promise. Checked 2026-12-25 from a desktop browser: EMQX and HiveMQ both worked, about 95 ms there and back. test.mosquitto.org did not answer and is only a spare.
- Messages are encrypted with a key made from the room code. Anyone with the link can join while a seat is empty.
- To test two players in one browser, use a private window for the second one, or pass `{player: '2'}` as the last argument.

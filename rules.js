// Pure rules. Both phones run this over the same list of reveals, so they always agree.
export const MOVES = ['shove', 'grab', 'dodge'];
export const BEATS = { shove: 'grab', grab: 'dodge', dodge: 'shove' };
export const TO_WIN = 3;
export const newMatch = () => ({ me: 0, them: 0, stake: 1 });

// Returns what happened and the score after it. winner: 'me' | 'them' | null (clash).
export function resolve(score, me, them) {
  const s = { ...score };
  let winner = null;
  if (me === them) s.stake = Math.min(TO_WIN, s.stake + 1);
  else {
    winner = BEATS[me] === them ? 'me' : 'them';
    s[winner] = Math.min(TO_WIN, s[winner] + s.stake);
    s.stake = 1;
  }
  return { winner, points: winner ? score.stake : 0, score: s, ko: winner !== null && s[winner] >= TO_WIN };
}

// Small seeded random, so both phones are offered the same parts.
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function draw3(list, rand) {
  const pool = [...list], out = [];
  while (out.length < 3 && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return out;
}

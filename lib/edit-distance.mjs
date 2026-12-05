export function levenshtein(a, b) {
  const s = String(a);
  const t = String(b);
  if (s === t) return 0;
  const m = s.length;
  const n = t.length;
  if (m === 0) return n;
  if (n === 0) return m;

  let prev = new Uint32Array(n + 1);
  let curr = new Uint32Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const code = s.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = code === t.charCodeAt(j - 1) ? 0 : 1;
      const del = prev[j] + 1;
      const ins = curr[j - 1] + 1;
      const sub = prev[j - 1] + cost;
      curr[j] = del < ins ? (del < sub ? del : sub) : (ins < sub ? ins : sub);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[n];
}

export function clueText(clue) {
  const hints = Array.isArray(clue?.hints) ? clue.hints : [];
  return [clue?.clue ?? "", ...hints].join("\n");
}

export function editStats(generated, approved) {
  const before = clueText(generated);
  const after = clueText(approved);
  const distance = levenshtein(before, after);
  const base = Math.max(before.length, after.length, 1);
  return {
    distance,
    ratio: Math.round((distance / base) * 1000) / 1000,
    generatedChars: before.length,
    approvedChars: after.length,
  };
}

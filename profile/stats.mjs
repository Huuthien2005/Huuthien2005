// days: [{ date: 'YYYY-MM-DD', count, level }], oldest first, no gaps
export function streaks(days) {
  let run = 0, longest = { length: 0 };
  const at = (end, length) => length
    ? { length, from: days[end - length + 1].date, to: days[end].date, start: end - length + 1, end }
    : { length: 0 };
  days.forEach((d, i) => {
    run = d.count ? run + 1 : 0;
    if (run > longest.length) longest = at(i, run);
  });
  // An empty today does not break a streak yet, so count back from yesterday.
  let end = days.length - 1;
  if (end >= 0 && !days[end].count) end--;
  let n = 0;
  while (end - n >= 0 && days[end - n].count) n++;
  return { longest, current: at(end, n), total: days.reduce((s, d) => s + d.count, 0) };
}

// Whole percentages that always add up to 100 (largest remainder).
export function percentages(sizes, max = 6) {
  const all = Object.entries(sizes).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  if (!all.length) return [];
  const top = all.length > max ? all.slice(0, max - 1) : all;
  if (all.length > max) top.push(['Other', all.slice(max - 1).reduce((s, [, v]) => s + v, 0)]);
  const sum = top.reduce((s, [, v]) => s + v, 0);
  const rows = top.map(([name, v]) => ({ name, percent: Math.floor(v / sum * 100), rest: v / sum * 100 % 1 }));
  const left = 100 - rows.reduce((s, r) => s + r.percent, 0);
  [...rows].sort((a, b) => b.rest - a.rest).slice(0, left).forEach(r => r.percent++);
  return rows.map(({ name, percent }) => ({ name, percent }));
}

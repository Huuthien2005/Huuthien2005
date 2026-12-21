import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import subsetFont from 'subset-font';
import * as icons from 'simple-icons';
import { streaks, percentages } from './stats.mjs';

const config = JSON.parse(await readFile('profile/config.json', 'utf8'));
const real = existsSync('profile/data/github.json');
const data = real ? JSON.parse(await readFile('profile/data/github.json', 'utf8')) : sampleData();
const owner = process.env.GITHUB_REPOSITORY_OWNER || config.username;
const fontDir = new URL('../node_modules/@fontsource/jetbrains-mono/files/', import.meta.url);
const fonts = Object.fromEntries(await Promise.all([400, 700].map(async w =>
  [w, await readFile(new URL(`jetbrains-mono-latin-${w}-normal.woff2`, fontDir))])));

const LOOP = 12; // seconds: build, hold, clear
const STEP = 0.04; // seconds between two neighbouring squares

// ---------- helpers ----------
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fmt = n => n.toLocaleString('en-US');
const width = (str, size) => str.length * size * 0.6; // JetBrains Mono letters are all 0.6em wide

// Seeded, so a render with the same data gives the same files and no needless commit.
function random(seed) {
  let a = createHash('sha1').update(seed).digest().readUInt32LE();
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

function sampleData() {
  const rnd = random('sample'), days = [], today = new Date();
  const start = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() - 364));
  start.setUTCDate(start.getUTCDate() - start.getUTCDay());
  for (let d = start; d <= today; d = new Date(+d + 864e5)) {
    const count = rnd() < 0.45 ? 0 : Math.ceil(rnd() ** 2 * 11);
    days.push({ date: d.toISOString().slice(0, 10), count, level: Math.min(4, Math.ceil(count / 3)) });
  }
  return {
    commits: 240, pullRequests: 18, issues: 7, stars: 12, repos: 9, days,
    languages: { Python: 52, Vue: 17, JavaScript: 13, CSS: 9, HTML: 6, Shell: 3 },
  };
}

function wrap(str, max) {
  const lines = [''];
  for (const word of str.split(' ')) {
    if ((lines.at(-1) + ' ' + word).trim().length > max) lines.push('');
    lines[lines.length - 1] = (lines.at(-1) + ' ' + word).trim();
  }
  return lines;
}

function mix(a, b, t) {
  const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

// ---------- one card ----------
class Card {
  constructor(theme, w, h, title) {
    Object.assign(this, { c: config.colors[theme], theme, w, h, title, body: '', delays: new Set(), chars: { 400: '', 700: '' } });
  }
  // kind is a keyframe name, delay is in seconds
  anim(kind, delay) {
    if (!kind) return '';
    const n = Math.round(delay / STEP);
    this.delays.add(n);
    return ` class="${kind} d${n}"`;
  }
  rect(x, y, w, h, fill, { r = 3, kind, delay = 0, extra = '' } = {}) {
    this.body += `<rect x="${+x.toFixed(2)}" y="${+y.toFixed(2)}" width="${w}" height="${h}" rx="${r}" fill="${fill}"${this.anim(kind, delay)}${extra}/>`;
  }
  text(x, y, str, { size = 20, bold = false, fill = this.c.text, anchor = 'start', kind, delay = 0 } = {}) {
    const weight = bold ? 700 : 400;
    this.chars[weight] += str;
    this.body += `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"${this.anim(kind, delay)}>${esc(str)}</text>`;
  }
  icon(slug, x, y, size, fill) {
    this.body += `<g transform="translate(${x} ${y}) scale(${size / 24})">${iconPath(slug, fill)}</g>`;
  }
  group(kind, delay, draw) {
    this.body += `<g${this.anim(kind, delay)}>`;
    draw();
    this.body += '</g>';
  }
  heading(str) {
    this.text(40, 50, str, { size: 22, bold: true });
  }
  sample() {
    if (real) return;
    const w = width('Sample data', 18) + 24;
    this.rect(this.w - 40 - w, 27, w, 32, this.c.squares[0], { r: 6 });
    this.text(this.w - 40 - w / 2, 49, 'Sample data', { size: 18, fill: this.c.secondary, anchor: 'middle' });
  }
  async svg() {
    let faces = '';
    for (const w of [400, 700]) if (this.chars[w]) {
      const buf = await subsetFont(fonts[w], [...new Set(this.chars[w])].sort().join(''), { targetFormat: 'woff2' });
      faces += `@font-face{font-family:J;font-weight:${w};src:url(data:font/woff2;base64,${buf.toString('base64')}) format("woff2")}`;
    }
    const used = k => this.body.includes(`class="${k} `);
    const css = Object.entries(KEYFRAMES).filter(([k]) => used(k)).map(([k, [frames, timing = 'ease-out']]) =>
      `.${k}{animation:${k} ${LOOP}s ${timing} infinite backwards;transform-box:fill-box;transform-origin:${k === 'grow' ? '50% 0' : '50% 50%'}}@keyframes ${k}{${frames}}`).join('');
    const delays = [...this.delays].sort((a, b) => a - b).map(n => `.d${n}{animation-delay:${+(n * STEP).toFixed(2)}s}`).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${this.w} ${this.h}" width="${this.w}" height="${this.h}" role="img"><title>${esc(this.title)}</title>`
      + `<style>${faces}text{font-family:J,ui-monospace,Menlo,Consolas,monospace;white-space:pre}${css}${delays}@media (prefers-reduced-motion:reduce){*{animation:none!important}}</style>`
      + `<rect x="1" y="1" width="${this.w - 2}" height="${this.h - 2}" rx="14" fill="${this.c.card}" stroke="${this.c.border}" stroke-width="2"/>${this.body}</svg>\n`;
  }
}

// With no animation an element is simply drawn, so the resting state is always the finished card.
const KEYFRAMES = {
  pop: ['0%{opacity:0;transform:scale(0)}2.5%{opacity:1;transform:scale(1.15)}4%,88%{opacity:1;transform:scale(1)}91%,100%{opacity:0;transform:scale(0)}'],
  fade: ['0%{opacity:0}4%,88%{opacity:1}92%,100%{opacity:0}'],
  drop: ['0%{opacity:0;transform:translateY(-60px)}4%,88%{opacity:1;transform:none}91%,100%{opacity:0;transform:none}'],
  flip: ['0%{opacity:0;transform:scaleX(0)}4%,88%{opacity:1;transform:scaleX(1)}92%,100%{opacity:0;transform:scaleX(0)}'],
  grow: ['0%{opacity:1;transform:scaleY(0)}14%,88%{opacity:1;transform:scaleY(1)}92%,100%{opacity:0;transform:scaleY(1)}', 'linear'],
  noise: ['0%{opacity:1}5%,90%{opacity:0}100%{opacity:1}'],
  sweep: ['0%,22%{opacity:0;transform:translateX(0)}24%{opacity:.55}38%{opacity:.55}40%,100%{opacity:0;transform:translateX(1000px)}', 'linear'],
};

function iconPath(slug, fill) {
  const found = icons['si' + slug[0].toUpperCase() + slug.slice(1)];
  if (found) return `<path fill="${fill}" d="${found.path}"/>`;
  const line = {
    linkedin: '<rect x="2" y="2" width="20" height="20" rx="4"/><path d="M7 10.5V17M7 7v.01M11.5 17v-6.500M11.500 13.500a2.750 2.750 0 0 1 5.500 0V17"/>',
    database: '<ellipse cx="12" cy="5" rx="8.500" ry="3"/><path d="M3.500 5v14c0 1.660 3.800 3 8.500 3s8.500-1.340 8.500-3V5M3.500 12c0 1.660 3.800 3 8.500 3s8.500-1.340 8.500-3"/>',
    email: '<rect x="2" y="4.500" width="20" height="15" rx="3"/><path d="m3 7 9 6.500L21 7"/>',
  }[slug] ?? '<path d="m8 6-6 6 6 6M16 6l6 6-6 6"/>';
  return `<g fill="none" stroke="${fill}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${line}</g>`;
}

// ---------- the portrait: 40x40 shades, 0 = empty, 1-7 = dark to bright ----------
const GRID = 40;
async function portrait() {
  if (!existsSync(config.photo)) return network();
  let img = sharp(await sharp(config.photo).rotate().toBuffer());
  const { width: w, height: h } = await img.metadata();
  // photoCrop: { x, y, size } as fractions of the photo's width, height and shorter side
  if (config.photoCrop) {
    const { x, y, size } = config.photoCrop, side = Math.round(size * Math.min(w, h));
    img = img.extract({ left: Math.min(Math.round(x * w), w - side), top: Math.min(Math.round(y * h), h - side), width: side, height: side });
  }
  const px = await img.resize(GRID, GRID, { fit: 'cover', position: 'attention' }).flatten({ background: '#fff' }).toColourspace('srgb').raw().toBuffer();
  const rgb = i => [px[i * 3], px[i * 3 + 1], px[i * 3 + 2]];
  const dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
  // Plain background: flood in from the top corners through similar colours.
  const empty = new Set();
  for (const corner of [0, GRID - 1]) {
    const todo = [corner];
    while (todo.length) {
      const i = todo.pop();
      if (empty.has(i) || dist(rgb(i), rgb(corner)) > 14) continue;
      empty.add(i);
      const x = i % GRID;
      if (x) todo.push(i - 1);
      if (x < GRID - 1) todo.push(i + 1);
      if (i >= GRID) todo.push(i - GRID);
      if (i < GRID * (GRID - 1)) todo.push(i + GRID);
    }
  }
  const lum = Array.from({ length: GRID ** 2 }, (_, i) => rgb(i).reduce((s, v, k) => s + v * [0.299, 0.587, 0.114][k], 0));
  const near = (i, r) => {
    const out = [], x = i % GRID, y = Math.floor(i / GRID);
    for (let v = Math.max(0, y - r); v <= Math.min(GRID - 1, y + r); v++) for (let u = Math.max(0, x - r); u <= Math.min(GRID - 1, x + r); u++)
      if (!empty.has(v * GRID + u)) out.push(v * GRID + u);
    return out;
  };
  const mean = list => list.reduce((s, v) => s + v, 0) / list.length;
  const edge = new Set(lum.keys().filter(i => !empty.has(i) && [i - 1, i + 1, i - GRID, i + GRID].some(j => empty.has(j))));
  // Edge squares are blended with the background, which draws a halo, so they take the tone just inside.
  const clean = lum.map((v, i) => {
    const inside = edge.has(i) ? [1, 2].map(r => near(i, r).filter(j => !edge.has(j))).find(l => l.length) ?? [] : [];
    return inside.length ? mean(inside.map(j => lum[j])) : v;
  });
  // Lift local contrast so eyes, nose and mouth survive at 40x40.
  const sharp40 = clean.map((v, i) => empty.has(i) ? v : v + 1.1 * (v - mean(near(i, 3).map(j => clean[j]))));
  const sorted = sharp40.filter((_, i) => !empty.has(i)).sort((a, b) => a - b);
  const lo = sorted[Math.floor(sorted.length * 0.04)] ?? 0, hi = sorted[Math.floor(sorted.length * 0.96)] ?? 255;
  return sharp40.map((v, i) => {
    if (empty.has(i)) return 0;
    // Half true brightness, half rank, so an evenly lit face still uses all 7 shades.
    const t = (Math.min(1, Math.max(0, (v - lo) / (hi - lo || 1))) + sorted.findIndex(w => w >= v) / sorted.length) / 2;
    return 1 + Math.min(6, Math.floor(t * 7));
  });
}

// No photo yet: a small neural network stands in.
async function network() {
  const layers = [[6, [11, 20, 29]], [20, [5, 15, 25, 35]], [34, [14, 26]]];
  const nodes = layers.map(([x, ys]) => ys.map(y => [x, y]));
  const lines = nodes.slice(1).flatMap((l, i) => l.flatMap(b => nodes[i].map(a =>
    `<path d="M${a}L${b}" stroke="#fff" stroke-opacity=".38" stroke-width="1"/>`)));
  const dots = nodes.flat().map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.300" fill="#fff"/>`);
  const px = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40"/>${lines.join('')}${dots.join('')}</svg>`))
    .greyscale().raw().toBuffer();
  const shades = Array.from({ length: GRID ** 2 }, (_, i) => px[i] < 28 ? 0 : 1 + Math.min(6, Math.floor(px[i] / 255 * 7)));
  shades.strongIsHigh = true; // not a photo: nodes stay the strongest shade in both modes
  return shades;
}

const FONT = {
  A: '01110100011000111111100011000110001', B: '11110100011000111110100011000111110', C: '01110100011000010000100001000101110',
  D: '11110100011000110001100011000111110', E: '11111100001000011110100001000011111', F: '11111100001000011110100001000010000',
  G: '01110100011000010111100011000101111', H: '10001100011000111111100011000110001', I: '01110001000010000100001000010001110',
  J: '00111000100001000010000101001001100', K: '10001100101010011000101001001010001', L: '10000100001000010000100001000011111',
  M: '10001110111010110101100011000110001', N: '10001100011100110101100111000110001', O: '01110100011000110001100011000101110',
  P: '11110100011000111110100001000010000', Q: '01110100011000110001101011001001101', R: '11110100011000111110101001001010001',
  S: '01111100001000001110000010000111110', T: '11111001000010000100001000010000100', U: '10001100011000110001100011000101110',
  V: '10001100011000110001100010101000100', W: '10001100011000110101101011010101010', X: '10001100010101000100010101000110001',
  Y: '10001100010101000100001000010000100', Z: '11111000010001000100010001000011111', '-': '00000000000000011111000000000000000', ' ': '0'.repeat(35),
};

// ---------- the cards ----------
const shades = await portrait();
const cards = {
  header(theme) {
    const k = new Card(theme, 1280, 420, `${config.name}, ${config.role}, ${config.location}`), sq = k.c.squares;
    // Shade 1 is the darkest part of the photo. The light ramp runs pale to deep and the dark ramp deep to pale.
    const ramp = Array.from({ length: 7 }, (_, i) => {
      const t = 0.5 + i / 6 * 3.5, j = Math.min(3, Math.floor(t));
      return mix(sq[j], sq[j + 1], t - j);
    });
    const flip = theme === 'light' && !shades.strongIsHigh;
    for (let d = 0; d < GRID * 2 - 1; d++) k.group('fade', d * STEP / 2, () => {
      for (let y = Math.max(0, d - GRID + 1); y <= Math.min(d, GRID - 1); y++) {
        const x = d - y, s = shades[y * GRID + x];
        k.rect(40 + x * 9, 30 + y * 9, 7.6, 7.6, s ? ramp[flip ? 7 - s : s - 1] : sq[0], { r: 2 });
      }
    });
    const name = config.name.toUpperCase().normalize('NFD').replace(/[^A-Z -]/g, '');
    const cells = name.length * 6 - 1, pitch = Math.min(24, Math.floor(792 / (cells + 2)));
    const cols = Math.floor(792 / pitch), rows = Math.floor(264 / pitch), size = pitch - 4;
    const left = Math.floor((cols - cells) / 2), top = Math.floor((rows - 7) / 2), rnd = random(name);
    const X = c => 448 + c * pitch, Y = r => 30 + r * pitch;
    const on = (c, r) => FONT[name[Math.floor((c - left) / 6)]]?.[(r - top) * 5 + (c - left) % 6] === '1'
      && c >= left && r >= top && r < top + 7 && (c - left) % 6 < 5;
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) k.rect(X(c), Y(r), size, size, sq[0], { r: 4 });
    // Starts as a random contribution graph, which fades as the name reaches each column.
    for (let c = 0; c < cols; c++) k.group('noise', 0.6 + c * STEP, () => {
      for (let r = 0; r < rows; r++) {
        const v = rnd();
        if (v > 0.45) k.rect(X(c), Y(r), size, size, sq[v > 0.9 ? 3 : v > 0.7 ? 2 : 1], { r: 4 });
      }
    });
    k.body = k.body.replaceAll('class="noise', 'opacity="0" class="noise');
    let lit = '';
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) if (on(c, r)) {
      k.rect(X(c), Y(r), size, size, sq[4], { r: 4, kind: 'pop', delay: 0.6 + c * STEP + r * 0.02 });
      lit += `<rect x="${X(c)}" y="${Y(r)}" width="${size}" height="${size}" rx="4"/>`;
    }
    k.body += `<defs><clipPath id="n">${lit}</clipPath><linearGradient id="g"><stop stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>`
      + `<g clip-path="url(#n)"><rect x="270" y="0" width="180" height="330" fill="url(#g)" opacity="0"${k.anim('sweep', 0)}/></g>`;
    k.text(448, 344, config.role, { size: 27, bold: true });
    k.text(448, 382, config.location, { size: 22, fill: k.c.secondary });
    return k;
  },

  about(theme) {
    const n = config.about.length, k = new Card(theme, 1280, 92 + n * 58, `About ${config.name}: ${config.about.map(a => a.message).join('. ')}`);
    k.heading('git log --graph');
    const y = i => 104 + i * 58;
    if (n > 1) k.rect(49, y(0), 4, (n - 1) * 58, k.c.squares[2], { r: 2, kind: 'grow' });
    config.about.forEach((a, i) => {
      const delay = 0.12 + i * 0.52, f = { size: 22, kind: 'fade', delay: delay + 0.12 };
      k.rect(40, y(i) - 11, 22, 22, k.c.squares[i ? 3 : 4], { r: 5, kind: 'pop', delay });
      let x = 86;
      const put = (s, o) => { k.text(x, y(i) + 8, s, { ...f, ...o }); x += width(s, 22) + 18; };
      put(createHash('sha1').update(a.message + a.date).digest('hex').slice(0, 7), { fill: k.c.secondary });
      if (!i) put('(HEAD -> main)', { bold: true, fill: theme === 'light' ? k.c.squares[4] : k.c.squares[3] });
      put(a.message);
      k.text(1240, y(i) + 8, a.date, { ...f, fill: k.c.secondary, anchor: 'end' });
    });
    return k;
  },

  stack(theme) {
    const rows = Math.ceil(config.stack.length / 8), perRow = Math.ceil(config.stack.length / rows); // at most 8, rows kept even
    const w = (1200 - (perRow - 1) * 11.4) / perRow, k = new Card(theme, 1280, 96 + rows * 142, `Stack: ${config.stack.map(s => s.name).join(', ')}`);
    k.heading('Stack');
    config.stack.forEach((s, i) => k.group('flip', i * 0.12, () => {
      const x = 40 + (i % perRow) * (w + 11.4), y = 80 + Math.floor(i / perRow) * 142;
      k.rect(x, y, +w.toFixed(2), 128, k.c.squares[0], { r: 10 });
      k.icon(s.icon, x + w / 2 - 23, y + 22, 46, k.c.squares[4]);
      k.text(x + w / 2, y + 104, s.name, { size: Math.min(18, (w - 22) / (s.name.length * 0.6)), anchor: 'middle' });
    }));
    return k;
  },

  stats(theme) {
    const items = [['Commits', data.commits], ['PRs', data.pullRequests], ['Issues', data.issues], ['Stars', data.stars], ['Repos', data.repos]];
    const k = new Card(theme, 630, 380, `GitHub stats: ${items.map(([n, v]) => `${fmt(v)} ${n.toLowerCase()}`).join(', ')}${real ? '' : ' (sample data)'}`);
    k.heading('Stats');
    k.sample();
    const max = Math.log(Math.max(1, ...items.map(i => i[1])) + 1);
    items.forEach(([label, v], i) => {
      const x = 95 + i * 110, n = v ? Math.max(1, Math.round(Math.log(v + 1) / max * 10)) : 0;
      k.rect(x - 32, 316, 64, 4, k.c.squares[1], { r: 2 });
      for (let b = 0; b < n; b++) k.rect(x - 28, 296 - b * 19, 56, 16, k.c.squares[1 + Math.ceil((b + 1) / n * 3)], { r: 4, kind: 'drop', delay: i * 0.12 + b * 0.12 });
      k.text(x, 300 - n * 19, fmt(v), { size: 22, bold: true, anchor: 'middle', kind: 'fade', delay: i * 0.12 + n * 0.12 });
      k.text(x, 348, label, { size: 19, fill: k.c.secondary, anchor: 'middle' });
    });
    return k;
  },

  languages(theme) {
    const langs = percentages(data.languages);
    const k = new Card(theme, 630, 380, `Languages: ${langs.map(l => `${l.name} ${l.percent}%`).join(', ') || 'none yet'}${real ? '' : ' (sample data)'}`);
    k.heading('Languages');
    k.sample();
    const cells = langs.flatMap((l, i) => Array(l.percent).fill(k.c.languages[i]));
    for (let i = 0; i < 100; i++) {
      const x = 40 + (i % 10) * 27, y = 82 + Math.floor(i / 10) * 27;
      k.rect(x, y, 23, 23, k.c.squares[0], { r: 5 });
      if (cells[i]) k.rect(x, y, 23, 23, cells[i], { r: 5, kind: 'pop', delay: i * 0.02 });
    }
    langs.forEach((l, i) => {
      const y = 106 + i * 43;
      k.rect(344, y - 15, 18, 18, k.c.languages[i], { r: 4 });
      k.text(374, y, l.name.length > 13 ? l.name.slice(0, 12) + '.' : l.name, { size: 20 });
      k.text(590, y, `${l.percent}%`, { size: 20, fill: k.c.secondary, anchor: 'end' });
    });
    if (!langs.length) k.text(344, 106, 'No code yet', { size: 20, fill: k.c.secondary });
    return k;
  },

  streak(theme) {
    const s = streaks(data.days), k = new Card(theme, 1280, 300, `${fmt(s.total)} contributions in the past year. Current streak ${s.current.length} days, longest streak ${s.longest.length} days${real ? '' : ' (sample data)'}`);
    k.heading('Past year');
    k.sample();
    const day = d => new Date(d + 'T00:00Z'), P = 17;
    const first = data.days.length ? day(data.days[0].date).getUTCDay() : 0;
    const pos = i => [40 + Math.floor((i + first) / 7) * P, 114 + (i + first) % 7 * P];
    const streakStep = Math.min(0.12, 2.4 / (s.longest.length || 1));
    let lastLabel = -4;
    data.days.forEach((d, i) => {
      const [x, y] = pos(i), col = Math.floor((i + first) / 7);
      k.rect(x, y, 14, 14, k.c.squares[0]);
      if (d.level) k.rect(x, y, 14, 14, k.c.squares[d.level], { kind: 'pop', delay: col * 0.02 + (i + first) % 7 * 0.04 });
      if (i >= s.longest.start && i <= s.longest.end) k.rect(x, y, 14, 14, k.c.highlight, { kind: 'pop', delay: 1.6 + (i - s.longest.start) * streakStep });
      if (day(d.date).getUTCDate() === 1 && col - lastLabel >= 4 && col < 51) {
        k.text(x, 102, day(d.date).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }), { size: 17, fill: k.c.secondary });
        lastLabel = col;
      }
    });
    k.rect(40, 256, 14, 14, k.c.highlight);
    k.text(64, 269, 'Longest streak', { size: 18, fill: k.c.secondary });
    k.text(812, 269, 'Less', { size: 18, fill: k.c.secondary, anchor: 'end' });
    k.c.squares.forEach((c, i) => k.rect(822 + i * P, 256, 14, 14, c));
    k.text(914, 269, 'More', { size: 18, fill: k.c.secondary });
    const date = (d, year) => day(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(year && { year: 'numeric' }), timeZone: 'UTC' });
    const range = r => r.length ? `${date(r.from)} - ${date(r.to)}` : 'None yet';
    const days = n => `${n} day${n === 1 ? '' : 's'}`;
    [[fmt(s.total), 'contributions', data.days.length ? `since ${date(data.days[0].date, true)}` : ''],
      [days(s.current.length), 'current', range(s.current)],
      [days(s.longest.length), 'longest', range(s.longest)]].forEach(([big, label, when], i) => {
      const y = 104 + i * 66;
      k.text(990, y, big, { size: 28, bold: true, fill: i === 2 ? k.c.highlight : k.c.text });
      k.text(990 + width(big, 28) + 14, y, label, { size: 18, fill: k.c.secondary });
      k.text(990, y + 25, when, { size: 18, fill: k.c.secondary });
    });
    return k;
  },

  projects(theme) {
    const k = new Card(theme, 1280, 84, 'Projects'), rnd = random('projects');
    k.heading('Projects');
    for (let i = 0; i < 48; i++) k.rect(1222 - (47 - i) * 22, 33, 18, 18, k.c.squares[Math.floor(rnd() * 3 + i / 24)], { r: 4, kind: 'pop', delay: i * 0.04 });
    return k;
  },

  ...Object.fromEntries(config.projects.map((p, n) => [`project-${n + 1}`, theme => {
    const k = new Card(theme, 630, 236, `${p.name}: ${p.description}`);
    k.rect(40, 34, 22, 22, k.c.squares[4], { r: 5, kind: 'pop', delay: n * 0.2 });
    k.text(76, 53, p.name, { size: Math.min(25, 514 / (p.name.length * 0.6)), bold: true });
    wrap(p.description, 45).slice(0, 3).forEach((line, i) => k.text(40, 94 + i * 28, line, { size: 20, fill: k.c.secondary }));
    const names = [...new Set(config.projects.map(q => q.language))];
    k.rect(40, 188, 16, 16, k.c.languages[names.indexOf(p.language) % 6], { r: 4, kind: 'pop', delay: n * 0.2 + 0.2 });
    k.text(66, 203, p.language, { size: 19 });
    let x = 590;
    [...p.tags].reverse().forEach((t, i) => {
      const w = width(t, 17) + 20;
      x -= w;
      k.group('pop', n * 0.2 + 0.4 + (p.tags.length - i) * 0.12, () => {
        k.rect(x, 180, w, 32, k.c.squares[0], { r: 6 });
        k.text(x + w / 2, 202, t, { size: 17, anchor: 'middle' });
      });
      x -= 8;
    });
    return k;
  }])),

  ...Object.fromEntries(config.links.map((l, n) => [`link-${l.name.toLowerCase()}`, theme => {
    const k = new Card(theme, 300, 84, l.name), w = 34 + 14 + width(l.name, 25), x = (300 - w) / 2;
    k.group('pop', n * 0.2, () => k.icon(l.icon, x, 25, 34, k.c.squares[4]));
    k.text(x + 48, 51, l.name, { size: 25, bold: true });
    return k;
  }])),

  footer(theme) {
    const k = new Card(theme, 1280, 160, 'git push origin main. Everything up-to-date');
    k.heading('$ git push origin main');
    for (let i = 0; i < 50; i++) {
      k.rect(40 + i * 24.08, 74, 20, 20, k.c.squares[0], { r: 4 });
      k.rect(40 + i * 24.08, 74, 20, 20, k.c.squares[1 + Math.min(3, Math.floor(i / 12.5))], { r: 4, kind: 'pop', delay: 0.4 + i * STEP });
    }
    k.text(40, 132, 'Everything up-to-date', { size: 22, fill: k.c.secondary, kind: 'fade', delay: 2.6 });
    return k;
  },
};

// ---------- write files ----------
await rm('profile/cards', { recursive: true, force: true });
await mkdir('profile/cards', { recursive: true });
const alt = {};
for (const [name, draw] of Object.entries(cards)) for (const theme of ['light', 'dark']) {
  const card = draw(theme);
  alt[name] = card.title;
  await writeFile(`profile/cards/${name}-${theme}.svg`, await card.svg());
}

const picture = (name, w, link) => {
  const img = `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><img src="profile/cards/${name}-light.svg" width="${w}" alt="${esc(alt[name])}"></picture>`;
  return link ? `<a href="${esc(link)}">${img}</a>` : img;
};
const row = (...items) => `<p align="center">\n${items.join('\n')}\n</p>\n`;
const pairs = config.projects.map((p, i) => picture(`project-${i + 1}`, '49%', p.link));
const buttons = config.links.map(l => [l, l.url || (l.icon === 'github' && owner && `https://github.com/${owner}`)])
  .filter(([, url]) => url).map(([l, url]) => picture(`link-${l.name.toLowerCase()}`, '23%', url));
await writeFile('README.md', [
  '<!-- Made by profile/render.mjs. Edit profile/config.json instead. -->\n',
  ...['header', 'about', 'stack'].map(n => row(picture(n, '100%'))),
  row(picture('stats', '49%'), picture('languages', '49%')),
  row(picture('streak', '100%')),
  row(picture('projects', '100%')),
  ...pairs.flatMap((_, i) => i % 2 ? [] : [row(...pairs.slice(i, i + 2))]),
  ...(buttons.length ? [row(...buttons)] : []),
  row(picture('footer', '100%')),
].join('\n'));
console.log(`Wrote ${Object.keys(alt).length * 2} cards and README.md (${real ? 'your GitHub data' : 'sample data'}).`);

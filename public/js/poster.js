// "Designed image" of a whole board: drawn on a canvas in the browser, in one of several styles,
// with the notes' own colors, fonts, 3D emoji and stickers. Nothing is uploaded anywhere.
import { COLORS, FONTS } from './options.js';

const EMOJI_BASE = new URL('../vendor/fluent-3d/', import.meta.url).href;
const EMOJI_RE = /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u;
const seg = Intl.Segmenter ? new Intl.Segmenter('he', { granularity: 'grapheme' }) : null;
const graphemes = (t) => (seg ? [...seg.segment(t)].map((x) => x.segment) : [...t]);
const code = (e) => [...e].map((c) => c.codePointAt(0).toString(16)).join('-');

// ---------------------------------------------------------------- loading images & fonts
const imgCache = new Map();
function loadImg(src) {
  if (!imgCache.has(src)) {
    imgCache.set(src, new Promise((res) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => res(null);
      i.src = src;
    }));
  }
  return imgCache.get(src);
}
async function emojiImg(e) {
  const chars = [...e];
  const tries = [code(e), code(e.replace(/️/g, '')), code(chars[0] + '️' + chars.slice(1).join('').replace(/^️/, ''))];
  for (const c of [...new Set(tries)]) {
    const i = await loadImg(EMOJI_BASE + c + '.webp');
    if (i) return i;
  }
  return null;
}
const fontOf = (id) => FONTS.find((f) => f.id === id) || FONTS[0];
const colorOf = (id) => COLORS.find((c) => c.id === id) || COLORS[0];
async function loadFonts(families) {
  await Promise.all([...new Set(families)].map((f) => document.fonts?.load(`40px ${f}`, 'אבג abc').catch(() => {})));
}

// ---------------------------------------------------------------- small drawing helpers
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
// note background: plain color, or the colors of a CSS gradient
function noteFill(ctx, bg, x, y, w, h) {
  const stops = bg.match(/#[0-9a-f]{3,8}/gi);
  if (!bg.startsWith('linear-gradient') || !stops) return bg;
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  stops.forEach((c, i) => g.addColorStop(i / Math.max(1, stops.length - 1), c));
  return g;
}

// Text with inline 3D emoji, wrapped right-to-left and centered. Returns the height used.
async function richLayout(ctx, text, family, size, maxW) {
  ctx.font = `${size}px ${family}`;
  const lines = [];
  let line = [];
  let lineW = 0;
  const space = ctx.measureText(' ').width;
  const measure = async (word) => {
    const parts = [];
    let buf = '';
    for (const g of graphemes(word)) {
      if (EMOJI_RE.test(g)) {
        if (buf) { parts.push({ t: buf, w: ctx.measureText(buf).width }); buf = ''; }
        parts.push({ e: g, img: await emojiImg(g), w: size * 1.12 });
      } else buf += g;
    }
    if (buf) parts.push({ t: buf, w: ctx.measureText(buf).width });
    return { parts, w: parts.reduce((a, p) => a + p.w, 0) };
  };
  for (const para of text.split('\n')) {
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const m = await measure(word);
      if (line.length && lineW + space + m.w > maxW) { lines.push({ items: line, w: lineW }); line = []; lineW = 0; }
      lineW += (line.length ? space : 0) + m.w;
      line.push(m);
    }
    lines.push({ items: line, w: lineW });
    line = [];
    lineW = 0;
  }
  return { lines, lineH: size * 1.3, space, width: Math.max(...lines.map((l) => l.w)) };
}
function drawLayout(ctx, layout, family, size, cx, top, color) {
  ctx.font = `${size}px ${family}`;
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.direction = 'rtl';
  ctx.textAlign = 'left';
  layout.lines.forEach((ln, i) => {
    let x = cx + ln.w / 2; // right edge, writing leftwards
    const y = top + i * layout.lineH + layout.lineH / 2;
    ln.items.forEach((word, wi) => {
      if (wi) x -= layout.space;
      for (const p of word.parts) {
        x -= p.w;
        if (p.t) ctx.fillText(p.t, x, y);
        else if (p.img) ctx.drawImage(p.img, x + size * 0.04, y - size * 0.52, size * 1.04, size * 1.04);
        else ctx.fillText(p.e, x, y);
      }
    });
  });
}
// the largest font size (down to a minimum) at which the text fits the box
async function fitText(ctx, text, family, maxW, maxH, start, min) {
  for (let s = start; s >= min; s -= 2) {
    const l = await richLayout(ctx, text, family, s, maxW);
    if (l.lines.length * l.lineH <= maxH) return { layout: l, size: s };
  }
  return { layout: await richLayout(ctx, text, family, min, maxW), size: min };
}

// ---------------------------------------------------------------- the designs
const THEMES = [
  {
    name: 'לוח שעם', note: 'paper', title: "'Karantina', 'Rubik', cursive", titleColor: '#ffd84d', accent: '#e2557a', sub: '#fff8ea',
    bg(ctx, w, h, r) {
      ctx.fillStyle = '#b98650'; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < (w * h) / 900; i++) {
        ctx.fillStyle = r() < 0.5 ? 'rgba(90,50,10,.16)' : 'rgba(255,240,210,.12)';
        ctx.beginPath(); ctx.arc(r() * w, r() * h, 1 + r() * 2.2, 0, 7); ctx.fill();
      }
      const v = ctx.createRadialGradient(w / 2, h / 2, w * 0.2, w / 2, h / 2, w * 0.9);
      v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(60,30,0,.45)');
      ctx.fillStyle = v; ctx.fillRect(0, 0, w, h);
    },
  },
  {
    name: 'פסטל וקונפטי', note: 'polaroid', title: "'Secular One', 'Rubik', sans-serif", titleColor: '#3b2a5c', accent: '#e2557a', sub: '#5b4a7a',
    bg(ctx, w, h, r) {
      const pairs = [['#ffe1ec', '#e3e4ff'], ['#e0f7ef', '#fff3d6'], ['#efe2ff', '#d9f2ff'], ['#fff0e0', '#ffe0f0']];
      const [a, b] = pairs[Math.floor(r() * pairs.length)];
      const g = ctx.createLinearGradient(0, 0, w, h); g.addColorStop(0, a); g.addColorStop(1, b);
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      const cols = ['#ff7a9a', '#ffd84d', '#7fdcd0', '#9b8cff', '#ffb86b', '#6fc3ff'];
      for (let i = 0; i < 140; i++) {
        ctx.save(); ctx.translate(r() * w, r() * h); ctx.rotate(r() * 6.3);
        ctx.fillStyle = cols[i % cols.length]; ctx.globalAlpha = 0.55;
        if (r() < 0.5) ctx.fillRect(-7, -3, 14, 6); else { ctx.beginPath(); ctx.arc(0, 0, 4 + r() * 3, 0, 7); ctx.fill(); }
        ctx.restore();
      }
    },
  },
  {
    name: 'לילה מכוכב', note: 'glow', title: "'Suez One', 'Rubik', serif", titleColor: '#ffd98a', accent: '#ff9ec1', sub: '#d9d6ff',
    bg(ctx, w, h, r) {
      const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#141238'); g.addColorStop(1, '#2b1650');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 260; i++) {
        ctx.globalAlpha = 0.3 + r() * 0.7; ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(r() * w, r() * h, r() * 1.8 + 0.3, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
      const m = ctx.createRadialGradient(w * 0.85, 120, 10, w * 0.85, 120, 260);
      m.addColorStop(0, 'rgba(255,240,200,.55)'); m.addColorStop(1, 'rgba(255,240,200,0)');
      ctx.fillStyle = m; ctx.fillRect(0, 0, w, h);
    },
  },
  {
    name: 'לוח גיר', note: 'tape', title: "'Amatic SC', 'Rubik', cursive", titleColor: '#ffffff', accent: '#ffe066', sub: '#e8f2ea',
    bg(ctx, w, h, r) {
      ctx.fillStyle = '#2f4a3a'; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 60; i++) {
        ctx.globalAlpha = 0.05 + r() * 0.06; ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.ellipse(r() * w, r() * h, 60 + r() * 200, 20 + r() * 60, r() * 3, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 28; ctx.strokeRect(14, 14, w - 28, h - 28);
    },
  },
  {
    name: 'שקיעה ולבבות', note: 'band', title: "'Karantina', 'Rubik', cursive", titleColor: '#ffffff', accent: '#fff2a8', sub: '#fff4ef',
    async bg(ctx, w, h, r) {
      const g = ctx.createLinearGradient(0, 0, w * 0.3, h); g.addColorStop(0, '#ffb36b'); g.addColorStop(0.5, '#ff7a9a'); g.addColorStop(1, '#8e5bd6');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      const heart = await emojiImg('💖');
      if (heart) for (let i = 0; i < 26; i++) { const s = 30 + r() * 60; ctx.globalAlpha = 0.18 + r() * 0.2; ctx.drawImage(heart, r() * w, r() * h, s, s); }
      ctx.globalAlpha = 1;
    },
  },
  {
    name: 'מגזין', note: 'card', title: "'Rubik', sans-serif", titleWeight: '800 ', titleColor: '#1e1a2e', accent: '#e2557a', sub: '#5d566e',
    bg(ctx, w, h, r) {
      ctx.fillStyle = '#fbf8f2'; ctx.fillRect(0, 0, w, h);
      const cols = ['#ffd84d', '#7fdcd0', '#ff9ec1', '#b79cf0'];
      for (let i = 0; i < 5; i++) {
        ctx.globalAlpha = 0.35; ctx.fillStyle = cols[i % cols.length];
        ctx.beginPath(); ctx.arc(r() * w, r() * h, 120 + r() * 260, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
    },
  },
];
const HEADLINES = ['מילים טובות שנכתבו כאן 💛', 'כח גדול של מילים טובות ✨', 'מה כתבנו אחד לשני 💌', 'אוסף החיזוקים שלנו 🌟', 'רגעים של מילה טובה 🌈'];

// ---------------------------------------------------------------- one note
async function drawNote(ctx, n, theme, x, y, s, r) {
  const c = colorOf(n.color);
  const f = fontOf(n.font);
  const rot = theme.note === 'glow' || theme.note === 'card' ? 0 : (r() * 8 - 4) * (Math.PI / 180);
  ctx.save();
  ctx.translate(x + s / 2, y + s / 2);
  ctx.rotate(rot);
  const L = -s / 2;
  const pad = theme.note === 'polaroid' ? s * 0.06 : 0;
  // shadow + body
  ctx.shadowColor = theme.note === 'glow' ? 'rgba(255,210,140,.55)' : 'rgba(0,0,0,.28)';
  ctx.shadowBlur = theme.note === 'glow' ? s * 0.12 : s * 0.06;
  ctx.shadowOffsetY = theme.note === 'glow' ? 0 : s * 0.03;
  if (theme.note === 'polaroid') {
    ctx.fillStyle = '#fff'; roundRect(ctx, L, L, s, s * 1.08, s * 0.03); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = noteFill(ctx, c.bg, L + pad, L + pad, s - 2 * pad, s - 2 * pad);
    roundRect(ctx, L + pad, L + pad, s - 2 * pad, s - 2 * pad, s * 0.02); ctx.fill();
  } else {
    ctx.fillStyle = noteFill(ctx, c.bg, L, L, s, s);
    roundRect(ctx, L, L, s, s, theme.note === 'card' || theme.note === 'glow' ? s * 0.06 : s * 0.015); ctx.fill();
  }
  ctx.shadowColor = 'transparent';
  if (theme.note === 'band') { ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fillRect(L, L, s, s * 0.06); }
  if (theme.note === 'card') { ctx.fillStyle = theme.accent; roundRect(ctx, -L - s * 0.035, L + s * 0.08, s * 0.035, s * 0.84, s * 0.02); ctx.fill(); }
  if (theme.note === 'paper') {
    const pinX = 0; const pinY = L + s * 0.06;
    ctx.fillStyle = ['#e63946', '#2a9d8f', '#9b5de5', '#f4a261'][Math.floor(r() * 4)];
    ctx.beginPath(); ctx.arc(pinX, pinY, s * 0.045, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.beginPath(); ctx.arc(pinX - s * 0.012, pinY - s * 0.014, s * 0.012, 0, 7); ctx.fill();
  }
  if (theme.note === 'tape') {
    ctx.save(); ctx.rotate(-0.06); ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(-s * 0.18, L - s * 0.035, s * 0.36, s * 0.09); ctx.restore();
  }
  // content
  const inner = s * 0.84 - pad * 2;
  let top = L + s * 0.13;
  if (n.to) {
    const t = `${/^[֐-׿]/.test(n.to) ? 'ל' : 'ל־'}${n.to}`;
    const l = await richLayout(ctx, t, "'Rubik', sans-serif", Math.round(s * 0.058), inner);
    ctx.globalAlpha = 0.85; drawLayout(ctx, { ...l, lines: l.lines.slice(0, 1) }, "'Rubik', sans-serif", Math.round(s * 0.058), 0, top, c.ink); ctx.globalAlpha = 1;
    top += s * 0.09;
  }
  const bottom = -L - s * 0.17;
  const { layout, size } = await fitText(ctx, n.text, f.family, inner, bottom - top, Math.round(s * 0.11 * f.scale), Math.round(s * 0.045));
  const shown = { ...layout, lines: layout.lines.slice(0, Math.floor((bottom - top) / layout.lineH)) };
  const textH = shown.lines.length * layout.lineH;
  drawLayout(ctx, shown, f.family, size, 0, top + (bottom - top - textH) / 2, c.ink);
  const from = n.from ? `— ${n.from}` : '— מישהו שמעריך אותך 💛';
  const fl = await richLayout(ctx, from, "'Rubik', sans-serif", Math.round(s * 0.052), inner);
  ctx.globalAlpha = 0.8;
  drawLayout(ctx, { ...fl, lines: fl.lines.slice(0, 1) }, "'Rubik', sans-serif", Math.round(s * 0.052), -s * 0.08, -L - s * 0.12, c.ink);
  ctx.globalAlpha = 1;
  // sticker in the corner
  if (n.sticker) {
    const e = n.sticker.replace(/^[fn]:/, '');
    const img = await emojiImg(e);
    if (img) { ctx.save(); ctx.translate(L + s * 0.06, -L - s * 0.06); ctx.rotate(-0.17); ctx.drawImage(img, -s * 0.13, -s * 0.13, s * 0.26, s * 0.26); ctx.restore(); }
  }
  ctx.restore();
}

// ---------------------------------------------------------------- the whole poster
export async function renderPoster(board, notes, { seed = Date.now(), themeIndex, weekly = false, logo = '' } = {}) {
  const r = rng(seed);
  const theme = THEMES[themeIndex ?? Math.floor(r() * THEMES.length)];
  const list = [...notes].sort((a, b) => a.createdAt - b.createdAt);
  const n = list.length;
  const cols = n <= 1 ? 1 : n <= 4 ? 2 : n <= 9 ? 3 : n <= 16 ? 4 : 5;
  const W = 1600;
  const margin = 90;
  const gap = theme.note === 'polaroid' ? 70 : 56;
  const s = Math.min(520, Math.floor((W - margin * 2 - gap * (cols - 1)) / cols));
  const rows = Math.ceil(n / cols);
  const logoImg = logo ? await loadImg(logo) : null;
  const shift = logoImg ? 230 : 0; // room for the logo above the headline
  const head = 430 + shift;
  const noteH = theme.note === 'polaroid' ? s * 1.08 : s;
  const H = Math.max(1100, head + rows * (noteH + gap) + 190);
  await loadFonts([theme.title, ...list.map((x) => fontOf(x.font).family), "'Rubik', sans-serif"]);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  await theme.bg(ctx, W, H, r);

  // logo – on a soft white badge so it shows on every background
  if (logoImg) {
    const max = 190;
    const k = Math.min(max / logoImg.width, max / logoImg.height);
    const lw = logoImg.width * k;
    const lh = logoImg.height * k;
    const bw = lw + 48;
    const bh = lh + 36;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.18)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    roundRect(ctx, W / 2 - bw / 2, 40, bw, bh, 26); ctx.fill();
    ctx.restore();
    ctx.drawImage(logoImg, W / 2 - lw / 2, 40 + (bh - lh) / 2, lw, lh);
  }
  ctx.save();
  ctx.translate(0, shift);
  // header
  ctx.textAlign = 'center';
  ctx.direction = 'rtl';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = theme.sub;
  ctx.font = `44px 'Rubik', sans-serif`;
  const headline = HEADLINES[Math.floor(r() * HEADLINES.length)];
  const hl = await richLayout(ctx, headline, "'Rubik', sans-serif", 44, W - 200);
  drawLayout(ctx, hl, "'Rubik', sans-serif", 44, W / 2, 70, theme.sub);
  const titleSize = board.name.length > 26 ? 92 : 120;
  ctx.font = `${theme.titleWeight || ''}${titleSize}px ${theme.title}`;
  ctx.fillStyle = theme.titleColor;
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(0,0,0,.18)'; ctx.shadowOffsetY = 4; ctx.shadowBlur = 8;
  ctx.fillText(board.name, W / 2, 250, W - 160);
  ctx.shadowColor = 'transparent';
  const date = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: board.tz || 'Asia/Jerusalem' }).format(new Date());
  let heb = '';
  try { heb = new Intl.DateTimeFormat('he-IL-u-ca-hebrew', { day: 'numeric', month: 'long', timeZone: board.tz || 'Asia/Jerusalem' }).format(new Date()); } catch { /* old browser */ }
  ctx.font = `38px 'Rubik', sans-serif`;
  ctx.fillStyle = theme.accent;
  ctx.fillText(`${n} מילים טובות ${weekly ? 'השבוע' : 'היום'} · ${heb ? `${heb} · ` : ''}${date}`, W / 2, 330);
  ctx.restore();

  // notes – centered rows
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / cols);
    const inRow = Math.min(cols, n - row * cols);
    const col = i % cols;
    const rowW = inRow * s + (inRow - 1) * gap;
    const x = W / 2 + rowW / 2 - (col + 1) * s - col * gap; // right to left
    const y = head + row * (noteH + gap) + (r() * 16 - 8);
    await drawNote(ctx, list[i], theme, x, y, s, r);
  }

  // footer
  ctx.textAlign = 'center';
  ctx.direction = 'rtl';
  ctx.font = `600 52px 'Karantina', 'Rubik', cursive`;
  ctx.fillStyle = theme.titleColor;
  ctx.globalAlpha = 0.9;
  ctx.fillText('מילה טובה – כח גדול!', W / 2, H - 70);
  ctx.globalAlpha = 1;
  return { canvas, theme: theme.name };
}
export const POSTER_THEMES = THEMES.length;

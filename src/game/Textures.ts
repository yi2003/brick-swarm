import { CanvasTexture, MirroredRepeatWrapping, RepeatWrapping, SRGBColorSpace } from 'three';

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!] as const;
}

export function texture(c: HTMLCanvasElement, repeat?: 'repeat' | 'mirror') {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = repeat === 'mirror' ? MirroredRepeatWrapping : RepeatWrapping;
  return t;
}

// Chunky molded lettering, drawn as thick round strokes so it looks the same on every machine without a font file.
const GLYPHS: Record<string, string> = {
  '0': 'M.3 .1C.56 .1 .56 .9 .3 .9C.04 .9 .04 .1 .3 .1Z',
  '1': 'M.14 .28L.34 .1V.9',
  '2': 'M.1 .3C.1 .02 .52 .02 .52 .32C.52 .52 .1 .7 .1 .9H.53',
  '3': 'M.1 .12H.5L.28 .42C.6 .42 .6 .9 .28 .9C.18 .9 .12 .86 .08 .78',
  '4': 'M.42 .9V.1L.07 .66H.56',
  '5': 'M.5 .1H.16L.13 .46C.3 .36 .53 .42 .53 .64C.53 .92 .2 .98 .08 .8',
  '6': 'M.46 .1C.2 .26 .09 .44 .09 .64C.09 .98 .52 .98 .52 .65C.52 .38 .16 .38 .1 .62',
  '7': 'M.08 .1H.52L.24 .9',
  '8': 'M.3 .47C.06 .47 .06 .1 .3 .1C.54 .1 .54 .47 .3 .47C.02 .47 .02 .9 .3 .9C.58 .9 .58 .47 .3 .47Z',
  '9': 'M.15 .9C.41 .74 .52 .56 .52 .36C.52 .02 .09 .02 .09 .35C.09 .62 .45 .62 .51 .38',
  '+': 'M.3 .26V.78M.04 .52H.56',
  '×': 'M.08 .32L.5 .74M.5 .32L.08 .74',
  '−': 'M.04 .52H.56',
  '÷': 'M.04 .52H.56M.3 .24V.25M.3 .79V.8',
};

export function drawGlyphs(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, height: number, fill: string, outline?: string, weight = 0.19) {
  const advance = 0.76;
  const width = (text.length - 1) * advance + 0.6;
  ctx.save();
  ctx.translate(cx - (width * height) / 2, cy - height / 2);
  ctx.scale(height, height);
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const pass of outline ? [outline, fill] : [fill]) {
    ctx.strokeStyle = pass;
    ctx.lineWidth = pass === fill ? weight : weight + 0.17;
    ctx.save();
    for (const ch of text) {
      ctx.stroke(new Path2D(GLYPHS[ch]));
      ctx.translate(advance, 0);
    }
    ctx.restore();
  }
  ctx.restore();
}

/** Long wavy grain running along the canvas's x axis. */
export function paintGrain(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, base: string, dark: string, seed: number, density = 1) {
  const r = rng(seed);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = base;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = dark;
  const lines = (h / 3.2) * density;
  for (let i = 0; i < lines; i++) {
    const y0 = y + r() * h;
    const amp = 1 + r() * h * 0.02;
    const f = (0.6 + r() * 1.8) / w;
    const ph = r() * 7;
    ctx.globalAlpha = 0.03 + r() * r() * 0.2;
    ctx.lineWidth = 0.6 + r() * 2.4;
    ctx.beginPath();
    for (let k = 0; k <= 24; k++) {
      const px = x + (k / 24) * w;
      const py = y0 + Math.sin((px - x) * f * 6.283 + ph) * amp + Math.sin((px - x) * f * 17 + ph * 2) * amp * 0.25;
      if (k) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();
}

export function deskTexture(base: string, dark: string, seed: number) {
  const [c, ctx] = canvas(2048, 2048);
  const r = rng(seed);
  const boards = 5;
  const bh = 2048 / boards;
  for (let i = 0; i < boards; i++) {
    paintGrain(ctx, 0, i * bh, 2048, bh, base, dark, seed + i * 31, 1.1);
    ctx.globalAlpha = r() * 0.14;
    ctx.fillStyle = r() > 0.5 ? dark : '#fff2d8';
    ctx.fillRect(0, i * bh, 2048, bh);
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = dark;
    ctx.fillRect(0, i * bh - 1.5, 2048, 3);
    ctx.globalAlpha = 1;
  }
  return texture(c, 'mirror');
}

/** A chunky over-under weave with a striped border colour. */
export function rugTexture(colors: string[], seed: number) {
  const [c, ctx] = canvas(1024, 1024);
  const r = rng(seed);
  const n = 64;
  const s = 1024 / n;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const band = Math.floor(j / 8) % colors.length;
      ctx.fillStyle = colors[(i + j) % 2 ? band : 0];
      ctx.fillRect(i * s, j * s, s, s);
      const over = (i + j) % 2 === 0;
      ctx.fillStyle = `rgba(60,30,20,${0.14 + r() * 0.12})`;
      if (over) ctx.fillRect(i * s, j * s + s * 0.82, s, s * 0.18);
      else ctx.fillRect(i * s + s * 0.82, j * s, s * 0.18, s);
      ctx.fillStyle = `rgba(255,255,255,${0.08 + r() * 0.12})`;
      if (over) ctx.fillRect(i * s, j * s + s * 0.1, s, s * 0.22);
      else ctx.fillRect(i * s + s * 0.1, j * s, s * 0.22, s);
    }
  return texture(c, 'repeat');
}

/** Lane floors: one tile covers the full lane width and 8 units of length. */
export function floorTexture(kind: 'planks' | 'sticks' | 'plate' | 'blocks' | 'tiles' | 'playfield' | 'moon' | 'sky', seed: number) {
  const [c, ctx] = canvas(1024, 1024);
  const r = rng(seed);
  if (kind === 'plate') {
    ctx.fillStyle = '#7ccf8a';
    ctx.fillRect(0, 0, 1024, 1024);
    const n = 16;
    const s = 1024 / n;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = (i + 0.5) * s;
        const y = (j + 0.5) * s;
        ctx.fillStyle = 'rgba(20,80,50,.32)';
        ctx.beginPath();
        ctx.arc(x + 4, y + 6, s * 0.31, 0, 7);
        ctx.fill();
        ctx.fillStyle = '#8bdb98';
        ctx.beginPath();
        ctx.arc(x, y, s * 0.3, 0, 7);
        ctx.fill();
        ctx.strokeStyle = 'rgba(235,255,238,.75)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, y, s * 0.27, 3.4, 5.2);
        ctx.stroke();
      }
    return texture(c, 'repeat');
  }
  if (kind === 'tiles') {
    const n = 6;
    const s = 1024 / n;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = (i + j) % 2 ? '#fdf6e6' : '#a9dcd3';
        ctx.fillRect(i * s, j * s, s, s);
        ctx.fillStyle = `rgba(90,60,30,${r() * 0.05})`;
        ctx.fillRect(i * s, j * s, s, s);
        ctx.strokeStyle = 'rgba(255,255,255,.7)';
        ctx.lineWidth = 5;
        ctx.strokeRect(i * s + 9, j * s + 9, s - 18, s - 18);
        ctx.strokeStyle = 'rgba(120,96,70,.45)';
        ctx.lineWidth = 6;
        ctx.strokeRect(i * s, j * s, s, s);
      }
    return texture(c, 'repeat');
  }
  if (kind === 'playfield') {
    ctx.fillStyle = '#8fd0ea';
    ctx.fillRect(0, 0, 1024, 1024);
    // Sunburst panels, lane arrows and score lamps, like the printed board of a pinball table.
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 ? '#a7dcf0' : '#7fc4e2';
      ctx.fillRect(i * 128, 0, 128, 1024);
    }
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const [x, color] of [[200, '#fff3b8'], [512, '#ffd6e8'], [824, '#fff3b8']] as const)
      for (let k = 0; k < 3; k++) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 26;
        ctx.beginPath();
        ctx.moveTo(x - 62, 250 + k * 86);
        ctx.lineTo(x, 190 + k * 86);
        ctx.lineTo(x + 62, 250 + k * 86);
        ctx.stroke();
      }
    for (let i = 0; i < 9; i++) {
      const x = 96 + i * 104;
      const y = 720 + Math.abs(i - 4) * 34;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x, y, 34, 0, 7);
      ctx.fill();
      ctx.fillStyle = ['#ffcf2e', '#ff7fb5', '#7de0a8'][i % 3];
      ctx.beginPath();
      ctx.arc(x, y, 24, 0, 7);
      ctx.fill();
    }
    return texture(c, 'repeat');
  }
  if (kind === 'moon') {
    ctx.fillStyle = '#cfd6e6';
    ctx.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 700; i++) {
      ctx.fillStyle = r() > 0.5 ? 'rgba(255,255,255,.25)' : 'rgba(110,120,160,.16)';
      ctx.beginPath();
      ctx.arc(r() * 1024, r() * 1024, 2 + r() * 9, 0, 7);
      ctx.fill();
    }
    for (let i = 0; i < 15; i++) {
      const size = 26 + r() * 74;
      // Kept clear of the edges so a crater is never cut where the tile repeats.
      const x = size + r() * (1024 - size * 2);
      const y = size + r() * (1024 - size * 2);
      for (const [d, k, color] of [[0, 1.16, '#e6ebf5'], [5, 1, '#aab4cd'], [9, 0.8, '#bcc5da']] as const) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(x + d * 0.4, y + d, size * k, size * k * 0.86, 0, 0, 7);
        ctx.fill();
      }
    }
    return texture(c, 'repeat');
  }
  if (kind === 'sky') {
    // Cloud-white & ice-blue ceramic toy-brick tiles for the floating Sky Island lane.
    ctx.fillStyle = '#edf7ff';
    ctx.fillRect(0, 0, 1024, 1024);
    const n = 8;
    const s = 1024 / n;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = (i + j) % 2 === 0 ? '#f6fbff' : '#e4f2fe';
        ctx.fillRect(i * s + 3, j * s + 3, s - 6, s - 6);
        ctx.strokeStyle = 'rgba(92,168,225,.22)';
        ctx.lineWidth = 4;
        ctx.strokeRect(i * s + 2, j * s + 2, s - 4, s - 4);
      }
    }
    // Delicate sky-cloud sheen puffs baked subtly across the deck.
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = r() > 0.4 ? 'rgba(255,255,255,.32)' : 'rgba(130,205,255,.12)';
      ctx.beginPath();
      ctx.arc(r() * 1024, r() * 1024, 12 + r() * 34, 0, 7);
      ctx.fill();
    }
    return texture(c, 'repeat');
  }
  const tones = { planks: ['#f3d9ad', '#eccd9b', '#f6e0ba'], sticks: ['#f4dcb0', '#efd09c', '#f8e6c4', '#e9c48c'], blocks: ['#f0cf9c', '#e6bd84', '#f5dcb2'] }[kind];
  if (kind === 'planks') {
    // Long boards running up the lane.
    ctx.translate(1024, 0);
    ctx.rotate(Math.PI / 2);
    const n = 6;
    for (let i = 0; i < n; i++) {
      paintGrain(ctx, 0, (i * 1024) / n, 1024, 1024 / n, tones[i % 3], '#a8713a', seed + i, 0.8);
      ctx.fillStyle = 'rgba(110,65,25,.42)';
      ctx.fillRect(0, (i * 1024) / n - 2, 1024, 4);
    }
  } else {
    const n = kind === 'sticks' ? 11 : 4;
    const h = 1024 / n;
    for (let i = 0; i < n; i++) {
      paintGrain(ctx, 0, i * h, 1024, h, tones[Math.floor(r() * tones.length)], '#a8713a', seed + i, 0.9);
      ctx.fillStyle = 'rgba(95,55,20,.55)';
      ctx.fillRect(0, i * h - 3, 1024, 6);
      ctx.fillStyle = 'rgba(255,250,232,.5)';
      ctx.fillRect(0, i * h + 4, 1024, 3);
    }
  }
  return texture(c, 'repeat');
}

/** Four columns: three printed expressions and a plain white cell. Soldiers on the top row, monsters below. */
export function faceAtlas() {
  const [c, ctx] = canvas(1024, 512);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 1024, 512);
  ctx.lineCap = 'round';
  const ink = '#12233a';
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.translate(i * 256 + 128, 128);
    ctx.strokeStyle = ctx.fillStyle = ink;
    ctx.lineWidth = 15;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      if (i === 2 && s === 1) {
        ctx.moveTo(30, -18);
        ctx.lineTo(70, -18);
        ctx.stroke();
      } else {
        ctx.ellipse(s * 48, -20, 17, 23, 0, 0, 7);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(s * 48 + 6, -28, 7, 0, 7);
        ctx.fill();
        ctx.fillStyle = ink;
      }
      ctx.beginPath();
      ctx.moveTo(s * 72, i === 1 ? -72 : -66);
      ctx.lineTo(s * 30, i === 1 ? -54 : -66);
      ctx.stroke();
    }
    ctx.beginPath();
    if (i === 1) {
      ctx.moveTo(-34, 48);
      ctx.lineTo(34, 48);
      ctx.stroke();
    } else {
      ctx.arc(0, 26, 42, 0.25, Math.PI - 0.25);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.translate(i * 256 + 128, 384);
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#ffd21f';
      ctx.beginPath();
      ctx.arc(s * 52, -34, 36, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#1b0a26';
      ctx.beginPath();
      ctx.arc(s * 46, -28, 15 + i * 2, 0, 7);
      ctx.fill();
      ctx.strokeStyle = '#1b0a26';
      ctx.lineWidth = 20;
      ctx.beginPath();
      ctx.moveTo(s * 96, -88);
      ctx.lineTo(s * 16, -56);
      ctx.stroke();
    }
    ctx.fillStyle = '#1b0a26';
    ctx.beginPath();
    ctx.roundRect(-84, 24, 168, 70, 22);
    ctx.fill();
    ctx.fillStyle = '#fff';
    const teeth = 4 + i;
    for (let k = 0; k < teeth; k++) {
      const x = -72 + (k * 144) / teeth;
      const w = 144 / teeth;
      ctx.beginPath();
      ctx.moveTo(x, 26);
      ctx.lineTo(x + w, 26);
      ctx.lineTo(x + w / 2, 62);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x, 92);
      ctx.lineTo(x + w, 92);
      ctx.lineTo(x + w / 2, 66);
      ctx.fill();
    }
    ctx.restore();
  }
  return texture(c);
}

export function paintCrate(ctx: CanvasRenderingContext2D, value: number, heat: number) {
  const s = ctx.canvas.width;
  paintGrain(ctx, 0, 0, s, s, '#eec189', '#9a5d28', 5, 0.7);
  ctx.strokeStyle = '#c98745';
  ctx.lineWidth = s * 0.09;
  ctx.strokeRect(s * 0.045, s * 0.045, s * 0.91, s * 0.91);
  ctx.strokeStyle = 'rgba(105,55,18,.6)';
  ctx.lineWidth = s * 0.012;
  ctx.strokeRect(s * 0.1, s * 0.1, s * 0.8, s * 0.8);
  if (heat > 0) {
    ctx.fillStyle = `rgba(255,120,40,${heat * 0.45})`;
    ctx.fillRect(0, 0, s, s);
  }
  drawGlyphs(ctx, String(value), s / 2, s / 2, s * (value > 9 ? 0.5 : 0.6), '#40210d', '#ffe9c4', 0.2);
}

export function paintHpBar(ctx: CanvasRenderingContext2D, hp: number, max: number) {
  const { width: w, height: h } = ctx.canvas;
  ctx.clearRect(0, 0, w, h);
  const y = h * 0.52;
  const bh = h * 0.4;
  ctx.fillStyle = '#2a1018';
  ctx.beginPath();
  ctx.roundRect(4, y, w - 8, bh, bh / 2);
  ctx.fill();
  const f = Math.max(0, hp / max);
  if (f > 0) {
    const g = ctx.createLinearGradient(0, y, 0, y + bh);
    g.addColorStop(0, '#ff6a5c');
    g.addColorStop(0.5, '#f0262b');
    g.addColorStop(1, '#b80f22');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(12, y + 8, Math.max(bh - 16, (w - 24) * f), bh - 16, bh / 2 - 8);
    ctx.fill();
  }
  drawGlyphs(ctx, String(Math.max(0, Math.ceil(hp))), w / 2, h * 0.36, h * 0.56, '#fff', '#2a1018', 0.2);
}

export function labelTexture(text: string) {
  const [c, ctx] = canvas(512, 256);
  drawGlyphs(ctx, text, 256, 128, 200, '#fff', '#16213d', 0.2);
  return texture(c);
}

export function railTexture() {
  const [c, ctx] = canvas(512, 1024);
  paintGrain(ctx, 0, 0, 512, 1024, '#dca866', '#8d5522', 77, 0.7);
  ctx.fillStyle = 'rgba(90,48,16,.75)';
  ctx.fillRect(96, 0, 46, 1024);
  ctx.fillRect(370, 0, 46, 1024);
  ctx.fillStyle = 'rgba(255,236,196,.55)';
  ctx.fillRect(142, 0, 8, 1024);
  ctx.fillRect(416, 0, 8, 1024);
  // Speed chevrons point up the lane.
  ctx.strokeStyle = '#fff6df';
  ctx.lineWidth = 34;
  ctx.lineCap = ctx.lineJoin = 'round';
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(196, i * 256 + 160);
    ctx.lineTo(256, i * 256 + 100);
    ctx.lineTo(316, i * 256 + 160);
    ctx.stroke();
  }
  return texture(c, 'repeat');
}

// Desk Cat sprite frames, drawn in code on a 32x32 pixel grid.
// Works in Node (for the preview sheet) and in the browser (renderer).
(function (root) {
  'use strict';

  const W = 32, H = 32;

  // Palette index -> colour. 0 is transparent.
  const PALETTE = [
    null,       // 0 transparent
    '#1E1915',  // 1 outline
    '#7A6650',  // 2 tabby base
    '#2E2620',  // 3 tabby stripes
    '#FFFFFF',  // 4 white
    '#E6E0D8',  // 5 white shading
    '#C98A4B',  // 6 ginger patch
    '#B8B04A',  // 7 eyes
    '#15110E',  // 8 pupils
    '#F2A0A8',  // 9 nose / inner ear / beans
    '#F4A6C0',  // 10 collar
    '#0A0A0A',  // 11 tag / bean spots
    '#5B8FD6',  // 12 bowl
    '#3E6DB0',  // 13 bowl shade
    '#A8DDF5',  // 14 water
    '#8F7A62',  // 15 tabby highlight
    '#D07A86',  // 16 mouth pink (darker)
  ];
  const _ = 0, O = 1, B = 2, S = 3, Wh = 4, Sh = 5, G = 6, E = 7, P = 8, N = 9, C = 10, T = 11;
  const BL = 12, BD = 13, WA = 14, HL = 15, M = 16;

  // ---------- grid helpers ----------
  function grid(w = W, h = H) { return { w, h, d: new Uint8Array(w * h) }; }
  function get(g, x, y) { return (x < 0 || y < 0 || x >= g.w || y >= g.h) ? -1 : g.d[y * g.w + x]; }
  function px(g, x, y, c) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < g.w && y < g.h) g.d[y * g.w + x] = c; }
  function rect(g, x0, y0, x1, y1, c) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) px(g, x, y, c); }
  // filled ellipse, optional rotation (radians) and an "only over" filter
  function ell(g, cx, cy, rx, ry, c, opt = {}) {
    const a = opt.angle || 0, ca = Math.cos(a), sa = Math.sin(a);
    const r = Math.ceil(Math.max(rx, ry)) + 1;
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        const dx = x - cx, dy = y - cy;
        const u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
        if ((u * u) / (rx * rx) + (v * v) / (ry * ry) <= 1) {
          if (opt.over && !opt.over.includes(get(g, x, y))) continue;
          px(g, x, y, c);
        }
      }
  }
  function line(g, x0, y0, x1, y1, c, over) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      if (!over || over.includes(get(g, x0, y0))) px(g, x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  // paint pixels from a list of [x,y] only where colour is in `over`
  function paintOver(g, pts, c, over) { for (const [x, y] of pts) if (!over || over.includes(get(g, x, y))) px(g, x, y, c); }
  // draw a small ascii stamp: chars map to palette via legend
  function stamp(g, ox, oy, rows, legend, flip = false) {
    for (let y = 0; y < rows.length; y++) {
      const row = rows[y];
      for (let i = 0; i < row.length; i++) {
        const ch = row[i];
        if (ch === ' ' || ch === '.') continue;
        const x = flip ? ox + row.length - 1 - i : ox + i;
        px(g, x, oy + y, legend[ch]);
      }
    }
  }
  // dark outline around every filled shape (4-neighbourhood)
  function outline(g) {
    const out = g.d.slice();
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
      if (g.d[y * g.w + x] !== 0) continue;
      const n = [get(g, x - 1, y), get(g, x + 1, y), get(g, x, y - 1), get(g, x, y + 1)];
      if (n.some(v => v > 0 && v !== O)) out[y * g.w + x] = O;
    }
    g.d = out;
    return g;
  }
  function mirror(g) {
    const m = grid(g.w, g.h);
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) m.d[y * g.w + x] = g.d[y * g.w + (g.w - 1 - x)];
    return m;
  }
  function shift(g, dx, dy) {
    const m = grid(g.w, g.h);
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
      const v = get(g, x - dx, y - dy); if (v > 0) m.d[y * g.w + x] = v;
    }
    return m;
  }

  const FUR = [B, HL];

  // ---------- shared parts ----------
  // a paw seen from below: pink beans with black spots
  const PAD = [
    '.w.w.',
    'nwnwn',
    'wwwww',
    'wnnnw',
    'wnknw',
    '.www.',
  ];
  const PAD_LEGEND = { w: Wh, n: N, k: T, s: Sh };
  function padPaw(g, x, y) { stamp(g, x, y, PAD, PAD_LEGEND); }

  // tail as a list of points, thickness 2, stripes alternating, dark tip
  function tail(g, pts, opt = {}) {
    const n = pts.length;
    const tipLen = opt.tip || 3;
    for (let i = 0; i < n; i++) {
      const [x, y] = pts[i];
      let c = (Math.floor(i / 2) % 2 === 0) ? B : S;
      if (i >= n - tipLen) c = S;
      px(g, x, y, c);
      if (opt.thick !== false) {
        const [ox, oy] = opt.dir || [0, 1];
        px(g, x + ox, y + oy, c);
      }
    }
  }

  // ---------- front-facing head ----------
  // cx is the centre line between pixel 15 and 16 when cx = 15.5
  function frontHead(g, cx, cy, o = {}) {
    const eyes = o.eyes || 'open';
    const L = Math.round(cx - 15.5); // integer offset from canonical position
    const X = (x) => x + L, Y = (y) => y + Math.round(cy - 10);
    // ears
    for (const flip of [false, true]) {
      const ear = [
        'b....',
        'bb...',
        'bpb..',
        'bppb.',
        'bbbbb',
      ];
      stamp(g, flip ? X(18) : X(9), Y(1), ear, { b: B, p: N }, flip);
    }
    ell(g, cx, cy, 7.3, 5.6, B);
    // cheek fluff
    px(g, X(8), Y(11), B); px(g, X(23), Y(11), B);
    // forehead M stripes
    paintOver(g, [[X(13), Y(5)], [X(13), Y(6)], [X(14), Y(7)], [X(18), Y(5)], [X(18), Y(6)], [X(17), Y(7)], [X(11), Y(6)], [X(20), Y(6)]], S, FUR);
    // cheek stripes
    paintOver(g, [[X(9), Y(12)], [X(10), Y(13)], [X(22), Y(12)], [X(21), Y(13)]], S, FUR);
    // white blaze up the nose between the eyes
    rect(g, X(15), Y(5), X(16), Y(9), Wh);
    px(g, X(15), Y(4), Wh); px(g, X(16), Y(4), Wh);
    rect(g, X(14), Y(9), X(17), Y(10), Wh);
    // white muzzle and chin
    ell(g, cx, cy + 3.2, 3.6, 2.4, Wh, { over: FUR.concat([Wh, S]) });
    rect(g, X(14), Y(15), X(17), Y(15), Wh);
    // eyes (big, round)
    for (const ex of [X(10), X(18)]) {
      const right = ex === X(18);
      if (eyes === 'open' || eyes === 'wide') {
        stamp(g, ex, Y(8), [
          '.ee.',
          'eeee',
          'eeee',
          '.ee.',
        ], { e: E });
        // pupils looking slightly inward + highlight
        const pxx = right ? ex + 1 : ex + 1;
        rect(g, pxx, Y(9), pxx + 1, Y(10), P);
        if (eyes === 'wide') { rect(g, ex + 1, Y(8), ex + 2, Y(11), P); }
        px(g, pxx, Y(9), Wh);
      } else if (eyes === 'half') {
        stamp(g, ex, Y(8), [
          '....',
          'oooo',
          'eppe',
          '.ee.',
        ], { e: E, p: P, o: O });
      } else if (eyes === 'closed') {
        stamp(g, ex, Y(8), [
          '....',
          '....',
          'o..o',
          '.oo.',
        ], { o: O });
      } else if (eyes === 'happy') {
        stamp(g, ex, Y(8), [
          '....',
          '.oo.',
          'o..o',
          '....',
        ], { o: O });
      }
    }
    // nose and mouth
    rect(g, X(15), Y(12), X(16), Y(12), N);
    px(g, X(15), Y(13), N); px(g, X(16), Y(13), N);
    if (o.mouth === 'open') {
      rect(g, X(15), Y(14), X(16), Y(15), M);
    } else {
      px(g, X(14), Y(14), Sh); px(g, X(17), Y(14), Sh);
    }
    // collar with round black tag
    if (o.collar !== false) {
      rect(g, X(11), Y(16), X(20), Y(16), C);
      px(g, X(12), Y(15), C); px(g, X(19), Y(15), C);
      if (o.tag !== false) {
        stamp(g, X(15), Y(17), ['tt', 'tt'], { t: T });
      }
    }
  }

  // ---------- poses ----------
  function sitFront(o = {}) {
    const g = grid();
    // tail curled round the front on the ground (drawn first, under body)
    const tf = o.tailFlick || 0;
    const tpts = [[18, 29], [19, 29], [20, 29], [21, 29], [22, 29], [23, 29], [24, 29], [25, 29], [26, 28], [27, 27], [27, 26 - tf], [27, 25 - tf], [26, 24 - tf]];
    tail(g, o.tailLeft ? tpts.map(([x, y]) => [31 - x, y]) : tpts, { dir: [0, 1], tip: 3 });
    // body
    ell(g, 15.5, 23.5, 7.2, 7.2, B);
    // haunches
    ell(g, 10, 26, 3.8, 4.2, B);
    ell(g, 21, 26, 3.8, 4.2, B);
    // body stripes
    paintOver(g, [[8, 20], [9, 20], [10, 19], [7, 23], [8, 22], [9, 22], [6, 26], [7, 25], [8, 25], [7, 28], [8, 27],
      [23, 20], [22, 20], [21, 19], [24, 23], [23, 22], [22, 22], [25, 26], [24, 25], [23, 25], [24, 28]], S, FUR);
    // ginger patches: flank (left) and hind leg (right)
    ell(g, 9.5, 23.5, 1.6, 1.3, G, { over: [B, S] });
    ell(g, 22.5, 28, 1.5, 1.2, G, { over: [B, S] });
    // hind paws (white) peeking at sides
    rect(g, 6, 29, 8, 30, Wh); px(g, 7, 30, Sh);
    rect(g, 23, 29, 25, 30, Wh); px(g, 24, 30, Sh);
    // white chest bib, belly
    ell(g, 15.5, 20.5, 4.2, 3.6, Wh);
    rect(g, 13, 22, 18, 27, Wh);
    // front legs and paws
    const lift = o.liftPaw; // 'right' or 'left'
    rect(g, 11, 22, 14, 30, Wh);
    rect(g, 17, 22, 20, 30, Wh);
    // separation between legs and toe lines
    for (let y = 24; y <= 30; y++) { px(g, 15, y, Sh); px(g, 16, y, Sh); }
    px(g, 12, 30, Sh); px(g, 13, 30, Sh); px(g, 18, 30, Sh); px(g, 19, 30, Sh);
    px(g, 11, 29, Sh); px(g, 20, 29, Sh);
    // a touch of shading under the bib
    px(g, 12, 22, Sh); px(g, 19, 22, Sh);
    if (lift) {
      // clear the lifted leg back to body and add raised pad
      const lx = lift === 'right' ? 17 : 11;
      rect(g, lx, 24, lx + 3, 30, B);
      rect(g, lx, 24, lx + 3, 26, Wh);
      for (let y = 27; y <= 30; y++) px(g, lift === 'right' ? lx + 3 : lx, y, B);
      ell(g, lift === 'right' ? 18.5 : 12.5, 27.5, 1.6, 1.4, Wh, { over: [B] });
    }
    frontHead(g, 15.5, 10 + (o.headDy || 0), o);
    if (lift && o.pad) {
      // raised paw against the screen, beans showing
      const right = lift === 'right';
      const px0 = right ? 23 : 4, py0 = o.padY || 10;
      // foreleg from the shoulder up to the raised paw
      for (let t = 0; t <= 1.0001; t += 0.1) {
        const x = Math.round((right ? 19 : 12) + t * ((right ? 24 : 5) - (right ? 19 : 12)));
        const y = Math.round(21 + t * (py0 + 5 - 21));
        rect(g, x, y, x + 2, y + 1, Wh);
      }
      padPaw(g, px0, py0);
    }
    return outline(g);
  }

  function loafFront(o = {}) {
    const g = grid();
    // tail wrapped along the front
    tail(g, [[17, 29], [18, 29], [19, 29], [20, 29], [21, 29], [22, 29], [23, 29], [24, 29], [25, 29], [26, 29], [27, 28], [28, 28]], { dir: [0, 1], tip: 3 });
    const br = o.breathe ? 0.4 : 0;
    ell(g, 15.5, 25, 10, 5.5 + br, B);
    paintOver(g, [[7, 22], [8, 23], [6, 26], [7, 27], [24, 22], [23, 23], [25, 26], [24, 27], [9, 21], [22, 21]], S, FUR);
    ell(g, 8.5, 25.5, 1.8, 1.4, G, { over: [B, S] });
    ell(g, 23, 27.5, 1.6, 1.2, G, { over: [B, S] });
    // white chest and tucked paws peeking
    ell(g, 15.5, 24, 3.4, 2.6, Wh);
    rect(g, 12, 27, 14, 28, Wh); rect(g, 17, 27, 19, 28, Wh);
    px(g, 13, 28, Sh); px(g, 18, 28, Sh);
    px(g, 15, 26, Sh); px(g, 16, 26, Sh);
    frontHead(g, 15.5, 15, o);
    return outline(g);
  }

  function sleepCurl(o = {}) {
    const g = grid();
    const br = o.breathe ? 1 : 0;
    // body ball (rises a pixel when breathing in)
    ell(g, 18.5, 24 - br / 2, 10.5, 6 + br / 2, B);
    // hind thigh
    ell(g, 24, 26, 4, 3.6, B);
    // bold back stripes
    for (const [x0, y0] of [[11, 19], [14, 18], [17, 18], [20, 18], [23, 19], [26, 21]]) {
      const yy = y0 - (br ? 1 : 0);
      paintOver(g, [[x0, yy], [x0, yy + 1], [x0 + 1, yy + 2]], S, FUR);
    }
    paintOver(g, [[21, 25], [22, 26], [26, 27], [27, 28]], S, FUR);
    // ginger patches: flank and hind leg
    ell(g, 16.5, 22, 2.2, 1.3, G, { over: [B] });
    ell(g, 24.5, 26.5, 1.8, 1.4, G, { over: [B, S] });
    // white belly edge and tucked hind paw
    rect(g, 12, 28, 20, 29, Wh);
    rect(g, 25, 29, 28, 29, Wh); px(g, 26, 29, Sh);
    // head on the left, side-on, tucked low with eyes shut
    const hg = grid();
    sideHead(hg, 24, 13, { eyes: 'closed' });
    const sh = shift(mirror(outline(hg)), 3, 12);
    for (let i = 0; i < g.d.length; i++) if (sh.d[i]) g.d[i] = sh.d[i];
    // white front paw curled under the chin
    rect(g, 4, 29, 10, 30, Wh); px(g, 6, 30, Sh); px(g, 8, 30, Sh);
    // tail wrapping round the front, dark tip near her nose
    tail(g, [[29, 27], [29, 28], [28, 29], [27, 30], [26, 30], [25, 30], [24, 30], [23, 30], [22, 30], [21, 30], [20, 30], [19, 30], [18, 30], [17, 30], [16, 30], [15, 30], [14, 30], [13, 30], [12, 30]], { thick: false, tip: 3 });
    return outline(g);
  }

  // ---------- side view (facing right) ----------
  function sideHead(g, cx, cy, o = {}) {
    const X = (x) => Math.round(x + cx - 24), Y = (y) => Math.round(y + cy - 13);
    // ears
    stamp(g, X(20), Y(5), ['b...', 'bb..', 'bbb.', 'bbbb'], { b: B });
    stamp(g, X(25), Y(5), ['...b', '..pb', '.ppb', 'bbbb'], { b: B, p: N });
    ell(g, cx, cy, 5.3, 4.6, B);
    // forehead and cheek stripes
    paintOver(g, [[X(22), Y(9)], [X(23), Y(10)], [X(24), Y(9)], [X(20), Y(11)], [X(21), Y(14)], [X(22), Y(15)], [X(20), Y(13)]], S, FUR);
    // blaze on the front edge
    rect(g, X(28), Y(9), X(28), Y(12), Wh);
    // muzzle + chin
    ell(g, cx + 3.5, cy + 2.6, 2.6, 2.1, Wh, { over: FUR.concat([0, S, Wh]) });
    px(g, X(29), Y(13), Wh); px(g, X(29), Y(14), Wh); px(g, X(30), Y(15), Wh);
    // nose
    px(g, X(30), Y(14), N); px(g, X(29), Y(14), N);
    if (o.mouth === 'open') { rect(g, X(28), Y(16), X(29), Y(17), M); }
    // eye
    const eyes = o.eyes || 'open';
    if (eyes === 'open') {
      stamp(g, X(25), Y(10), ['.ee', 'eep', 'eep', '.ee'], { e: E, p: P });
      px(g, X(26), Y(11), Wh);
    } else if (eyes === 'closed') {
      stamp(g, X(24), Y(10), ['....', '....', 'o..o', '.oo.'], { o: O });
    } else if (eyes === 'happy') {
      stamp(g, X(25), Y(10), ['...', '.o.', 'o.o', '...'], { o: O });
    }
    // collar + tag
    if (o.collar !== false) {
      rect(g, X(20), Y(16), X(21), Y(18), C);
      px(g, X(22), Y(17), C);
      if (o.tag !== false) stamp(g, X(22), Y(18), ['tt', 'tt'], { t: T });
    }
  }

  // walk frame: phase 0..3
  function sideWalk(phase) {
    const g = grid();
    const bob = (phase % 2 === 1) ? -1 : 0;
    // legs: [front A, front B, hind A, hind B] x offsets and lift
    const cyc = [
      { fa: 16, fb: 21, ha: 5, hb: 10, la: 0, lb: 0 },
      { fa: 18, fb: 20, ha: 7, hb: 9, la: 1, lb: 0 },
      { fa: 21, fb: 16, ha: 10, hb: 5, la: 0, lb: 0 },
      { fa: 20, fb: 18, ha: 9, hb: 7, la: 0, lb: 1 },
    ][phase];
    const legTop = 24 + bob;
    // far legs (shaded) first
    rect(g, cyc.fb, legTop, cyc.fb + 1, 29 - cyc.lb, Sh);
    rect(g, cyc.hb, legTop, cyc.hb + 1, 27 - cyc.lb, B);
    rect(g, cyc.hb, 28 - cyc.lb, cyc.hb + 1, 29 - cyc.lb, Sh);
    // tail (up, question-mark curve)
    const tw = phase % 2;
    tail(g, [[5, 19 + bob], [4, 18 + bob], [3, 17 + bob], [3, 16 + bob], [2, 15 + bob], [2, 14 + bob], [2, 13 + bob], [2, 12 + bob], [3, 11 + bob], [3, 10 + bob], [4 + tw, 9 + bob], [5 + tw, 9 + bob]], { dir: [1, 0], tip: 3 });
    // body
    ell(g, 13.5, 20.5 + bob, 9, 4.6, B);
    // thigh
    ell(g, 8, 22 + bob, 3.6, 3.4, B);
    // back stripes
    for (const x of [8, 11, 14, 17]) paintOver(g, [[x, 16 + bob], [x, 17 + bob], [x - 1, 18 + bob], [x - 1, 19 + bob], [x - 2, 20 + bob]], S, [B]);
    // ginger: flank patch and hind leg patch
    ell(g, 13.5, 20 + bob, 2.2, 1.4, G, { over: [B, S] });
    ell(g, 7.5, 23 + bob, 1.6, 1.4, G, { over: [B, S] });
    // white chest and belly
    ell(g, 21, 21 + bob, 2.6, 3.4, Wh, { over: [B, S, G] });
    rect(g, 10, 24 + bob, 19, 25 + bob, Wh);
    for (let x = 10; x <= 19; x++) { if (get(g, x, 25 + bob) === Wh && get(g, x, 26 + bob) === 0) px(g, x, 25 + bob, Wh); }
    // near legs
    rect(g, cyc.fa, legTop, cyc.fa + 1, 29 - cyc.la, Wh);
    px(g, cyc.fa + 2, 29 - cyc.la, Wh);
    rect(g, cyc.ha, legTop, cyc.ha + 1, 27 - cyc.la, B);
    rect(g, cyc.ha, 28 - cyc.la, cyc.ha + 2, 29 - cyc.la, Wh);
    px(g, cyc.fb + 2, 29 - cyc.lb, Sh);
    sideHead(g, 24, 13 + bob, {});
    return shift(outline(g), 0, 1);
  }

  function stretch(stage) {
    const g = grid();
    if (stage === 0) return sideWalk(0);
    const deep = stage >= 2;
    // hind legs straight up, butt high
    rect(g, 5, 18, 6, 29, B); rect(g, 8, 18, 9, 29, B);
    rect(g, 5, 28, 7, 29, Wh); rect(g, 8, 28, 10, 29, Wh);
    // tail straight up with slight curl
    tail(g, [[5, 15], [4, 14], [4, 13], [4, 12], [4, 11], [4, 10], [4, 9], [4, 8], [5, 7], [6, 6], [7, 6]], { dir: [1, 0], tip: 3 });
    // body sloping down to the front
    ell(g, 13, 19.5, 9, 4.3, B, { angle: deep ? 0.42 : 0.3 });
    ell(g, 7.5, 18, 3.6, 3.6, B);
    for (const [x, y] of [[8, 15], [11, 16], [14, 17], [17, 19], [9, 16], [12, 17], [15, 18]]) paintOver(g, [[x, y]], S, FUR);
    ell(g, 12.5, 19.5, 2, 1.3, G, { over: [B, S] });
    ell(g, 7, 19, 1.5, 1.4, G, { over: [B, S] });
    // white belly underside
    line(g, 9, 22, 19, 26, Wh, [B, S, G]);
    line(g, 10, 23, 18, 27, Wh, [B, S, G, 0]);
    // front legs stretched forward along the ground
    const reach = deep ? 30 : 28;
    rect(g, 19, 27, reach - 1, 28, Wh);
    rect(g, 19, 29, reach, 29, Wh);
    px(g, reach, 28, Wh);
    for (let x = 20; x < reach; x += 3) px(g, x, 28, Sh);
    ell(g, 20.5, 25, 2.5, 2.2, Wh);
    rect(g, 20, 25, deep ? 27 : 26, 26, Wh);
    // head low and forward (collar tag hidden under her chin)
    sideHead(g, deep ? 24 : 23, deep ? 20 : 19, { eyes: deep ? 'closed' : 'open', mouth: deep ? 'open' : null, tag: false });
    return outline(g);
  }

  function onBack(phase) {
    const g = grid();
    const w = phase % 2;
    // tail flopped out to the right
    tail(g, [[28, 26], [29, 27], [30, 28], [30, 29], [29, 30], [28, 30], [27, 30]], { thick: false, tip: 3 });
    // legs reaching up (drawn before the body so they sprout from it)
    const fy = 15 + w, fy2 = 13 - w, hy = 12 + w, hy2 = 15 - w;
    const legs = grid();
    rect(legs, 27, hy2 + 5, 29, 23, B); padPaw(legs, 26, hy2);       // far hind leg
    rect(legs, 22, hy + 5, 24, 23, B); padPaw(legs, 21, hy);         // near hind leg
    ell(legs, 23, 19.5, 1.2, 1.6, G, { over: [B] });                 // ginger hind-leg patch
    paintOver(legs, [[22, 20], [24, 18], [27, 22], [29, 21]], S, [B]);
    const front = grid();
    rect(front, 18, fy2 + 5, 20, 23, Wh); padPaw(front, 17, fy2);    // front legs (white)
    rect(front, 13, fy + 5, 15, 23, Wh); padPaw(front, 12, fy);
    for (const L of [outline(legs), outline(front)]) for (let i = 0; i < g.d.length; i++) if (L.d[i]) g.d[i] = L.d[i];
    // body, belly up
    ell(g, 19.5, 25.5, 10, 4.4, B);
    ell(g, 19.5, 24, 8, 2.4, Wh, { over: [B] });
    for (const [x, y] of [[13, 28], [16, 29], [19, 29], [22, 29], [25, 28], [27, 27]]) paintOver(g, [[x, y], [x + 1, y - 1]], S, FUR);
    ell(g, 20, 27.8, 2.2, 1.1, G, { over: [B, S] });
    // head on the left, looking at you
    const hg = grid();
    frontHead(hg, 15.5, 10, { eyes: phase >= 2 ? 'open' : 'happy', mouth: phase === 1 ? 'open' : null, tag: false });
    const sh = shift(hg, -8, 15);
    for (let i = 0; i < g.d.length; i++) {
      if (!sh.d[i]) continue;
      const x = i % W;
      if (g.d[i] && x >= 13 && g.d[i] !== B) continue; // paws stay in front of the head
      g.d[i] = sh.d[i];
    }
    return outline(g);
  }

  function bowlSprite(full = true) {
    const g = grid(14, 8);
    stamp(g, 0, 0, [
      '..............',
      '.aaaaaaaaaaaa.',
      'abwwwwwwwwwwba',
      'abbwwwwwwwwbba',
      '.bbbbbbbbbbbb.',
      '..bbbbbbbbbb..',
      '..dddddddddd..',
      '..............',
    ], { a: BD, b: BL, w: full ? WA : BL, d: BD });
    return outline(g);
  }

  function sitWithBowl(o = {}) {
    // cat sits a little left; the bowl is drawn separately in the app
    const g = sitFront(Object.assign({ tailLeft: true }, o));
    if (o.push) {
      // right paw reaching out low to push the bowl
      const p = grid();
      rect(p, 21, 27, 27, 29, Wh);
      px(p, 26, 30, Sh); px(p, 27, 30, Wh); px(p, 26, 29, Sh);
      const po = outline(p);
      for (let i = 0; i < g.d.length; i++) if (po.d[i] && (g.d[i] === 0 || g.d[i] === O || po.d[i] !== O)) g.d[i] = po.d[i];
    }
    return g;
  }

  // ---------- animation table ----------
  function build() {
    const A = {};
    const sitOpen = sitFront({});
    A.sit = { fps: 4, loop: true, frames: [sitOpen, sitOpen, sitOpen, sitOpen, sitOpen, sitOpen, sitFront({ tailFlick: 1 }), sitFront({ tailFlick: 1 }), sitOpen, sitOpen, sitFront({ eyes: 'half' }), sitFront({ eyes: 'closed' }), sitFront({ eyes: 'half' })] };
    A.loaf = { fps: 2, loop: true, frames: [loafFront({ eyes: 'half' }), loafFront({ eyes: 'half', breathe: true }), loafFront({ eyes: 'half' }), loafFront({ eyes: 'closed', breathe: true }), loafFront({ eyes: 'closed' }), loafFront({ eyes: 'half', breathe: true })] };
    A.sleep = { fps: 1.2, loop: true, frames: [sleepCurl({}), sleepCurl({ breathe: true })] };
    const walkR = [0, 1, 2, 3].map(sideWalk);
    A.walkRight = { fps: 8, loop: true, frames: walkR };
    A.walkLeft = { fps: 8, loop: true, frames: walkR.map(mirror) };
    const st = [stretch(0), stretch(1), stretch(2), stretch(2), stretch(1)];
    A.stretchRight = { fps: 3, loop: false, frames: st };
    A.stretchLeft = { fps: 3, loop: false, frames: st.map(mirror) };
    A.paw = { fps: 4, loop: true, frames: [
      sitFront({ liftPaw: 'right', pad: true, padY: 10, eyes: 'wide' }),
      sitFront({ liftPaw: 'right', pad: true, padY: 8, eyes: 'wide' }),
      sitFront({ liftPaw: 'left', pad: true, padY: 10, eyes: 'wide' }),
      sitFront({ liftPaw: 'left', pad: true, padY: 8, eyes: 'wide' }),
    ] };
    A.back = { fps: 4, loop: true, frames: [onBack(0), onBack(1), onBack(0), onBack(1), onBack(2), onBack(3)] };
    A.bowlPush = { fps: 3, loop: false, frames: [sitWithBowl({ push: true }), sitWithBowl({ push: true, eyes: 'happy' })] };
    A.bowlSit = { fps: 3, loop: true, frames: [sitWithBowl({}), sitWithBowl({}), sitWithBowl({}), sitWithBowl({}), sitWithBowl({ eyes: 'half' }), sitWithBowl({ eyes: 'closed' }), sitWithBowl({ eyes: 'half' })] };
    return A;
  }

  const ANIMS = build();
  const BOWL = { full: bowlSprite(true) };

  const api = { W, H, PALETTE, ANIMS, BOWL };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DeskCatSprites = api;
})(typeof window !== 'undefined' ? window : globalThis);

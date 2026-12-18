// Desk Cat renderer: draws the cat and runs her behaviour.
'use strict';
(function () {
  const SP = window.DeskCatSprites;
  const SCALE = 4;
  const SIZE = 32 * SCALE;           // 128 px on screen
  const WALK_SPEED = 70;             // px per second
  const canvas = document.getElementById('stage');
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1;

  // ---------- pre-render frames ----------
  function toCanvas(g) {
    const c = document.createElement('canvas');
    c.width = g.w; c.height = g.h;
    const cx = c.getContext('2d');
    const id = cx.createImageData(g.w, g.h);
    for (let i = 0; i < g.d.length; i++) {
      const col = SP.PALETTE[g.d[i]];
      if (!col) continue;
      id.data[i * 4] = parseInt(col.slice(1, 3), 16);
      id.data[i * 4 + 1] = parseInt(col.slice(3, 5), 16);
      id.data[i * 4 + 2] = parseInt(col.slice(5, 7), 16);
      id.data[i * 4 + 3] = 255;
    }
    cx.putImageData(id, 0, 0);
    return c;
  }
  const ANIM = {};
  for (const [name, a] of Object.entries(SP.ANIMS)) ANIM[name] = { ...a, imgs: a.frames.map(toCanvas) };
  const BOWL_IMG = toCanvas(SP.BOWL.full);

  // ---------- cat state ----------
  const cat = {
    x: 0, homeX: null, facing: 1,
    anim: 'sit', frame: 0, frameT: 0, done: false,
    steps: [], step: null, stepT: 0,
    bowl: 0,           // 0 = hidden, 0..1 = sliding out
    showBowl: false,
    dragging: false,
  };
  let mode = 'chill', phase = 'idle', paused = false, nudge = null;

  function resize() {
    dpr = window.devicePixelRatio || 1;
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    if (cat.homeX == null || cat.homeX > W - SIZE) cat.homeX = Math.max(0, W - SIZE - 140);
    cat.x = Math.min(Math.max(0, cat.x), W - SIZE);
  }
  const groundY = () => H - SIZE - 2;
  const centreX = () => Math.round(W / 2 - SIZE / 2);
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  function setAnim(name) {
    if (cat.anim !== name) { cat.anim = name; cat.frame = 0; cat.frameT = 0; cat.done = false; }
  }
  function walkAnim() { return cat.facing > 0 ? 'walkRight' : 'walkLeft'; }

  // ---------- behaviour as a list of steps ----------
  // step: { anim, dur (s) | until(): bool | once: true, enter(), update(dt), exit() }
  function run(steps) { cat.steps = steps.slice(); nextStep(); }
  function nextStep() {
    cat.step = cat.steps.shift() || null;
    cat.stepT = 0;
    if (!cat.step) { idleChoice(); return; }
    if (cat.step.enter) cat.step.enter();
    if (cat.step.anim) setAnim(typeof cat.step.anim === 'function' ? cat.step.anim() : cat.step.anim);
  }
  function walkTo(target) {
    return {
      enter() { cat.facing = target >= cat.x ? 1 : -1; setAnim(walkAnim()); },
      update(dt) {
        const d = target - cat.x;
        const stepPx = WALK_SPEED * dt;
        if (Math.abs(d) <= stepPx) { cat.x = target; return true; }
        cat.x += Math.sign(d) * stepPx;
        return false;
      },
    };
  }
  const hold = (anim, dur) => ({ anim, dur });
  const forever = (anim) => ({ anim, until: () => false });
  const once = (anim) => ({ anim, once: true });

  function idleChoice() {
    const focusing = mode === 'work' && phase === 'focus';
    if (focusing) {
      // quiet: sleep or loaf only
      run([pick([hold('sleep', rand(40, 120)), hold('loaf', rand(20, 60))])]);
      return;
    }
    const r = Math.random();
    if (r < 0.3) run([hold('sit', rand(6, 15))]);
    else if (r < 0.55) run([hold('loaf', rand(12, 30))]);
    else if (r < 0.75) run([hold('sleep', rand(25, 70))]);
    else {
      // a short walk near her spot, then sit down
      const home = cat.homeX;
      const t = Math.round(Math.min(W - SIZE, Math.max(0, home + rand(-260, 260))));
      run([walkTo(t), hold('sit', rand(3, 6)), walkTo(home), hold('sit', rand(4, 8))]);
    }
  }

  // ---------- nudges ----------
  function nudgeBreak() {
    run([
      hold('sit', 1.2),                                      // she wakes up
      walkTo(centreX()),
      { anim: () => (cat.facing > 0 ? 'stretchRight' : 'stretchLeft'), once: true },
      forever('paw'),                                        // stays until clicked
    ]);
  }
  function breakPlay() {
    run([hold('back', 25), hold('sit', 3)]);
  }
  function nudgeBreakOver() {
    run([hold('sit', 0.8), walkTo(cat.homeX), forever('sit')]);
  }
  function nudgeWater() {
    run([
      hold('sit', 0.6),
      { anim: 'bowlPush', dur: 1.6, enter() { cat.showBowl = true; cat.bowl = 0; }, update(dt) { cat.bowl = Math.min(1, cat.bowl + dt / 1.2); return false; } },
      forever('bowlSit'),
    ]);
  }
  function waterDone() {
    run([{ anim: 'sit', dur: 0.8, update(dt) { cat.bowl = Math.max(0, cat.bowl - dt / 0.6); if (cat.bowl === 0) cat.showBowl = false; return false; } }, hold('sit', 2)]);
  }

  // ---------- messages from main ----------
  window.desk.on((m) => {
    switch (m.type) {
      case 'state': mode = m.mode; phase = m.phase; paused = m.paused; nudge = m.nudge; break;
      case 'nudge':
        nudge = m.kind;
        if (m.kind === 'break') nudgeBreak();
        else if (m.kind === 'breakOver') nudgeBreakOver();
        else if (m.kind === 'water') nudgeWater();
        break;
      case 'nudge-cancel': nudge = null; cat.showBowl = false; idleChoice(); break;
      case 'break-started': phase = 'break'; breakPlay(); break;
      case 'focus-started': phase = 'focus'; run([hold('sit', 1.5), hold('loaf', rand(15, 40))]); break;
      case 'water-done': waterDone(); break;
      case 'chill': phase = 'idle'; idleChoice(); break;
      case 'reset-position': cat.homeX = Math.max(0, W - SIZE - 140); cat.x = cat.homeX; window.desk.saveHome(cat.homeX); break;
    }
  });

  // ---------- hit testing, clicks and dragging ----------
  function currentGrid() {
    const a = SP.ANIMS[cat.anim];
    return a.frames[Math.min(cat.frame, a.frames.length - 1)];
  }
  function overCat(mx, my) {
    const lx = Math.floor((mx - cat.x) / SCALE), ly = Math.floor((my - groundY()) / SCALE);
    if (lx < 0 || ly < 0 || lx >= 32 || ly >= 32) return false;
    // forgiving hit test: any filled pixel within 1 sprite pixel
    const g = currentGrid();
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = lx + dx, y = ly + dy;
      if (x >= 0 && y >= 0 && x < 32 && y < 32 && g.d[y * 32 + x]) return true;
    }
    return false;
  }
  let hovering = false;
  function setHover(v) { if (v !== hovering) { hovering = v; window.desk.setMouseOverCat(v); canvas.style.cursor = v ? 'grab' : 'default'; } }

  let down = null; // { mx, startX, moved, prevAnim }
  window.addEventListener('mousemove', (e) => {
    if (down) {
      const dx = e.clientX - down.mx;
      if (!down.moved && Math.abs(dx) > 4) {
        down.moved = true; cat.dragging = true;
        setAnim('sit'); canvas.style.cursor = 'grabbing';
      }
      if (down.moved) cat.x = Math.min(W - SIZE, Math.max(0, down.startX + dx));
      return;
    }
    setHover(overCat(e.clientX, e.clientY));
  });
  window.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !overCat(e.clientX, e.clientY)) return;
    down = { mx: e.clientX, startX: cat.x, moved: false };
  });
  window.addEventListener('mouseup', (e) => {
    if (!down) return;
    const wasDrag = down.moved;
    down = null; cat.dragging = false;
    if (wasDrag) {
      cat.homeX = Math.round(cat.x);
      window.desk.saveHome(cat.homeX);
      // carry on with what she was doing; waiting nudges resume at the new spot
      if (nudge === 'break') run([forever('paw')]);
      else if (nudge === 'breakOver') run([forever('sit')]);
      else if (nudge === 'water') run([forever('bowlSit')]);
      else run([hold('sit', 2)]);
    } else if (nudge) {
      window.desk.catClicked();
      nudge = null;
    } else {
      // a little hello when you click her
      run([hold('paw', 1.5), hold('sit', 3)]);
    }
    setHover(overCat(e.clientX, e.clientY));
  });
  window.addEventListener('mouseleave', () => { if (!down) setHover(false); });

  // ---------- main loop ----------
  function drawZ(t) {
    // little floating z's while sleeping
    ctx.fillStyle = 'rgba(70,60,50,0.85)';
    for (let i = 0; i < 2; i++) {
      const p = ((t / 1600) + i * 0.5) % 1;
      const s = SCALE * (i ? 0.75 : 1);
      const x = cat.x + SIZE * 0.25 + p * 18, y = groundY() + SIZE * 0.45 - p * 40;
      ctx.globalAlpha = 1 - p;
      ctx.fillRect(x, y, 3 * s, s); ctx.fillRect(x + 2 * s, y + s, s, s); ctx.fillRect(x + s, y + 2 * s, s, s); ctx.fillRect(x, y + 3 * s, 3 * s, s);
    }
    ctx.globalAlpha = 1;
  }

  let last = performance.now();
  function frame(t) {
    const dt = Math.min(0.1, (t - last) / 1000); last = t;
    // advance behaviour
    if (!cat.dragging && cat.step) {
      cat.stepT += dt;
      const s = cat.step;
      let finished = false;
      if (s.update && s.update(dt)) finished = true;
      if (s.dur != null && cat.stepT >= s.dur) finished = true;
      if (s.until && s.until()) finished = true;
      if (s.once && cat.done) finished = true;
      if (finished) { if (s.exit) s.exit(); nextStep(); }
    }
    // advance animation
    const a = ANIM[cat.anim];
    cat.frameT += dt;
    const fdur = 1 / a.fps;
    while (cat.frameT >= fdur) {
      cat.frameT -= fdur;
      if (cat.frame < a.imgs.length - 1) cat.frame++;
      else if (a.loop) cat.frame = 0;
      else cat.done = true;
    }
    // draw
    ctx.clearRect(0, 0, W, H);
    const y = groundY();
    if (cat.showBowl && cat.bowl > 0) {
      const bx = cat.x + (20 + cat.bowl * 8) * SCALE;
      ctx.globalAlpha = Math.min(1, cat.bowl * 3);
      ctx.drawImage(BOWL_IMG, Math.round(bx), y + SIZE - 9 * SCALE, 14 * SCALE, 8 * SCALE);
      ctx.globalAlpha = 1;
    }
    ctx.drawImage(a.imgs[cat.frame], Math.round(cat.x), y, SIZE, SIZE);
    if (cat.anim === 'sleep') drawZ(t);
    requestAnimationFrame(frame);
  }

  // ---------- start ----------
  window.addEventListener('resize', resize);
  window.desk.init().then(({ settings, state }) => {
    mode = state.mode; phase = state.phase; paused = state.paused;
    resize();
    if (settings.homeX != null) cat.homeX = Math.min(settings.homeX, W - SIZE);
    cat.x = cat.homeX;
    run([hold('sit', 4)]);
    window.desk.ready();
    requestAnimationFrame(frame);
  });
})();

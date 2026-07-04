/* ============================================================
   GOLD MINER — original clean-room build
   Plain JavaScript, no libraries, runs 100% offline.
   ============================================================ */
(() => {
  "use strict";

  // ---------- Canvas ----------
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const W = canvas.width;   // 960
  const H = canvas.height;  // 600

  // ---------- World geometry ----------
  const GROUND_Y = 130;                 // top of the dirt
  const PIVOT = { x: W / 2, y: 108 };    // where the rope hangs from
  const MIN_LEN = 28;                    // claw resting length
  const MAX_ANGLE = 1.37;                // ~78 degrees each side
  const SWING_SPEED = 1.45;              // rad / second
  const FIRE_SPEED = 640;                // px / second while extending
  const EMPTY_RETRACT = 980;             // px / second when nothing caught
  const PULL_BASE = 900;                 // divided by object weight

  // ---------- Object catalogue ----------
  // value = base cash, weight = higher pulls slower, r = pickup radius
  const TYPES = {
    goldS:   { value: 50,  weight: 2,  r: 14, kind: "gold" },
    goldM:   { value: 100, weight: 4,  r: 20, kind: "gold" },
    goldL:   { value: 250, weight: 6,  r: 30, kind: "gold" },
    goldXL:  { value: 500, weight: 9,  r: 42, kind: "gold" },
    rockS:   { value: 11,  weight: 6,  r: 22, kind: "rock" },
    rockL:   { value: 20,  weight: 10, r: 34, kind: "rock" },
    diamond: { value: 600, weight: 1,  r: 16, kind: "gem" },
    mystery: { value: 0,   weight: 3,  r: 18, kind: "mystery" },
    skull:   { value: 20,  weight: 3,  r: 20, kind: "skull" },
  };

  // ---------- Shop catalogue ----------
  const SHOP = [
    { id: "tnt",    icon: "🧨", name: "Dynamite",
      desc: "Blow up what you're holding. Press ↑ in game.",
      price: 15,  stack: true },
    { id: "str",    icon: "🥤", name: "Strength Drink",
      desc: "Pull 40% faster — next level only.",
      price: 30,  temp: true },
    { id: "clover", icon: "🍀", name: "Lucky Clover",
      desc: "Better mystery bags — next level only.",
      price: 40,  temp: true },
    { id: "book",   icon: "📖", name: "Rock Collector's Book",
      desc: "Rocks are worth double. Permanent.",
      price: 75,  once: true },
    { id: "polish", icon: "💎", name: "Diamond Polish",
      desc: "Gems worth +50%. Permanent.",
      price: 95,  once: true },
  ];

  // ---------- Game state ----------
  const State = { MENU: "MENU", PLAYING: "PLAYING", LEVEL_COMPLETE: "LEVEL_COMPLETE",
                  SHOP: "SHOP", GAME_OVER: "GAME_OVER", PAUSED: "PAUSED" };

  const game = {
    state: State.MENU,
    level: 1,
    money: 0,
    goal: 0,
    time: 60,
    objects: [],
    floats: [],          // floating score popups
    particles: [],       // dynamite / sparkle bits
    tnt: 0,
    upgrades: { book: false, polish: false },
    buffs: { str: false, clover: false },
    muted: false,
  };

  const claw = {
    angle: 0, dir: 1, length: MIN_LEN,
    state: "SWINGING", grabbed: null, retractSpeed: EMPTY_RETRACT,
  };

  // ---------- Audio (generated, no files) ----------
  let audioCtx = null;
  function ac() {
    if (!audioCtx) {
      try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); }
      catch (e) { audioCtx = null; }
    }
    return audioCtx;
  }
  function beep(freq, dur, type = "square", vol = 0.15, slideTo = null) {
    if (game.muted) return;
    const a = ac(); if (!a) return;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, a.currentTime);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, a.currentTime + dur);
    g.gain.setValueAtTime(vol, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
    o.connect(g); g.connect(a.destination);
    o.start(); o.stop(a.currentTime + dur);
  }
  const sfx = {
    fire:   () => beep(520, 0.12, "square", 0.10, 180),
    grab:   () => beep(150, 0.10, "sawtooth", 0.18),
    cash:   () => { beep(660, 0.08, "triangle", 0.16); setTimeout(() => beep(880, 0.10, "triangle", 0.16), 70); },
    junk:   () => beep(120, 0.16, "sawtooth", 0.14, 60),
    boom:   () => { beep(90, 0.30, "sawtooth", 0.25, 30); },
    win:    () => { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.15, "triangle", 0.18), i * 120)); },
    lose:   () => { [400, 320, 250, 180].forEach((f, i) => setTimeout(() => beep(f, 0.20, "sawtooth", 0.18), i * 160)); },
    buy:    () => beep(700, 0.08, "square", 0.14, 950),
  };

  // ---------- Utility ----------
  const fmt = (n) => "$" + Math.round(n).toLocaleString("en-US");
  const rand = (a, b) => a + Math.random() * (b - a);
  const randInt = (a, b) => Math.floor(rand(a, b + 1));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function goalForLevel(n) {
    let g = 650;
    for (let i = 2; i <= n; i++) g += 625 + (i - 1) * 75;
    return g;
  }

  // ---------- Level generation ----------
  function buildField(level, needed) {
    const objs = [];
    const want = [];
    const add = (key, count) => { for (let i = 0; i < count; i++) want.push(key); };

    add("goldS", 4 + (level % 2));
    add("goldM", 3);
    add("goldL", 1 + Math.floor(level / 2));
    add("goldXL", clamp(Math.floor(level / 2), level >= 2 ? 1 : 0, 3));
    add("rockS", 2 + Math.floor(level / 2));
    add("rockL", Math.floor(level / 2));
    add("diamond", (level >= 2 ? 1 : 0) + (level >= 5 ? 1 : 0));
    add("mystery", 1 + Math.floor(level / 3));
    if (level >= 3) add("skull", 1);

    // Make sure the field can beat the goal comfortably.
    let sum = want.reduce((s, k) => s + TYPES[k].value, 0);
    let guard = 0;
    while (sum < needed * 1.7 && guard++ < 40) {
      const key = pick(["goldL", "goldXL", "goldM"]);
      want.push(key); sum += TYPES[key].value;
    }

    // Place without overlap in the dirt region.
    const top = GROUND_Y + 45, bottom = H - 34, left = 34, right = W - 34;
    for (const key of want) {
      const t = TYPES[key];
      let placed = false;
      for (let attempt = 0; attempt < 120 && !placed; attempt++) {
        const x = rand(left + t.r, right - t.r);
        const y = rand(top + t.r, bottom - t.r);
        const ok = objs.every((o) => Math.hypot(o.x - x, o.y - y) > o.r + t.r + 10);
        if (ok) {
          objs.push({
            type: key, kind: t.kind, x, y, r: t.r,
            value: t.value, weight: t.weight,
            wobble: rand(0, Math.PI * 2), seed: rand(0, 1000),
          });
          placed = true;
        }
      }
    }
    return objs;
  }

  // ---------- Flow ----------
  function startGame() {
    game.level = 1;
    game.money = 0;
    game.tnt = 1;                 // start with one stick of dynamite
    game.upgrades = { book: false, polish: false };
    game.buffs = { str: false, clover: false };
    startLevel();
  }

  function startLevel() {
    game.goal = goalForLevel(game.level);
    const needed = Math.max(300, game.goal - game.money);
    game.objects = buildField(game.level, needed);
    game.time = 60;
    game.floats = [];
    game.particles = [];
    resetClaw();
    setState(State.PLAYING);
  }

  function resetClaw() {
    claw.angle = 0; claw.dir = 1; claw.length = MIN_LEN;
    claw.state = "SWINGING"; claw.grabbed = null; claw.retractSpeed = EMPTY_RETRACT;
  }

  function endLevel() {
    if (game.money >= game.goal) {
      sfx.win();
      // temporary buffs only lasted for the level just finished
      game.buffs = { str: false, clover: false };
      byId("lcLevel").textContent = game.level;
      byId("lcMoney").textContent = fmt(game.money);
      setState(State.LEVEL_COMPLETE);
    } else {
      sfx.lose();
      byId("goLevel").textContent = game.level;
      byId("goMoney").textContent = fmt(game.money);
      setState(State.GAME_OVER);
    }
  }

  function openShop() {
    byId("shopMoney").textContent = fmt(game.money);
    renderShop();
    setState(State.SHOP);
  }

  function nextLevel() {
    game.level += 1;
    startLevel();
  }

  // ---------- Shop rendering / buying ----------
  function shopAvailable() {
    // returns list of {item, owned, canBuy} shown to player
    return SHOP.map((item) => {
      let owned = false;
      if (item.once) owned = game.upgrades[item.id === "book" ? "book" : "polish"];
      const canBuy = !owned && game.money >= item.price;
      return { item, owned, canBuy };
    });
  }

  function renderShop() {
    const wrap = byId("shopItems");
    wrap.innerHTML = "";
    shopAvailable().forEach((row, i) => {
      const { item, owned, canBuy } = row;
      const el = document.createElement("div");
      el.className = "shop-item" + (owned ? " owned-max" : "");
      let priceLabel = owned ? "OWNED" : fmt(item.price);
      if (item.id === "tnt") priceLabel = fmt(item.price) + `  (have ${game.tnt})`;
      el.innerHTML =
        `<div class="num">${i + 1}</div>` +
        `<div class="icon">${item.icon}</div>` +
        `<div class="info"><div class="name">${item.name}</div>` +
        `<div class="desc">${item.desc}</div></div>` +
        `<div class="price ${canBuy || owned ? "" : "cant"}">${priceLabel}</div>`;
      wrap.appendChild(el);
    });
  }

  function buy(index) {
    const rows = shopAvailable();
    if (index < 0 || index >= rows.length) return;
    const { item, owned, canBuy } = rows[index];
    if (owned || !canBuy) { sfx.junk(); return; }
    game.money -= item.price;
    if (item.id === "tnt") game.tnt += 1;
    else if (item.id === "str") game.buffs.str = true;
    else if (item.id === "clover") game.buffs.clover = true;
    else if (item.id === "book") game.upgrades.book = true;
    else if (item.id === "polish") game.upgrades.polish = true;
    sfx.buy();
    byId("shopMoney").textContent = fmt(game.money);
    renderShop();
  }

  // ---------- Firing / grabbing ----------
  function fire() {
    if (claw.state !== "SWINGING") return;
    claw.state = "FIRING";
    sfx.fire();
  }

  function clawTip() {
    return {
      x: PIVOT.x + Math.sin(claw.angle) * claw.length,
      y: PIVOT.y + Math.cos(claw.angle) * claw.length,
    };
  }

  function grab(obj) {
    // Remove from the field, attach to claw.
    game.objects = game.objects.filter((o) => o !== obj);
    claw.grabbed = obj;
    claw.state = "RETRACTING";
    const strMult = game.buffs.str ? 1.4 : 1;
    claw.retractSpeed = clamp((PULL_BASE / obj.weight) * strMult, 70, EMPTY_RETRACT);
    sfx.grab();
  }

  function resolveMystery(obj) {
    // Mystery bag becomes something when it reaches the surface.
    const lucky = game.buffs.clover;
    const roll = Math.random();
    if (roll < (lucky ? 0.02 : 0.12)) {
      obj.value = 0; obj.kind = "bomb";           // dud / bomb — worth nothing
      return { text: "BOOM!  $0", bad: true };
    }
    if (roll < (lucky ? 0.45 : 0.30)) {
      obj.value = 600; obj.kind = "gem";
      return { text: fmt(applyMult(obj)), bad: false };
    }
    obj.value = pick([100, 150, 250, 300, 500]);
    obj.kind = "gold";
    return { text: fmt(applyMult(obj)), bad: false };
  }

  function applyMult(obj) {
    let v = obj.value;
    if (obj.kind === "rock" && game.upgrades.book) v *= 2;
    if (obj.kind === "gem" && game.upgrades.polish) v *= 1.5;
    return v;
  }

  function collect(obj) {
    let popup, bad = false;
    if (obj.type === "mystery") {
      const res = resolveMystery(obj);
      popup = res.text; bad = res.bad;
    } else {
      popup = fmt(applyMult(obj));
      bad = obj.kind === "rock" && !game.upgrades.book && obj.value < 25;
    }
    const gain = applyMult(obj);
    game.money += gain;
    if (obj.kind === "bomb") { sfx.boom(); spawnParticles(PIVOT.x, PIVOT.y + 40, "#ff7043", 14); }
    else if (gain <= 20) sfx.junk();
    else sfx.cash();
    addFloat(PIVOT.x, PIVOT.y + 50, popup, bad);
  }

  function useDynamite() {
    if (claw.state !== "RETRACTING" || !claw.grabbed || game.tnt <= 0) return;
    game.tnt -= 1;
    const t = clawTip();
    spawnParticles(t.x, t.y, "#ffca28", 18);
    sfx.boom();
    claw.grabbed = null;              // destroyed, no reward
    claw.state = "RETRACTING";
    claw.retractSpeed = EMPTY_RETRACT; // snaps back fast now it's empty
  }

  // ---------- Effects ----------
  function addFloat(x, y, text, bad) {
    game.floats.push({ x, y, text, life: 1.1, bad: !!bad });
  }
  function spawnParticles(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), s = rand(40, 200);
      game.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40,
                            life: rand(0.4, 0.9), color });
    }
  }

  // ---------- Update ----------
  function update(dt) {
    if (game.state !== State.PLAYING) return;

    // Timer
    game.time -= dt;
    if (game.time <= 0) { game.time = 0; endLevel(); return; }

    // Claw
    if (claw.state === "SWINGING") {
      claw.angle += claw.dir * SWING_SPEED * dt;
      if (claw.angle >= MAX_ANGLE) { claw.angle = MAX_ANGLE; claw.dir = -1; }
      if (claw.angle <= -MAX_ANGLE) { claw.angle = -MAX_ANGLE; claw.dir = 1; }
      claw.length = MIN_LEN;
    } else if (claw.state === "FIRING") {
      claw.length += FIRE_SPEED * dt;
      const tip = clawTip();
      // Hit the edges of the pit -> come back empty
      if (tip.y > H - 6 || tip.x < 6 || tip.x > W - 6 || claw.length > 780) {
        claw.state = "RETRACTING"; claw.retractSpeed = EMPTY_RETRACT;
      } else {
        // Collision with an object (grab the first one touched)
        for (const o of game.objects) {
          if (Math.hypot(o.x - tip.x, o.y - tip.y) < o.r + 6) { grab(o); break; }
        }
      }
    } else if (claw.state === "RETRACTING") {
      claw.length -= claw.retractSpeed * dt;
      if (claw.grabbed) {
        const tip = clawTip();
        claw.grabbed.x = tip.x;
        claw.grabbed.y = tip.y + claw.grabbed.r * 0.5;
      }
      if (claw.length <= MIN_LEN) {
        claw.length = MIN_LEN;
        if (claw.grabbed) { collect(claw.grabbed); claw.grabbed = null; }
        claw.state = "SWINGING";
        claw.retractSpeed = EMPTY_RETRACT;
      }
    }

    // Floats & particles
    for (const f of game.floats) { f.y -= 34 * dt; f.life -= dt; }
    game.floats = game.floats.filter((f) => f.life > 0);
    for (const p of game.particles) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 320 * dt; p.life -= dt;
    }
    game.particles = game.particles.filter((p) => p.life > 0);
  }

  // ---------- Rendering ----------
  function render() {
    // Sky
    const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    sky.addColorStop(0, "#7ec8f0");
    sky.addColorStop(1, "#bfe6f7");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, GROUND_Y);

    // Sun + clouds (static)
    ctx.fillStyle = "#ffe37a";
    ctx.beginPath(); ctx.arc(W - 80, 46, 30, 0, Math.PI * 2); ctx.fill();
    drawCloud(150, 50, 1); drawCloud(360, 74, 0.8); drawCloud(640, 40, 1.1);

    // Dirt
    const dirt = ctx.createLinearGradient(0, GROUND_Y, 0, H);
    dirt.addColorStop(0, "#b06a34");
    dirt.addColorStop(0.06, "#7a4620");
    dirt.addColorStop(1, "#40230f");
    ctx.fillStyle = dirt;
    ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);
    // grass strip
    ctx.fillStyle = "#5aa03a";
    ctx.fillRect(0, GROUND_Y - 6, W, 8);
    // dirt speckle
    ctx.fillStyle = "rgba(0,0,0,0.10)";
    for (let i = 0; i < 120; i++) {
      const s = (i * 97) % W, t = GROUND_Y + 30 + ((i * 173) % (H - GROUND_Y - 40));
      ctx.fillRect(s, t, 3, 3);
    }

    // Objects
    for (const o of game.objects) drawObject(o);

    // Miner, rope, claw (+ grabbed object drawn attached)
    drawRopeAndClaw();
    drawMiner();
    if (claw.grabbed) drawObject(claw.grabbed);

    // Particles
    for (const p of game.particles) {
      ctx.globalAlpha = clamp(p.life * 1.4, 0, 1);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 2, p.y - 2, 5, 5);
    }
    ctx.globalAlpha = 1;

    // Floating score popups
    for (const f of game.floats) {
      ctx.globalAlpha = clamp(f.life, 0, 1);
      ctx.font = "bold 22px Trebuchet MS, sans-serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 4; ctx.strokeStyle = "rgba(0,0,0,.6)";
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.bad ? "#ff7b7b" : "#ffe37a";
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    if (game.state !== State.MENU) drawHUD();
  }

  function drawCloud(x, y, s) {
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.beginPath();
    ctx.arc(x, y, 18 * s, 0, Math.PI * 2);
    ctx.arc(x + 22 * s, y + 4 * s, 22 * s, 0, Math.PI * 2);
    ctx.arc(x + 48 * s, y, 16 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawMiner() {
    const x = PIVOT.x, y = GROUND_Y - 6;
    // body
    ctx.fillStyle = "#2f6db0";
    ctx.fillRect(x - 14, y - 34, 28, 30);
    // arms toward the pulley
    ctx.strokeStyle = "#2f6db0"; ctx.lineWidth = 7; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(x - 6, y - 26); ctx.lineTo(PIVOT.x, PIVOT.y); ctx.stroke();
    // head
    ctx.fillStyle = "#f0c088";
    ctx.beginPath(); ctx.arc(x, y - 44, 12, 0, Math.PI * 2); ctx.fill();
    // helmet
    ctx.fillStyle = "#e0b020";
    ctx.beginPath(); ctx.arc(x, y - 47, 13, Math.PI, 0); ctx.fill();
    ctx.fillRect(x - 15, y - 48, 30, 4);
    // helmet lamp
    ctx.fillStyle = "#fff6b0";
    ctx.beginPath(); ctx.arc(x, y - 58, 3, 0, Math.PI * 2); ctx.fill();
    // pulley post
    ctx.fillStyle = "#4a3016";
    ctx.fillRect(PIVOT.x - 4, PIVOT.y, 8, GROUND_Y - PIVOT.y);
    ctx.fillStyle = "#8a8a8a";
    ctx.beginPath(); ctx.arc(PIVOT.x, PIVOT.y, 6, 0, Math.PI * 2); ctx.fill();
  }

  function drawRopeAndClaw() {
    const tip = clawTip();
    // rope
    ctx.strokeStyle = "#3a2a18"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(PIVOT.x, PIVOT.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();
    // claw head
    ctx.save();
    ctx.translate(tip.x, tip.y);
    ctx.rotate(claw.angle);
    const open = claw.state === "FIRING" || claw.state === "SWINGING";
    ctx.strokeStyle = "#c9ccd2"; ctx.lineWidth = 4; ctx.lineCap = "round";
    // connector
    ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(0, 2); ctx.stroke();
    const spread = open ? 9 : 4;
    // two prongs
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(-spread, 12); ctx.lineTo(-spread - 2, 20);
    ctx.moveTo(0, 0); ctx.lineTo(spread, 12); ctx.lineTo(spread + 2, 20);
    ctx.stroke();
    ctx.restore();
  }

  function drawObject(o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    switch (o.kind) {
      case "gold": drawGold(o); break;
      case "rock": drawRock(o); break;
      case "gem":  drawGem(o); break;
      case "mystery": drawMystery(o); break;
      case "bomb": drawGem(o); break; // resolved bomb still draws as its bag briefly
      case "skull": drawSkull(o); break;
      default: drawGold(o);
    }
    ctx.restore();
  }

  function drawGold(o) {
    const r = o.r;
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.2, 0, 0, r);
    g.addColorStop(0, "#fff1a0");
    g.addColorStop(0.5, "#f5c518");
    g.addColorStop(1, "#b6860b");
    ctx.fillStyle = g;
    // lumpy nugget
    ctx.beginPath();
    const bumps = 8;
    for (let i = 0; i <= bumps; i++) {
      const a = (i / bumps) * Math.PI * 2;
      const rr = r * (0.82 + 0.18 * Math.sin(o.seed + i * 1.7));
      const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(120,80,0,.5)"; ctx.lineWidth = 2; ctx.stroke();
    // sparkle
    ctx.fillStyle = "rgba(255,255,255,.85)";
    ctx.beginPath(); ctx.arc(-r * 0.3, -r * 0.35, r * 0.14, 0, Math.PI * 2); ctx.fill();
  }

  function drawRock(o) {
    const r = o.r;
    const g = ctx.createLinearGradient(-r, -r, r, r);
    g.addColorStop(0, "#9aa0a6");
    g.addColorStop(1, "#5f6469");
    ctx.fillStyle = g;
    ctx.beginPath();
    const pts = 7;
    for (let i = 0; i <= pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      const rr = r * (0.78 + 0.22 * Math.sin(o.seed + i * 2.3));
      const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(30,30,30,.5)"; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,.25)"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(-r * 0.3, -r * 0.2); ctx.lineTo(r * 0.1, r * 0.3); ctx.stroke();
  }

  function drawGem(o) {
    const r = o.r;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r, -r * 0.2);
    ctx.lineTo(r * 0.6, r);
    ctx.lineTo(-r * 0.6, r);
    ctx.lineTo(-r, -r * 0.2);
    ctx.closePath();
    const g = ctx.createLinearGradient(-r, -r, r, r);
    g.addColorStop(0, "#bff6ff");
    g.addColorStop(0.5, "#48d0e6");
    g.addColorStop(1, "#1f8fb0");
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = "#eafcff"; ctx.lineWidth = 1.5; ctx.stroke();
    // facets
    ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -r); ctx.lineTo(0, r);
    ctx.moveTo(-r, -r * 0.2); ctx.lineTo(r, -r * 0.2);
    ctx.stroke();
  }

  function drawMystery(o) {
    const r = o.r;
    // burlap sack
    ctx.fillStyle = "#a9762f";
    ctx.beginPath();
    ctx.moveTo(-r * 0.7, -r * 0.4);
    ctx.quadraticCurveTo(-r, r, 0, r);
    ctx.quadraticCurveTo(r, r, r * 0.7, -r * 0.4);
    ctx.quadraticCurveTo(r * 0.4, -r * 0.7, 0, -r * 0.6);
    ctx.quadraticCurveTo(-r * 0.4, -r * 0.7, -r * 0.7, -r * 0.4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#6e4a17"; ctx.lineWidth = 2; ctx.stroke();
    // tie
    ctx.strokeStyle = "#5a3a12"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-r * 0.5, -r * 0.45); ctx.lineTo(r * 0.5, -r * 0.45); ctx.stroke();
    // question mark
    ctx.fillStyle = "#fff4d0";
    ctx.font = `bold ${Math.round(r * 1.1)}px Trebuchet MS, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("?", 0, r * 0.25);
    ctx.textBaseline = "alphabetic";
  }

  function drawSkull(o) {
    const r = o.r;
    ctx.fillStyle = "#e9e6dc";
    ctx.beginPath(); ctx.arc(0, -r * 0.15, r * 0.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(-r * 0.45, r * 0.2, r * 0.9, r * 0.5);
    ctx.fillStyle = "#2a2a2a";
    ctx.beginPath(); ctx.arc(-r * 0.32, -r * 0.2, r * 0.22, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(r * 0.32, -r * 0.2, r * 0.22, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, r * 0.05); ctx.lineTo(-r * 0.12, r * 0.3); ctx.lineTo(r * 0.12, r * 0.3); ctx.fill();
  }

  function drawHUD() {
    // top bar
    ctx.fillStyle = "rgba(20,10,40,0.72)";
    ctx.fillRect(0, 0, W, 40);
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.font = "bold 18px Trebuchet MS, sans-serif";

    ctx.fillStyle = "#ffe37a";
    ctx.fillText("💰 " + fmt(game.money), 16, 21);

    ctx.fillStyle = "#cbb8ee";
    ctx.fillText("🎯 Goal " + fmt(game.goal), 190, 21);

    ctx.fillStyle = "#fff";
    ctx.fillText("Level " + game.level, 400, 21);

    ctx.fillStyle = "#ff6b8f";
    ctx.fillText("🧨 " + game.tnt, 500, 21);

    // timer (turns red when low)
    const low = game.time <= 10;
    ctx.fillStyle = low ? "#ff5a5a" : "#8affa0";
    ctx.textAlign = "right";
    ctx.font = "bold 22px Trebuchet MS, sans-serif";
    ctx.fillText("⏱ " + Math.ceil(game.time) + "s", W - 16, 21);

    // progress toward goal
    ctx.textAlign = "left";
    const pw = 150, px = 610, py = 15;
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.fillRect(px, py, pw, 12);
    ctx.fillStyle = "#7fe08a";
    ctx.fillRect(px, py, pw * clamp(game.money / game.goal, 0, 1), 12);
    ctx.strokeStyle = "rgba(255,255,255,0.4)"; ctx.lineWidth = 1;
    ctx.strokeRect(px, py, pw, 12);
    ctx.textBaseline = "alphabetic";
  }

  // ---------- Overlays ----------
  const overlays = ["menu", "levelComplete", "shop", "gameOver", "pause"];
  function byId(id) { return document.getElementById(id); }
  function showOverlay(id) {
    overlays.forEach((o) => byId(o).classList.toggle("hidden", o !== id));
  }
  function setState(s) {
    game.state = s;
    if (s === State.MENU) showOverlay("menu");
    else if (s === State.LEVEL_COMPLETE) showOverlay("levelComplete");
    else if (s === State.SHOP) showOverlay("shop");
    else if (s === State.GAME_OVER) showOverlay("gameOver");
    else if (s === State.PAUSED) showOverlay("pause");
    else overlays.forEach((o) => byId(o).classList.add("hidden")); // PLAYING
  }

  // ---------- Input ----------
  let pausedFrom = null;
  document.addEventListener("keydown", (e) => {
    const k = e.key;
    // resume audio context on first interaction
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();

    switch (game.state) {
      case State.MENU:
        if (k === "Enter" || k === " ") { e.preventDefault(); startGame(); }
        break;
      case State.PLAYING:
        if (k === "ArrowDown" || k === " ") { e.preventDefault(); fire(); }
        else if (k === "ArrowUp") { e.preventDefault(); useDynamite(); }
        else if (k === "p" || k === "P") { pausedFrom = State.PLAYING; setState(State.PAUSED); }
        else if (k === "m" || k === "M") { game.muted = !game.muted; }
        break;
      case State.PAUSED:
        if (k === "p" || k === "P") { setState(State.PLAYING); }
        else if (k === "m" || k === "M") { game.muted = !game.muted; }
        break;
      case State.LEVEL_COMPLETE:
        if (k === "Enter" || k === " ") { e.preventDefault(); openShop(); }
        break;
      case State.SHOP:
        if (k === "Enter") { e.preventDefault(); nextLevel(); }
        else if (k >= "1" && k <= "9") { buy(parseInt(k, 10) - 1); }
        else if (k === "m" || k === "M") { game.muted = !game.muted; }
        break;
      case State.GAME_OVER:
        if (k === "Enter" || k === " ") { e.preventDefault(); startGame(); }
        break;
    }
  });

  // Buttons (mouse fallback — keyboard is primary)
  byId("startBtn").addEventListener("click", startGame);
  byId("toShopBtn").addEventListener("click", openShop);
  byId("restartBtn").addEventListener("click", startGame);

  // ---------- Main loop ----------
  let last = performance.now();
  function loop(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.05) dt = 0.05;   // clamp big frame gaps (tab switches)
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  setState(State.MENU);
  requestAnimationFrame(loop);
})();

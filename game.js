(() => {
  "use strict";

  // =====================================================================
  // PEDANG SUNYI — Arena Wuxia 2.0
  // HTML5 Canvas + vanilla JS. Sprite sheets CC0 (SpriteCanvas), audio
  // generated with sfxbrew (free for commercial use), background CC0.
  // =====================================================================

  const W = 960, H = 540, GROUND = 452;
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const dpr = 1;
  canvas.width = W * dpr;
  canvas.height = H * dpr;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const randi = (a, b) => Math.floor(rand(a, b + 1));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const fmt = (n) => Math.floor(n).toLocaleString("id-ID");
  const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));

  // ------------------------------------------------------------------ assets
  // Every sheet is a JSON Hash atlas + a PNG of uniform cells.
  const SHEETS = {
    pIdle:   ["swordsman/swordsman-idle", 0.74],
    pRun:    ["swordsman/swordsman-run", 0.74],
    pJump:   ["swordsman/swordsman-jump", 0.74],
    pAttack: ["swordsman/swordsman-attack", 0.74],
    pSkill:  ["swordsman/swordsman-skill", 0.74],
    pHurt:   ["swordsman/swordsman-hurt", 0.74],
    pDeath:  ["swordsman/swordsman-death", 0.74],

    gIdle:   ["goblin/goblin-idle", 0.70],
    gWalk:   ["goblin/goblin-walk", 0.70],
    gAttack: ["goblin/goblin-attack", 0.70],
    gHurt:   ["goblin/goblin-hurt", 0.70],
    gDeath:  ["goblin/goblin-death", 0.70],

    rIdle:   ["lantern-samurai/lantern-samurai-idle", 0.74],
    rWalk:   ["lantern-samurai/lantern-samurai-walk", 0.74],
    rAttack: ["lantern-samurai/lantern-samurai-iaijutsu", 0.74],
    rHurt:   ["lantern-samurai/lantern-samurai-idle", 0.74],
    rDeath:  ["lantern-samurai/lantern-samurai-death", 0.74],

    mIdle:   ["golem/golem-idle", 0.74],
    mWalk:   ["golem/golem-walk", 0.74],
    mAttack: ["golem/golem-attack", 0.74],
    mHurt:   ["golem/golem-hurt", 0.74],
    mDeath:  ["golem/golem-death", 0.74],

    bIdle:   ["slime-boss/slime-boss-idle", 1.05],
    bHop:    ["slime-boss/slime-boss-hop", 1.05],
    bSlam:   ["slime-boss/slime-boss-slam", 1.05],
    bSplit:  ["slime-boss/slime-boss-split", 1.05],
    bDeath:  ["slime-boss/slime-boss-death", 1.05],

    slash:   ["effects/effects-sword-slash", 1],
    spark:   ["effects/effects-hit-spark", 1],
    blast:   ["effects/effects-explosion", 1],
    bolt:    ["effects/effects-lightning", 1],
  };

  const sheetCache = {};
  const sheetPromise = (key) => {
    if (sheetCache[key]) return sheetCache[key];
    const [path, scale] = SHEETS[key];
    const base = "assets/sprites/" + path;
    const img = new Image();
    img.src = base + ".png";
    const pr = fetch(base + ".json")
      .then((r) => r.json())
      .then((data) => {
        const frames = Object.keys(data.frames).map((k) => {
          const f = data.frames[k].frame;
          return { x: f.x, y: f.y, w: f.w, h: f.h, dur: (data.frames[k].duration || 100) / 1000 };
        });
        const p = data.frames[Object.keys(data.frames)[0]].pivot || { x: 0.5, y: 1 };
        return {
          key, img, frames, scale,
          fw: frames[0].w, fh: frames[0].h,
          pivot: { x: p.x * frames[0].w, y: p.y * frames[0].h },
        };
      });
    const full = pr.then((s) => { img.decode?.().catch(() => {}); return s; });
    sheetCache[key] = full;
    return full;
  };

  const BG = new Image();
  BG.src = "assets/bg.jpg";

  const sheetsReady = Promise.all(Object.keys(SHEETS).map(sheetPromise));

  // ------------------------------------------------------------------ audio
  // WebAudio: one master, separate music/sfx buses, crossfades, persisted mix.
  const Audio = {
    ctx: null, ready: false, muted: false,
    musicGain: null, sfxGain: null, master: null,
    buffers: {}, musicName: null, musicSrc: null, musicTarget: 0,
    volumes: { music: 0.55, sfx: 0.8 },
    files: {
      swing: "assets/audio/swing.mp3", hit: "assets/audio/hit.mp3", hurt: "assets/audio/hurt.mp3",
      kill: "assets/audio/kill.mp3", jump: "assets/audio/jump.mp3", land: "assets/audio/land.mp3",
      step: ["assets/audio/step-01.mp3", "assets/audio/step-02.mp3", "assets/audio/step-03.mp3", "assets/audio/step-04.mp3"],
      pickup: "assets/audio/pickup.mp3", energy: "assets/audio/energy.mp3", special: "assets/audio/special.mp3",
      dash: "assets/audio/dash.mp3", ui: "assets/audio/ui.mp3", bell: "assets/audio/bell.mp3",
      gong: "assets/audio/gong.mp3", roar: "assets/audio/roar.mp3", stageclear: "assets/audio/stageclear.mp3",
      main: "assets/audio/music_main.mp3", battle: "assets/audio/music_battle.mp3", epic: "assets/audio/music_epic.mp3",
    },
    init() {
      if (this.ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0;
      this.musicGain.connect(this.master);
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.volumes.sfx;
      this.sfxGain.connect(this.master);
      this.loaded = new Set();
      this.ready = true;
    },
    async load() {
      this.init();
      const entries = Object.entries(this.files);
      const list = [];
      for (const [name, src] of entries) {
        const arr = Array.isArray(src) ? src : [src];
        for (const s of arr) list.push([name, s]);
      }
      await Promise.all(list.map(async ([name, src]) => {
        try {
          const res = await fetch(src);
          if (!res.ok) throw new Error("http " + res.status);
          const buf = await this.ctx.decodeAudioData(await res.arrayBuffer());
          if (!this.buffers[name]) this.buffers[name] = [];
          this.buffers[name].push(buf);
        } catch (e) { /* missing track: degrade silently */ }
      }));
      // music tracks are stored separately
      for (const name of ["main", "battle", "epic"]) {
        try {
          const res = await fetch(this.files[name]);
          const buf = await this.ctx.decodeAudioData(await res.arrayBuffer());
          this.buffers[name] = [buf];
        } catch (e) {}
      }
      this.applyVolumes();
      if (this.buffers.main && this.buffers.main[0]) this.setMusic("main", 0.8);
    },
    applyVolumes() {
      if (!this.ctx) return;
      const m = parseFloat(localStorage.getItem("ps-music") || "0.55");
      const s = parseFloat(localStorage.getItem("ps-sfx") || "0.8");
      this.volumes.music = isNaN(m) ? 0.55 : m;
      this.volumes.sfx = isNaN(s) ? 0.8 : s;
      this.muted = localStorage.getItem("ps-muted") === "1";
      this.sfxGain.gain.setTargetAtTime(this.muted ? 0 : this.volumes.sfx, this.ctx.currentTime, 0.1);
    },
    resume() {
      this.init();
      if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
    },
    sfx(name, volume = 1, rate = 1) {
      if (!this.ready || this.muted) return;
      const pool = this.buffers[name];
      if (!pool || !pool.length) return;
      const buf = pool[Math.floor(Math.random() * pool.length)];
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate * rand(0.97, 1.03);
      const g = this.ctx.createGain();
      g.gain.value = volume;
      src.connect(g).connect(this.sfxGain);
      src.start(t);
    },
    step() { this.sfx("step", 0.35, rand(0.9, 1.1)); },
    setMusic(name, fade = 1.6) {
      if (!this.ready || name === this.musicName) return;
      const buf = (this.buffers[name] || [])[0];
      if (!buf) return;
      const now = this.ctx.currentTime;
      if (this.musicSrc) {
        try {
          this.musicSrc.gain.gain.cancelScheduledValues(now);
          this.musicSrc.gain.gain.setValueAtTime(this.musicSrc.gain.gain.value, now);
          this.musicSrc.gain.gain.linearRampToValueAtTime(0, now + fade);
          const old = this.musicSrc;
          setTimeout(() => { try { old.stop(); } catch (e) {} }, fade * 1000 + 50);
        } catch (e) {}
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = this.ctx.createGain();
      g.gain.value = this.muted ? 0 : this.volumes.music;
      src.connect(g).connect(this.musicGain);
      src.start(now);
      this.musicSrc = { src, gain: g };
      this.musicName = name;
    },
    stopMusic(fade = 0.8) {
      if (!this.ready || !this.musicSrc) return;
      const now = this.ctx.currentTime;
      try {
        this.musicSrc.gain.gain.cancelScheduledValues(now);
        this.musicSrc.gain.gain.linearRampToValueAtTime(0, now + fade);
        const old = this.musicSrc;
        setTimeout(() => { try { old.src.stop(); } catch (e) {} }, fade * 1000 + 50);
      } catch (e) {}
      this.musicSrc = null;
      this.musicName = null;
    },
  };

  // ------------------------------------------------------------------ state
  let state = "boot"; // boot | title | play | paused | clear | over | win
  let time = 0;
  let score = 0;
  let best = 0;
  try { best = parseInt(localStorage.getItem("ps-best") || "0", 10) || 0; } catch (e) { best = 0; }

  const STAGES = [
    { name: "Bukit Makmur", sub: "Latu pertama di lereng gunung", boss: "Penjaga Kegelapan", bossHp: 780, theme: "mountain", tint: [255, 236, 205], tintA: 0.16 },
    { name: "Hutan Bambu", sub: "Rimbun, sunyi, dan berjalan sendirian", boss: "Nyai Bambu", bossHp: 1250, theme: "bamboo", tint: [206, 255, 196], tintA: 0.16 },
    { name: "Keraton Kabut", sub: "Di antara awan yang tak berujung", boss: "Sang Atasan", bossHp: 1800, theme: "shrine", tint: [210, 220, 255], tintA: 0.20 },
  ];
  const WAVES_PER_STAGE = 5;

  let stage = 0;
  let wave = 0;
  let bossActive = false;
  let toSpawn = 0;
  let spawnTimer = 0;
  let waveGap = 0;
  let bannerText = "";
  let bannerSub = "";
  let banner = 0;
  let bannerKind = "wave";
  let shake = 0;
  let hitstop = 0;
  let slowmo = 1;
  let slowmoTimer = 0;
  let combo = 0;
  let comboTimer = 0;
  let kills = 0;
  let damageTaken = 0;
  let stageTime = 0;
  let clearTimer = 0;
  let fade = 0;
  let fadeTo = null;

  const player = {
    x: 480, y: GROUND, vy: 0, vx: 0, kx: 0,
    dir: 1, onGround: true, hp: 100, maxHp: 100,
    energy: 100, maxEnergy: 100,
    attackCd: 0, attackT: 0, step: 0, hit: new Set(),
    inv: 0, hurtT: 0, dead: false, deathT: 0,
    dodgeT: 0, dodgeCd: 0, dodgeDir: 1,
    specialCd: 0, attackAnim: "pIdle",
    swing: 0, walkPhase: 0, footTimer: 0,
    swordTime: 0, // buff
    facing: 1,
  };

  const enemies = [];
  const pickups = [];
  const particles = [];
  const floats = [];
  const effects = [];
  const amb = [];
  const keys = Object.create(null);
  const touch = { left: false, right: false, jump: false, attack: false, special: false, dodge: false };

  // ------------------------------------------------------------------ helpers
  const addParticles = (x, y, count, colors, opt = {}) => {
    const speed = opt.speed ?? 180, size = opt.size ?? 3, life = opt.life ?? 0.55;
    const grav = opt.grav ?? 900, up = opt.up ?? 0;
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      const s = rand(speed * 0.25, speed);
      particles.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - up,
        life: rand(life * 0.55, life), max: life,
        color: colors[Math.floor(Math.random() * colors.length)],
        size: rand(size * 0.45, size * 1.35), grav, drag: opt.drag ?? 0,
      });
    }
  };

  const addFloat = (x, y, text, color = "#f0e6cf", size = 20) => {
    floats.push({ x, y, text, color, size, life: 0.9, max: 0.9, vy: -52 });
  };

  const addEffect = (sheet, x, y, opt = {}) => {
    effects.push({
      sheet, x, y, t: 0, dur: opt.dur ?? 0.42,
      scale: opt.scale ?? 1, flip: opt.flip ?? 1,
      alpha: opt.alpha ?? 1, rot: opt.rot ?? 0,
    });
  };

  const aura = (x, y, color, radius, life, width = 2) => {
    particles.push({ aura: true, x, y, color, radius, life, max: life, width });
  };

  const hurtPlayer = (amount, fromX, opt = {}) => {
    if (state !== "play" || player.inv > 0 || player.dead) return;
    if (player.dodgeT > 0 && opt.ignores !== true) return;
    player.hp -= amount;
    damageTaken += amount;
    player.hurtT = 0.4;
    player.inv = opt.iframe ?? 0.85;
    player.kx = (player.x < fromX ? -1 : 1) * 320;
    player.vy = -180;
    shake = Math.max(shake, 15);
    Audio.sfx("hurt", 0.7);
    addParticles(player.x, player.y - 58, 12, ["#d96a6a", "#8e2f38", "#ffffff"], { speed: 210, size: 4, life: 0.5 });
    addFloat(player.x - 20, player.y - 120, "-" + amount, "#ff9a9a", 20);
    if (player.hp <= 0) {
      player.hp = 0;
      player.dead = true;
      player.deathT = 0;
      state = "over";
      shake = 24;
      Audio.sfx("roar", 0.5, 0.8);
      Audio.setMusic("main", 1.2);
      if (score > best) {
        best = score;
        try { localStorage.setItem("ps-best", String(best)); } catch (e) {}
      }
      showScreen("over");
    }
  };

  const killEnemy = (e, cx, cy) => {
    e.dead = true;
    score += Math.round((90 + wave * 12 + (e.score || 0)) * (1 + Math.min(combo, 40) * 0.045));
    kills++;
    combo++;
    comboTimer = 2.6;
    shake = Math.max(shake, e.boss ? 22 : 8);
    hitstop = Math.max(hitstop, e.boss ? 0.10 : 0.045);
    addParticles(e.x, e.y - 50, e.boss ? 60 : 18, e.boss ? ["#7ef0c0", "#b6ffdf", "#eafff6", "#3f8f6a"] : ["#7a1f24", "#b23a3a", "#d8b46a", "#ffffff"], { speed: e.boss ? 420 : 280, size: e.boss ? 6 : 4, life: e.boss ? 1.0 : 0.6, grav: e.boss ? 520 : 900 });
    addEffect(e.boss ? "blast" : "spark", e.x, e.y - 50, { scale: e.boss ? 2.6 : 0.9, dur: e.boss ? 0.8 : 0.35 });
    Audio.sfx("kill", e.boss ? 0.8 : 0.65, e.boss ? 0.8 : 1);
    if (e.boss) {
      Audio.sfx("roar", 0.9, 0.7);
      slowmoHit(0.5, 0.45);
      bossActive = false;
      clearTimer = 3.6;
      bannerText = stage >= STAGES.length - 1 ? "SANG ATSAN TERDUSTA" : "TAHAP " + (stage + 1) + " SELESAI";
      bannerSub = "Skor " + fmt(score) + "  •  " + kills + " musuh";
      bannerKind = "clear";
      banner = 3.6;
      Audio.sfx("stageclear", 0.85, 1);
      Audio.setMusic("main", 2);
      if (stage >= STAGES.length - 1) {
        state = "win";
        showScreen("win");
      }
    }
    const dropChance = e.boss ? 1 : (e.type === "golem" ? 0.24 : e.type === "ronin" ? 0.16 : 0.12);
    if (Math.random() < dropChance) {
      const roll = Math.random();
      const type = roll < 0.45 ? "heart" : roll < 0.8 ? "energy" : "sword";
      pickups.push({ x: e.x, y: e.y - 34, t: 0, life: 15, type, phase: rand(0, 6) });
    }
    const i = enemies.indexOf(e);
    if (i >= 0) enemies.splice(i, 1);
  };

  const slowmoHit = (hold = 0.25, scale = 0.45) => {
    slowmoTimer = Math.max(slowmoTimer, hold);
    slowmo = scale;
  };

  const gainEnergy = (v) => { player.energy = Math.min(player.maxEnergy, player.energy + v); };

  // ------------------------------------------------------------------ input
  const setTouch = (k, v) => { touch[k] = v; };

  const startGame = (fromStage = null) => {
    Audio.resume();
    stage = fromStage === null ? 0 : fromStage;
    wave = 0;
    score = 0; kills = 0; damageTaken = 0; combo = 0; comboTimer = 0;
    enemies.length = 0; pickups.length = 0; particles.length = 0; floats.length = 0; effects.length = 0;
    player.x = 480; player.y = GROUND; player.vy = 0; player.vx = 0; player.kx = 0;
    player.dir = 1; player.hp = player.maxHp; player.energy = player.maxEnergy;
    player.attackCd = 0; player.attackT = 0; player.step = 0; player.inv = 0; player.dead = false;
    player.hurtT = 0; player.specialT = 0; player.animT = 0; player.swordTime = 0;
    player.dodgeT = 0; player.dodgeCd = 0; player.specialCd = 0; player.swordTime = 0;
    player.attackAnim = "pIdle";
    bossActive = false;
    clearTimer = 0;
    prerender();
    waveGap = 0;
    banner = 0;
    state = "play";
    hideScreen();
    Audio.setMusic("battle", 1.2);
    startWave(true);
  };

  const startWave = (instant = false) => {
    wave++;
    bossActive = wave % WAVES_PER_STAGE === 0;
    if (bossActive) {
      const cfg = STAGES[stage];
      bannerText = "TENTARA " + cfg.boss.toUpperCase();
      bannerSub = "Gelombang " + wave + "  •  Tahap " + (stage + 1);
      bannerKind = "boss";
      Audio.sfx("gong", 0.75, 0.9);
      Audio.setMusic("epic", 1.8);
      toSpawn = 0;
      spawnTimer = 0;
      const b = makeBoss(W / 2, GROUND, STAGES[stage].boss);
      enemies.push(b);
      banner = 2.4;
      return;
    }
    toSpawn = waveCount(wave);
    spawnTimer = instant ? 0.35 : 0.5;
    bannerText = "GELOMBANG " + wave;
    bannerSub = "Tahap " + (stage + 1) + "  •  " + STAGES[stage].name;
    bannerKind = "wave";
    banner = 1.4;
    Audio.sfx("bell", 0.35, 1.2);
  };

  const waveCount = (w) => {
    const stageWave = ((w - 1) % WAVES_PER_STAGE) + 1;
    if (stageWave === 1) return 3;
    if (stageWave === 2) return 4;
    if (stageWave === 3) return 3;
    return 4;
  };

  const spawnEnemyOfType = (type, side) => {
    const scale = 1 + (wave - 1) * 0.045;
    let x = side < 0 ? rand(90, 200) : rand(W - 200, W - 90);
    for (let i = 0; i < 8; i++) {
      const clash = enemies.some((e) => !e.dead && Math.abs(e.x - x) < 130 && e.type !== "slime");
      if (!clash) break;
      x = side < 0 ? x - 140 : x + 140;
      if (x < 60 || x > W - 60) x = rand(120, W - 120);
    }
    const base = {
      goblin: { hp: 26, speed: 96, dmg: 6, score: 90, radius: 22, scale: 0.66 },
      ronin: { hp: 50, speed: 80, dmg: 13, score: 150, radius: 24, scale: 0.74 },
      golem: { hp: 135, speed: 42, dmg: 20, score: 240, radius: 34, scale: 0.78 },
    }[type];
    const e = {
      type, x, y: GROUND, vy: 0, vx: 0, kx: 0,
      hp: base.hp * scale, maxHp: base.hp * scale,
      speed: base.speed * (1 + (wave - 1) * 0.02), dmg: base.dmg, score: base.score,
      radius: base.radius, scale: base.scale,
      dead: false, flash: 0, atkCd: rand(0.8, 2.0), atkT: 0, windup: 0,
      dir: player.x > x ? 1 : -1, hit: new Set(),
      anim: type === "goblin" ? "gIdle" : type === "ronin" ? "rIdle" : "mIdle",
      walk: 0, hurtT: 0, deadT: 0, drop: 0,
      ...(type === "ronin" ? { dashT: 0, dashDir: 1, telegraph: 0 } : {}),
      ...(type === "golem" ? { slamT: 0, groundGlow: 0 } : {}),
    };
    enemies.push(e);
    return e;
  };

  const makeBoss = (x, y, name) => ({
    type: "slime", boss: true, x, y, vy: 0, vx: 0, kx: 0,
    hp: STAGES[stage].bossHp * (1 + stage * 0.25), maxHp: STAGES[stage].bossHp * (1 + stage * 0.25),
    speed: 34, dmg: 16, score: 1500, radius: 70, scale: 1.05,
    dead: false, flash: 0, atkCd: 1.4, atkT: 0, windup: 0, dir: player.x > x ? 1 : -1, bossName: name || "TOKOH",
    anim: "bIdle", phase: 1, hit: new Set(), deadT: 0, timer: 0, summoned: 0,
    enraged: false, groundGlow: 0,
  });

  // ------------------------------------------------------------------ player actions
  const canAct = () => state === "play" && !player.dead && player.dodgeT <= 0;

  const attack = () => {
    if (!canAct() || player.attackCd > 0) return;
    player.step = Math.min(3, (player.step || 0) + 1);
    player.attackT = 0.28;
    player.attackCd = 0.34;
    player.hit = new Set();
    player.swing = 1;
    Audio.sfx("swing", 0.6, 1 + (player.step - 1) * 0.05);
    if (player.step === 3) {
      hitstop = Math.max(hitstop, 0.05);
      shake = Math.max(shake, 6);
    }
  };

  const special = () => {
    if (state !== "play" || player.dead) return;
    if (player.specialCd > 0 || player.energy < 35) return;
    player.energy -= 35;
    player.specialCd = 1.0;
    player.attackT = 0.5;
    player.specialT = 0.5;
    player.attackCd = 0.6;
    player.hit = new Set();
    player.swing = 1;
    slowmoHit(0.42, 0.4);
    shake = Math.max(shake, 16);
    Audio.sfx("special", 0.85, 0.95);
    addEffect("slash", player.x, player.y - 70, { scale: 1.9, dur: 0.5, flip: -player.dir });
    for (const e of enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - player.x, e.y - player.y - 50);
      if (d < 135) {
        hurtEnemy(e, 46 * (player.swordTime > 0 ? 1.35 : 1), Math.sign(e.x - player.x) || 1, { heavy: true });
      }
    }
    for (let i = 0; i < 30; i++) {
      const a = rand(0, Math.PI * 2), s = rand(60, 380);
      particles.push({ x: player.x, y: player.y - 60, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.4, 0.8), max: 0.8, color: pick(["#b8ffe0", "#7ef0c0", "#eafff6", "#4fa882"]), size: rand(2, 5), grav: 220, drag: 1.2 });
    }
    addFloat(player.x, player.y - 150, "BUDI", "#b8ffe0", 22);
  };

  const dodge = () => {
    if (state !== "play" || player.dead) return;
    if (player.dodgeCd > 0 || player.dodgeT > 0) return;
    player.dodgeT = 0.3;
    player.dodgeCd = 0.7;
    player.dodgeDir = (keys.ArrowLeft || keys.KeyA ? -1 : 0) || (keys.ArrowRight || keys.KeyD ? 1 : 0) || player.dir;
    player.vx = player.dodgeDir * 430;
    player.kx = 0;
    player.inv = Math.max(player.inv, 0.22);
    Audio.sfx("dash", 0.6, 1.15);
    addParticles(player.x, player.y - 50, 14, ["#dfe9ff", "#9fb6d6"], { speed: 160, size: 3, life: 0.35, grav: 100 });
  };

  const jump = () => {
    if (player.onGround && state === "play" && !player.dead) {
      player.vy = -700;
      player.onGround = false;
      Audio.sfx("jump", 0.5, 1.1);
      addParticles(player.x, GROUND - 6, 8, ["#cfd6dd", "#8d97a1"], { speed: 130, size: 3, life: 0.3, grav: 500 });
    }
  };

  // ------------------------------------------------------------------ combat
  const hurtEnemy = (e, dmg, fromDir, opt = {}) => {
    if (!e || e.dead) return;
    e.hp -= dmg;
    e.flash = 0.12;
    e.kx = -fromDir * (opt.heavy ? 340 : 190);
    Audio.sfx("hit", 0.55, opt.heavy ? 0.85 : 1.05);
    addParticles(e.x, e.y - 46, opt.heavy ? 16 : 8, ["#ffe9b0", "#d8b46a", "#ffffff"], { speed: 220, size: 3, life: 0.4 });
    addEffect("spark", e.x, e.y - 50, { scale: opt.heavy ? 1.2 : 0.8, dur: 0.3 });
    shake = Math.max(shake, opt.heavy ? 9 : 4);
    if (e.hp <= 0) killEnemy(e, e.x, e.y);
  };

  const tryHit = (e, step) => {
    if (!e || e.dead || player.hit.has(e)) return;
    const dmg = [22, 24, 40][step - 1] * (player.swordTime > 0 ? 1.35 : 1);
    const dir = Math.sign(e.x - player.x) || player.dir;
    player.hit.add(e);
    hurtEnemy(e, dmg, dir, { heavy: step === 3 });
    e.kx = -dir * (step === 3 ? 420 : 240);
    addFloat(e.x - 14, e.y - 104, "-" + Math.round(dmg), "#ffe6a8", 18);
    if (step === 3) {
      slowmoHit(0.16, 0.75);
      shake = Math.max(shake, 12);
      addEffect("slash", e.x, e.y - 60, { scale: 1.1, flip: -dir, dur: 0.35 });
    }
  };

  // ------------------------------------------------------------------ player update
  const updatePlayer = (dt) => {
    const p = player;
    p.attackCd = Math.max(0, p.attackCd - dt);
    p.specialCd = Math.max(0, p.specialCd - dt);
    p.dodgeCd = Math.max(0, p.dodgeCd - dt);
    p.inv = Math.max(0, p.inv - dt);
    p.hurtT = Math.max(0, p.hurtT - dt);
    p.attackT = Math.max(0, p.attackT - dt);
    p.specialT = Math.max(0, (p.specialT || 0) - dt);
    p.swing = Math.max(0, p.swing - dt * 4);
    if (p.swordTime > 0) p.swordTime -= dt;
    p.energy = Math.min(p.maxEnergy, p.energy + dt * 9);

    if (p.dead) {
      p.deathT += dt;
      p.vy += 1400 * dt;
      p.y += p.vy * dt;
      if (p.y > GROUND) { p.y = GROUND; p.vy = 0; }
      return;
    }

    let dir = 0;
    if (keys.ArrowLeft || keys.KeyA || touch.left) dir -= 1;
    if (keys.ArrowRight || keys.KeyD || touch.right) dir += 1;
    if (dir !== 0) p.dir = dir;

    const wantDodge = keys.ShiftLeft || keys.ShiftRight || touch.dodge;
    if (wantDodge && p.dodgeT <= 0) dodge();

    if (p.dodgeT > 0) {
      p.dodgeT -= dt;
      p.vx = p.dodgeDir * 430 * Math.min(1, p.dodgeT / 0.3);
      p.onGround = false;
      p.vy = -260;
      p.y += p.vy * dt;
      if (p.y >= GROUND) { p.y = GROUND; p.vy = 0; p.onGround = true; }
      p.x += p.vx * dt;
      p.x = clamp(p.x, 46, W - 46);
      return;
    }

    const target = dir * 285;
    const accel = p.onGround ? 3000 : 1600;
    p.vx += (target - p.vx) * Math.min(1, accel * dt);

    if ((keys.Space || keys.KeyW || keys.ArrowUp || touch.jump) && p.onGround) {
      p.vy = -710;
      p.onGround = false;
      Audio.sfx("jump", 0.5, 1.1);
      addParticles(p.x, GROUND - 6, 8, ["#cfd6dd", "#8d97a1"], { speed: 130, size: 3, life: 0.3, grav: 500 });
    }
    if (!keys.Space && !keys.KeyW && !keys.ArrowUp && p.vy < -260 && p.onGround === false) p.vy = -260;

    p.vy += 2100 * dt;
    p.y += p.vy * dt;
    if (p.y >= GROUND) {
      if (!p.onGround && p.vy > 500) {
        Audio.sfx("land", 0.5, rand(0.9, 1.1));
        addParticles(p.x, GROUND, 12, ["#2a2f36", "#4a5158", "#cfd6dd"], { speed: 190, size: 3, life: 0.4, grav: 800 });
        shake = Math.max(shake, 4);
      }
      p.y = GROUND; p.vy = 0; p.onGround = true;
    } else {
      p.onGround = false;
    }

    p.x += (p.vx + p.kx) * dt;
    p.kx *= Math.exp(-7 * dt);
    p.x = clamp(p.x, 46, W - 46);

    // footsteps
    if (p.onGround && Math.abs(p.vx) > 40) {
      p.footTimer -= dt;
      if (p.footTimer <= 0) {
        p.footTimer = rand(0.26, 0.36);
        Audio.step();
      }
    } else {
      p.footTimer = 0;
    }

    // attack hit window
    if (p.attackT > 0 && p.attackT > 0.10) {
      const range = 92 + (p.step === 3 ? 14 : 0);
      const hy = p.y - 56;
      for (const e of enemies) {
        if (e.dead || p.hit.has(e)) continue;
        const dx = (e.x - p.x) * p.dir;
        const dy = (e.y - 52) - hy;
        if (dx > -30 && dx < range && dx * dx + dy * dy < range * range) tryHit(e, p.step);
      }
      if (p.attackT > 0.10 && p.attackT < 0.19) {
        addEffect("slash", p.x + p.dir * 46, p.y - 62, { scale: 1.15, flip: -p.dir, dur: 0.28 });
      }
    }

    // animation selection
    let next = "pIdle";
    if (p.specialT > 0) next = "pSkill";
    else if (p.attackT > 0) next = "pAttack";
    else if (p.dodgeT > 0) next = "pRun";
    else if (p.specialCd > 0 && p.energy < 35) next = "pIdle";
    else if (p.hurtT > 0) next = "pHit";
    else if (!p.onGround) next = "pJump";
    else if (Math.abs(p.vx) > 40) next = "pRun";
    if (next !== p.attackAnim) {
      p.attackAnim = next;
      p.animT = 0;
    }
    p.animT = (p.animT || 0) + dt * (next === "pRun" ? 11 : next === "pIdle" ? 8 : 1);
  };

  // ------------------------------------------------------------------ enemies
  const shockwaves = [];

  const updateEnemies = (dt) => {
    // separation
    for (let i = 0; i < enemies.length; i++) {
      for (let j = i + 1; j < enemies.length; j++) {
        const a = enemies[i], b = enemies[j];
        if (a.dead || b.dead) continue;
        const dx = b.x - a.x;
        const d = Math.abs(dx);
        const min = a.radius + b.radius - 6;
        if (d < min && d > 0.001) {
          const push = ((min - d) / min) * 0.6;
          a.x -= Math.sign(dx) * push;
          b.x += Math.sign(dx) * push;
        }
      }
    }

    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      updateEnemy(e, dt);
      if (e.dead) {
        e.deadT += dt;
        if (e.boss && e.deadT > 0.6) {
          // corpse lingers; handled by kill flow
        }
      }
    }

    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const s = shockwaves[i];
      s.r += s.vr * dt;
      s.life -= dt;
      if (player.inv <= 0 && Math.abs(s.r - s.hitR) < s.vr * dt + 30 && Math.abs(player.x - s.x) < s.r + 40) {
        // ring reaches the player's lane
        if (Math.abs(player.x - s.x) < s.r + 20) hurtPlayer(s.dmg, s.x);
        s.hitR = s.r;
      }
      if (s.life <= 0 || s.r > 900) shockwaves.splice(i, 1);
    }
  };

  const updateEnemy = (e, dt) => {
    e.flash = Math.max(0, e.flash - dt);
    e.atkCd = Math.max(0, e.atkCd - dt);
    e.atkT = Math.max(0, e.atkT - dt);
    e.groundGlow = Math.max(0, (e.groundGlow || 0) - dt);
    e.walk = (e.walk || 0) + dt * (e.speed || 60) * 0.08;

    if (e._animKey !== e.anim) { e._animKey = e.anim; e.animT = 0; }
    e.animT = (e.animT || 0) + dt;

    if (e.dead) {
      e.x += e.kx * dt;
      e.kx *= Math.exp(-6 * dt);
      e.y += e.vy * dt;
      e.vy += 1800 * dt;
      if (e.y > GROUND) { e.y = GROUND; e.vy = 0; }
      return;
    }

    const dx = player.x - e.x;
    const dist = Math.abs(dx);
    const dir = Math.sign(dx) || 1;
    e.dir = dir;

    if (e.type === "goblin") {
      e.vx = 0;
      if (e.atkT > 0) {
        if (e.atkT <= 0.10 && dist < 96) hurtPlayer(e.dmg, e.x);
        if (e.atkT <= 0) { e.atkCd = rand(1.0, 1.9) + wave * 0.04; e.atkCd = e.atkCd; }
      } else if (e.atkCd <= 0 && dist < 96) {
        e.atkT = 0.20;
        e.atkCd = rand(1.1, 2.0) + wave * 0.04;
        Audio.sfx("whoosh", 0.35, 1.3);
      } else {
        e.vx = (dist > 82 ? dir : -dir * 0.35) * e.speed;
      }
      e.anim = e.atkT > 0 ? "gAttack" : Math.abs(e.vx) > 20 ? "gWalk" : "gIdle";
    } else if (e.type === "ronin") {
      e.vx = 0;
      if (e.atkT > 0) {
        e.dashT -= dt;
        e.vx = e.dir * 470;
        e.x += e.vx * dt;
        if (Math.abs(player.x - e.x) < 96 && Math.abs(player.y - e.y) < 90) hurtPlayer(e.dmg, e.x);
        if (e.dashT <= 0) { e.atkT = 0; e.atkCd = rand(1.5, 2.4); }
      } else if (e.telegraph > 0) {
        e.telegraph -= dt;
        if (e.telegraph <= 0) {
          e.atkT = 0.22;
          e.dashT = 0.22;
          Audio.sfx("whoosh", 0.55, 0.7);
        }
      } else if (e.atkCd <= 0 && dist < 260 && dist > 96) {
        e.telegraph = 0.55;
      } else {
        e.vx = (dist > 160 ? dir : dist < 100 ? -dir * 0.4 : 0) * e.speed;
      }
      e.anim = (e.telegraph > 0 || e.atkT > 0) ? "rAttack" : Math.abs(e.vx) > 20 ? "rWalk" : "rIdle";
    } else if (e.type === "golem") {
      e.vx = 0;
      if (e.atkT > 0) {
        if (e.atkT <= 0.05) {
          if (dist < 165) hurtPlayer(e.dmg, e.x);
          shockwaves.push({ x: e.x, r: 30, vr: 620, dmg: e.dmg, hitR: 0, life: 0.85 });
          Audio.sfx("gong", 0.7, 1.3);
          shake = Math.max(shake, 16);
          addEffect("bolt", e.x, GROUND - 60, { scale: 1.4, dur: 0.5, alpha: 0.9 });
          e.atkCd = rand(2.0, 2.9);
        }
      } else if (e.atkCd <= 0 && dist < 180) {
        e.atkT = 0.62;
        e.groundGlow = 0.62;
        e.atkCd = 999;
        Audio.sfx("roar", 0.45, 1.3);
      } else {
        e.vx = (dist > 118 ? dir : -dir * 0.3) * e.speed;
      }
      e.anim = e.atkT > 0 ? "mAttack" : Math.abs(e.vx) > 15 ? "mWalk" : "mIdle";
    }

    if (e.boss) updateBoss(e, dt);

    // physics + knockback
    e.vy += 2100 * dt;
    e.y += e.vy * dt;
    if (e.y >= GROUND) { e.y = GROUND; e.vy = 0; }
    if (!e.boss) {
      e.x += (e.vx + e.kx) * dt;
      e.kx *= Math.exp(-8 * dt);
      e.x = clamp(e.x, 50, W - 50);
    } else {
      e.x += e.kx * dt;
      e.kx *= Math.exp(-6 * dt);
      e.x = clamp(e.x, 140, W - 140);
    }
  };

  const updateBoss = (e, dt) => {
    const hpPct = e.hp / e.maxHp;
    if (hpPct < 0.5 && !e.enraged) {
      e.enraged = true;
      e.speed = 46;
      e.dmg = 20;
      e.atkCd = 1.2;
      shake = Math.max(shake, 26);
      slowmoHit(0.5, 0.45);
      bannerText = "TUAH!";
      bannerSub = "Dia bangkit kembali";
      bannerKind = "boss";
      banner = 1.8;
      Audio.sfx("gong", 0.9, 0.7);
      addParticles(e.x, e.y - 110, 40, ["#9dffd0", "#eafff6", "#4fae82"], { speed: 380, size: 5, life: 0.9, grav: 300 });
      addEffect("blast", e.x, e.y - 100, { scale: 2.2, dur: 0.8 });
    }

    e.timer = (e.timer || 0) - dt;
    if (e.atkT <= 0 && e.timer <= 0) {
      const phase2 = e.enraged;
      const roll = Math.random();
      if (roll < (phase2 ? 0.5 : 0.7)) {
        e.atkT = 0.62;
        e.groundGlow = 0.62;
        Audio.sfx("roar", 0.7, 1.1);
        Audio.sfx("gong", 0.6, 0.8);
      } else {
        e.atkT = 1.05;
        const n = e.enraged ? 3 : 2;
        for (let i = 0; i < n; i++) {
          if (enemies.filter((x) => x.type === "goblin" && !x.dead).length >= 6) break;
          const side = i % 2 ? 1 : -1;
          const g = spawnEnemyOfType("goblin", side);
          g.x = clamp(e.x + side * 200, 90, W - 90);
          g.hp *= 0.8; g.maxHp *= 0.8;
          g.atkCd = rand(0.8, 1.8);
        }
        addEffect("bolt", e.x, e.y - 120, { scale: 1.6, dur: 0.5 });
        Audio.sfx("bell", 0.6, 0.8);
      }
      e.timer = phase2 ? rand(1.7, 2.3) : rand(2.4, 3.1);
    }

    if (e.atkT > 0) {
      if (e.atkT > 0.55) {
        // windup: ground glow
        e.vx = 0;
      } else {
        // slam
        if (Math.abs(player.x - e.x) < 200 && Math.abs(player.y - e.y) < 220) {
          shockwaves.push({ x: e.x, r: 40, vr: 700, dmg: e.dmg, hitR: 0, life: 0.8 });
          Audio.sfx("gong", 0.9, 0.75);
          shake = Math.max(shake, 22);
        }
        e.atkT = 0;
        e.timer = e.enraged ? rand(1.6, 2.1) : rand(2.2, 2.9);
      }
    } else if (e.timer <= 0) {
      e.atkT = 0.02;
    }

    // idle movement / hop
    const dx = player.x - e.x;
    if (Math.abs(dx) > 40 && e.atkT <= 0) {
      e.x += Math.sign(dx) * (e.speed * dt * 0.55);
    }
    e.x = clamp(e.x, 150, W - 150);
    if (Math.random() < dt * 0.35) {
      e.vy = -430;
      e.anim = "bHop";
    }
    e.anim = e.atkT > 0 ? "bSlam" : e.hp < e.maxHp * 0.5 && Math.random() < 0.02 ? "bSlam" : "bIdle";
  };

  // ------------------------------------------------------------------ pickups
  const updatePickups = (dt) => {
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      p.t += dt;
      if (p.t > p.life) { pickups.splice(i, 1); continue; }
      const dx = player.x - p.x;
      const dy = (player.y - 50) - (p.y - 20);
      if (Math.hypot(dx, dy) < 74) {
        p.x = lerp(p.x, player.x, 0.2);
        p.y = lerp(p.y, player.y - 44, 0.2);
      }
      if (Math.hypot(dx, dy) < 30) {
        if (p.type === "heart") {
          player.hp = Math.min(player.maxHp, player.hp + 35);
          Audio.sfx("pickup", 0.7, 1.2);
          addFloat(p.x, p.y - 40, "+35", "#ff9aa8", 20);
        } else if (p.type === "energy") {
          gainEnergy(30);
          Audio.sfx("energy", 0.7, 1.15);
          addFloat(p.x, p.y - 40, "+ENERGI", "#a8ffd8", 18);
        } else {
          player.swordTime = 12;
          Audio.sfx("powerUp", 0.8, 1.1);
          addFloat(p.x, p.y - 40, "PAJIT 12s", "#ffd98a", 18);
        }
        addParticles(p.x, p.y - 20, 16, ["#ffffff", "#d8b46a", "#b8ffe0"], { speed: 170, size: 3, life: 0.5 });
        pickups.splice(i, 1);
      }
    }
  };

  // ------------------------------------------------------------------ waves / flow
  const updateSpawning = (dt) => {
    if (clearTimer > 0) return;

    if (toSpawn > 0) {
      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        const stageWave = ((wave - 1) % WAVES_PER_STAGE) + 1;
        let type = "goblin";
        if (stageWave >= 4 && Math.random() < 0.55) type = "golem";
        else if (stageWave >= 2 && Math.random() < 0.45) type = "ronin";
        else if (stageWave >= 3 && Math.random() < 0.3) type = "golem";
        const side = Math.random() < 0.5 ? -1 : 1;
        spawnEnemyOfType(type, side);
        toSpawn--;
        spawnTimer = Math.max(0.3, 0.95 - wave * 0.05);
      }
      return;
    }

    const boss = enemies.find((e) => e.boss);
    if (boss && !boss.dead) return;

    const alive = enemies.some((e) => !e.dead);
    if (!alive) {
      waveGap += dt;
      if (waveGap > (bossActive ? 1.2 : 2.1)) {
        if (bossActive) return;
        startWave();
      }
    }
  };

  const updateFloats = (dt) => {
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.life -= dt;
      f.y += f.vy * dt;
      f.vy *= Math.exp(-1.5 * dt);
      if (f.life <= 0) floats.splice(i, 1);
    }
  };

  const updateEffects = (dt) => {
    for (let i = effects.length - 1; i >= 0; i--) {
      effects[i].t += dt;
      if (effects[i].t >= effects[i].dur) effects.splice(i, 1);
    }
  };

  const updateParticles = (dt) => {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      if (p.aura) continue;
      p.vy += (p.grav ?? 0) * dt;
      if (p.drag) p.vx *= Math.exp(-p.drag * dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  };

  const updateAmbient = (dt) => {
    if (amb.length < 46) {
      amb.push({
        x: rand(0, W), y: rand(0, H),
        vy: rand(8, 26), vx: rand(-8, 8),
        size: rand(1.5, 4.5), type: pick(["mote", "mote", "petal", "ash"]),
        phase: rand(0, 6), alpha: rand(0.25, 0.7),
      });
    }
    for (const a of amb) {
      a.y += a.vy * dt;
      a.x += (a.vx + Math.sin(time * 0.7 + a.phase) * 12) * dt;
      if (a.y > H + 10) { a.y = -10; a.x = rand(0, W); }
      if (a.x < -10) a.x = W + 10;
      if (a.x > W + 10) a.x = -10;
    }
  };

  // ------------------------------------------------------------------ main update
  const update = (dt) => {
    time += dt;
    shake = Math.max(0, shake - dt * 55);
    banner = Math.max(0, banner - dt);
    if (slowmoTimer > 0) {
      slowmoTimer -= dt;
      if (slowmoTimer <= 0) slowmo = 1;
    }
    const sdt = dt * slowmo;

    updateParticles(dt);
    updateEffects(dt);
    updateFloats(dt);
    updateAmbient(dt);
    updatePickups(dt);
    for (const s of shockwaves) {
      s.life -= dt;
      if (s.life <= 0) s.dead = true;
    }
    for (let i = shockwaves.length - 1; i >= 0; i--) if (shockwaves[i].dead) shockwaves.splice(i, 1);

    if (state !== "play") return;

    if (clearTimer > 0) {
      clearTimer -= dt;
      if (clearTimer <= 0) {
        state = "clear";
        showScreen("clear");
      }
      return;
    }

    if (hitstop > 0) {
      hitstop -= dt;
      return;
    }

    updatePlayer(sdt);
    updateEnemies(sdt);
    updateSpawning(sdt);

    if (player.hp <= 0 && state === "play") {
      player.hp = 0;
      player.dead = true;
      state = "over";
      showScreen("over");
    }
  };

  // ------------------------------------------------------------------ rendering
  const S = {};

  const drawHeart = (x, y, s, filled, dim = false) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = filled ? (dim ? "rgba(190,90,95,0.9)" : "rgba(206,70,82,0.95)") : "rgba(255,255,255,0.10)";
    ctx.strokeStyle = filled ? "rgba(255,222,205,0.65)" : "rgba(255,255,255,0.18)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 5);
    ctx.bezierCurveTo(-9, -3, -7, -13, 0, -8);
    ctx.bezierCurveTo(7, -13, 9, -3, 0, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };

  const roundRect = (x, y, w, h, r) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  const hash = (n) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  };

  const drawTree = (x, base, h, w, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x - Math.max(1.5, w * 0.05), base - h * 0.18, Math.max(3, w * 0.1), h * 0.22);
    const layers = [
      [0.0, -h * 0.78, w * 0.62, h * 0.3],
      [0.06, -h * 0.56, w * 0.74, h * 0.32],
      [0.12, -h * 0.32, w * 0.62, h * 0.3],
    ];
    for (const [dx, dy, lw, lh] of layers) {
      ctx.beginPath();
      ctx.moveTo(x + dx * w, base + dy);
      ctx.lineTo(x - lw / 2, base + dy + lh);
      ctx.lineTo(x + lw / 2, base + dy + lh);
      ctx.closePath();
      ctx.fill();
    }
  };

  const drawBamboo = (x, base, h, w, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x - w / 2, base - h, w, h);
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    for (let y = base - h + 18; y < base; y += 34) {
      ctx.fillRect(x - w / 2, y, w, 4);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    for (let i = 0; i < 5; i++) {
      const ly = base - h * (0.25 + i * 0.13);
      const dir = i % 2 ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(x, ly);
      ctx.quadraticCurveTo(x + dir * 26, ly - 12, x + dir * (44 + (i % 3) * 12), ly - 26);
      ctx.stroke();
    }
  };

  const drawTorii = (x, base, s, color) => {
    ctx.strokeStyle = color;
    ctx.lineCap = "round";
    ctx.lineWidth = 14 * s;
    ctx.beginPath();
    ctx.moveTo(x - 150 * s, base - 300 * s);
    ctx.lineTo(x + 150 * s, base - 300 * s);
    ctx.stroke();
    ctx.lineWidth = 20 * s;
    ctx.beginPath();
    ctx.moveTo(x - 175 * s, base - 250 * s);
    ctx.lineTo(x + 175 * s, base - 250 * s);
    ctx.stroke();
    ctx.lineWidth = 12 * s;
    ctx.beginPath();
    ctx.moveTo(x - 110 * s, base - 290 * s);
    ctx.lineTo(x - 96 * s, base);
    ctx.moveTo(x + 110 * s, base - 290 * s);
    ctx.lineTo(x + 96 * s, base);
    ctx.stroke();
  };

  // ------------------------------------------------------------------ pre-rendered layers
  let bgFar = null, bgMid = null, fogSprite = null, moteSprite = null;

  const prerender = () => {
    const OW = W + 700;
    const mk = (w, h) => {
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      return [c, c.getContext("2d")];
    };

    // far: graded photo + tint + ground (static plate)
    {
      const [c, g] = mk(OW, H);
      const sc = Math.max(W / BG.width, H / BG.height);
      const dw = BG.width * sc, dh = BG.height * sc;
      if (BG.complete && BG.naturalWidth) {
        g.save();
        g.filter = "saturate(0.62) contrast(1.04) brightness(0.94)";
        g.drawImage(BG, (OW - dw) / 2, (H - dh) / 2, dw, dh);
        g.restore();
      } else {
        g.fillStyle = "#101820";
        g.fillRect(0, 0, OW, H);
      }
      const st = STAGES[stage] || STAGES[0];
      const tg = g.createLinearGradient(0, 0, 0, H);
      tg.addColorStop(0, `rgba(${st.tint[0]},${st.tint[1]},${st.tint[2]},${st.tintA + 0.22})`);
      tg.addColorStop(0.55, `rgba(${st.tint[0]},${st.tint[1]},${st.tint[2]},0.05)`);
      tg.addColorStop(1, "rgba(6,10,14,0.62)");
      g.fillStyle = tg;
      g.fillRect(0, 0, OW, H);

      const gg = g.createLinearGradient(0, GROUND, 0, H);
      if (st.theme === "bamboo") { gg.addColorStop(0, "rgba(24,44,30,0.98)"); gg.addColorStop(1, "rgba(8,16,12,1)"); }
      else if (st.theme === "shrine") { gg.addColorStop(0, "rgba(30,26,44,0.98)"); gg.addColorStop(1, "rgba(8,8,14,1)"); }
      else { gg.addColorStop(0, "rgba(20,26,34,0.98)"); gg.addColorStop(1, "rgba(6,9,13,1)"); }
      g.fillStyle = gg;
      g.fillRect(0, GROUND, OW, H - GROUND);
      g.fillStyle = "rgba(216,180,106,0.3)";
      g.fillRect(0, GROUND, OW, 3);
      g.fillStyle = "rgba(255,255,255,0.05)";
      g.fillRect(0, GROUND + 3, OW, 2);

      // a few grass tufts along the floor
      g.strokeStyle = "rgba(12,18,14,0.65)";
      g.lineWidth = 2;
      for (let i = 0; i < 22; i++) {
        const x = i * 52 + hash(i) * 22;
        const h = 5 + hash(i + 5) * 11;
        g.beginPath();
        g.moveTo(x, GROUND + 2);
        g.quadraticCurveTo(x - 3, GROUND - h, x - 6, GROUND - h - 4);
        g.moveTo(x, GROUND + 2);
        g.quadraticCurveTo(x + 2, GROUND - h + 1, x + 5, GROUND - h - 2);
        g.stroke();
      }
      bgFar = c;
    }

    // mid: silhouette layer (transparent)
    {
      const [c, g] = mk(OW, H);
      g.translate(350, 0);
      const mid = GROUND - 10;
      if (st_theme() === "bamboo") {
        for (let i = 0; i < 18; i++) {
          const x = i * 62 - 40;
          const h = 240 + hash(i) * 240;
          drawBamboo(x, mid + 30, h, 24 + hash(i + 9) * 20, "rgba(16,40,28,0.5)");
        }
      } else if (st_theme() === "shrine") {
        drawTorii(W * 0.24 - 350, mid + 40, 1.15, "rgba(28,20,34,0.72)");
        drawTorii(W * 0.82 - 350, mid + 40, 0.9, "rgba(28,20,34,0.6)");
        for (let i = 0; i < 12; i++) drawTree(i * 110 - 350, mid + 40, 150 + hash(i) * 150, 50 + hash(i + 4) * 34, "rgba(20,24,42,0.5)");
        for (let i = 0; i < 6; i++) {
          const lx = 120 + i * 140;
          const ly = 130 + hash(i) * 120;
          const g2 = g.createRadialGradient(lx, ly, 0, lx, ly, 30);
          g2.addColorStop(0, "rgba(255,190,110,0.35)");
          g2.addColorStop(1, "rgba(255,170,90,0)");
          g.fillStyle = g2;
          g.beginPath(); g.arc(lx, ly, 30, 0, Math.PI * 2); g.fill();
          g.fillStyle = "rgba(255,214,150,0.85)";
          g.beginPath(); g.arc(lx, ly, 5, 0, Math.PI * 2); g.fill();
        }
      } else {
        for (let i = 0; i < 18; i++) drawTree(i * 84 - 350, mid + 60, 170 + hash(i + 3) * 210, 56 + hash(i + 7) * 38, "rgba(16,28,40,0.55)");
      }
      bgMid = c;
    }

    // fog sprite
    {
      const [c] = mk(512, 512);
      const g = c.getContext("2d");
      const rg = g.createRadialGradient(256, 256, 0, 256, 256, 256);
      rg.addColorStop(0, "rgba(220,230,238,0.55)");
      rg.addColorStop(0.55, "rgba(220,230,238,0.18)");
      rg.addColorStop(1, "rgba(220,230,238,0)");
      g.fillStyle = rg;
      g.fillRect(0, 0, 512, 512);
      fogSprite = c;
    }
    // mote sprite
    {
      const [c] = mk(96, 96);
      const g = c.getContext("2d");
      const rg = g.createRadialGradient(48, 48, 0, 48, 48, 48);
      rg.addColorStop(0, "rgba(225,240,255,0.9)");
      rg.addColorStop(1, "rgba(225,240,255,0)");
      g.fillStyle = rg;
      g.fillRect(0, 0, 96, 96);
      moteSprite = c;
    }
  };

  const st_theme = () => (STAGES[stage] || STAGES[0]).theme;

  const drawBackground = () => {
    if (!bgFar) return;
    const px = player ? player.x - W / 2 : 0;
    ctx.drawImage(bgFar, -350 - px * 0.02, 0);
    ctx.drawImage(bgMid, -350 - px * 0.07, 0);
    for (let i = 0; i < 3; i++) {
      const x = ((time * (8 + i * 5) + px * 0.16) % (W + 700)) - 350;
      const w = 780 - i * 130;
      ctx.globalAlpha = 0.55 - i * 0.14;
      ctx.drawImage(fogSprite, x, 80 + i * 95, w, w * 0.6);
    }
    ctx.globalAlpha = 1;
  };

  const drawAmbient = () => {
    for (const a of amb) {
      const p = (time * 0.001 + a.phase) % 1;
      if (a.type === "mote") {
        if (moteSprite) {
          const sz = a.size * 9;
          ctx.globalAlpha = a.alpha * 0.55;
          ctx.drawImage(moteSprite, a.x - sz / 2, a.y - sz / 2, sz, sz);
        } else {
          ctx.globalAlpha = a.alpha * 0.4;
          ctx.fillStyle = "#dff0ff";
          ctx.beginPath();
          ctx.arc(a.x, a.y, a.size, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (a.type === "petal") {
        ctx.save();
        ctx.globalAlpha = a.alpha * 0.8;
        ctx.fillStyle = "#f3d9c4";
        ctx.translate(a.x, a.y);
        ctx.rotate(time * 0.8 + a.phase);
        ctx.fillRect(-a.size, -a.size * 0.6, a.size * 2, a.size * 1.2);
        ctx.restore();
      } else {
        ctx.globalAlpha = a.alpha * 0.6;
        ctx.fillStyle = "#c9b48a";
        ctx.fillRect(a.x, a.y, a.size, a.size);
        ctx.globalAlpha = 1;
      }
    }
  };

  const drawChar = (key, t, x, y, opt = {}) => {
    const sh = S[key];
    if (!sh) return;
    const frames = sh.frames;
    let idx = 0, acc = 0;
    for (let i = 0; i < frames.length; i++) {
      if (t < acc + frames[i].dur || i === frames.length - 1) { idx = i; break; }
      acc += frames[i].dur;
    }
    if (opt.range) idx = clamp(idx, opt.range[0], Math.min(frames.length - 1, opt.range[1]));
    const f = frames[idx];
    const dw = sh.fw * sh.scale;
    const dh = sh.fh * sh.scale;
    ctx.save();
    ctx.globalAlpha = opt.alpha ?? 1;
    if (opt.alpha === 0) ctx.globalAlpha = 0;
    ctx.translate(x, y);
    ctx.scale(opt.flip ? -1 : 1, 1);
    if (opt.rot) ctx.rotate(opt.rot);
    ctx.drawImage(sh.img, f.x, f.y, f.w, f.h, -sh.pivot.x * sh.scale, -sh.pivot.y * sh.scale, dw, dh);
    ctx.restore();
  };

  const drawShadow = (x, y, rx, ry = 8, alpha = 0.35) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "#000";
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  const drawEntity = (e) => {
    if (e.type === "slime") {
      if (e.boss) {
        drawShadow(e.x, e.y - 6, 70, 16, 0.4);
        if (e.groundGlow > 0) {
          const g = ctx.createRadialGradient(e.x, e.y - 40, 10, e.x, e.y - 40, 190);
          g.addColorStop(0, `rgba(140,255,200,${0.22 * e.groundGlow})`);
          g.addColorStop(1, "rgba(140,255,200,0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(e.x, e.y - 40, 190, 0, Math.PI * 2);
          ctx.fill();
        }
        let key = e.anim || "bIdle";
        if (e.dead) key = "bDeath";
        if (e.atkT > 0.55) key = "bSlam";
        drawChar(key, e.animT || 0, e.x, e.y - 4, { flip: e.dir < 0 });
        return;
      }
      return;
    }

    let key, t = e.animT || 0;
    if (e.dead) {
      key = e.type === "goblin" ? "gDeath" : e.type === "ronin" ? "rDeath" : "mDeath";
    } else if (e.type === "goblin") key = e.anim === "gAttack" ? "gAttack" : e.anim === "gWalk" ? "gWalk" : "gIdle";
    else if (e.type === "ronin") key = e.anim === "rAttack" ? "rAttack" : e.anim === "rWalk" ? "rWalk" : "rIdle";
    else key = e.anim === "mAttack" ? "mAttack" : e.anim === "mWalk" ? "mWalk" : "mIdle";

    if (e.type === "ronin" && e.telegraph > 0) {
      const a = clamp(e.telegraph / 0.55, 0, 1);
      ctx.save();
      ctx.globalAlpha = 0.25 + a * 0.45;
      ctx.strokeStyle = "#9fd8ff";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(e.x, e.y - 70, 70 + (1 - a) * 30, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (e.type === "golem" && e.groundGlow > 0) {
      const g = ctx.createRadialGradient(e.x, e.y - 30, 10, e.x, e.y - 30, 190);
      g.addColorStop(0, `rgba(255,150,90,${0.25 * e.groundGlow})`);
      g.addColorStop(1, "rgba(255,120,60,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(e.x, e.y - 30, 190, 0, Math.PI * 2);
      ctx.fill();
    }

    drawShadow(e.x, e.y - 4, e.radius * 0.9, 10, 0.34);
    drawChar(key, t, e.x, e.y, { flip: e.dir < 0, alpha: e.dead ? 0.85 : 1 });

    if (e.boss) {
      const p = clamp(e.hp / e.maxHp, 0, 1);
      const w = 520, x = W / 2 - w / 2, y = 92;
      ctx.save();
      ctx.fillStyle = "rgba(6,10,14,0.72)";
      roundRect(x - 6, y - 26, w + 12, 58, 10);
      ctx.fill();
      ctx.strokeStyle = e.enraged ? "rgba(255,120,120,0.6)" : "rgba(216,180,106,0.45)";
      ctx.lineWidth = 1.5;
      roundRect(x - 6, y - 26, w + 12, 58, 10);
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.fillStyle = "#efe4cc";
      ctx.font = "600 15px Georgia, serif";
      ctx.fillText(e.bossName || "TOKOH", W / 2, y - 8);
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      roundRect(x, y, w, 14, 4);
      ctx.fill();
      const grd = ctx.createLinearGradient(x, 0, x + w, 0);
      if (e.enraged) { grd.addColorStop(0, "#8e2f38"); grd.addColorStop(1, "#d06a6a"); }
      else { grd.addColorStop(0, "#3f7f68"); grd.addColorStop(1, "#8fd8b4"); }
      ctx.fillStyle = grd;
      roundRect(x, y, w * p, 14, 4);
      ctx.fill();
      if (p < 1) {
        ctx.fillStyle = "rgba(255,255,255,0.10)";
        roundRect(x + w * p, y, w - w * p, 14, 4);
        ctx.fill();
      }
      if (e.enraged) {
        ctx.fillStyle = "#ffb3b3";
        ctx.font = "600 12px Georgia, serif";
        ctx.fillText("BERKENAAR", W / 2, y + 46);
      }
      ctx.restore();
    }
  };

  const drawPickup = (p) => {
    const bob = Math.sin(time * 4 + p.phase) * 5;
    const x = p.x, y = p.y - 22 + bob;
    const color = p.type === "heart" ? "#e98a9a" : p.type === "energy" ? "#8fe8c8" : "#f0cd8a";
    ctx.save();
    const g = ctx.createRadialGradient(x, y, 2, x, y, 26);
    g.addColorStop(0, color + "99");
    g.addColorStop(1, color + "00");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, 26, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(10,14,18,0.85)";
    ctx.beginPath();
    ctx.arc(x, y, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = color;
    if (p.type === "heart") {
      ctx.beginPath();
      ctx.moveTo(x, y + 5);
      ctx.bezierCurveTo(x - 7, y, x - 5, y - 8, x, y - 4);
      ctx.bezierCurveTo(x + 5, y - 8, x + 7, y, x, y + 5);
      ctx.fill();
    } else if (p.type === "energy") {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-5, -5, 10, 10);
      ctx.restore();
    } else {
      ctx.save();
      ctx.translate(x, y - 3);
      ctx.rotate(-0.5);
      ctx.fillRect(-2, -9, 4, 18);
      ctx.fillRect(-9, 6, 18, 4);
      ctx.restore();
    }
    ctx.restore();

    // lifetime ring
    const left = clamp(p.life / 15, 0, 1);
    ctx.strokeStyle = "rgba(255,255,255,0.25)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y + 20, 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left);
    ctx.stroke();
  };

  const drawParticles = () => {
    for (const p of particles) {
      const a = clamp(p.life / p.max, 0, 1);
      if (p.aura) {
        ctx.save();
        ctx.globalAlpha = a * 0.7;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.width || 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * (1.4 - a * 0.4), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        continue;
      }
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      if (p.size > 4) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.7, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
    }
    ctx.globalAlpha = 1;
  };

  const drawFloats = () => {
    ctx.textAlign = "center";
    for (const f of floats) {
      ctx.globalAlpha = clamp(f.life / f.max * 1.6, 0, 1);
      ctx.font = "600 " + f.size + "px Georgia, serif";
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillText(f.text, f.x + 1, f.y + 2);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  };

  const drawEffects = () => {
    for (const ef of effects) {
      const sh = S[ef.sheet];
      if (!sh) continue;
      const p = ef.t / ef.dur;
      const idx = Math.min(sh.frames.length - 1, Math.floor(p * sh.frames.length));
      const f = sh.frames[idx];
      const dw = sh.fw * sh.scale * (0.7 + p * 0.5);
      const dh = sh.fh * sh.scale * (0.7 + p * 0.5);
      ctx.save();
      ctx.globalAlpha = (1 - p) * (ef.alpha ?? 1);
      ctx.translate(ef.x, ef.y);
      ctx.rotate(ef.rot || 0);
      ctx.scale(ef.flip || 1, 1);
      ctx.drawImage(sh.img, f.x, f.y, f.w, f.h, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
    }
  };

  const drawHUD = () => {
    ctx.save();
    const scrim = ctx.createLinearGradient(0, 0, 0, 150);
    scrim.addColorStop(0, "rgba(4,7,11,0.55)");
    scrim.addColorStop(1, "rgba(4,7,11,0)");
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, W, 150);
    ctx.textBaseline = "alphabetic";

    // health: five hearts
    for (let i = 0; i < 5; i++) {
      drawHeart(30 + i * 34, 44, 1.35, i * 20 < player.hp, player.hp < 40);
    }

    // energy / budi bar
    const bx = 28, by = 82, bw = 208, bh = 12;
    ctx.fillStyle = "rgba(6,10,14,0.62)";
    roundRect(bx - 4, by - 4, bw + 8, bh + 8, 6);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.10)";
    roundRect(bx, by, bw, bh, 4);
    ctx.fill();
    const eP = clamp(player.energy / player.maxEnergy, 0, 1);
    const eg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    eg.addColorStop(0, "#2f7f68");
    eg.addColorStop(1, "#8fe8c8");
    ctx.fillStyle = eg;
    roundRect(bx, by, bw * eP, bh, 4);
    ctx.fill();
    if (player.specialCd > 0) {
      ctx.fillStyle = "rgba(8,12,16,0.55)";
      roundRect(bx, by, bw * (1 - clamp(1 - player.specialCd, 0, 1)), bh, 4);
      ctx.fill();
    }
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(233,226,210,0.8)";
    ctx.font = "600 11px Georgia, serif";
    ctx.fillText("BUDI", bx, by + 30);

    // score / stage
    ctx.textAlign = "right";
    ctx.shadowColor = "rgba(0,0,0,0.9)";
    ctx.shadowBlur = 8;
    ctx.fillStyle = "rgba(240,232,214,0.96)";
    ctx.font = "600 26px Georgia, serif";
    ctx.fillText(fmt(score), W - 28, 40);
    ctx.font = "15px Georgia, serif";
    ctx.fillStyle = "rgba(233,226,210,0.72)";
    ctx.fillText("BEST " + fmt(best), W - 28, 64);
    ctx.fillText("TAHAP " + (stage + 1) + "  •  GELOMBANG " + (state === "title" ? 0 : wave), W - 28, 88);
    ctx.shadowBlur = 0;

    // combo
    if (combo > 1 && state === "play") {
      const mult = 1 + Math.min(combo, 40) * 0.045;
      const pop = 1 + Math.max(0, 1 - comboTimer / 2.6) * 0.08;
      ctx.textAlign = "center";
      ctx.globalAlpha = clamp(comboTimer / 0.4, 0, 1);
      ctx.font = "600 " + Math.round(30 * pop) + "px Georgia, serif";
      ctx.fillStyle = "#ffe6a8";
      ctx.fillText("x" + mult.toFixed(2), W / 2, 132);
      ctx.font = "600 12px Georgia, serif";
      ctx.fillStyle = "rgba(255,230,168,0.8)";
      ctx.fillText("COMBO  " + combo, W / 2, 150);
      ctx.globalAlpha = 1;
    }

    // boss bar
    const boss = enemies.find((e) => e.boss && !e.dead);
    if (boss) {
      const bw2 = 380, bx2 = W / 2 - bw2 / 2, by2 = 54, bh2 = 14;
      const bp = clamp(boss.hp / boss.maxHp, 0, 1);
      ctx.textAlign = "center";
      ctx.font = "600 12px Georgia, serif";
      ctx.fillStyle = "rgba(255,230,168,0.9)";
      ctx.fillText(boss.bossName || "TENTARA", W / 2, by2 - 8);
      ctx.fillStyle = "rgba(6,10,14,0.72)";
      roundRect(bx2 - 3, by2 - 3, bw2 + 6, bh2 + 6, 7);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.12)";
      roundRect(bx2, by2, bw2, bh2, 5);
      ctx.fill();
      const bg = ctx.createLinearGradient(bx2, 0, bx2 + bw2, 0);
      bg.addColorStop(0, "#8a2f2f");
      bg.addColorStop(0.5, "#d1483a");
      bg.addColorStop(1, "#f08a5a");
      ctx.fillStyle = bg;
      roundRect(bx2, by2, bw2 * bp, bh2, 5);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,220,170,0.35)";
      ctx.lineWidth = 1;
      roundRect(bx2, by2, bw2, bh2, 5);
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.textAlign = "left";
    }

    // banner
    if (banner > 0 && (state === "play" || state === "clear")) {
      const a = clamp(banner / 0.35, 0, 1) * clamp((banner - 0.2) / 0.4, 0, 1);
      ctx.globalAlpha = a;
      ctx.textAlign = "center";
      const isBoss = bannerKind === "boss";
      const isClear = bannerKind === "clear";
      ctx.fillStyle = isBoss ? "#e9a0a0" : isClear ? "#a8e8c8" : "rgba(233,226,210,0.95)";
      ctx.font = "600 " + (isBoss ? 44 : 34) + "px Georgia, serif";
      ctx.shadowColor = "rgba(0,0,0,0.9)";
      ctx.shadowBlur = 14;
      ctx.fillText(bannerText, W / 2, 250);
      ctx.shadowBlur = 0;
      if (bannerSub) {
        ctx.font = "17px Georgia, serif";
        ctx.fillStyle = "rgba(233,226,210,0.8)";
        ctx.fillText(bannerSub, W / 2, 280);
      }
      ctx.globalAlpha = 1;
    }

    // low health vignette
    if (state === "play" && player.hp < 40) {
      const k = 1 - player.hp / 40;
      const g = ctx.createRadialGradient(W / 2, H / 2, 120, W / 2, H / 2, H * 0.8);
      g.addColorStop(0, "rgba(160,20,30,0)");
      g.addColorStop(1, `rgba(160,20,30,${0.35 * k})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    // touch cooldown hints
    if (state === "play") {
      ctx.textAlign = "left";
      ctx.font = "600 12px Georgia, serif";
      ctx.fillStyle = "rgba(233,226,210,0.55)";
      const sp = player.specialCd > 0;
      ctx.fillText(sp ? "ELENGAN SEBAGIAN" : "J/K: SERANG   •   L: ELENGAN   •   SHIFT: ELUR   •   SPACE: LOMPAT", 28, H - 22);
    }

    ctx.restore();
  };

  const render = () => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const sx = shake > 0.2 ? rand(-shake, shake) : 0;
    const sy = shake > 0.2 ? rand(-shake, shake) : 0;
    ctx.save();
    ctx.translate(sx, sy);

    drawBackground();
    drawAmbient();

    const all = enemies.map((e) => ({ y: e.y, e, kind: "e" }));
    if (state === "play" || state === "paused") all.push({ y: player.y, e: player, kind: "p" });
    all.sort((a, b) => a.y - b.y);
    for (const o of all) {
      if (o.kind === "e") drawEntity(o.e);
      else drawPlayerEntity();
    }

    for (const p of pickups) drawPickup(p);
    drawEffects();
    drawParticles();
    drawFloats();
    ctx.restore();

    if (state === "play" || state === "paused" || state === "clear") drawHUD();
  };

  const drawPlayerEntity = () => {
    const p = player;
    drawShadow(p.x, p.y - 4, 26, 9, 0.35);
    let key = "pIdle";
    let t = p.animT || 0;
    let range = null;
    if (p.dead) {
      key = "pDeath";
      t = p.deathT || 0;
    } else if (p.specialT > 0) key = "pSkill";
    else if (p.attackT > 0) {
      key = "pAttack";
      if (p.step >= 3) range = [24, 37];
      else if (p.step === 2) range = [12, 25];
      else range = [0, 12];
    } else if (p.hurtT > 0) key = "pHurt";
    else if (p.dodgeT > 0) key = "pRun";
    else if (!p.onGround) key = "pJump";
    else if (p.attackAnim === "pRun") key = "pRun";
    drawChar(key, t, p.x, p.y, { flip: p.dir < 0 });

    if (p.inv > 0 && Math.floor(time * 24) % 2 === 0) {
      ctx.save();
      ctx.globalAlpha = 0.4;
      ctx.strokeStyle = "#bfe6ff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 58, 38, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (p.swordTime > 0) {
      ctx.save();
      ctx.globalAlpha = 0.5 + 0.3 * Math.sin(time * 12);
      ctx.strokeStyle = "#ffd98a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 60, 46, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  };

  // ------------------------------------------------------------------ screens
  const screenEl = () => document.getElementById("screen");

  const showScreen = (name) => {
    const el = screenEl();
    const bestLine = `<div class="meta">BEST <b>${fmt(best)}</b></div>`;
    const stats = `
      <div class="stats">
        <div><span>Skor</span><b>${fmt(score)}</b></div>
        <div><span>Gelombang</span><b>${wave}</b></div>
        <div><span>Musuh</span><b>${kills}</b></div>
        <div><span>Diterima</span><b>${fmt(damageTaken)}</b></div>
      </div>`;

    let html = "";
    if (name === "title") {
      html = `
        <div class="panel">
          <div class="kicker">Arena Wuxia</div>
          <h1>PEDANG <span>SUNYI</span></h1>
          <p class="tag">Satu pedang. Ruang sempit. Pelarian tak ada.</p>
          <button class="btn primary" data-action="start">MULAI</button>
          ${bestLine}
          <div class="keys">A/D bergerak • W/Spasi lompat • J/K serang • L budi • Shift loncat • P pause • M bunyi</div>
          <div class="credits">Sprite: SpriteCanvas (CC0) • Audio: sfxbrew • Latar: Wikimedia Commons (CC0)</div>
        </div>`;
    } else if (name === "paused") {
      html = `
        <div class="panel small">
          <div class="kicker">Satu jeda</div>
          <h2>TERPAUSE</h2>
          <button class="btn primary" data-action="resume">LANJUTKAN</button>
          <button data-action="restart">ULANG DARI AWAL</button>
          <div class="settings">
            <label>Musik <input type="range" min="0" max="1" step="0.01" data-vol="music" value="${Audio.volumes.music}"></label>
            <label>Efek <input type="range" min="0" max="1" step="0.01" data-vol="sfx" value="${Audio.volumes.sfx}"></label>
            <label class="check"><input type="checkbox" data-mute ${Audio.muted ? "checked" : ""}> Bunyi</label>
          </div>
          <div class="keys">P/Esc lanjut • R ulang • M bunyi</div>
        </div>`;
    } else if (name === "clear") {
      html = `
        <div class="panel">
          <div class="kicker">Tahap ${stage + 1} selesai</div>
          <h2>${stage === STAGES.length - 1 ? "SANG ATSAN TERDUSTA" : "LANTU BERHADAPAN"}</h2>
          ${stats}
          <button class="btn primary" data-action="next">LANJUT</button>
        </div>`;
    } else if (name === "over") {
      html = `
        <div class="panel">
          <div class="kicker">Gelap</div>
          <h2>ANDA TERTARIK OLEH KEGELAPAN</h2>
          ${stats}
          <div class="meta">BEST <b>${fmt(best)}</b></div>
          <button class="btn primary" data-action="retry">COBA LAGI</button>
        </div>`;
    } else if (name === "win") {
      html = `
        <div class="panel">
          <div class="kicker">Sungkai</div>
          <h2>KEMENANGAN</h2>
          <p class="tag">Pedang sunyi diam. Hujan berhenti.</p>
          ${stats}
          <div class="meta">BEST <b>${fmt(best)}</b></div>
          <button class="btn primary" data-action="restart">MAIN LAGI</button>
        </div>`;
    }
    el.innerHTML = html;
    el.classList.add("show");
  };

  const hideScreen = () => screenEl().classList.remove("show");

  const togglePause = () => {
    if (state === "play") {
      state = "paused";
      showScreen("paused");
    } else if (state === "paused") {
      state = "play";
      hideScreen();
    }
  };

  const toggleMute = () => {
    Audio.muted = !Audio.muted;
    try { localStorage.setItem("ps-muted", Audio.muted ? "1" : "0"); } catch (e) {}
    if (Audio.ctx) {
      Audio.sfxGain.gain.setTargetAtTime(Audio.muted ? 0 : Audio.volumes.sfx, Audio.ctx.currentTime, 0.1);
    }
  };

  // ------------------------------------------------------------------ input
  window.addEventListener("keydown", (e) => {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(e.code)) e.preventDefault();
    keys[e.code] = true;
    if (e.repeat) return;
    Audio.resume();

    if (state === "title" || state === "over" || state === "win") {
      if (e.code === "Enter" || e.code === "Space" || e.code === "KeyR") startGame(state === "win" ? 0 : 0);
      return;
    }
    if (state === "paused") {
      if (e.code === "KeyP" || e.code === "Escape") togglePause();
      return;
    }
    if (state === "play") {
      if (e.code === "KeyP" || e.code === "Escape") { togglePause(); return; }
      if (e.code === "KeyM") { toggleMute(); return; }
      if (e.code === "KeyR") { startGame(stage); return; }
      if (e.code === "KeyJ" || e.code === "KeyK") attack();
      if (e.code === "KeyL" || e.code === "KeyF") special();
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") dodge();
    }
  });
  window.addEventListener("keyup", (e) => { keys[e.code] = false; });

  const bindTouch = () => {
    const el = document.getElementById("touch");
    if (!el) return;
    const coarse = window.matchMedia("(pointer: coarse)").matches || "ontouchstart" in window;
    el.classList.toggle("show", coarse);

    el.querySelectorAll("[data-act]").forEach((btn) => {
      const act = btn.dataset.act;
      const down = (e) => {
        e.preventDefault();
        Audio.resume();
        if (act === "left") touch.left = true;
        else if (act === "right") touch.right = true;
        else if (act === "jump") touch.jump = true;
        else if (act === "attack") attack();
        else if (act === "special") special();
        else if (act === "dodge") dodge();
        btn.classList.add("press");
      };
      const up = (e) => {
        e.preventDefault();
        if (act === "left") touch.left = false;
        else if (act === "right") touch.right = false;
        else if (act === "jump") touch.jump = false;
        btn.classList.remove("press");
      };
      btn.addEventListener("pointerdown", down);
      btn.addEventListener("pointerup", up);
      btn.addEventListener("pointercancel", up);
      btn.addEventListener("pointerleave", up);
    });
  };
  bindTouch();

  screenEl().addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const a = btn.dataset.action;
    if (a === "start" || a === "retry") startGame(stage > 0 && state === "clear" ? stage : 0);
    else if (a === "next") startGame(stage + 1);
    else if (a === "restart") startGame(state === "win" ? 0 : stage);
    else if (a === "resume") togglePause();
  });

  screenEl().addEventListener("input", (e) => {
    const vol = e.target.dataset.vol;
    if (vol) {
      const v = parseFloat(e.target.value);
      Audio.volumes[vol] = v;
      try { localStorage.setItem("ps-" + vol, String(v)); } catch (err) {}
      if (Audio.ctx) {
        const g = vol === "music" ? Audio.musicGain : Audio.sfxGain;
        g.gain.setTargetAtTime(Audio.muted && vol === "sfx" ? 0 : v, Audio.ctx.currentTime, 0.05);
      }
    }
    if (e.target.dataset.mute !== undefined) {
      Audio.muted = e.target.checked;
      try { localStorage.setItem("ps-muted", Audio.muted ? "1" : "0"); } catch (err) {}
      if (Audio.ctx) Audio.sfxGain.gain.setTargetAtTime(Audio.muted ? 0 : Audio.volumes.sfx, Audio.ctx.currentTime, 0.05);
    }
  });

  window.addEventListener("blur", () => { if (state === "play") togglePause(); });

  // ------------------------------------------------------------------ loop
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    render();
    requestAnimationFrame(frame);
  };

  // ------------------------------------------------------------------ boot
  const boot = () => {
    Promise.all([sheetsReady, Audio.load()]).then(() => {
      Object.keys(SHEETS).forEach((k) => sheetPromise(k).then((s) => { S[k] = s; }));
      state = "title";
      prerender();
      showScreen("title");
      requestAnimationFrame(frame);
    }).catch((err) => {
      console.error("boot failed", err);
      state = "title";
      showScreen("title");
      requestAnimationFrame(frame);
    });
  };

  // debug/test hook (inert during normal play)
  window.__wuxia = {
    get state() { return state; },
    get score() { return score; },
    get wave() { return wave; },
    get stage() { return stage; },
    get combo() { return combo; },
    get boss() { return enemies.find((e) => e.boss) || null; },
    player, enemies,
    start: (s) => startGame(s === undefined ? 0 : s),
    startStage: (i) => startGame(i),
    spawn: (t) => spawnEnemyOfType(t || "goblin", Math.random() < 0.5 ? -1 : 1),
    forceWave: (n) => { wave = Math.max(1, (n || 1) - 1); startWave(true); },
    damage: (n) => hurtPlayer(n === undefined ? 10 : n, player.x + 100),
    killAll: () => enemies.slice().forEach((e) => { if (!e.dead) killEnemy(e, e.x, e.y); }),
    special, attack, dodge,
    setHp: (v) => { player.hp = v; },
    setEnergy: (v) => { player.energy = v; },
    pos: (x) => { player.x = clamp(x, 60, W - 60); player.y = GROUND; },
    togglePause,
    get audioReady() { return !!(Audio.ready && Audio.buffers.main && Audio.buffers.main[0]); },
    get musicName() { return Audio.musicName; },
    audioTracks: () => Object.keys(Audio.buffers).join(","),
  };

  boot();
})();


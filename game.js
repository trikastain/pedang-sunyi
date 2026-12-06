(() => {
  "use strict";

  const W = 960, H = 540, GROUND = 452;
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
  canvas.width = W * dpr;
  canvas.height = H * dpr;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rand = (a, b) => a + Math.random() * (b - a);

  // ---------------------------------------------------------------- assets
  const bg = new Image();
  bg.src = "assets/bg.jpg";

  const sfx = {};
  const loadSfx = (name, src, vol = 1) => {
    const a = new Audio(src);
    a.preload = "auto";
    a.volume = vol;
    sfx[name] = a;
  };
  loadSfx("swing", "assets/audio/swing.mp3", 0.6);
  loadSfx("hit", "assets/audio/hit.mp3", 0.7);
  loadSfx("kill", "assets/audio/kill.mp3", 0.7);
  loadSfx("hurt", "assets/audio/hurt.mp3", 0.6);

  const music = new Audio("assets/audio/music.mp3");
  music.loop = true;
  music.volume = 0.32;

  let muted = false;
  let musicStarted = false;
  const play = (name, volume = 1, rate = 1) => {
    if (muted) return;
    const a = sfx[name];
    if (!a) return;
    const s = a.cloneNode();
    s.volume = a.volume * volume;
    s.playbackRate = rate;
    s.play().catch(() => {});
  };

  // ---------------------------------------------------------------- state
  let state = "title"; // title | play | paused | over
  let time = 0;
  let score = 0;
  let best = 0;
  try { best = parseInt(localStorage.getItem("pedang-sunyi-best") || "0", 10) || 0; } catch (e) { best = 0; }

  let wave = 0;
  let toSpawn = 0;
  let spawnTimer = 0;
  let waveGap = 0;
  let banner = 0;
  let shake = 0;
  let bannerText = "";

  const player = {
    x: 480, y: GROUND, vy: 0, vx: 0, kx: 0,
    dir: 1, onGround: true, hp: 100, maxHp: 100,
    attackCd: 0, attackT: 0, inv: 0, hitFlash: 0, jumpBuf: 0, hit: new Set()
  };

  const enemies = [];
  const particles = [];
  const keys = Object.create(null);

  // ---------------------------------------------------------------- audio unlock
  const unlock = () => {
    if (!musicStarted) {
      musicStarted = true;
      if (!muted) music.play().catch(() => {});
    }
  };
  window.addEventListener("pointerdown", unlock, { passive: true });

  // ---------------------------------------------------------------- input
  const startGame = () => {
    unlock();
    state = "play";
    score = 0;
    wave = 0;
    enemies.length = 0;
    particles.length = 0;
    player.x = 480;
    player.y = GROUND;
    player.vy = 0;
    player.vx = 0;
    player.kx = 0;
    player.dir = 1;
    player.hp = player.maxHp;
    player.attackCd = 0;
    player.attackT = 0;
    player.inv = 0;
    toSpawn = 0;
    spawnTimer = 0;
    waveGap = 0;
    nextWave(true);
  };

  const togglePause = () => {
    if (state === "play") state = "paused";
    else if (state === "paused") state = "play";
  };

  const toggleMute = () => {
    muted = !muted;
    if (muted) music.pause();
    else if (musicStarted) music.play().catch(() => {});
  };

  const attack = () => {
    if (state !== "play" || player.attackCd > 0) return;
    player.attackCd = 0.38;
    player.attackT = 0.22;
    player.hit = new Set();
    play("swing", 0.55, 1.05);
  };

  window.addEventListener("keydown", (e) => {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(e.code)) e.preventDefault();
    keys[e.code] = true;
    if (e.repeat) return;

    if (state === "title" || state === "over") {
      if (e.code === "Enter" || e.code === "Space" || e.code === "KeyR") startGame();
      return;
    }
    if (e.code === "KeyP" || e.code === "Escape") { togglePause(); return; }
    if (e.code === "KeyM") { toggleMute(); return; }
    if (e.code === "KeyR") { startGame(); return; }
    if (e.code === "KeyJ" || e.code === "KeyK" || e.code === "KeyX" || e.code === "KeyL") attack();
    if (e.code === "Space" || e.code === "KeyW" || e.code === "ArrowUp") player.jumpBuf = 0.14;
  });
  window.addEventListener("keyup", (e) => { keys[e.code] = false; });
  canvas.addEventListener("pointerdown", () => {
    unlock();
    if (state === "title" || state === "over") startGame();
  });

  // ---------------------------------------------------------------- combat helpers
  const hurtPlayer = (amount, fromX) => {
    if (state !== "play" || player.inv > 0) return;
    player.hp -= amount;
    player.inv = 0.9;
    player.kx = (player.x < fromX ? -1 : 1) * 300;
    shake = Math.max(shake, 14);
    play("hurt", 0.65);
    if (player.hp <= 0) {
      player.hp = 0;
      state = "over";
      shake = 22;
      if (score > best) {
        best = score;
        try { localStorage.setItem("pedang-sunyi-best", String(best)); } catch (e) {}
      }
      play("hurt", 0.8);
    }
  };

  const burst = (x, y, count, colors, speed = 180, size = 3, life = 0.55, grav = 900) => {
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      const s = rand(speed * 0.3, speed);
      particles.push({
        x, y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 40,
        life: rand(life * 0.6, life),
        max: life,
        color: colors[(Math.random() * colors.length) | 0],
        size: rand(size * 0.5, size * 1.4),
        grav
      });
    }
  };

  // ---------------------------------------------------------------- waves
  const nextWave = (instant = false) => {
    wave++;
    toSpawn = Math.min(10, 2 + wave);
    spawnTimer = instant ? 0.4 : 0.6;
    waveGap = 0;
    bannerText = "GELOMBANG " + wave;
    banner = 1.1;
    play("hit", 0.25, 0.7);
  };

  const spawnEnemy = () => {
    const brute = wave >= 3 && Math.random() < Math.min(0.4, 0.15 + wave * 0.012);
    const scale = 1 + (wave - 1) * 0.12;
    const side = rand(0, 1) < 0.5 ? 70 : W - 70;
    let sx = side;
    for (let i = 0; i < 6 && enemies.some((o) => Math.abs(o.x - sx) < 120); i++) {
      sx = clamp(sx + (side < W / 2 ? 150 : -150), 60, W - 60);
    }
    enemies.push({
      x: sx,
      y: GROUND, vy: 0, vx: 0, kx: 0,
      hp: (brute ? 95 : 30) * scale,
      maxHp: (brute ? 95 : 30) * scale,
      speed: (brute ? 42 : 58) * (1 + (wave - 1) * 0.025),
      dmg: brute ? 15 : 8,
      brute, flash: 0, cool: rand(0.4, 1.2), attackT: 0,      atkCd: rand(0.6, 1.6)
    });
  };

  // ---------------------------------------------------------------- update
  const updatePlayer = (dt) => {
    player.attackCd = Math.max(0, player.attackCd - dt);
    player.attackT = Math.max(0, player.attackT - dt);
    player.inv = Math.max(0, player.inv - dt);
    player.hitFlash = Math.max(0, player.hitFlash - dt);
    player.jumpBuf = Math.max(0, player.jumpBuf - dt);

    let dir = 0;
    if (keys.ArrowLeft || keys.KeyA) dir -= 1;
    if (keys.ArrowRight || keys.KeyD) dir += 1;
    if (dir !== 0) player.dir = dir;

    const target = dir * 275;
    const accel = player.onGround ? 2600 : 1400;
    player.vx += (target - player.vx) * Math.min(1, accel * dt);

    if ((keys.Space || keys.KeyW || keys.ArrowUp) && player.jumpBuf > 0 && player.onGround) {
      player.vy = -720;
      player.onGround = false;
      player.jumpBuf = 0;
      burst(player.x, GROUND - 4, 8, ["#cfd6dd", "#8d97a1"], 140, 3, 0.35, 300);
    }

    player.vy += 2000 * dt;
    player.y += player.vy * dt;
    if (player.y >= GROUND) {
      if (!player.onGround && player.vy > 300) {
        burst(player.x, GROUND, 10, ["#2a2f36", "#4a5158"], 200, 3, 0.4, 700);
      }
      player.y = GROUND;
      player.vy = 0;
      player.onGround = true;
    } else {
      player.onGround = false;
    }

    player.x += (player.vx + player.kx) * dt;
    player.kx *= Math.exp(-7 * dt);
    player.x = clamp(player.x, 44, W - 44);

    // sword swing
    if (player.attackT > 0 && player.attackT < 0.18) {
      const hx = player.x + player.dir * 30;
      const hy = player.y - 40;
      for (const e of enemies) {
        if (player.hit.has(e)) continue;
        const dx = (e.x - hx) * player.dir;
        const dy = (e.y - 40) - hy;
        if (dx > -40 && dx * dx + dy * dy < 82 * 82) {
          e.hp -= 26;
          player.hit.add(e);
          e.flash = 0.12;
          e.kx = -player.dir * 300;
          burst(e.x, e.y - 34, 10, ["#ffe9b0", "#d8b46a", "#ffffff"], 240, 3, 0.45);
          play("hit", 0.75);
          shake = Math.max(shake, 5);
          if (e.hp <= 0) {
            burst(e.x, e.y - 34, 22, ["#7a1f24", "#b23a3a", "#d8b46a"], 300, 4, 0.7);
            play("kill", 0.8);
            score += 100 + wave * 15;
            shake = Math.max(shake, 9);
            const i = enemies.indexOf(e);
            if (i >= 0) enemies.splice(i, 1);
          }
        }
      }
    }
  };

  const updateEnemies = (dt) => {
    for (let i = 0; i < enemies.length; i++) {
      for (let j = i + 1; j < enemies.length; j++) {
        const a = enemies[i], b = enemies[j];
        const dx = b.x - a.x;
        const d = Math.abs(dx);
        if (d < 90 && d > 0.001) {
          const push = (90 - d) * 0.5;
          a.x -= Math.sign(dx) * push;
          b.x += Math.sign(dx) * push;
        }
      }
    }

    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      e.flash = Math.max(0, e.flash - dt);
      e.attackT = Math.max(0, e.attackT - dt);
      e.atkCd -= dt;

      const dx = player.x - e.x;
      const dist = Math.abs(dx);

      if (e.attackT <= 0 && e.atkCd <= 0 && dist < 96 && player.inv <= 0) {
        e.attackT = 0.34;
        e.atkCd = rand(1.1, 2.0) + wave * 0.06;
      }

      if (e.attackT > 0 && e.attackT < 0.2) {
        if (dist < 72) hurtPlayer(e.dmg, e.x);
      }

      if (e.attackT <= 0) {
        if (dist > 100) {
          e.vx = Math.sign(dx) * e.speed;
        } else if (dist < 92) {
          e.vx = -Math.sign(dx) * e.speed * 0.4;
        } else {
          e.vx = 0;
        }
      } else {
        e.vx *= Math.exp(-6 * dt);
      }

      e.vy += 2000 * dt;
      e.y += e.vy * dt;
      if (e.y >= GROUND) { e.y = GROUND; e.vy = 0; }

      e.x += (e.vx + e.kx) * dt;
      e.kx *= Math.exp(-8 * dt);
      e.x = clamp(e.x, 36, W - 36);
    }
  };

  const updateParticles = (dt) => {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  };

  const update = (dt) => {
    time += dt;
    shake = Math.max(0, shake - dt * 45);
    banner = Math.max(0, banner - dt);
    updateParticles(dt);

    if (state !== "play") return;

    updatePlayer(dt);
    updateEnemies(dt);

    if (toSpawn > 0) {
      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        spawnEnemy();
        toSpawn--;
        spawnTimer = Math.max(0.28, 0.75 - wave * 0.045);
      }
    }

    if (toSpawn === 0 && enemies.length === 0) {
      waveGap += dt;
      if (waveGap > 1.4) nextWave();
    }
  };

  // ---------------------------------------------------------------- drawing
  const roundRect = (x, y, w, h, r) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  const shadow = (x, y, rx, ry) => {
    ctx.fillStyle = "rgba(0,0,0,0.32)";
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  };

  const drawBg = () => {
    if (bg.complete && bg.naturalWidth) {
      const s = Math.max(W / bg.width, H / bg.height);
      const dw = bg.width * s, dh = bg.height * s;
      ctx.save();
      ctx.filter = "saturate(0.85) brightness(0.92)";
      ctx.drawImage(bg, (W - dw) / 2, (H - dh) / 2, dw, dh);
      ctx.restore();
    } else {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "#1a2430");
      g.addColorStop(1, "#080b10");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, "rgba(4,7,12,0.80)");
    grad.addColorStop(0.45, "rgba(4,7,12,0.18)");
    grad.addColorStop(1, "rgba(4,7,12,0.78)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // drifting mist (soft radial clouds)
    ctx.save();
    for (let i = 0; i < 6; i++) {
      const x = ((time * (8 + i * 3) + i * 191) % (W + 420)) - 210;
      const y = 150 + (i * 73) % 220;
      const r = 170 + (i % 3) * 70;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(223,232,238,0.11)");
      g.addColorStop(1, "rgba(223,232,238,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.restore();

    // ground
    if (state !== "title") {
      ctx.fillStyle = "rgba(6,10,14,0.82)";
      ctx.fillRect(0, GROUND, W, H - GROUND);
      ctx.fillStyle = "rgba(216,180,106,0.22)";
      ctx.fillRect(0, GROUND, W, 2);
      const gnd = ctx.createLinearGradient(0, GROUND, 0, H);
      gnd.addColorStop(0, "rgba(255,255,255,0.03)");
      gnd.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = gnd;
      ctx.fillRect(0, GROUND, W, H - GROUND);
    }
  };

  const drawSword = (x, y, angle, scale = 1) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);

    // pommel
    ctx.fillStyle = "#d8b46a";
    ctx.fillRect(-11, -4, 7, 8);

    // grip
    ctx.strokeStyle = "#2b2f36";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-4, 0);
    ctx.lineTo(10, 0);
    ctx.stroke();

    // guard
    ctx.fillStyle = "#9aa4ae";
    ctx.fillRect(10, -9, 4, 18);

    // blade
    ctx.strokeStyle = "#cfd6dd";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(54, 0);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.6)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(18, -2);
    ctx.lineTo(50, -2);
    ctx.stroke();

    ctx.restore();
  };

  const drawPlayer = () => {
    const p = player;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(1.4, 1.4);
    shadow(0, 2, 22, 7);

    if (p.dir < 0) ctx.scale(-1, 1);

    const attacking = p.attackT > 0;
    const swing = attacking ? 1 - p.attackT / 0.22 : 0;
    const walk = Math.sin(time * 13) * (p.onGround ? 0.5 : 0);

    // legs (profile)
    ctx.strokeStyle = "#14171c";
    ctx.lineWidth = 9;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-12, -26);
    ctx.lineTo(-22 - walk * 4, -8);
    ctx.stroke();
    ctx.strokeStyle = "#242932";
    ctx.beginPath();
    ctx.moveTo(12, -26);
    ctx.lineTo(22 + walk * 4, -8);
    ctx.stroke();

    // flared robe
    const torso = ctx.createLinearGradient(-18, -66, 18, -28);
    torso.addColorStop(0, "#f7f0e3");
    torso.addColorStop(1, "#c2b69f");
    ctx.fillStyle = torso;
    ctx.beginPath();
    ctx.moveTo(-14, -66);
    ctx.lineTo(14, -66);
    ctx.lineTo(22, -30);
    ctx.lineTo(-24, -28);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(24,24,28,0.55)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // sash at the back + belt
    ctx.fillStyle = "#8e2f38";
    ctx.fillRect(-19, -50, 10, 22);
    ctx.fillStyle = "#1e2229";
    ctx.fillRect(-20, -31, 40, 6);

    // hair (back) + face (front)
    ctx.fillStyle = "#15171b";
    ctx.beginPath();
    ctx.arc(4, -80, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#e2b08c";
    ctx.beginPath();
    ctx.arc(10, -78, 10, 0, Math.PI * 2);
    ctx.fill();
    // nose
    ctx.fillStyle = "#cf9674";
    ctx.beginPath();
    ctx.moveTo(18, -80);
    ctx.lineTo(25, -76);
    ctx.lineTo(18, -72);
    ctx.closePath();
    ctx.fill();
    // ear
    ctx.fillStyle = "#d19a78";
    ctx.beginPath();
    ctx.arc(-1, -77, 3, 0, Math.PI * 2);
    ctx.fill();
    // eye
    ctx.fillStyle = "#14161a";
    ctx.fillRect(16, -80, 3, 2);
    // topknot
    ctx.beginPath();
    ctx.arc(2, -92, 4, 0, Math.PI * 2);
    ctx.fill();

    // back arm
    ctx.strokeStyle = "#c2b69f";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(-12, -60);
    ctx.lineTo(-23, -44);
    ctx.stroke();

    // sword arm + sword
    ctx.save();
    ctx.translate(22, -70);
    ctx.rotate(attacking ? 1.15 - swing * 1.9 : 1.25 + Math.sin(time * 2) * 0.05);
    ctx.strokeStyle = "#2a2d33";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(10, 0);
    ctx.stroke();
    ctx.fillStyle = "#e2b08c";
    ctx.beginPath();
    ctx.arc(9, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    drawSword(9, 0, 0, 1.0);
    ctx.restore();

    ctx.restore();

    if (p.inv > 0 && Math.floor(time * 24) % 2 === 0) {
      ctx.strokeStyle = "rgba(255,255,255,0.55)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 52, 34, 0, Math.PI * 2);
      ctx.stroke();
    }
  };

  const drawEnemy = (e) => {
    const s = e.brute ? 1.45 : 1.3;
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.scale(s, s);
    shadow(0, 2, e.brute ? 26 : 20, 7);

    const dir = player.x > e.x ? 1 : -1;
    ctx.scale(dir, 1);

    const attacking = e.attackT > 0;
    const atk = attacking ? 1 - e.attackT / 0.34 : 0;
    const flash = e.flash > 0;

    // legs
    const walkE = Math.sin(time * 10) * 3;
    ctx.strokeStyle = "#121014";
    ctx.lineWidth = 9;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-12 + walkE, -24);
    ctx.lineTo(-24, -8);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(12 - walkE, -24);
    ctx.lineTo(24, -8);
    ctx.stroke();

    // body
    const body = flash ? "#ffffff" : (e.brute ? "#3a2430" : "#232a3a");
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-12, -64);
    ctx.lineTo(14, -64);
    ctx.lineTo(20, -28);
    ctx.lineTo(-24, -28);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.55)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // scarf: neck + tail blowing back
    ctx.fillStyle = e.brute ? "#a33a3a" : "#7d2430";
    ctx.fillRect(-15, -62, 26, 7);
    ctx.beginPath();
    ctx.moveTo(-14, -54);
    ctx.quadraticCurveTo(-34, -50 + Math.sin(time * 8) * 3, -38, -36);
    ctx.lineTo(-16, -42);
    ctx.closePath();
    ctx.fill();

    // hair (back) + face (front)
    ctx.fillStyle = flash ? "#ffffff" : "#101216";
    ctx.beginPath();
    ctx.arc(2, -80, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = flash ? "#ffffff" : "#d9a07c";
    ctx.beginPath();
    ctx.arc(8, -78, 10, 0, Math.PI * 2);
    ctx.fill();
    // nose
    ctx.fillStyle = "#c58d6b";
    ctx.beginPath();
    ctx.moveTo(16, -80);
    ctx.lineTo(23, -76);
    ctx.lineTo(16, -72);
    ctx.closePath();
    ctx.fill();
    // eye
    ctx.fillStyle = flash ? "#ffffff" : "#14161a";
    ctx.fillRect(16, -80, 3, 2);

    // brute horns
    if (e.brute) {
      ctx.fillStyle = "#c9a24a";
      ctx.beginPath();
      ctx.arc(-4, -92, 4, 0, Math.PI * 2);
      ctx.arc(8, -90, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // arm + sword
    ctx.save();
    ctx.translate(21, -70);
    ctx.rotate(attacking ? 0.55 + atk * 0.75 : 1.25 + Math.sin(time * 3) * 0.06);
    ctx.strokeStyle = "#1b1d22";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(10, 0);
    ctx.stroke();
    ctx.fillStyle = "#d9a07c";
    ctx.beginPath();
    ctx.arc(9, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    drawSword(9, 0, 0, e.brute ? 1.15 : 1.0);
    ctx.restore();

    ctx.restore();

    if (e.hp < e.maxHp) {
      const w = 38, h = 4;
      const barY = e.brute ? -150 : -138;
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      ctx.fillRect(e.x - w / 2, e.y + barY, w, h);
      ctx.fillStyle = "#c9a24a";
      ctx.fillRect(e.x - w / 2, e.y + barY, w * clamp(e.hp / e.maxHp, 0, 1), h);
    }
  };

  const drawParticles = () => {
    for (const p of particles) {
      const a = clamp(p.life / p.max, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  };

  const drawHeart = (x, y, s, full) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = full ? "rgba(200,60,70,0.95)" : "rgba(255,255,255,0.10)";
    ctx.strokeStyle = full ? "rgba(255,220,200,0.6)" : "rgba(255,255,255,0.18)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.bezierCurveTo(-8, -4, -6, -12, 0, -7);
    ctx.bezierCurveTo(6, -12, 8, -4, 0, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };

  const drawHud = () => {
    ctx.save();
    ctx.textBaseline = "alphabetic";
    ctx.shadowColor = "rgba(0,0,0,0.95)";
    ctx.shadowBlur = 7;
    ctx.shadowOffsetY = 2;

    for (let i = 0; i < 3; i++) {
      drawHeart(30 + i * 32, 34, 1.2, i * 34 < player.hp);
    }

    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(233,226,210,0.95)";
    ctx.font = "600 22px Georgia, serif";
    ctx.fillText("SKOR " + score.toLocaleString("id-ID"), W - 28, 34);
    ctx.font = "16px Georgia, serif";
    ctx.fillStyle = "rgba(233,226,210,0.8)";
    ctx.fillText("BEST " + best.toLocaleString("id-ID"), W - 28, 58);
    ctx.fillText("GELOMBANG " + (state === "title" ? 0 : wave), W - 28, 84);

    if (banner > 0 && state === "play") {
      const a = clamp(banner / 0.5, 0, 1) * clamp((1.1 - banner) / 0.3, 0, 1);
      ctx.globalAlpha = a;
      ctx.textAlign = "center";
      ctx.fillStyle = "#e9dcc0";
      ctx.font = "600 24px Georgia, serif";
      ctx.fillText(bannerText, W / 2, 140);
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  };

  const drawOverlay = () => {
    ctx.save();
    ctx.textAlign = "center";
    ctx.shadowColor = "rgba(0,0,0,0.9)";
    ctx.shadowBlur = 8;

    if (state === "title") {
      ctx.fillStyle = "rgba(4,6,10,0.55)";
      ctx.fillRect(0, 0, W, H);

      ctx.shadowBlur = 0;
      ctx.fillStyle = "#d8b46a";
      ctx.font = "600 15px Georgia, serif";
      ctx.fillText("A R E N A   W U X I A", W / 2, 172);

      ctx.shadowBlur = 14;
      ctx.fillStyle = "#f2ead8";
      ctx.font = "600 64px Georgia, serif";
      ctx.fillText("PEDANG SUNYI", W / 2, 244);

      ctx.shadowBlur = 8;
      ctx.fillStyle = "rgba(233,226,210,0.8)";
      ctx.font = "20px Georgia, serif";
      ctx.fillText("Satu pedang. Ruang sempit. Pelarian tak ada.", W / 2, 286);

      ctx.shadowBlur = 0;
      ctx.fillStyle = "rgba(216,180,106,0.95)";
      ctx.font = "22px Georgia, serif";
      ctx.fillText("Klik atau tekan Enter untuk mulai", W / 2, 360);

      ctx.fillStyle = "rgba(233,226,210,0.55)";
      ctx.font = "15px Georgia, serif";
      ctx.fillText("A/D bergerak   •   W/Spasi lompat   •   J/K serang   •   P pause   •   M bunyi", W / 2, 412);

      ctx.fillStyle = "rgba(233,226,210,0.5)";
      ctx.font = "14px Georgia, serif";
      ctx.fillText("Asset: OpenGameArt (CC0/CC-BY) dan Wikimedia Commons (CC0/PD)", W / 2, H - 22);
    } else if (state === "paused") {
      ctx.fillStyle = "rgba(4,6,10,0.7)";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "rgba(8,12,18,0.88)";
      roundRect(330, 210, 300, 160, 12);
      ctx.fill();
      ctx.strokeStyle = "rgba(216,180,106,0.45)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.shadowBlur = 6;
      ctx.fillStyle = "#efe6d2";
      ctx.font = "600 44px Georgia, serif";
      ctx.fillText("PAUSED", W / 2, 292);
      ctx.shadowBlur = 0;
      ctx.fillStyle = "rgba(233,226,210,0.65)";
      ctx.font = "17px Georgia, serif";
      ctx.fillText("Tekan P untuk melanjutkan", W / 2, 332);
    } else if (state === "over") {
      ctx.fillStyle = "rgba(10,4,6,0.78)";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "rgba(16,9,12,0.94)";
      roundRect(250, 150, 460, 270, 14);
      ctx.fill();
      ctx.strokeStyle = "rgba(201,106,106,0.5)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.shadowBlur = 10;
      ctx.fillStyle = "#d07777";
      ctx.font = "600 50px Georgia, serif";
      ctx.fillText("GELAP", W / 2, 226);

      ctx.shadowBlur = 6;
      ctx.fillStyle = "rgba(233,226,210,0.8)";
      ctx.font = "18px Georgia, serif";
      ctx.fillText("Anda tertarik oleh kegelapan.", W / 2, 258);

      ctx.fillStyle = "#efe6d2";
      ctx.font = "24px Georgia, serif";
      ctx.fillText("Skor " + score.toLocaleString("id-ID") + "  •  Gelombang " + wave, W / 2, 300);

      ctx.fillStyle = "rgba(233,226,210,0.6)";
      ctx.font = "17px Georgia, serif";
      ctx.fillText("Best: " + best.toLocaleString("id-ID"), W / 2, 328);

      ctx.shadowBlur = 0;
      ctx.fillStyle = "rgba(216,180,106,0.95)";
      ctx.font = "19px Georgia, serif";
      ctx.fillText("R atau Enter untuk mencoba lagi", W / 2, 386);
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

    drawBg();

    const all = enemies.map((e) => ({ y: e.y, kind: "e", e }));
    if (state === "play") all.push({ y: player.y, kind: "p" });
    all.sort((a, b) => a.y - b.y);

    for (const o of all) {
      if (o.kind === "e") drawEnemy(o.e);
      else drawPlayer();
    }

    if (state === "play") drawParticles();
    ctx.restore();

    if (state === "play") drawHud();
    drawOverlay();
  };

  // ---------------------------------------------------------------- loop
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    render();
    requestAnimationFrame(frame);
  };

  window.addEventListener("blur", () => { if (state === "play") state = "paused"; });

  // test/debug hook (harmless in normal play)
  window.__wuxia = {
    get state() { return state; },
    get toSpawn() { return toSpawn; },
    set toSpawn(v) { toSpawn = v; },
    player, enemies,
    get score() { return score; },
    get wave() { return wave; },
    start: startGame, attack, forceWave: () => nextWave()
  };

  requestAnimationFrame(frame);
})();

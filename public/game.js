(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const W = canvas.width;   // 560
  const H = canvas.height;  // 728
  const COLS = 14;
  const ROWS = 13;
  const CELL = W / COLS;    // 40

  // --- HUD refs ---
  const hudLevel = document.getElementById('level');
  const hudScore = document.getElementById('score');
  const hudLives = document.getElementById('lives');
  const overlay = document.getElementById('overlay');
  const overlayTitle = document.getElementById('overlay-title');
  const overlayMsg = document.getElementById('overlay-msg');
  const overlayBtn = document.getElementById('overlay-btn');

  // --- Game state ---
  let level, score, lives, frog, lanes, goalSlots, state;
  let goalsFilled, animTimer, deathAnim;

  // --- Colors ---
  const COL = {
    grass:     '#2d6a30',
    grassAlt:  '#256b28',
    road:      '#3a3a4a',
    roadLine:  '#5a5a6a',
    water:     '#1a6fc4',
    waterDark: '#155da6',
    sidewalk:  '#7a7a8a',
    finishBg:  '#1b4332',
    finishPad: '#2d6a30',
    frog:      '#4ade80',
    frogEye:   '#1a1a2e',
    log:       '#8B5E3C',
    logLight:  '#a67c52',
    logEnd:    '#6d4a30',
    turtle:    '#3a7d44',
    turtShell: '#2d6a30',
    lilyPad:   '#22c55e',
    lilyDark:  '#15803d',
  };

  const CAR_STYLES = [
    { body: '#ef4444', roof: '#dc2626', window: '#1e293b' },  // red
    { body: '#3b82f6', roof: '#2563eb', window: '#1e293b' },  // blue
    { body: '#f59e0b', roof: '#d97706', window: '#1e293b' },  // yellow
    { body: '#8b5cf6', roof: '#7c3aed', window: '#1e293b' },  // purple
    { body: '#ec4899', roof: '#db2777', window: '#1e293b' },  // pink
    { body: '#f97316', roof: '#ea580c', window: '#1e293b' },  // orange
  ];

  const TRUCK_STYLE = { body: '#64748b', cab: '#475569', window: '#1e293b' };

  // ============================================================
  //  LEVEL SETUP
  // ============================================================
  function initLevel() {
    const speed = 1 + level * 0.15;
    goalsFilled = [];
    goalSlots = [];

    // 5 goal slots evenly spaced
    for (let i = 0; i < 5; i++) {
      const x = 2 * CELL + i * ((W - 4 * CELL) / 4);
      goalSlots.push({ x, filled: false });
    }

    // Build lane configuration (row 0 = top, row 12 = bottom)
    // Row 0: finish / goal
    // Row 1-5: river (logs/turtles)
    // Row 6: safe zone
    // Row 7-11: road (cars/trucks)
    // Row 12: start (grass)
    lanes = [];
    for (let r = 0; r < ROWS; r++) {
      if (r === 0) {
        lanes.push({ type: 'goal' });
      } else if (r >= 1 && r <= 5) {
        lanes.push(makeRiverLane(r, speed));
      } else if (r === 6) {
        lanes.push({ type: 'safe' });
      } else if (r >= 7 && r <= 11) {
        lanes.push(makeRoadLane(r, speed));
      } else {
        lanes.push({ type: 'start' });
      }
    }

    resetFrog();
  }

  function makeRoadLane(row, speed) {
    const dir = row % 2 === 0 ? 1 : -1;
    const isTruck = row === 9 || row === 11;
    const baseSpeed = isTruck ? 0.8 : 1.2;
    const s = baseSpeed * speed * dir;
    const gap = isTruck ? 260 : 180;
    const objW = isTruck ? CELL * 3 : CELL * 2;
    const count = Math.ceil((W + gap) / (objW + gap)) + 1;
    const style = isTruck ? null : CAR_STYLES[(row * 3 + level) % CAR_STYLES.length];

    const objs = [];
    for (let i = 0; i < count; i++) {
      objs.push({
        x: i * (objW + gap) + (dir === -1 ? 0 : -gap),
        w: objW,
        style,
        isTruck,
      });
    }
    return { type: 'road', row, dir, speed: s, objs };
  }

  function makeRiverLane(row, speed) {
    const dir = row % 2 === 0 ? 1 : -1;
    const isTurtle = row === 2 || row === 4;
    const baseSpeed = isTurtle ? 0.7 : 0.9;
    const s = baseSpeed * speed * dir;
    const objW = isTurtle ? CELL * 3 : CELL * (3 + (row % 3));
    const gap = isTurtle ? 120 : 100;
    const count = Math.ceil((W + gap) / (objW + gap)) + 2;

    const objs = [];
    for (let i = 0; i < count; i++) {
      objs.push({
        x: i * (objW + gap) + (dir === -1 ? 0 : -gap),
        w: objW,
        isTurtle,
      });
    }
    return { type: 'river', row, dir, speed: s, objs };
  }

  function resetFrog() {
    frog = {
      x: Math.floor(COLS / 2) * CELL,
      y: (ROWS - 1) * CELL,
      targetX: Math.floor(COLS / 2) * CELL,
      targetY: (ROWS - 1) * CELL,
      moving: false,
      onLog: null,
    };
    deathAnim = null;
  }

  // ============================================================
  //  INPUT
  // ============================================================
  const keys = {};
  let inputCooldown = 0;

  document.addEventListener('keydown', (e) => {
    if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) {
      e.preventDefault();
      keys[e.key] = true;
    }
  });
  document.addEventListener('keyup', (e) => {
    keys[e.key] = false;
  });

  function handleInput() {
    if (state !== 'playing' || frog.moving || deathAnim || inputCooldown > 0) return;

    let dx = 0, dy = 0;
    if (keys.ArrowUp)    dy = -CELL;
    else if (keys.ArrowDown)  dy = CELL;
    else if (keys.ArrowLeft)  dx = -CELL;
    else if (keys.ArrowRight) dx = CELL;
    else return;

    const nx = frog.x + dx;
    const ny = frog.y + dy;

    if (nx < 0 || nx >= W || ny < 0 || ny >= H) return;

    frog.targetX = nx;
    frog.targetY = ny;
    frog.moving = true;
    inputCooldown = 8;
  }

  // ============================================================
  //  UPDATE
  // ============================================================
  function update() {
    if (state !== 'playing') return;

    if (inputCooldown > 0) inputCooldown--;
    handleInput();

    // Animate frog hop
    if (frog.moving) {
      const lerpSpeed = 0.35;
      frog.x += (frog.targetX - frog.x) * lerpSpeed;
      frog.y += (frog.targetY - frog.y) * lerpSpeed;
      if (Math.abs(frog.x - frog.targetX) < 1 && Math.abs(frog.y - frog.targetY) < 1) {
        frog.x = frog.targetX;
        frog.y = frog.targetY;
        frog.moving = false;
      }
    }

    // Death animation
    if (deathAnim) {
      deathAnim.timer--;
      if (deathAnim.timer <= 0) {
        lives--;
        updateHUD();
        if (lives <= 0) {
          gameOver();
          return;
        }
        resetFrog();
      }
      return;
    }

    // Move lane objects
    for (const lane of lanes) {
      if (lane.type === 'road' || lane.type === 'river') {
        for (const obj of lane.objs) {
          obj.x += lane.speed;
        }
        // Wrap objects
        const totalW = lane.objs[0].w;
        for (const obj of lane.objs) {
          if (lane.speed > 0 && obj.x > W + 40) {
            obj.x = getMinX(lane.objs) - totalW - getGapForLane(lane);
          } else if (lane.speed < 0 && obj.x + obj.w < -40) {
            obj.x = getMaxX(lane.objs) + getGapForLane(lane);
          }
        }
      }
    }

    if (frog.moving) return; // only check collisions when settled

    // Determine which row frog is in
    const frogRow = Math.round(frog.y / CELL);
    if (frogRow < 0 || frogRow >= ROWS) return;

    const lane = lanes[frogRow];
    frog.onLog = null;

    // Road collision
    if (lane.type === 'road') {
      const frogBox = { x: frog.x + 4, y: frog.y + 4, w: CELL - 8, h: CELL - 8 };
      for (const obj of lane.objs) {
        const objBox = { x: obj.x, y: frogRow * CELL, w: obj.w, h: CELL };
        if (boxCollide(frogBox, objBox)) {
          die();
          return;
        }
      }
    }

    // River – must be on a log/turtle
    if (lane.type === 'river') {
      let onPlatform = false;
      const frogCx = frog.x + CELL / 2;
      for (const obj of lane.objs) {
        if (frogCx > obj.x + 4 && frogCx < obj.x + obj.w - 4) {
          onPlatform = true;
          frog.onLog = { speed: lane.speed };
          break;
        }
      }
      if (!onPlatform) {
        die();
        return;
      }
    }

    // Ride logs
    if (frog.onLog) {
      frog.x += frog.onLog.speed;
      frog.targetX = frog.x;
      if (frog.x < -CELL || frog.x > W) {
        die();
        return;
      }
    }

    // Goal row
    if (lane.type === 'goal') {
      let landed = false;
      for (const slot of goalSlots) {
        if (!slot.filled && Math.abs(frog.x - slot.x) < CELL * 0.7) {
          slot.filled = true;
          score += 200;
          landed = true;
          break;
        }
      }
      if (landed) {
        if (goalSlots.every(s => s.filled)) {
          score += 1000;
          level++;
          updateHUD();
          showOverlay('LEVEL ' + level, 'Get ready for faster traffic!', 'GO');
          return;
        }
        updateHUD();
        resetFrog();
      } else {
        die();
      }
    }
  }

  function getMinX(objs) {
    let m = Infinity;
    for (const o of objs) if (o.x < m) m = o.x;
    return m;
  }
  function getMaxX(objs) {
    let m = -Infinity;
    for (const o of objs) if (o.x + o.w > m) m = o.x + o.w;
    return m;
  }
  function getGapForLane(lane) {
    if (lane.type === 'road') return lane.objs[0].isTruck ? 260 : 180;
    return lane.objs[0].isTurtle ? 120 : 100;
  }

  function boxCollide(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function die() {
    deathAnim = { timer: 40, x: frog.x, y: frog.y };
  }

  // ============================================================
  //  DRAW
  // ============================================================
  function draw() {
    ctx.clearRect(0, 0, W, H);

    // Draw each row background
    for (let r = 0; r < ROWS; r++) {
      const y = r * CELL;
      const lane = lanes[r];

      if (lane.type === 'goal') {
        drawGoalRow(y);
      } else if (lane.type === 'river') {
        // Water
        ctx.fillStyle = r % 2 === 0 ? COL.water : COL.waterDark;
        ctx.fillRect(0, y, W, CELL);
        // Ripples
        ctx.strokeStyle = 'rgba(255,255,255,0.08)';
        ctx.lineWidth = 1;
        for (let rx = 0; rx < W; rx += 30) {
          const ry = y + CELL / 2 + Math.sin((rx + animTimer * 2) * 0.05) * 4;
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.quadraticCurveTo(rx + 15, ry - 3, rx + 30, ry);
          ctx.stroke();
        }
      } else if (lane.type === 'road') {
        ctx.fillStyle = COL.road;
        ctx.fillRect(0, y, W, CELL);
        // Dashed center line
        ctx.strokeStyle = COL.roadLine;
        ctx.lineWidth = 2;
        ctx.setLineDash([12, 10]);
        ctx.beginPath();
        ctx.moveTo(0, y + CELL / 2);
        ctx.lineTo(W, y + CELL / 2);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (lane.type === 'safe') {
        ctx.fillStyle = COL.sidewalk;
        ctx.fillRect(0, y, W, CELL);
        // Pavement texture
        ctx.fillStyle = 'rgba(255,255,255,0.04)';
        for (let sx = 0; sx < W; sx += CELL) {
          ctx.fillRect(sx + 1, y + 1, CELL - 2, CELL - 2);
        }
      } else if (lane.type === 'start') {
        ctx.fillStyle = COL.grass;
        ctx.fillRect(0, y, W, CELL);
        // Grass tufts
        drawGrassTufts(y);
      }
    }

    // Draw lane objects
    for (let r = 0; r < ROWS; r++) {
      const lane = lanes[r];
      const y = r * CELL;

      if (lane.type === 'river') {
        for (const obj of lane.objs) {
          if (obj.isTurtle) {
            drawTurtle(obj.x, y, obj.w);
          } else {
            drawLog(obj.x, y, obj.w);
          }
        }
      }
      if (lane.type === 'road') {
        for (const obj of lane.objs) {
          if (obj.isTruck) {
            drawTruck(obj.x, y, obj.w, lane.dir);
          } else {
            drawCar(obj.x, y, obj.w, lane.dir, obj.style);
          }
        }
      }
    }

    // Draw goal pads
    for (const slot of goalSlots) {
      if (slot.filled) {
        drawFrogAt(slot.x, 0, 0.7, '#22c55e');
      }
    }

    // Draw death anim or frog
    if (deathAnim) {
      const progress = 1 - deathAnim.timer / 40;
      drawDeathEffect(deathAnim.x, deathAnim.y, progress);
    } else if (state === 'playing') {
      drawFrogAt(frog.x, frog.y, 1, COL.frog);
    }

    animTimer++;
  }

  // --- Drawing helpers ---

  function drawGoalRow(y) {
    // Dark hedge background
    ctx.fillStyle = COL.finishBg;
    ctx.fillRect(0, y, W, CELL);

    // Hedge pattern
    ctx.fillStyle = '#143d22';
    for (let hx = 0; hx < W; hx += 12) {
      const hh = 6 + Math.sin(hx * 0.3) * 4;
      ctx.beginPath();
      ctx.arc(hx + 6, y + CELL / 2, hh, 0, Math.PI * 2);
      ctx.fill();
    }

    // Goal slot openings (lily pads)
    for (const slot of goalSlots) {
      // Opening in hedge
      ctx.fillStyle = COL.waterDark;
      ctx.fillRect(slot.x - 2, y, CELL + 4, CELL);

      // Lily pad
      if (!slot.filled) {
        ctx.fillStyle = COL.lilyPad;
        ctx.beginPath();
        ctx.arc(slot.x + CELL / 2, y + CELL / 2, CELL * 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = COL.lilyDark;
        ctx.beginPath();
        ctx.moveTo(slot.x + CELL / 2, y + CELL / 2);
        ctx.lineTo(slot.x + CELL / 2 + 10, y + CELL / 2 - 5);
        ctx.lineTo(slot.x + CELL / 2 + 10, y + CELL / 2 + 5);
        ctx.closePath();
        ctx.fill();
      }
    }

    // "FINISH" label
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('F I N I S H', W / 2, y + CELL / 2 + 3);
  }

  function drawGrassTufts(y) {
    ctx.fillStyle = COL.grassAlt;
    for (let gx = 5; gx < W; gx += 24) {
      ctx.beginPath();
      ctx.moveTo(gx, y + CELL);
      ctx.lineTo(gx + 3, y + CELL - 10);
      ctx.lineTo(gx + 6, y + CELL);
      ctx.fill();
    }
  }

  function drawLog(x, y, w) {
    const h = CELL - 6;
    const ty = y + 3;
    const r = 6;

    // Main log body
    ctx.fillStyle = COL.log;
    ctx.beginPath();
    ctx.roundRect(x, ty, w, h, r);
    ctx.fill();

    // Lighter highlight strip
    ctx.fillStyle = COL.logLight;
    ctx.beginPath();
    ctx.roundRect(x + 3, ty + 4, w - 6, h * 0.35, 3);
    ctx.fill();

    // End caps
    ctx.fillStyle = COL.logEnd;
    ctx.beginPath();
    ctx.arc(x + 5, ty + h / 2, h / 2 - 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + w - 5, ty + h / 2, h / 2 - 2, 0, Math.PI * 2);
    ctx.fill();

    // Rings on ends
    ctx.strokeStyle = 'rgba(0,0,0,0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x + 5, ty + h / 2, h / 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + w - 5, ty + h / 2, h / 4, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawTurtle(x, y, w) {
    const count = Math.floor(w / CELL);
    for (let i = 0; i < count; i++) {
      const tx = x + i * CELL + CELL / 2;
      const ty = y + CELL / 2;
      // Shell
      ctx.fillStyle = COL.turtShell;
      ctx.beginPath();
      ctx.ellipse(tx, ty, CELL * 0.4, CELL * 0.35, 0, 0, Math.PI * 2);
      ctx.fill();
      // Shell pattern
      ctx.strokeStyle = 'rgba(0,0,0,0.2)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(tx, ty, CELL * 0.25, CELL * 0.2, 0, 0, Math.PI * 2);
      ctx.stroke();
      // Head
      ctx.fillStyle = COL.turtle;
      ctx.beginPath();
      ctx.arc(tx + CELL * 0.35, ty, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawCar(x, y, w, dir, style) {
    const h = CELL - 8;
    const ty = y + 4;
    const r = 6;

    // Body
    ctx.fillStyle = style.body;
    ctx.beginPath();
    ctx.roundRect(x, ty, w, h, r);
    ctx.fill();

    // Roof
    const roofX = dir === 1 ? x + w * 0.3 : x + w * 0.15;
    ctx.fillStyle = style.roof;
    ctx.beginPath();
    ctx.roundRect(roofX, ty + 3, w * 0.5, h - 6, 4);
    ctx.fill();

    // Windows
    ctx.fillStyle = style.window;
    const winX = dir === 1 ? x + w * 0.33 : x + w * 0.18;
    ctx.beginPath();
    ctx.roundRect(winX, ty + 5, w * 0.2, h - 10, 2);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(winX + w * 0.22, ty + 5, w * 0.2, h - 10, 2);
    ctx.fill();

    // Headlights
    ctx.fillStyle = '#fef08a';
    const hlX = dir === 1 ? x + w - 5 : x + 2;
    ctx.beginPath();
    ctx.arc(hlX, ty + 7, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(hlX, ty + h - 7, 3, 0, Math.PI * 2);
    ctx.fill();

    // Taillights
    ctx.fillStyle = '#ef4444';
    const tlX = dir === 1 ? x + 3 : x + w - 5;
    ctx.beginPath();
    ctx.arc(tlX, ty + 7, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(tlX, ty + h - 7, 2, 0, Math.PI * 2);
    ctx.fill();

    // Wheels
    ctx.fillStyle = '#1e1e2e';
    ctx.beginPath();
    ctx.arc(x + 12, ty + h + 1, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + w - 12, ty + h + 1, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawTruck(x, y, w, dir) {
    const h = CELL - 6;
    const ty = y + 3;
    const r = 4;
    const cabW = CELL * 0.8;

    // Trailer
    ctx.fillStyle = TRUCK_STYLE.body;
    ctx.beginPath();
    ctx.roundRect(x, ty, w, h, r);
    ctx.fill();

    // Cab
    const cabX = dir === 1 ? x + w - cabW : x;
    ctx.fillStyle = TRUCK_STYLE.cab;
    ctx.beginPath();
    ctx.roundRect(cabX, ty - 2, cabW, h + 4, r);
    ctx.fill();

    // Window
    ctx.fillStyle = TRUCK_STYLE.window;
    ctx.beginPath();
    ctx.roundRect(cabX + 4, ty + 2, cabW - 8, h * 0.5, 2);
    ctx.fill();

    // Headlights
    ctx.fillStyle = '#fef08a';
    const hlX = dir === 1 ? x + w - 3 : x + 2;
    ctx.beginPath();
    ctx.arc(hlX, ty + 6, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(hlX, ty + h - 6, 3, 0, Math.PI * 2);
    ctx.fill();

    // Wheels
    ctx.fillStyle = '#1e1e2e';
    for (let wx = x + 14; wx < x + w - 10; wx += w / 3) {
      ctx.beginPath();
      ctx.arc(wx, ty + h + 1, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawFrogAt(x, y, scale, color) {
    const cx = x + CELL / 2;
    const cy = y + CELL / 2;
    const s = CELL * 0.4 * scale;

    // Body
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(cx, cy, s, s * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();

    // Lighter belly
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2, s * 0.6, s * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eyes
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(cx - s * 0.45, cy - s * 0.5, 5 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + s * 0.45, cy - s * 0.5, 5 * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = COL.frogEye;
    ctx.beginPath();
    ctx.arc(cx - s * 0.45, cy - s * 0.5, 2.5 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + s * 0.45, cy - s * 0.5, 2.5 * scale, 0, Math.PI * 2);
    ctx.fill();

    // Legs (back)
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(cx - s * 0.7, cy + s * 0.5, 6 * scale, 4 * scale, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx + s * 0.7, cy + s * 0.5, 6 * scale, 4 * scale, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawDeathEffect(x, y, progress) {
    const cx = x + CELL / 2;
    const cy = y + CELL / 2;

    // Expanding red circle
    ctx.strokeStyle = `rgba(239, 68, 68, ${1 - progress})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, progress * CELL, 0, Math.PI * 2);
    ctx.stroke();

    // X marks
    const s = progress * 12;
    ctx.strokeStyle = `rgba(255, 255, 255, ${1 - progress})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - s, cy - s);
    ctx.lineTo(cx + s, cy + s);
    ctx.moveTo(cx + s, cy - s);
    ctx.lineTo(cx - s, cy + s);
    ctx.stroke();
  }

  // ============================================================
  //  HUD / OVERLAY
  // ============================================================
  function updateHUD() {
    hudLevel.textContent = level;
    hudScore.textContent = score;
    hudLives.textContent = '\u{1F438}'.repeat(Math.max(0, lives));
  }

  function showOverlay(title, msg, btnText) {
    state = 'overlay';
    overlayTitle.textContent = title;
    overlayMsg.innerHTML = msg;
    overlayBtn.textContent = btnText;
    overlay.classList.remove('hidden');
  }

  function hideOverlay() {
    overlay.classList.add('hidden');
  }

  function gameOver() {
    showOverlay('GAME OVER', `Final Score: ${score}`, 'RETRY');
    level = 1;
    lives = 3;
    score = 0;
  }

  // ============================================================
  //  GAME LOOP
  // ============================================================
  function gameLoop() {
    update();
    draw();
    requestAnimationFrame(gameLoop);
  }

  // ============================================================
  //  INIT
  // ============================================================
  function startGame() {
    hideOverlay();
    initLevel();
    updateHUD();
    state = 'playing';
    animTimer = 0;
  }

  // First load
  level = 1;
  score = 0;
  lives = 3;
  state = 'overlay';
  animTimer = 0;
  lanes = [];
  for (let r = 0; r < ROWS; r++) lanes.push({ type: 'start' });
  goalSlots = [];

  showOverlay('FROGGER', 'Use arrow keys to cross the road and river.<br>Reach the lily pads to advance!', 'START');

  overlayBtn.addEventListener('click', startGame);
  document.addEventListener('keydown', (e) => {
    if (state === 'overlay' && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      startGame();
    }
  });

  gameLoop();
})();

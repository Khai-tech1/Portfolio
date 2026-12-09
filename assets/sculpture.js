(() => {
  const canvas = document.querySelector('#sculpture');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const motionBtn = document.querySelector('#motion');
  const modeButtons = document.querySelectorAll('[data-canvas-mode]');
  const modeLabel = document.querySelector('#mode-label');
  const studyHint = document.querySelector('#study-hint span');
  const hudLeft = document.querySelector('#hud-left');
  const hudRight = document.querySelector('#hud-right');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  const tau = 2 * Math.PI;
  let mode = 'vision'; // 'vision' | 'mesh'
  let width = 0, height = 0;
  let paused = reducedMotion.matches;
  let visible = true;
  let frame = 0, previous = 0;

  // --- MODE 1: ViT PATCH ATTENTION STATE ---
  const gridN = 10;
  let scanTime = 0;
  let pointer = null; // { x, y }
  let selectedPatch = { r: 3, c: 6 };
  const irisImg = new Image();
  let irisLoaded = false;
  irisImg.onload = () => {
    irisLoaded = true;
    draw();
  };
  irisImg.src = 'assets/iris.png';

  function patchSalience(r, c, t) {
    const nx = ((c + 0.5) / gridN) * 2 - 1;
    const ny = ((r + 0.5) / gridN) * 2 - 1;
    const dist = Math.hypot(nx, ny);
    // Ring salience around the iris stroma (dist ~ 0.42..0.82), lower in pupil center & outer corners
    const ring = Math.exp(-Math.pow((dist - 0.58) / 0.24, 2));
    const angular = 0.5 + 0.5 * Math.sin(3 * Math.atan2(ny, nx) + t * 1.4);
    const wave = 0.5 + 0.5 * Math.cos((r * 0.55 - t * 2.1));
    return Math.max(0.08, Math.min(0.99, ring * (0.62 + 0.24 * angular + 0.18 * wave)));
  }

  function drawVision() {
    ctx.clearRect(0, 0, width, height);
    if (width < 20 || height < 20) return;

    const hudReserve = 28;
    const availH = Math.max(120, height - hudReserve);
    const boxSize = Math.min(width * 0.76, availH * 0.82, 290);
    const cx = width / 2;
    const cy = availH / 2 + 2;
    const left = cx - boxSize / 2;
    const top = cy - boxSize / 2;
    const cell = boxSize / gridN;

    // Subtle ambient glow behind ROI
    const glow = ctx.createRadialGradient(cx, cy, boxSize * 0.08, cx, cy, boxSize * 0.72);
    glow.addColorStop(0, 'rgba(255, 91, 40, 0.14)');
    glow.addColorStop(0.6, 'rgba(180, 195, 145, 0.05)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    // Outer calibration ring
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, boxSize * 0.57, 0, tau);
    ctx.stroke();

    // Calibration ticks
    for (let i = 0; i < 24; i++) {
      const a = (tau * i) / 24 + scanTime * 0.08;
      const r1 = boxSize * 0.555;
      const r2 = i % 6 === 0 ? boxSize * 0.595 : boxSize * 0.575;
      ctx.strokeStyle = i % 6 === 0 ? 'rgba(255, 91, 40, 0.45)' : 'rgba(255, 255, 255, 0.12)';
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.stroke();
    }
    ctx.restore();

    // Draw Iris Image inside ROI
    ctx.save();
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(left, top, boxSize, boxSize, 10) : ctx.rect(left, top, boxSize, boxSize);
    ctx.clip();

    ctx.fillStyle = 'rgba(10, 13, 12, 0.78)';
    ctx.fillRect(left, top, boxSize, boxSize);

    if (irisLoaded) {
      const pad = boxSize * 0.05;
      ctx.globalAlpha = 0.92;
      ctx.drawImage(irisImg, left + pad, top + pad, boxSize - pad * 2, boxSize - pad * 2);
      ctx.globalAlpha = 1;
    } else {
      ctx.strokeStyle = 'rgba(215, 195, 130, 0.45)';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.arc(cx, cy, boxSize * 0.3, 0, tau);
      ctx.stroke();
    }

    // Determine active patch from pointer or automated scan
    let activeR = selectedPatch.r;
    let activeC = selectedPatch.c;
    if (pointer && pointer.x >= left && pointer.x <= left + boxSize && pointer.y >= top && pointer.y <= top + boxSize) {
      activeC = Math.min(gridN - 1, Math.max(0, Math.floor((pointer.x - left) / cell)));
      activeR = Math.min(gridN - 1, Math.max(0, Math.floor((pointer.y - top) / cell)));
      selectedPatch = { r: activeR, c: activeC };
    } else if (!paused) {
      const angle = scanTime * 0.85;
      const rad = 0.28 * gridN;
      activeC = Math.min(gridN - 1, Math.max(0, Math.round(gridN / 2 - 0.5 + Math.cos(angle) * rad)));
      activeR = Math.min(gridN - 1, Math.max(0, Math.round(gridN / 2 - 0.5 + Math.sin(angle) * rad)));
      selectedPatch = { r: activeR, c: activeC };
    }

    // Compute patch attention weights & top peers for self-attention rays
    const peers = [];
    let activeScore = 0.88;

    for (let r = 0; r < gridN; r++) {
      for (let c = 0; c < gridN; c++) {
        const px = left + c * cell;
        const py = top + r * cell;
        const score = patchSalience(r, c, scanTime);
        const isCurrent = r === activeR && c === activeC;
        if (isCurrent) activeScore = score;

        if (score > 0.58) {
          const alpha = (score - 0.52) * 0.42;
          ctx.fillStyle = `rgba(255, 91, 40, ${alpha.toFixed(3)})`;
          ctx.fillRect(px + 0.5, py + 0.5, cell - 1, cell - 1);
        }

        if (!isCurrent && score > 0.74) {
          peers.push({ r, c, score, x: px + cell / 2, y: py + cell / 2 });
        }

        // Subtle ViT patch grid lines
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.085)';
        ctx.lineWidth = 0.75;
        ctx.strokeRect(px, py, cell, cell);
      }
    }

    // Horizontal scanning laser line
    const scanY = top + ((scanTime * 38) % boxSize);
    const gradLine = ctx.createLinearGradient(left, scanY, left + boxSize, scanY);
    gradLine.addColorStop(0, 'rgba(255, 91, 40, 0)');
    gradLine.addColorStop(0.5, 'rgba(255, 115, 70, 0.65)');
    gradLine.addColorStop(1, 'rgba(255, 91, 40, 0)');
    ctx.strokeStyle = gradLine;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(left, scanY);
    ctx.lineTo(left + boxSize, scanY);
    ctx.stroke();

    // Draw top-4 self-attention head connections from active patch
    peers.sort((a, b) => b.score - a.score);
    const ax = left + activeC * cell + cell / 2;
    const ay = top + activeR * cell + cell / 2;
    for (let k = 0; k < Math.min(4, peers.length); k++) {
      const peer = peers[k];
      ctx.strokeStyle = `rgba(255, 150, 112, ${(0.22 + k * 0.04).toFixed(2)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(peer.x, peer.y);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 176, 148, 0.85)';
      ctx.beginPath();
      ctx.arc(peer.x, peer.y, 2, 0, tau);
      ctx.fill();
    }

    // Highlight active inspected patch
    const selX = left + activeC * cell;
    const selY = top + activeR * cell;
    ctx.fillStyle = 'rgba(52, 211, 153, 0.22)';
    ctx.fillRect(selX, selY, cell, cell);
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(selX + 0.5, selY + 0.5, cell - 1, cell - 1);

    ctx.restore();

    // ROI outer border with corner brackets
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(left, top, boxSize, boxSize, 10) : ctx.rect(left, top, boxSize, boxSize);
    ctx.stroke();

    if (hudLeft && hudRight) {
      const rr = String(activeR + 1).padStart(2, '0');
      const cc = String(activeC + 1).padStart(2, '0');
      const conf = Math.min(0.98, Math.max(0.64, activeScore + 0.14)).toFixed(2);
      hudLeft.textContent = 'MODEL: ViT-B/16 · 10×10 ROI';
      hudRight.textContent = `PATCH [${rr}, ${cc}] · ATTN ${conf}`;
    }
  }

  // --- MODE 2: STUDIO-LIT 3D SPATIAL MESH ---
  const rings = 148, sides = 22;
  const points = [], faces = [];
  const unit = v => {
    const len = Math.hypot(...v) || 1;
    return v.map(n => n / len);
  };
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
  ];

  for (let i = 0; i < rings; i++) {
    const t = (tau * i) / rings;
    const r = 1.34 + 0.48 * Math.cos(3 * t);
    const dr = -1.44 * Math.sin(3 * t);
    const center = [r * Math.cos(2 * t), r * Math.sin(2 * t), 0.82 * Math.sin(3 * t)];
    const along = unit([
      dr * Math.cos(2 * t) - 2 * r * Math.sin(2 * t),
      dr * Math.sin(2 * t) + 2 * r * Math.cos(2 * t),
      2.46 * Math.cos(3 * t)
    ]);
    const side = unit(cross(along, [0, 0, 1]));
    const up = cross(along, side);
    for (let j = 0; j < sides; j++) {
      const u = (tau * j) / sides;
      const normal = side.map((v, k) => v * Math.cos(u) + up[k] * Math.sin(u));
      points.push({ pos: center.map((v, k) => v + 0.36 * normal[k]), normal });
      const a = i * sides + j;
      const b = i * sides + ((j + 1) % sides);
      const next = ((i + 1) % rings) * sides;
      faces.push({ a, b, c: next + ((j + 1) % sides), d: next + j, depth: 0 });
    }
  }

  const projected = points.map(() => ({}));
  let yaw = -0.35, pitch = 0.54, drag = null;

  function drawMesh() {
    ctx.clearRect(0, 0, width, height);
    if (width < 20 || height < 20) return;

    const hudReserve = 24;
    const cyCenter = (height - hudReserve) / 2 + 2;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cx = Math.cos(pitch), sx = Math.sin(pitch);
    const scale = Math.min(width / 5.2, (height - hudReserve) / 4.7);
    const roll = -0.22, cr = Math.cos(roll), sr = Math.sin(roll);

    for (let i = 0; i < points.length; i++) {
      const { pos: [x, y, z], normal: [nx, ny, nz] } = points[i];
      const ax = x * cy + z * sy;
      const az = -x * sy + z * cy;
      const ay = y * cx - az * sx;
      const depth = y * sx + az * cx;
      const perspective = 9 / (9 - depth * 0.36);

      const px = projected[i];
      px.x = width / 2 + (ax * cr - ay * sr) * scale * perspective;
      px.y = cyCenter - (ax * sr + ay * cr) * scale * perspective;
      px.z = depth;

      const rnx = nx * cy + nz * sy;
      const rnz = -nx * sy + nz * cy;
      const rny = ny * cx - rnz * sx;
      const rnz2 = ny * sx + rnz * cx;

      // Studio key light (top-left-front) + warm vermilion rim light (bottom-right)
      px.key = Math.max(0, -0.38 * rnx + 0.56 * rny + 0.73 * rnz2);
      px.rim = Math.max(0, 0.68 * rnx - 0.52 * rny + 0.15 * rnz2);
    }

    for (const face of faces) {
      face.depth = (projected[face.a].z + projected[face.c].z) / 2;
    }
    faces.sort((a, b) => a.depth - b.depth);

    for (const { a, b, c, d } of faces) {
      const p = projected[a], q = projected[b], r = projected[c], s = projected[d];
      const key = (p.key + q.key + r.key + s.key) * 0.25;
      const rim = Math.pow((p.rim + q.rim + r.rim + s.rim) * 0.25, 1.8);
      const spec = Math.pow(key, 4.5);

      const red = Math.min(255, Math.round(24 + 132 * key + 95 * spec + 185 * rim));
      const grn = Math.min(255, Math.round(28 + 138 * key + 95 * spec + 52 * rim));
      const blu = Math.min(255, Math.round(27 + 135 * key + 95 * spec + 22 * rim));

      ctx.fillStyle = `rgb(${red},${grn},${blu})`;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
      ctx.lineTo(r.x, r.y);
      ctx.lineTo(s.x, s.y);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.03 + 0.08 * key).toFixed(3)})`;
      ctx.lineWidth = 0.55;
      ctx.stroke();
    }

    if (hudLeft && hudRight) {
      const degY = (((yaw * 180) / Math.PI) % 360).toFixed(0);
      const degP = (((pitch * 180) / Math.PI) % 360).toFixed(0);
      hudLeft.textContent = 'MESH: 3,256 QUADS · SHADED';
      hudRight.textContent = `YAW ${degY}° · PITCH ${degP}°`;
    }
  }

  function draw() {
    if (mode === 'vision') {
      drawVision();
    } else {
      drawMesh();
    }
  }

  function tick(time) {
    frame = 0;
    if (paused || !visible || document.hidden || (mode === 'mesh' && drag)) return;
    if (!previous || time - previous >= 30) {
      const dt = previous ? Math.min(time - previous, 80) : 16;
      if (mode === 'vision') {
        scanTime += dt * 0.0012;
      } else {
        yaw += dt * 0.00024;
      }
      previous = time;
      draw();
    }
    frame = requestAnimationFrame(tick);
  }

  function sync() {
    if (frame) cancelAnimationFrame(frame);
    previous = 0;
    if (!paused && visible && !document.hidden) {
      frame = requestAnimationFrame(tick);
    }
    if (motionBtn) {
      motionBtn.dataset.paused = String(paused);
      const label = motionBtn.querySelector('span');
      if (label) label.textContent = paused ? 'Play' : 'Pause';
      motionBtn.setAttribute('aria-label', paused ? 'Play animation' : 'Pause animation');
    }
  }

  function setMode(nextMode) {
    mode = nextMode;
    canvas.dataset.mode = mode;
    for (const btn of modeButtons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.canvasMode === mode));
    }
    if (modeLabel) {
      modeLabel.textContent = mode === 'vision' ? 'ViT Patch Analysis' : '3D Spatial Mesh';
    }
    if (studyHint) {
      studyHint.textContent = mode === 'vision'
        ? 'Hover patches to inspect attention'
        : 'Drag or use arrow keys to rotate';
    }
    draw();
    sync();
  }

  for (const btn of modeButtons) {
    btn.addEventListener('click', () => setMode(btn.dataset.canvasMode));
  }

  new ResizeObserver(() => {
    const box = canvas.getBoundingClientRect();
    width = box.width;
    height = box.height;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }).observe(canvas);

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(canvas);

  if (motionBtn) {
    motionBtn.addEventListener('click', () => {
      paused = !paused;
      sync();
    });
  }

  reducedMotion.addEventListener('change', () => {
    paused = reducedMotion.matches;
    sync();
  });

  document.addEventListener('visibilitychange', sync);

  canvas.addEventListener('pointermove', e => {
    const rect = canvas.getBoundingClientRect();
    if (mode === 'vision') {
      pointer = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      draw();
      return;
    }
    if (!drag || !e.isPrimary) return;
    yaw += (e.clientX - drag.x) * 0.011;
    pitch -= (e.clientY - drag.y) * 0.009;
    drag = { x: e.clientX, y: e.clientY };
    draw();
  });

  canvas.addEventListener('pointerleave', () => {
    pointer = null;
    if (mode === 'vision' && paused) draw();
  });

  canvas.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return;
    const rect = canvas.getBoundingClientRect();
    if (mode === 'vision') {
      pointer = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      draw();
      return;
    }
    drag = { x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
    sync();
  });

  canvas.addEventListener('lostpointercapture', () => {
    drag = null;
    sync();
  });

  canvas.addEventListener('keydown', e => {
    if (mode === 'vision') {
      const moves = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
      if (!moves[e.key]) return;
      e.preventDefault();
      pointer = null;
      selectedPatch = {
        r: (selectedPatch.r + moves[e.key][0] + gridN) % gridN,
        c: (selectedPatch.c + moves[e.key][1] + gridN) % gridN
      };
      draw();
      return;
    }
    const steps = { ArrowLeft: [-0.14, 0], ArrowRight: [0.14, 0], ArrowUp: [0, 0.14], ArrowDown: [0, -0.14] };
    if (!steps[e.key]) return;
    e.preventDefault();
    yaw += steps[e.key][0];
    pitch += steps[e.key][1];
    draw();
  });

  setMode('vision');
})();

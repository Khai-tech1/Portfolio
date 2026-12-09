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
  let mode = 'vision'; // 'vision' | 'neural'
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
    const ring = Math.exp(-Math.pow((dist - 0.58) / 0.24, 2));
    const angular = 0.5 + 0.5 * Math.sin(3 * Math.atan2(ny, nx) + t * 1.4);
    const wave = 0.5 + 0.5 * Math.cos(r * 0.55 - t * 2.1);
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

    const glow = ctx.createRadialGradient(cx, cy, boxSize * 0.08, cx, cy, boxSize * 0.72);
    glow.addColorStop(0, 'rgba(255, 91, 40, 0.14)');
    glow.addColorStop(0.6, 'rgba(180, 195, 145, 0.05)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, boxSize * 0.57, 0, tau);
    ctx.stroke();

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

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.085)';
        ctx.lineWidth = 0.75;
        ctx.strokeRect(px, py, cell, cell);
      }
    }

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

    const selX = left + activeC * cell;
    const selY = top + activeR * cell;
    ctx.fillStyle = 'rgba(52, 211, 153, 0.22)';
    ctx.fillRect(selX, selY, cell, cell);
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(selX + 0.5, selY + 0.5, cell - 1, cell - 1);

    ctx.restore();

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

  // --- MODE 2: 3D AI NEURAL TRANSFORMER CORE ---
  // 5-stage 3D deep vision architecture:
  // L0: 4x4 Input Patch Plane -> L1: Token Encoder -> L2: Multi-Head Attention + [CLS] Core -> L3: MLP Head -> L4: Real/Synthetic Classifier
  const nodes = [];
  const edges = [];
  const layerGroups = [[], [], [], [], []];

  // L0: 4x4 spatial video frame patch embeddings at x = -1.62
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const y = (1.5 - r) * 0.46;
      const z = (c - 1.5) * 0.46;
      const idx = nodes.length;
      nodes.push({
        x: -1.62, y, z,
        layer: 0,
        kind: 'patch',
        label: `PATCH [${r + 1},${c + 1}]`,
        size: 3.1
      });
      layerGroups[0].push(idx);
    }
  }

  // L1: 10 Token Encoder nodes on a 3D ring at x = -0.78
  for (let i = 0; i < 10; i++) {
    const a = (tau * i) / 10;
    const rad = 0.84;
    const idx = nodes.length;
    nodes.push({
      x: -0.78,
      y: Math.sin(a) * rad,
      z: Math.cos(a) * rad,
      layer: 1,
      kind: 'encoder',
      label: `ENC TOKEN #${i + 1}`,
      size: 3.5
    });
    layerGroups[1].push(idx);
  }

  // L2: Multi-Head Self-Attention Core at x = 0.04 ([CLS] hub + 12 spherical attention heads)
  const clsIndex = nodes.length;
  nodes.push({
    x: 0.04, y: 0, z: 0,
    layer: 2,
    kind: 'cls',
    label: '[CLS] GLOBAL ATTENTION',
    size: 6.2
  });
  layerGroups[2].push(clsIndex);

  for (let i = 0; i < 12; i++) {
    const ringIdx = i < 6 ? 0 : 1;
    const a = (tau * (i % 6)) / 6 + (ringIdx * Math.PI) / 6;
    const xOff = ringIdx === 0 ? -0.16 : 0.18;
    const rad = 0.92;
    const idx = nodes.length;
    nodes.push({
      x: 0.04 + xOff,
      y: Math.sin(a) * rad,
      z: Math.cos(a) * rad,
      layer: 2,
      kind: 'attention',
      label: `ATTN HEAD H${i + 1}`,
      size: 3.9
    });
    layerGroups[2].push(idx);
  }

  // L3: 8 MLP Feature Projection nodes at x = 0.88
  for (let i = 0; i < 8; i++) {
    const a = (tau * i) / 8 + Math.PI / 8;
    const rad = 0.62;
    const idx = nodes.length;
    nodes.push({
      x: 0.88,
      y: Math.sin(a) * rad,
      z: Math.cos(a) * rad,
      layer: 3,
      kind: 'mlp',
      label: `MLP DENSE #${i + 1}`,
      size: 3.6
    });
    layerGroups[3].push(idx);
  }

  // L4: 2 Output Classification Head nodes at x = 1.62 (SYNTHETIC vs REAL)
  const synthIdx = nodes.length;
  nodes.push({
    x: 1.62, y: 0.42, z: 0.08,
    layer: 4,
    kind: 'out_synth',
    label: 'CLASS: SYNTHETIC (0.94)',
    tag: 'SYNTH 94%',
    size: 5.6
  });
  layerGroups[4].push(synthIdx);

  const realIdx = nodes.length;
  nodes.push({
    x: 1.62, y: -0.42, z: -0.08,
    layer: 4,
    kind: 'out_real',
    label: 'CLASS: REAL (0.06)',
    tag: 'REAL 06%',
    size: 4.6
  });
  layerGroups[4].push(realIdx);

  // Build structured 3D synaptic connections across layers
  // L0 -> L1 (connect each patch to its 2 nearest encoder tokens)
  for (const a of layerGroups[0]) {
    const ranked = layerGroups[1]
      .map(b => ({ b, d: Math.hypot(nodes[a].y - nodes[b].y, nodes[a].z - nodes[b].z) }))
      .sort((u, v) => u.d - v.d);
    edges.push({ a, b: ranked[0].b, weight: 0.72, accent: false });
    edges.push({ a, b: ranked[1].b, weight: 0.42, accent: false });
  }

  // L1 -> L2 (encoder tokens to nearest attention heads + high-salience paths into [CLS])
  for (let idx = 0; idx < layerGroups[1].length; idx++) {
    const a = layerGroups[1][idx];
    const attnHeads = layerGroups[2].filter(n => n !== clsIndex);
    const ranked = attnHeads
      .map(b => ({ b, d: Math.hypot(nodes[a].y - nodes[b].y, nodes[a].z - nodes[b].z) }))
      .sort((u, v) => u.d - v.d);
    edges.push({ a, b: ranked[0].b, weight: 0.8, accent: idx % 2 === 0 });
    edges.push({ a, b: ranked[1].b, weight: 0.45, accent: false });
    if (idx % 2 === 0) {
      edges.push({ a, b: clsIndex, weight: 0.9, accent: true });
    }
  }

  // Within L2: self-attention spokes connecting heads to central [CLS] core
  for (const h of layerGroups[2]) {
    if (h !== clsIndex) {
      edges.push({ a: h, b: clsIndex, weight: 0.86, accent: true });
    }
  }

  // L2 -> L3 (attention heads & [CLS] into MLP projection layer)
  for (let idx = 0; idx < layerGroups[3].length; idx++) {
    const b = layerGroups[3][idx];
    edges.push({ a: clsIndex, b, weight: 0.92, accent: idx % 2 === 0 });
    const attnHeads = layerGroups[2].filter(n => n !== clsIndex);
    const ranked = attnHeads
      .map(a => ({ a, d: Math.hypot(nodes[a].y - nodes[b].y, nodes[a].z - nodes[b].z) }))
      .sort((u, v) => u.d - v.d);
    edges.push({ a: ranked[0].a, b, weight: 0.65, accent: false });
  }

  // L3 -> L4 (all MLP nodes converge to SYNTHETIC and REAL classification outputs)
  for (let idx = 0; idx < layerGroups[3].length; idx++) {
    const a = layerGroups[3][idx];
    edges.push({ a, b: synthIdx, weight: 0.95, accent: true });
    edges.push({ a, b: realIdx, weight: 0.48, accent: false });
  }

  // Signal pulses traveling forward through the network
  const pulses = Array.from({ length: 22 }, (_, i) => ({
    edgeIdx: (i * 7) % edges.length,
    t: (i / 22) % 1,
    speed: 0.45 + (i % 5) * 0.11
  }));

  // 3D bounding frame around L0 input patch grid
  const patchFrameCorners = [
    [-1.62, -0.92, -0.92],
    [-1.62,  0.92, -0.92],
    [-1.62,  0.92,  0.92],
    [-1.62, -0.92,  0.92]
  ];

  const projNodes = nodes.map(() => ({ x: 0, y: 0, z: 0, scale: 1 }));
  let yaw = -0.44, pitch = 0.24, drag = null;
  let neuralTime = 0;
  let hoveredNode = -1;

  function projectPoint(x, y, z, cy, sy, cx, sx, scale, cyCenter) {
    const ax = x * cy + z * sy;
    const az = -x * sy + z * cy;
    const ay = y * cx - az * sx;
    const depth = y * sx + az * cx;
    const persp = 7.5 / (7.5 - depth * 0.42);
    return {
      x: width / 2 + ax * scale * persp,
      y: cyCenter - ay * scale * persp,
      z: depth,
      persp
    };
  }

  function drawNeural() {
    ctx.clearRect(0, 0, width, height);
    if (width < 20 || height < 20) return;

    const hudReserve = 28;
    const availH = Math.max(120, height - hudReserve);
    const cyCenter = availH / 2 + 2;
    const scale = Math.min(width / 4.35, availH / 3.15);

    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cx = Math.cos(pitch), sx = Math.sin(pitch);

    // Subtle neural core radial aura
    const coreProj = projectPoint(0.04, 0, 0, cy, sy, cx, sx, scale, cyCenter);
    const aura = ctx.createRadialGradient(coreProj.x, coreProj.y, 6, coreProj.x, coreProj.y, scale * 1.65);
    aura.addColorStop(0, 'rgba(255, 91, 40, 0.16)');
    aura.addColorStop(0.45, 'rgba(52, 211, 153, 0.05)');
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, width, height);

    // Project all nodes
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const p = projectPoint(n.x, n.y, n.z, cy, sy, cx, sx, scale, cyCenter);
      projNodes[i].x = p.x;
      projNodes[i].y = p.y;
      projNodes[i].z = p.z;
      projNodes[i].persp = p.persp;
    }

    // Detect hovered node when pointer is active (and not dragging)
    hoveredNode = -1;
    if (pointer && !drag) {
      let bestDist = 18;
      for (let i = 0; i < nodes.length; i++) {
        const d = Math.hypot(pointer.x - projNodes[i].x, pointer.y - projNodes[i].y);
        if (d < bestDist) {
          bestDist = d;
          hoveredNode = i;
        }
      }
    }

    // Draw 3D wireframe bounding frame around Input Patch Plane (L0)
    const fc = patchFrameCorners.map(([x, y, z]) => projectPoint(x, y, z, cy, sy, cx, sx, scale, cyCenter));
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(fc[0].x, fc[0].y);
    ctx.lineTo(fc[1].x, fc[1].y);
    ctx.lineTo(fc[2].x, fc[2].y);
    ctx.lineTo(fc[3].x, fc[3].y);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    // Draw 3D orbital attention ring around Self-Attention Core (L2)
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 91, 40, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let s = 0; s <= 40; s++) {
      const a = (tau * s) / 40 + neuralTime * 0.35;
      const rp = projectPoint(
        0.04 + Math.cos(a) * 0.22,
        Math.sin(a) * 1.08,
        Math.cos(a) * 1.08,
        cy, sy, cx, sx, scale, cyCenter
      );
      if (s === 0) ctx.moveTo(rp.x, rp.y);
      else ctx.lineTo(rp.x, rp.y);
    }
    ctx.stroke();
    ctx.restore();

    // Depth-sort edges back-to-front
    const edgeOrder = edges.map((e, idx) => ({
      e,
      idx,
      depth: (projNodes[e.a].z + projNodes[e.b].z) * 0.5
    }));
    edgeOrder.sort((u, v) => u.depth - v.depth);

    for (const { e } of edgeOrder) {
      const pa = projNodes[e.a];
      const pb = projNodes[e.b];
      const depthFactor = Math.max(0.22, Math.min(1, 0.62 + (pa.z + pb.z) * 0.16));
      const isConnectedToHover = hoveredNode !== -1 && (e.a === hoveredNode || e.b === hoveredNode);

      if (isConnectedToHover) {
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.85)';
        ctx.lineWidth = 1.65;
      } else if (e.accent) {
        const alpha = (0.16 + 0.16 * e.weight) * depthFactor;
        ctx.strokeStyle = `rgba(255, 108, 62, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1.05;
      } else {
        const alpha = (0.07 + 0.11 * e.weight) * depthFactor;
        ctx.strokeStyle = `rgba(226, 232, 240, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 0.75;
      }

      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    }

    // Draw live forward-pass neural signal pulses
    for (const pulse of pulses) {
      const e = edges[pulse.edgeIdx];
      const pa = projNodes[e.a];
      const pb = projNodes[e.b];
      const px = pa.x + (pb.x - pa.x) * pulse.t;
      const py = pa.y + (pb.y - pa.y) * pulse.t;
      const pz = pa.z + (pb.z - pa.z) * pulse.t;
      const pScale = Math.max(0.65, Math.min(1.35, 0.9 + pz * 0.15));

      const isToReal = e.b === realIdx;
      const glowColor = isToReal ? 'rgba(52, 211, 153, 0.85)' : 'rgba(255, 132, 90, 0.92)';

      ctx.fillStyle = glowColor;
      ctx.beginPath();
      ctx.arc(px, py, 2.2 * pScale, 0, tau);
      ctx.fill();
    }

    // Depth-sort nodes back-to-front
    const nodeOrder = nodes.map((n, idx) => ({ n, idx, z: projNodes[idx].z }));
    nodeOrder.sort((u, v) => u.z - v.z);

    for (const { n, idx } of nodeOrder) {
      const p = projNodes[idx];
      const isHover = idx === hoveredNode;
      const r = n.size * p.persp * (isHover ? 1.35 : 1);
      const pulseWave = 0.5 + 0.5 * Math.sin(neuralTime * 3.2 + idx * 0.7);

      let coreColor = '#e2e8f0';
      let haloColor = 'rgba(226, 232, 240, 0.18)';

      if (n.kind === 'cls') {
        coreColor = '#ff6b3d';
        haloColor = `rgba(255, 91, 40, ${(0.28 + 0.16 * pulseWave).toFixed(2)})`;
      } else if (n.kind === 'attention') {
        coreColor = '#ffb094';
        haloColor = 'rgba(255, 91, 40, 0.2)';
      } else if (n.kind === 'mlp') {
        coreColor = '#93c5fd';
        haloColor = 'rgba(96, 165, 250, 0.2)';
      } else if (n.kind === 'out_synth') {
        coreColor = '#ff5b28';
        haloColor = `rgba(255, 91, 40, ${(0.34 + 0.18 * pulseWave).toFixed(2)})`;
      } else if (n.kind === 'out_real') {
        coreColor = '#34d399';
        haloColor = 'rgba(52, 211, 153, 0.24)';
      }

      if (isHover) {
        coreColor = '#34d399';
        haloColor = 'rgba(52, 211, 153, 0.38)';
      }

      // Outer node halo
      ctx.fillStyle = haloColor;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 2.35, 0, tau);
      ctx.fill();

      // Solid specular node core
      ctx.fillStyle = coreColor;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, tau);
      ctx.fill();

      // Floating 3D output classification tags on L4
      if (n.tag && width > 340) {
        ctx.save();
        ctx.font = '600 10px "Cascadia Mono", "SF Mono", Consolas, monospace';
        const tx = p.x + r + 7;
        const ty = p.y + 3.5;
        ctx.fillStyle = n.kind === 'out_synth' ? '#ff9d7e' : '#6ee7b7';
        ctx.fillText(n.tag, tx, ty);
        ctx.restore();
      }
    }

    if (hudLeft && hudRight) {
      if (hoveredNode !== -1) {
        hudLeft.textContent = '3D ViT NEURAL CORE · INSPECT';
        hudRight.textContent = nodes[hoveredNode].label;
      } else {
        const degY = (((yaw * 180) / Math.PI) % 360).toFixed(0);
        const degP = (((pitch * 180) / Math.PI) % 360).toFixed(0);
        hudLeft.textContent = `3D AI CORE: ${nodes.length} NODES · 5 LAYERS`;
        hudRight.textContent = `SYNTH 0.94 · YAW ${degY}° PITCH ${degP}°`;
      }
    }
  }

  function advancePulses(dtSec) {
    for (const p of pulses) {
      p.t += p.speed * dtSec;
      if (p.t >= 1) {
        p.t -= 1;
        // Hop forward to a connected downstream edge when possible
        const currentTarget = edges[p.edgeIdx].b;
        const downstream = [];
        for (let i = 0; i < edges.length; i++) {
          if (edges[i].a === currentTarget) downstream.push(i);
        }
        if (downstream.length > 0) {
          p.edgeIdx = downstream[Math.floor(Math.random() * downstream.length)];
        } else {
          // Restart from an input patch edge
          p.edgeIdx = Math.floor(Math.random() * 32);
        }
      }
    }
  }

  function draw() {
    if (mode === 'vision') {
      drawVision();
    } else {
      drawNeural();
    }
  }

  function tick(time) {
    frame = 0;
    if (paused || !visible || document.hidden) return;
    if (!previous || time - previous >= 30) {
      const dt = previous ? Math.min(time - previous, 80) : 16;
      if (mode === 'vision') {
        scanTime += dt * 0.0012;
      } else {
        const dtSec = dt * 0.001;
        neuralTime += dtSec;
        advancePulses(dtSec);
        if (!drag) {
          yaw += dt * 0.00026;
        }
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
      modeLabel.textContent = mode === 'vision' ? 'ViT Patch Analysis' : '3D AI Neural Core';
    }
    if (studyHint) {
      studyHint.textContent = mode === 'vision'
        ? 'Hover patches to inspect attention'
        : 'Drag to rotate 3D neural layers · Hover nodes';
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
    pointer = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    if (mode === 'vision') {
      draw();
      return;
    }
    if (!drag || !e.isPrimary) {
      draw();
      return;
    }
    yaw += (e.clientX - drag.x) * 0.011;
    pitch = Math.max(-1.25, Math.min(1.25, pitch - (e.clientY - drag.y) * 0.009));
    drag = { x: e.clientX, y: e.clientY };
    draw();
  });

  canvas.addEventListener('pointerleave', () => {
    pointer = null;
    hoveredNode = -1;
    draw();
  });

  canvas.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return;
    const rect = canvas.getBoundingClientRect();
    pointer = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    if (mode === 'vision') {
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
    pitch = Math.max(-1.25, Math.min(1.25, pitch + steps[e.key][1]));
    draw();
  });

  setMode('vision');
})();

/* 수학 트리 — 반만 그려 대칭 오너먼트 스튜디오 */
(function () {
  'use strict';
  const MT = window.MT;
  const P = MT.Patterns;
  const geo = MT.geo;
  const FONT = '"Noto Sans CJK KR","Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",system-ui,sans-serif';
  const MARGIN = 0.085;

  let modal = null, wrap = null, canvas = null, ctx = null;
  let tipEl = null, btnRedraw = null, btnRing = null, btnAdd = null;
  let paperBar = null;
  let paper = P.normalizePaper({ color: 'cherry', pattern: 'dot', pcolor: 'white', pscale: 1 });

  let C = 720, k = 3, cssSize = 360, L = 1.5;
  let phase = 'draw';           // draw | ready
  let pts = [], drawing = false, activePointer = null, side = 1;
  let poly = null, polys = null;
  let ring = true;
  let isOpen = false;
  let tipMsg = null;

  function setT() { ctx.setTransform(k, 0, 0, k, C / 2, C / 2); }
  function rgba(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  function evLocal(e) {
    const r = wrap.getBoundingClientRect();
    const u = (e.clientX - r.left) / r.width;
    const v = (e.clientY - r.top) / r.height;
    return [((u - MARGIN) / (1 - 2 * MARGIN)) * 200 - 100, ((v - MARGIN) / (1 - 2 * MARGIN)) * 200 - 100];
  }
  function roundRectPath(c, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    c.moveTo(x + rr, y);
    c.lineTo(x + w - rr, y); c.quadraticCurveTo(x + w, y, x + w, y + rr);
    c.lineTo(x + w, y + h - rr); c.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    c.lineTo(x + rr, y + h); c.quadraticCurveTo(x, y + h, x, y + h - rr);
    c.lineTo(x, y + rr); c.quadraticCurveTo(x, y, x + rr, y);
    c.closePath();
  }
  function tracePath(c, arr) {
    if (!arr || !arr.length) return;
    c.moveTo(arr[0][0], arr[0][1]);
    for (let i = 1; i < arr.length; i++) c.lineTo(arr[i][0], arr[i][1]);
    c.closePath();
  }
  function traceOpen(c, arr) {
    if (!arr.length) return;
    c.moveTo(arr[0][0], arr[0][1]);
    for (let i = 1; i < arr.length; i++) c.lineTo(arr[i][0], arr[i][1]);
  }

  /* ---------- 그리기 ---------- */
  function drawGhost() {
    setT();
    ctx.beginPath();
    roundRectPath(ctx, -100, -100, 200, 200, 3);
    ctx.fillStyle = rgba(P.colorHex(paper.color), 0.10);
    ctx.fill();
    ctx.setLineDash([5 / L, 5 / L]);
    ctx.lineWidth = 1.3 / L;
    ctx.strokeStyle = 'rgba(53,50,47,0.30)';
    ctx.stroke();
    ctx.setLineDash([]);
  }
  function drawFoldLine() {
    setT();
    ctx.save();
    ctx.strokeStyle = 'rgba(53,50,47,0.62)';
    ctx.lineWidth = 1.6 / L;
    ctx.setLineDash([5.5 / L, 4.5 / L]);
    ctx.beginPath();
    ctx.moveTo(0, -100);
    ctx.lineTo(0, 100);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(53,50,47,0.62)';
    ctx.font = '600 ' + (9 / L) + 'px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText('접는 선', 0, -104.5);
    ctx.restore();
  }
  function drawPaper(polyList, opts) {
    opts = opts || {};
    const build = function (c) {
      c.beginPath();
      for (const pl of polyList) tracePath(c, pl);
    };
    if (opts.shadow !== false) {
      ctx.save();
      ctx.shadowColor = 'rgba(45,35,25,0.22)';
      ctx.shadowBlur = k * 3.2;
      ctx.shadowOffsetY = k * 1.4;
      build(ctx);
      ctx.fillStyle = P.colorHex(paper.color);
      ctx.fill();
      ctx.restore();
    }
    ctx.save();
    if (opts.alpha != null) ctx.globalAlpha = opts.alpha;
    P.paintShape(ctx, build, paper, { grainScale: 1 / k });
    ctx.restore();
    ctx.save();
    if (opts.alpha != null) ctx.globalAlpha = opts.alpha;
    build(ctx);
    ctx.lineJoin = 'round';
    ctx.lineWidth = 1.1 / L;
    ctx.strokeStyle = 'rgba(42,32,22,0.12)';
    ctx.stroke();
    ctx.restore();
  }
  function drawRingLocal(polyList) {
    const bb = geo.bboxOfPolys(polyList);
    const top = bb.y0;
    const r = 5.6;
    let cy = top - r * 2.3;
    cy = Math.max(cy, -114);
    ctx.save();
    ctx.strokeStyle = '#D4A843';
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(0, cy + r);
    ctx.lineTo(0, top + 1.5);
    ctx.stroke();
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(0, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  function strokeOpen(arr, lwCss, style, alpha) {
    if (!arr || arr.length < 2) return;
    ctx.save();
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.strokeStyle = style;
    ctx.lineWidth = lwCss / L;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    traceOpen(ctx, arr);
    ctx.stroke();
    ctx.restore();
  }
  function strokeClosed(arr, lwCss, style, alpha) {
    if (!arr || arr.length < 3) return;
    ctx.save();
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.strokeStyle = style;
    ctx.lineWidth = lwCss / L;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    tracePath(ctx, arr);
    ctx.stroke();
    ctx.restore();
  }
  function drawLive() {
    // 그리는 중: 반쪽 모양 + 거울 반쪽을 바로 채워 보여 준다
    const ink = 'rgba(53,50,47,0.88)';
    if (pts.length >= 3) {
      const live = pts;
      const mirrored = geo.mirrorX(live);
      setT();
      drawPaper([live, mirrored], { shadow: false, alpha: 0.92 });
    }
    setT();
    strokeOpen(geo.mirrorX(pts), 2.2, ink, 0.3);
    strokeOpen(pts, 2.4, ink, 1);
  }
  function draw() {
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, C, C);
    drawGhost();
    drawFoldLine();
    if (phase === 'ready' && poly) {
      setT();
      drawPaper(polys, { shadow: true });
      if (ring) drawRingLocal(polys);
    } else if (pts.length) {
      drawLive();
    }
  }

  /* ---------- 포인터 ---------- */
  function onDown(e) {
    if (phase !== 'draw') return;
    e.preventDefault();
    const raw = evLocal(e);
    if (Math.abs(raw[0]) > 100 || Math.abs(raw[1]) > 100) return;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
    activePointer = e.pointerId;
    drawing = true;
    tipMsg = null;
    side = raw[0] >= 0 ? 1 : -1;
    pts = [[side > 0 ? Math.max(0, raw[0]) : Math.min(0, raw[0]), Math.max(-100, Math.min(100, raw[1]))]];
    updateUI();
    draw();
  }
  function onMove(e) {
    if (!drawing || e.pointerId !== activePointer) return;
    e.preventDefault();
    const raw = evLocal(e);
    const x = side > 0 ? Math.max(0, Math.min(100, raw[0])) : Math.min(0, Math.max(-100, raw[0]));
    const y = Math.max(-100, Math.min(100, raw[1]));
    const p = [x, y];
    const last = pts[pts.length - 1];
    if (geo.dist(p, last) < 1.1 / L) return;
    pts.push(p);
    draw();
  }
  function onUp(e) {
    if (!drawing || e.pointerId !== activePointer) return;
    e.preventDefault();
    drawing = false;
    activePointer = null;
    try { canvas.releasePointerCapture(e.pointerId); } catch (err) { /* noop */ }
    finish();
  }
  function finish() {
    const arr = pts.map(function (p) { return [p[0], p[1]]; });
    if (arr.length >= 4) {
      // 양 끝이 접는 선 근처면 선 위로 붙인다
      if (Math.abs(arr[0][0]) < 15) arr[0][0] = 0;
      if (Math.abs(arr[arr.length - 1][0]) < 15) arr[arr.length - 1][0] = 0;
      const sm = geo.chaikinClosed(arr, 2);
      const ar = Math.abs(geo.area(sm));
      if (ar >= 45) {
        poly = sm;
        polys = [poly, geo.mirrorX(poly)];
        pts = [];
        phase = 'ready';
        updateUI();
        draw();
        return;
      }
    }
    pts = [];
    poly = null;
    phase = 'draw';
    tipMsg = '조금 더 크게 그려 주세요';
    updateUI();
    draw();
  }
  function defaultTip() {
    if (phase === 'ready') return '반대쪽까지 저절로 만들어졌어요. 마음에 들면 붙여 보세요';
    return '접는 선 한쪽만 그려 보세요 — 반대쪽은 저절로 생겨요';
  }
  function updateUI() {
    if (!modal) return;
    tipEl.textContent = tipMsg || defaultTip();
    btnRedraw.disabled = (phase === 'draw' && !pts.length);
    btnRing.classList.toggle('is-on', ring);
    btnRing.setAttribute('aria-pressed', ring ? 'true' : 'false');
    btnAdd.disabled = !(phase === 'ready' && polys);
    modal.dataset.phase = phase;
  }
  function reset() {
    pts = [];
    poly = null;
    polys = null;
    drawing = false;
    activePointer = null;
    tipMsg = null;
    phase = 'draw';
    updateUI();
    draw();
  }
  function resize() {
    if (!wrap) return;
    const r = wrap.getBoundingClientRect();
    if (r.width < 20) return;
    cssSize = r.width;
    L = cssSize * (1 - 2 * MARGIN) / 200;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    C = Math.max(200, Math.round(cssSize * dpr));
    if (canvas.width !== C) { canvas.width = C; canvas.height = C; }
    k = C * (1 - 2 * MARGIN) / 200;
    draw();
  }
  function open() {
    if (!modal) return;
    isOpen = true;
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    reset();
    requestAnimationFrame(function () { resize(); draw(); });
  }
  function close() {
    if (!modal) return;
    isOpen = false;
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
  }
  function addToCanvas() {
    if (!polys) return;
    const pos = MT.Stage.centerJitter();
    MT.Stage.addPiece({
      kind: 'ornament', label: '오너먼트', polys: polys, ring: ring,
      x: pos[0], y: pos[1], scale: 1.8, rot: 0, flip: 1, paper: P.clonePaper(paper),
    });
    close();
    if (MT.app && MT.app.toast) MT.app.toast('오너먼트를 붙였어요');
  }
  function init() {
    modal = document.getElementById('modal-ornament');
    wrap = document.getElementById('ornament-wrap');
    canvas = document.getElementById('ornament-canvas');
    tipEl = document.getElementById('ornament-tip');
    btnRedraw = document.getElementById('ornament-redraw');
    btnRing = document.getElementById('ornament-ring');
    btnAdd = document.getElementById('ornament-add');
    ctx = canvas.getContext('2d');

    paperBar = P.createPaperBar({
      mount: document.getElementById('ornament-paper'),
      paper: paper,
      onChange: function (p) { paper = p; draw(); },
    });

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    btnRedraw.addEventListener('click', reset);
    btnRing.addEventListener('click', function () {
      ring = !ring;
      updateUI();
      draw();
    });
    btnAdd.addEventListener('click', addToCanvas);
    modal.querySelectorAll('[data-close]').forEach(function (b) {
      b.addEventListener('click', close);
    });
    modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
    window.addEventListener('resize', function () { if (isOpen) resize(); });
    setTimeout(function () { if (isOpen) resize(); }, 0);
  }

  MT.Ornament = { init: init, open: open, close: close, isOpen: function () { return isOpen; }, _state: function () { return { phase: phase, poly: poly, polys: polys, ring: ring, paper: paper }; } };
})();

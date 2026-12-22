/* Snip Snip — 반만 그려 선대칭으로 붙이는 스튜디오
   흐름: 그리기(draw) → 접는 선 한쪽 윤곽 완성(ready: 다시 그리기 · 가위로 자르기)
        → 가위로 싹둑(cutting) → 반쪽 조각(pop) → 펼쳐지며 거울 반쪽이 생김(unfolding)
        → 완성(result: 다시 그리기 · 고리 달기 · 캔버스에 붙이기) */
(function () {
  'use strict';
  const MT = window.MT;
  const P = MT.Patterns;
  const geo = MT.geo;
  const FONT = '"Noto Sans CJK KR","Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",system-ui,sans-serif';
  const MARGIN = 0.085;

  let modal = null, wrap = null, canvas = null, ctx = null, scissor = null;
  let tipEl = null, btnRedraw = null, btnCut = null, btnRing = null, btnAdd = null;
  let paperBar = null;
  let paper = P.normalizePaper({ color: 'cherry', pattern: 'dot', pcolor: 'white', pscale: 1 });

  let C = 720, k = 3, cssSize = 360, L = 1.5;
  let phase = 'draw';           // draw | ready | cutting | pop | unfolding | result
  let pts = [], drawing = false, activePointer = null, side = 1;
  let poly = null;              // 반쪽 조각 윤곽 (접는 선으로 닫힌 반쪽)
  let cutPath = null;           // 사용자가 그린 반쪽 윤곽 (열린 선: 시작→끝) — 가위가 지나갈 길
  let polys = null;             // 펼친 결과 조각들 [반쪽, 거울 반쪽]
  let anim = null;              // { kind, t0, dur }
  let rafId = 0;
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
  function scalePtsX(polyArr, sx) { return polyArr.map(function (p) { return [p[0] * sx, p[1]]; }); }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function clamp01(t) { return Math.max(0, Math.min(1, t)); }

  /* ---------- 반쪽 윤곽(열린 선) 다듬기 · 길이 ---------- */
  function chaikinOpen(arr, iters) {
    let out = arr.map(function (p) { return [p[0], p[1]]; });
    for (let k2 = 0; k2 < (iters || 2); k2++) {
      if (out.length < 3) break;
      const next = [out[0]];
      for (let i = 0; i < out.length - 1; i++) {
        const a = out[i], b = out[i + 1];
        next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
        next.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
      next.push(out[out.length - 1]);
      out = next;
    }
    return out;
  }
  function openLength(arr) {
    let len = 0;
    for (let i = 1; i < arr.length; i++) len += geo.dist(arr[i - 1], arr[i]);
    return len;
  }
  function openPointAt(arr, d) {
    let acc = 0;
    for (let i = 1; i < arr.length; i++) {
      const a = arr[i - 1], b = arr[i];
      const seg = geo.dist(a, b);
      if (d <= acc + seg || i === arr.length - 1) {
        const t = seg > 0 ? Math.max(0, Math.min(1, (d - acc) / seg)) : 0;
        return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, ang: Math.atan2(b[1] - a[1], b[0] - a[0]) };
      }
      acc += seg;
    }
    return { x: arr[0][0], y: arr[0][1], ang: 0 };
  }
  function openTravelPoints(t) {
    const arr = cutPath;
    const dNow = openLength(arr) * t;
    const out = [arr[0]];
    let acc = 0;
    for (let i = 1; i < arr.length; i++) {
      const a = arr[i - 1], b = arr[i];
      const seg = geo.dist(a, b);
      if (acc + seg <= dNow) out.push(b);
      else {
        const f = seg > 0 ? (dNow - acc) / seg : 0;
        out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
        break;
      }
      acc += seg;
    }
    return out;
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
  function drawLive() {
    // 그리는 중: 그린 반쪽 선 + 반대쪽 거울 미리보기(연한 선)
    const ink = 'rgba(53,50,47,0.88)';
    setT();
    strokeOpen(geo.mirrorX(pts), 2.2, ink, 0.26);
    strokeOpen(pts, 2.4, ink, 1);
  }
  function drawReady() {
    // 반쪽 윤곽만 또렷하게 + 반대쪽은 연한 거울 미리보기 (가짜 닫힘선은 긋지 않는다)
    if (!cutPath) return;
    const ink = 'rgba(53,50,47,0.86)';
    setT();
    strokeOpen(geo.mirrorX(cutPath), 2.2, ink, 0.24);
    strokeOpen(cutPath, 2.4, ink, 1);
  }
  function drawCutting(t) {
    const ink = 'rgba(53,50,47,0.88)';
    setT();
    strokeOpen(geo.mirrorX(cutPath), 2.2, ink, 0.22);
    strokeOpen(cutPath, 2.4, ink, 0.9);
    // 가위가 지나간 구간은 오려진 홈처럼 밝게
    const trav = openTravelPoints(t);
    strokeOpen(trav, 2.6, 'rgba(250,246,238,0.95)', 1);
    strokeOpen(trav, 0.7, 'rgba(53,50,47,0.35)', 0.5);
  }
  function drawPop() {
    // 잘린 반쪽 조각이 종이로 나타난다
    setT();
    drawPaper([poly], { shadow: true });
  }
  function drawUnfold(t) {
    // 접힌 반쪽은 제자리에, 거울 반쪽이 접는 선에서 바깥으로 펼쳐진다
    const sx = easeOut(clamp01(t));
    const parts = [poly, scalePtsX(geo.mirrorX(poly), sx)];
    setT();
    drawPaper(parts, { shadow: true });
  }
  function drawResult() {
    setT();
    drawPaper(polys, { shadow: true });
    if (ring) { setT(); drawRingLocal(polys); }
  }
  function draw(now) {
    if (!ctx) return;
    now = now || performance.now();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, C, C);
    if (phase === 'draw' || phase === 'ready') {
      drawGhost();
      drawFoldLine();
      if (phase === 'ready' && cutPath) drawReady();
      else drawLive();
    } else if (phase === 'cutting') {
      drawGhost();
      drawFoldLine();
      drawCutting(clamp01((now - anim.t0) / anim.dur));
    } else if (phase === 'pop') {
      drawPop();
    } else if (phase === 'unfolding') {
      drawUnfold(clamp01((now - anim.t0) / anim.dur));
    } else if (phase === 'result') {
      drawResult();
    }
  }

  /* ---------- 가위 ---------- */
  function showScissor() { if (scissor) scissor.classList.add('is-on'); }
  function hideScissor() { if (scissor) scissor.classList.remove('is-on'); }
  function setScissor(x, y, ang) {
    if (!scissor) return;
    const px = cssSize * (MARGIN + ((x + 100) / 200) * (1 - 2 * MARGIN));
    const py = cssSize * (MARGIN + ((y + 100) / 200) * (1 - 2 * MARGIN));
    scissor.style.left = px + 'px';
    scissor.style.top = py + 'px';
    scissor.style.transform = 'translate(-50%, -50%) rotate(' + ang + 'rad)';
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
    tipMsg = null;
    if (pts.length >= 4) {
      const arr = pts.map(function (p) { return [p[0], p[1]]; });
      // 양 끝이 접는 선 근처면 선 위로 붙인다
      if (Math.abs(arr[0][0]) < 15) arr[0][0] = 0;
      if (Math.abs(arr[arr.length - 1][0]) < 15) arr[arr.length - 1][0] = 0;
      const sm = geo.chaikinClosed(arr, 2);
      const ar = Math.abs(geo.area(sm));
      if (ar >= 45) {
        poly = sm;
        cutPath = chaikinOpen(arr, 2);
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
    cutPath = null;
    polys = null;
    phase = 'draw';
    tipMsg = '조금 더 크게 그려 주세요';
    updateUI();
    draw();
  }

  /* ---------- 애니메이션 ---------- */
  function animLoop(now) {
    rafId = 0;
    if (!isOpen || !anim) return;
    const t = clamp01((now - anim.t0) / anim.dur);
    if (anim.kind === 'cut') {
      const pt = openPointAt(cutPath, openLength(cutPath) * t);
      setScissor(pt.x, pt.y, pt.ang);
      if (t >= 1) {
        hideScissor();
        phase = 'pop';
        anim = { kind: 'pop', t0: now, dur: 260 };
        updateUI();
      }
    } else if (anim.kind === 'pop') {
      if (t >= 1) {
        phase = 'unfolding';
        anim = { kind: 'unfold', t0: now, dur: 760 };
        updateUI();
      }
    } else if (anim.kind === 'unfold') {
      if (t >= 1) {
        anim = null;
        phase = 'result';
        updateUI();
      }
    }
    draw(now);
    if (anim) rafId = requestAnimationFrame(animLoop);
  }
  function startCut() {
    if (phase !== 'ready' || !poly || !cutPath) return;
    phase = 'cutting';
    const total = openLength(cutPath);
    const dur = Math.max(1150, Math.min(2200, total * 3.4));
    anim = { kind: 'cut', t0: performance.now(), dur: dur };
    const p0 = openPointAt(cutPath, 0);
    showScissor();
    setScissor(p0.x, p0.y, p0.ang);
    updateUI();
    draw();
    rafId = requestAnimationFrame(animLoop);
  }
  function reset() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    anim = null;
    pts = [];
    poly = null;
    cutPath = null;
    polys = null;
    drawing = false;
    activePointer = null;
    tipMsg = null;
    phase = 'draw';
    hideScissor();
    updateUI();
    draw();
  }

  /* ---------- UI ---------- */
  function defaultTip() {
    if (phase === 'ready') return '가위로 싹둑 잘라 볼까요?';
    if (phase === 'cutting' || phase === 'pop') return '싹둑싹둑…';
    if (phase === 'unfolding') return '우와, 펼쳐 볼까요?';
    if (phase === 'result') return '우와! 펼치니까 이 모양이 나왔어요';
    return '접는 선 한쪽만 그려 보세요 — 반대쪽은 저절로 생겨요';
  }
  function updateUI() {
    if (!modal) return;
    tipEl.textContent = tipMsg || defaultTip();
    const busy = (phase === 'cutting' || phase === 'pop' || phase === 'unfolding');
    btnRedraw.hidden = busy;
    btnRedraw.disabled = (phase === 'draw' && !pts.length);
    btnCut.hidden = !(phase === 'draw' || phase === 'ready');
    btnCut.disabled = !(phase === 'ready' && poly);
    btnRing.hidden = phase !== 'result';
    btnRing.classList.toggle('is-on', ring);
    btnRing.setAttribute('aria-pressed', ring ? 'true' : 'false');
    btnAdd.hidden = phase !== 'result';
    btnAdd.disabled = !(phase === 'result' && polys);
    modal.dataset.phase = phase;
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
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    anim = null;
    hideScissor();
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
  }
  function addToCanvas() {
    if (phase !== 'result' || !polys) return;
    const pos = MT.Stage.centerJitter();
    MT.Stage.addPiece({
      kind: 'ornament', label: '선대칭', polys: polys, ring: ring,
      x: pos[0], y: pos[1], scale: 1.8, rot: 0, flip: 1, paper: P.clonePaper(paper),
    });
    close();
    if (MT.app && MT.app.toast) MT.app.toast('선대칭 조각을 붙였어요');
  }
  function init() {
    modal = document.getElementById('modal-ornament');
    wrap = document.getElementById('ornament-wrap');
    canvas = document.getElementById('ornament-canvas');
    scissor = document.getElementById('ornament-scissor');
    tipEl = document.getElementById('ornament-tip');
    btnRedraw = document.getElementById('ornament-redraw');
    btnCut = document.getElementById('ornament-cut');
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
    btnCut.addEventListener('click', startCut);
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

  MT.Ornament = {
    init: init, open: open, close: close, isOpen: function () { return isOpen; },
    _state: function () { return { phase: phase, poly: poly, cutPath: cutPath, polys: polys, ring: ring, paper: paper }; },
  };
})();

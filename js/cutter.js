/* 수학 트리 — 색종이 접기 & 싹둑 오리기 스튜디오 */
(function () {
  'use strict';
  const MT = window.MT;
  const P = MT.Patterns;
  const geo = MT.geo;
  const FONT = '"Noto Sans CJK KR","Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",system-ui,sans-serif';
  const MARGIN = 0.085;

  let modal = null, wrap = null, canvas = null, ctx = null, scissor = null;
  let tipEl = null, btnRedraw = null, btnRefold = null, btnCut = null, btnAdd = null;
  let foldBtns = [];
  let paperBar = null;
  let paper = P.normalizePaper({ color: 'sky', pattern: 'dot', pcolor: 'white', pscale: 1 });

  let C = 720, k = 3, cssSize = 360, L = 1.5;   // L = css px per local unit
  let phase = 'draw';                            // draw | ready | cutting | drop | unfolding | result
  let fold = 1;
  let pts = [], drawing = false, activePointer = null;
  let poly = null;         // 완성된 오린 선 (접힌 영역 좌표)
  let polys = null;        // 펼친 결과 조각들 (시트 좌표, ±100)
  let showFolded = false;
  let anim = null;         // { kind, t0, dur }
  let rafId = 0;
  let isOpen = false;
  let tipMsg = null;

  /* ---------- 좌표 ---------- */
  function foldRect(f) {
    if (f === 1) return { x0: 0, x1: 100, y0: -100, y1: 100 };
    if (f === 2) return { x0: 0, x1: 100, y0: -100, y1: 0 };
    return { x0: -100, x1: 100, y0: -100, y1: 100 };
  }
  function clampPt(x, y) {
    const r = foldRect(fold);
    return [Math.max(r.x0, Math.min(r.x1, x)), Math.max(r.y0, Math.min(r.y1, y))];
  }
  function evLocal(e) {
    const r = wrap.getBoundingClientRect();
    const u = (e.clientX - r.left) / r.width;
    const v = (e.clientY - r.top) / r.height;
    return [((u - MARGIN) / (1 - 2 * MARGIN)) * 200 - 100, ((v - MARGIN) / (1 - 2 * MARGIN)) * 200 - 100];
  }
  function setT() { ctx.setTransform(k, 0, 0, k, C / 2, C / 2); }
  function rgba(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  /* ---------- 패스 도우미 ---------- */
  function roundRectPath(c, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    c.moveTo(x + rr, y);
    c.lineTo(x + w - rr, y); c.quadraticCurveTo(x + w, y, x + w, y + rr);
    c.lineTo(x + w, y + h - rr); c.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    c.lineTo(x + rr, y + h); c.quadraticCurveTo(x, y + h, x, y + h - rr);
    c.lineTo(x, y + rr); c.quadraticCurveTo(x, y, x + rr, y);
    c.closePath();
  }
  function tracePath(c, polyArr) {
    if (!polyArr || !polyArr.length) return;
    c.moveTo(polyArr[0][0], polyArr[0][1]);
    for (let i = 1; i < polyArr.length; i++) c.lineTo(polyArr[i][0], polyArr[i][1]);
    c.closePath();
  }
  function traceOpen(c, arr) {
    if (!arr.length) return;
    c.moveTo(arr[0][0], arr[0][1]);
    for (let i = 1; i < arr.length; i++) c.lineTo(arr[i][0], arr[i][1]);
  }
  function scalePtsX(polyArr, sx) { return polyArr.map(function (p) { return [p[0] * sx, p[1]]; }); }
  function scalePtsY(polyArr, sy) { return polyArr.map(function (p) { return [p[0], p[1] * sy]; }); }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function clamp01(t) { return Math.max(0, Math.min(1, t)); }

  /* ---------- 그리기 ---------- */
  function drawFullGhost() {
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
  function drawPaperFill(polyList, opts) {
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
    P.paintShape(ctx, build, paper, { grainScale: 1 / k, rule: opts.rule || 'nonzero' });
    ctx.save();
    build(ctx);
    ctx.lineJoin = 'round';
    ctx.lineWidth = 1.1 / L;
    ctx.strokeStyle = 'rgba(42,32,22,0.12)';
    ctx.stroke();
    ctx.restore();
  }
  function drawSheetStack() {
    const fr = foldRect(fold);
    const build = function (c) {
      c.beginPath();
      roundRectPath(c, fr.x0, fr.y0, fr.x1 - fr.x0, fr.y1 - fr.y0, 2.2);
    };
    setT();
    ctx.save();
    ctx.shadowColor = 'rgba(45,35,25,0.22)';
    ctx.shadowBlur = k * 3.4;
    ctx.shadowOffsetY = k * 1.5;
    build(ctx);
    ctx.fillStyle = P.colorHex(paper.color);
    ctx.fill();
    ctx.restore();
    P.paintShape(ctx, build, paper, { grainScale: 1 / k });
    ctx.save();
    build(ctx);
    ctx.lineWidth = 1.1 / L;
    ctx.strokeStyle = 'rgba(42,32,22,0.12)';
    ctx.stroke();
    ctx.restore();
  }
  function drawFoldLines() {
    if (fold === 0) return;
    setT();
    ctx.save();
    ctx.strokeStyle = 'rgba(53,50,47,0.55)';
    ctx.lineWidth = 1.5 / L;
    ctx.setLineDash([5 / L, 4.5 / L]);
    ctx.beginPath();
    if (fold === 1) {
      ctx.moveTo(0, -100); ctx.lineTo(0, 100);
    } else {
      ctx.moveTo(0, -100); ctx.lineTo(0, 0);
      ctx.moveTo(0, 0); ctx.lineTo(100, 0);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(53,50,47,0.58)';
    ctx.font = '600 ' + (9 / L) + 'px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (fold === 1) {
      ctx.save();
      ctx.translate(-9 / L, 52);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText('접는 선', 0, 0);
      ctx.restore();
    } else {
      ctx.save();
      ctx.translate(-9 / L, -50);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText('접는 선', 0, 0);
      ctx.restore();
      ctx.fillText('접는 선', 54, 10 / L);
    }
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
  function strokeClosed(polyArr, lwCss, style, alpha) {
    if (!polyArr || polyArr.length < 3) return;
    ctx.save();
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.strokeStyle = style;
    ctx.lineWidth = lwCss / L;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    tracePath(ctx, polyArr);
    ctx.stroke();
    ctx.restore();
  }
  function mirrorCopies(arr) {
    if (fold === 0) return [];
    if (fold === 1) return [geo.mirrorX(arr)];
    return [geo.mirrorX(arr), geo.mirrorY(arr), geo.mirrorXY(arr)];
  }
  function drawLiveStroke() {
    if (!pts.length) return;
    setT();
    const ink = 'rgba(53,50,47,0.88)';
    mirrorCopies(pts).forEach(function (m) { strokeOpen(m, 2.2, ink, 0.26); });
    strokeOpen(pts, 2.4, ink, 1);
    // 끝점이 시작점 가까이 오면 닫힘 표시
    if (pts.length > 5) {
      const d = geo.dist(pts[pts.length - 1], pts[0]);
      if (d < 11 / L) {
        ctx.save();
        ctx.strokeStyle = 'rgba(200,67,57,0.9)';
        ctx.lineWidth = 2 / L;
        ctx.beginPath();
        ctx.arc(pts[0][0], pts[0][1], 5.2 / L, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }
  function drawReady() {
    // 접힌 상태: 거울 미리보기 + 오린 선
    setT();
    const ink = 'rgba(53,50,47,0.86)';
    mirrorCopies(poly).forEach(function (m) { strokeClosed(m, 2.2, ink, 0.24); });
    strokeClosed(poly, 2.4, ink, 1);
  }
  function drawCutting(t) {
    const fr = foldRect(fold);
    drawSheetStack();
    // 잘려 나갈 부분(종이 − 오린 모양) 살짝 어둡게
    setT();
    ctx.save();
    ctx.beginPath();
    roundRectPath(ctx, fr.x0, fr.y0, fr.x1 - fr.x0, fr.y1 - fr.y0, 2.2);
    tracePath(ctx, poly);
    ctx.fillStyle = 'rgba(40,32,22,0.13)';
    ctx.fill('evenodd');
    ctx.restore();
    // 오린 선: 아직 안 간 곳은 먹선, 지나간 곳은 오려진 홈
    ctx.save();
    setT();
    strokeClosed(poly, 2.4, 'rgba(53,50,47,0.88)', 0.9);
    // 지나간 구간
    const total = geo.polyLength(poly);
    const dNow = total * t;
    const trav = [];
    let acc = 0;
    trav.push(poly[0]);
    for (let i = 0, n = poly.length; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      const seg = geo.dist(a, b);
      if (acc + seg <= dNow) trav.push(b);
      else {
        const f = seg > 0 ? (dNow - acc) / seg : 0;
        trav.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
        break;
      }
      acc += seg;
    }
    strokeOpen(trav, 2.6, 'rgba(250,246,238,0.95)', 1);
    strokeOpen(trav, 0.7, 'rgba(53,50,47,0.35)', 0.5);
    ctx.restore();
  }
  function drawDrop(t) {
    const fr = foldRect(fold);
    // 남는 조각은 제자리에
    setT();
    drawPaperFill([poly], { shadow: true });
    // 잘려 나간 종이는 아래로 툭 (같은 시트 좌표계의 무늬라 t=0 에선 한 장처럼 이어짐)
    ctx.save();
    setT();
    const e = t * t;
    const cx = (fr.x0 + fr.x1) / 2, cy = (fr.y0 + fr.y1) / 2;
    ctx.translate(cx, cy + e * 110);
    ctx.rotate(e * 0.22);
    ctx.translate(-cx, -cy);
    ctx.globalAlpha = Math.max(0, 1 - t * 1.08);
    const buildScrap = function (c) {
      c.beginPath();
      roundRectPath(c, fr.x0, fr.y0, fr.x1 - fr.x0, fr.y1 - fr.y0, 2.2);
      tracePath(c, poly);
    };
    ctx.save();
    ctx.shadowColor = 'rgba(45,35,25,0.20)';
    ctx.shadowBlur = k * 3;
    ctx.shadowOffsetY = k * 1.4;
    ctx.fillStyle = P.colorHex(paper.color);
    buildScrap(ctx);
    ctx.fill('evenodd');
    ctx.restore();
    P.paintShape(ctx, buildScrap, paper, { grainScale: 1 / k, rule: 'evenodd' });
    ctx.restore();
    // 오린 자리 가장자리
    setT();
    strokeClosed(poly, 2.2, 'rgba(250,246,238,0.85)', 0.9);
  }
  function drawUnfold(t) {
    let parts;
    if (fold === 1) {
      const sx = easeOut(clamp01(t));
      parts = [poly, scalePtsX(geo.mirrorX(poly), sx)];
    } else {
      if (t < 0.5) {
        const sx = easeOut(clamp01(t / 0.5));
        parts = [poly, scalePtsX(geo.mirrorX(poly), sx)];
      } else {
        const sy = easeOut(clamp01((t - 0.5) / 0.5));
        parts = [poly, geo.mirrorX(poly), scalePtsY(geo.mirrorY(poly), sy), scalePtsY(geo.mirrorXY(poly), sy)];
      }
    }
    setT();
    drawPaperFill(parts, { shadow: true });
  }
  function drawResult() {
    setT();
    if (showFolded) {
      drawFoldLinesFaint();
      drawPaperFill([poly], { shadow: true });
      strokeClosed(poly, 2.2, 'rgba(53,50,47,0.3)', 0.5);
    } else {
      drawPaperFill(polys, { shadow: true });
    }
  }
  function drawFoldLinesFaint() {
    if (fold === 0) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(53,50,47,0.28)';
    ctx.lineWidth = 1.4 / L;
    ctx.setLineDash([4 / L, 4 / L]);
    ctx.beginPath();
    if (fold === 1) { ctx.moveTo(0, -100); ctx.lineTo(0, 100); }
    else { ctx.moveTo(0, -100); ctx.lineTo(0, 0); ctx.moveTo(0, 0); ctx.lineTo(100, 0); }
    ctx.stroke();
    ctx.restore();
  }

  function draw(now) {
    if (!ctx) return;
    now = now || performance.now();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, C, C);
    if (phase === 'draw' || phase === 'ready') {
      drawFullGhost();
      drawSheetStack();
      drawFoldLines();
      if (phase === 'ready' && poly) drawReady();
      else drawLiveStroke();
    } else if (phase === 'cutting') {
      drawFullGhost();
      drawCutting(clamp01((now - anim.t0) / anim.dur));
    } else if (phase === 'drop') {
      drawDrop(clamp01((now - anim.t0) / anim.dur));
    } else if (phase === 'unfolding') {
      drawUnfold(clamp01((now - anim.t0) / anim.dur));
    } else if (phase === 'result') {
      drawResult();
    }
  }

  /* ---------- 가위 ---------- */
  function showScissor() { scissor.classList.add('is-on'); }
  function hideScissor() { scissor.classList.remove('is-on'); }
  function setScissor(x, y, ang) {
    const px = cssSize * (MARGIN + ((x + 100) / 200) * (1 - 2 * MARGIN));
    const py = cssSize * (MARGIN + ((y + 100) / 200) * (1 - 2 * MARGIN));
    scissor.style.left = px + 'px';
    scissor.style.top = py + 'px';
    scissor.style.transform = 'translate(-50%, -50%) rotate(' + ang + 'rad)';
  }

  /* ---------- 애니메이션 ---------- */
  function animLoop(now) {
    rafId = 0;
    if (!isOpen || !anim) return;
    const t = clamp01((now - anim.t0) / anim.dur);
    if (anim.kind === 'cut') {
      const total = geo.polyLength(poly);
      const pt = geo.pointAtLength(poly, total * t);
      setScissor(pt.x, pt.y, pt.ang);
      if (t >= 1) {
        hideScissor();
        phase = 'drop';
        anim = { kind: 'drop', t0: now, dur: 540 };
        updateUI();
      }
    } else if (anim.kind === 'drop') {
      if (t >= 1) {
        anim = null;
        startUnfold(now);
      }
    } else if (anim.kind === 'unfold') {
      if (t >= 1) {
        anim = null;
        phase = 'result';
        showFolded = false;
        updateUI();
      }
    }
    draw(now);
    if (anim) rafId = requestAnimationFrame(animLoop);
  }
  function startUnfold(now) {
    if (fold === 0) {
      phase = 'result';
      anim = null;
      showFolded = false;
      updateUI();
      draw(now);
      return;
    }
    phase = 'unfolding';
    anim = { kind: 'unfold', t0: now, dur: fold === 2 ? 1150 : 760 };
    updateUI();
    rafId = requestAnimationFrame(animLoop);
  }

  /* ---------- 오리기 시작 ---------- */
  function buildResultPolys() {
    if (fold === 0) return [poly];
    if (fold === 1) return [poly, geo.mirrorX(poly)];
    return [poly, geo.mirrorX(poly), geo.mirrorY(poly), geo.mirrorXY(poly)];
  }
  function startCut() {
    if (phase !== 'ready' || !poly) return;
    polys = buildResultPolys();
    phase = 'cutting';
    const total = geo.polyLength(poly);
    const dur = Math.max(1150, Math.min(2200, total * 3.4));
    anim = { kind: 'cut', t0: performance.now(), dur: dur };
    const p0 = geo.pointAtLength(poly, 0);
    showScissor();
    setScissor(p0.x, p0.y, p0.ang);
    updateUI();
    draw();
    rafId = requestAnimationFrame(animLoop);
  }

  /* ---------- 포인터 ---------- */
  function inSheetRect(p) {
    if (Math.abs(p[0]) > 100 || Math.abs(p[1]) > 100) return false;
    const r = foldRect(fold);
    return p[0] >= r.x0 - 1 && p[0] <= r.x1 + 1 && p[1] >= r.y0 - 1 && p[1] <= r.y1 + 1;
  }
  function onDown(e) {
    if (phase !== 'draw') return;
    e.preventDefault();
    const raw = evLocal(e);
    if (Math.abs(raw[0]) > 100 || Math.abs(raw[1]) > 100) return;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
    activePointer = e.pointerId;
    drawing = true;
    tipMsg = null;
    pts = [clampPt(raw[0], raw[1])];
    updateUI();
    draw();
  }
  function onMove(e) {
    if (!drawing || e.pointerId !== activePointer) return;
    e.preventDefault();
    const raw = evLocal(e);
    const p = clampPt(raw[0], raw[1]);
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
    finishDrawing();
  }
  function finishDrawing() {
    if (pts.length >= 4) {
      // 끝점이 시작점 근처면 붙여서 닫기
      if (geo.dist(pts[pts.length - 1], pts[0]) < 12 / L) pts.pop();
      const sm = geo.chaikinClosed(pts, 2);
      const ar = Math.abs(geo.area(sm));
      if (ar >= 60) {
        poly = sm;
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

  /* ---------- UI ---------- */
  function defaultTip() {
    if (phase === 'ready') return '가위로 싹둑 잘라 볼까요?';
    if (phase === 'cutting' || phase === 'drop') return '싹둑싹둑…';
    if (phase === 'unfolding') return '우와, 펼쳐 볼까요?';
    if (phase === 'result') return '우와! 펼치니까 이 모양이 나왔어요';
    if (fold === 0) return '원하는 모양을 손가락으로 그려 주세요';
    if (fold === 1) return '반 접은 종이예요 — 펼치면 좌우가 같아져요';
    return '네 번 접은 종이예요 — 펼치면 네 방향이 같아져요';
  }
  function updateUI() {
    if (!modal) return;
    foldBtns.forEach(function (b) {
      const on = +b.dataset.fold === fold;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.disabled = !(phase === 'draw' || phase === 'ready');
    });
    tipEl.textContent = tipMsg || defaultTip();
    const busy = (phase === 'cutting' || phase === 'drop' || phase === 'unfolding');
    btnRedraw.hidden = busy;
    btnRedraw.disabled = (phase === 'draw' && !pts.length);
    btnRedraw.textContent = (phase === 'result') ? '다시 그리기' : '다시 그리기';
    btnCut.hidden = !(phase === 'draw' || phase === 'ready');
    btnCut.disabled = !(phase === 'ready' && poly);
    btnRefold.hidden = phase !== 'result';
    btnRefold.textContent = showFolded ? '펼친 모습 보기' : '접힌 채 다시 보기';
    btnAdd.hidden = phase !== 'result';
    modal.dataset.phase = phase;
  }
  function resetWork(keepFold) {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    anim = null;
    pts = [];
    poly = null;
    polys = null;
    drawing = false;
    activePointer = null;
    showFolded = false;
    tipMsg = null;
    phase = 'draw';
    if (!keepFold) fold = 1;
    hideScissor();
    updateUI();
    draw();
  }

  /* ---------- 크기 ---------- */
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

  /* ---------- 열기 / 닫기 ---------- */
  function open() {
    if (!modal) return;
    isOpen = true;
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    fold = 1;
    resetWork(true);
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
    if (!polys || !polys.length) return;
    const pos = MT.Stage.centerJitter();
    MT.Stage.addPiece({
      kind: 'cut', label: '오려붙이기', polys: polys, x: pos[0], y: pos[1],
      scale: 2.0, rot: 0, flip: 1, paper: P.clonePaper(paper), meta: { fold: fold },
    });
    close();
    if (MT.app && MT.app.toast) MT.app.toast('캔버스에 붙였어요');
  }

  function init() {
    modal = document.getElementById('modal-cutter');
    wrap = document.getElementById('cutter-wrap');
    canvas = document.getElementById('cutter-canvas');
    scissor = document.getElementById('cutter-scissor');
    tipEl = document.getElementById('cutter-tip');
    btnRedraw = document.getElementById('cutter-redraw');
    btnRefold = document.getElementById('cutter-refold');
    btnCut = document.getElementById('cutter-cut');
    btnAdd = document.getElementById('cutter-add');
    foldBtns = Array.prototype.slice.call(modal.querySelectorAll('.fold-btn'));
    ctx = canvas.getContext('2d');

    paperBar = P.createPaperBar({
      mount: document.getElementById('cutter-paper'),
      paper: paper,
      onChange: function (p) { paper = p; draw(); },
    });

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    foldBtns.forEach(function (b) {
      b.addEventListener('click', function () {
        const f = +b.dataset.fold;
        if (f === fold && phase === 'draw' && !pts.length) return;
        fold = f;
        resetWork(true);
      });
    });
    btnRedraw.addEventListener('click', function () { resetWork(true); });
    btnCut.addEventListener('click', startCut);
    btnRefold.addEventListener('click', function () {
      showFolded = !showFolded;
      updateUI();
      draw();
    });
    btnAdd.addEventListener('click', addToCanvas);
    modal.querySelectorAll('[data-close]').forEach(function (b) {
      b.addEventListener('click', close);
    });
    modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
    window.addEventListener('resize', function () { if (isOpen) resize(); });
    // 앱 시작 시점의 높이 계산
    setTimeout(function () { if (isOpen) resize(); }, 0);
  }

  MT.Cutter = { init: init, open: open, close: close, isOpen: function () { return isOpen; }, _state: function () { return { phase: phase, fold: fold, poly: poly, polys: polys, paper: paper }; } };
})();

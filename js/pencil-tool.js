/* Snip Snip — 색연필 그리기 (종이 질감이 살아 있는 평면 색연필 스트로크) */
(function () {
  'use strict';
  const MT = (window.MT = window.MT || {});
  const P = MT.Patterns;

  const WIDTHS = [
    { id: 's', label: '얇게', size: 8, dot: 8 },
    { id: 'm', label: '보통', size: 16, dot: 13 },
    { id: 'l', label: '굵게', size: 30, dot: 19 },
  ];

  let active = false;
  let curColor = 'charcoal';
  let curWidth = 16;
  let seedSeq = 1;
  let drawing = null; // { pid, points, color, width, seed }
  let bar = null;
  let btnToggle = null;
  let ui = { toast: function () {}, onToggle: function () {} };

  function isActive() { return active; }

  /* 결정론적 난수 (다시 그릴 때마다 같은 색연필 결 유지) */
  function rng(seed) {
    let s = (seed >>> 0) || 1;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function hexToRgb(hex) {
    const h = String(hex || '#35322F').replace('#', '');
    const n = parseInt(h.length === 3 ? h.replace(/(.)/g, '$1$1') : h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  /* 색연필 질감 스트로크 그리기 — 그림자 없음 */
  function drawStroke(ctx, p) {
    const pts = p && p.points;
    if (!pts || !pts.length) return;
    const hex = P.colorHex(p.color || 'charcoal');
    const rgb = hexToRgb(hex);
    const w = p.width || 16;
    const rand = rng(p.seed || 7);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1) 부드러운 기본 심 (살짝 투명하게 겹쳐 색연필 왁스 느낌)
    ctx.strokeStyle = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0.36)';
    ctx.lineWidth = w;
    ctx.beginPath();
    if (pts.length === 1) {
      ctx.fillStyle = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0.55)';
      ctx.arc(pts[0][0], pts[0][1], w * 0.48, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i][0] + pts[i + 1][0]) / 2;
        const my = (pts[i][1] + pts[i + 1][1]) / 2;
        ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
      }
      ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
      ctx.stroke();
    }

    // 2) 종이 결을 긁듯 지나가는 가느다란 심 가닥 3줄
    for (let k = 0; k < 3; k++) {
      const offX = (k - 1) * (w * 0.22);
      const offY = (rand() - 0.5) * (w * 0.16);
      ctx.strokeStyle = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + (0.28 + rand() * 0.18).toFixed(2) + ')';
      ctx.lineWidth = Math.max(1.8, w * (0.28 + rand() * 0.14));
      ctx.beginPath();
      if (pts.length === 1) {
        ctx.moveTo(pts[0][0] + offX - 1, pts[0][1] + offY);
        ctx.lineTo(pts[0][0] + offX + 1, pts[0][1] + offY);
      } else {
        ctx.moveTo(pts[0][0] + offX, pts[0][1] + offY);
        for (let i = 1; i < pts.length; i++) {
          const jx = (rand() - 0.5) * w * 0.18;
          const jy = (rand() - 0.5) * w * 0.18;
          ctx.lineTo(pts[i][0] + offX + jx, pts[i][1] + offY + jy);
        }
      }
      ctx.stroke();
    }

    // 3) 미세한 색연필 가루/왁스 입자 (과하지 않게 가볍고 건조한 결)
    const step = Math.max(4, w * 0.42);
    for (let i = 0; i < pts.length; i++) {
      let x0 = pts[i][0], y0 = pts[i][1];
      let x1 = i + 1 < pts.length ? pts[i + 1][0] : x0;
      let y1 = i + 1 < pts.length ? pts[i + 1][1] : y0;
      const dist = Math.hypot(x1 - x0, y1 - y0);
      const n = Math.max(1, Math.min(8, Math.ceil(dist / step)));
      for (let j = 0; j < n; j++) {
        const t = n === 1 ? 0 : j / n;
        const cx = x0 + (x1 - x0) * t;
        const cy = y0 + (y1 - y0) * t;
        const dots = w >= 24 ? 5 : w >= 14 ? 4 : 3;
        for (let d = 0; d < dots; d++) {
          const ang = rand() * Math.PI * 2;
          const rad = Math.sqrt(rand()) * (w * 0.54);
          const r = 1.0 + rand() * (w * 0.10);
          const a = (0.18 + rand() * 0.34).toFixed(2);
          ctx.fillStyle = 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + a + ')';
          ctx.beginPath();
          ctx.arc(cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    ctx.restore();
  }

  function bboxFromPoints(pts, width) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const pad = (width || 16) * 0.6 + 8;
    for (let i = 0; i < pts.length; i++) {
      if (pts[i][0] < x0) x0 = pts[i][0];
      if (pts[i][1] < y0) y0 = pts[i][1];
      if (pts[i][0] > x1) x1 = pts[i][0];
      if (pts[i][1] > y1) y1 = pts[i][1];
    }
    return { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad };
  }

  /* 캔버스 drawPiece 안에서 로컬 좌표로 호출 — 점은 월드 좌표 기준으로 저장 후 중심 보정 */
  function draw(ctx, p) {
    drawStroke(ctx, p);
  }

  /* ---------- 포인터 그리기 ---------- */
  function startStroke(pt) {
    drawing = {
      points: [[Math.round(pt[0] * 10) / 10, Math.round(pt[1] * 10) / 10]],
      color: curColor,
      width: curWidth,
      seed: ((Date.now() & 0xfffff) + (seedSeq++ * 9973)) >>> 0,
    };
  }
  function moveStroke(pt) {
    if (!drawing) return false;
    const last = drawing.points[drawing.points.length - 1];
    if (Math.hypot(pt[0] - last[0], pt[1] - last[1]) < 4.5) return false;
    drawing.points.push([Math.round(pt[0] * 10) / 10, Math.round(pt[1] * 10) / 10]);
    return true;
  }
  function endStroke() {
    if (!drawing) return null;
    const d = drawing;
    drawing = null;
    const b = bboxFromPoints(d.points, d.width);
    const cx = (b.x0 + b.x1) / 2;
    const cy = (b.y0 + b.y1) / 2;
    const localPts = d.points.map(function (pt) { return [pt[0] - cx, pt[1] - cy]; });
    const hw = (b.x1 - b.x0) / 2;
    const hh = (b.y1 - b.y0) / 2;
    const polys = [[[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]];
    return MT.Stage.addPiece({
      kind: 'pencil',
      label: '색연필',
      polys: polys,
      points: localPts,
      color: d.color,
      width: d.width,
      seed: d.seed,
      x: cx,
      y: cy,
      scale: 1,
      rot: 0,
      flip: 1,
    });
  }
  function drawActiveOverlay(ctx) {
    if (drawing) drawStroke(ctx, drawing);
  }

  /* ---------- UI 바 ---------- */
  function refreshUi() {
    if (!bar) return;
    bar.hidden = !active;
    if (btnToggle) btnToggle.classList.toggle('is-on', active);
    bar.querySelectorAll('.pencil-sw').forEach(function (b) {
      const on = b.dataset.id === curColor;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    bar.querySelectorAll('.pencil-w-btn').forEach(function (b) {
      const on = Number(b.dataset.size) === curWidth;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const stageEl = document.getElementById('stage');
    if (stageEl) stageEl.classList.toggle('is-pencil', active);
    // 색연필 바 자리를 종이 아래 예약 공간으로 비워 둔다(v9 선택 바와 같은 원리) — 바가 종이·독을 가리지 않게
    const areaEl = document.getElementById('stage-area');
    if (areaEl) {
      if (active && !bar.hidden) {
        const h = bar.offsetHeight;
        if (h) areaEl.style.setProperty('--pencilbar-h', h + 'px');
      }
      areaEl.classList.toggle('is-pencil-mode', active);
    }
  }

  function setActive(on) {
    active = !!on;
    drawing = null;
    if (active && MT.Stage && MT.Stage.select) MT.Stage.select(null);
    refreshUi();
    if (ui.onToggle) ui.onToggle(active);
  }

  function toggle() {
    setActive(!active);
    if (active && ui.toast) ui.toast('종이 위를 문질러 색연필로 그려 보세요');
  }

  function init(opts) {
    opts = opts || {};
    if (opts.toast) ui.toast = opts.toast;
    if (opts.onToggle) ui.onToggle = opts.onToggle;
    bar = document.getElementById('pencil-bar');
    btnToggle = document.getElementById('dock-pencil');
    if (!bar) return;

    const swWrap = document.getElementById('pencil-colors');
    if (swWrap) {
      swWrap.innerHTML = '';
      P.COLORS.forEach(function (c) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'sw pencil-sw';
        b.dataset.id = c.id;
        b.style.setProperty('--c', c.hex);
        b.setAttribute('aria-label', c.name);
        b.title = c.name;
        b.setAttribute('aria-pressed', c.id === curColor ? 'true' : 'false');
        b.addEventListener('click', function () { curColor = c.id; refreshUi(); });
        swWrap.appendChild(b);
      });
    }

    const wWrap = document.getElementById('pencil-widths');
    if (wWrap) {
      wWrap.innerHTML = '';
      WIDTHS.forEach(function (wd) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'pencil-w-btn';
        b.dataset.size = String(wd.size);
        b.setAttribute('aria-label', wd.label);
        b.title = wd.label;
        b.setAttribute('aria-pressed', wd.size === curWidth ? 'true' : 'false');
        b.innerHTML = '<span class="pw-dot" style="width:' + wd.dot + 'px;height:' + wd.dot + 'px"></span>';
        b.addEventListener('click', function () { curWidth = wd.size; refreshUi(); });
        wWrap.appendChild(b);
      });
    }

    const doneBtn = document.getElementById('pencil-done');
    if (doneBtn) doneBtn.addEventListener('click', function () { setActive(false); });
    const undoBtn = document.getElementById('pencil-undo');
    if (undoBtn) undoBtn.addEventListener('click', function () { if (MT.Stage && MT.Stage.undo) MT.Stage.undo(); });

    refreshUi();
  }

  MT.PencilTool = {
    init: init,
    isActive: isActive,
    setActive: setActive,
    toggle: toggle,
    draw: draw,
    drawActiveOverlay: drawActiveOverlay,
    startStroke: startStroke,
    moveStroke: moveStroke,
    endStroke: endStroke,
  };
})();

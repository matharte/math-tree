/* Snip Snip — 메인 콜라주 스테이지 (그리기 · 손가락 조작 · 실행취소 · 저장 · 내보내기) */
(function () {
  'use strict';
  const MT = (window.MT = window.MT || {});
  const P = MT.Patterns;
  const W = 1080, H = 1920;
  const FONT = '"Noto Sans CJK KR","Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",system-ui,sans-serif';
  const LS_KEY = 'math-tree-v1';

  /* ================= 기하 도우미 ================= */
  const geo = {
    dist: function (a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); },
    bboxOfPolys: function (polys) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const poly of polys) for (const pt of poly) {
        if (pt[0] < x0) x0 = pt[0];
        if (pt[0] > x1) x1 = pt[0];
        if (pt[1] < y0) y0 = pt[1];
        if (pt[1] > y1) y1 = pt[1];
      }
      return { x0: x0, y0: y0, x1: x1, y1: y1 };
    },
    area: function (poly) {
      let a = 0;
      for (let i = 0, n = poly.length; i < n; i++) {
        const p = poly[i], q = poly[(i + 1) % n];
        a += p[0] * q[1] - q[0] * p[1];
      }
      return a / 2;
    },
    pointInPoly: function (x, y, poly) {
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
        if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
      }
      return inside;
    },
    pointInPolys: function (x, y, polys) {
      for (const poly of polys) if (geo.pointInPoly(x, y, poly)) return true;
      return false;
    },
    mirrorX: function (poly) { return poly.map(function (p) { return [-p[0], p[1]]; }); },
    mirrorY: function (poly) { return poly.map(function (p) { return [p[0], -p[1]]; }); },
    mirrorXY: function (poly) { return poly.map(function (p) { return [-p[0], -p[1]]; }); },
    clonePolys: function (polys) { return polys.map(function (pl) { return pl.map(function (p) { return [p[0], p[1]]; }); }); },
    // 닫힌 다각형 Chaikin 스무딩
    chaikinClosed: function (poly, iters) {
      let pts = poly;
      for (let k = 0; k < (iters || 2); k++) {
        const out = [];
        for (let i = 0, n = pts.length; i < n; i++) {
          const a = pts[i], b = pts[(i + 1) % n];
          out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
          out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
        }
        pts = out;
      }
      return pts;
    },
    polyLength: function (poly) {
      let L = 0;
      for (let i = 0, n = poly.length; i < n; i++) L += geo.dist(poly[i], poly[(i + 1) % n]);
      return L;
    },
    pointAtLength: function (poly, d) {
      let acc = 0;
      for (let i = 0, n = poly.length; i < n; i++) {
        const a = poly[i], b = poly[(i + 1) % n];
        const seg = geo.dist(a, b);
        if (d <= acc + seg || i === n - 1) {
          const t = seg > 0 ? Math.max(0, Math.min(1, (d - acc) / seg)) : 0;
          return {
            x: a[0] + (b[0] - a[0]) * t,
            y: a[1] + (b[1] - a[1]) * t,
            ang: Math.atan2(b[1] - a[1], b[0] - a[0]),
          };
        }
        acc += seg;
      }
      return { x: poly[0][0], y: poly[0][1], ang: 0 };
    },
  };

  /* ================= 기본 도형 조각 ================= */
  function regular(n, r, rot) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (rot == null ? -Math.PI / 2 : rot) + i * 2 * Math.PI / n;
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    return pts;
  }
  function starPts(n, R, innerRatio) {
    const pts = [];
    for (let i = 0; i < n * 2; i++) {
      const a = -Math.PI / 2 + i * Math.PI / n;
      const rad = (i % 2 === 0) ? R : R * innerRatio;
      pts.push([Math.cos(a) * rad, Math.sin(a) * rad]);
    }
    return pts;
  }
  function centerPts(pts) {
    const bb = geo.bboxOfPolys([pts]);
    const cx = (bb.x0 + bb.x1) / 2, cy = (bb.y0 + bb.y1) / 2;
    return pts.map(function (p) { return [Math.round((p[0] - cx) * 100) / 100, Math.round((p[1] - cy) * 100) / 100]; });
  }
  function arcPts(cx, cy, r, a0, a1, steps) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const a = a0 + (a1 - a0) * i / steps;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    return pts;
  }
  (function buildShapes() {
    const half = arcPts(0, 0, 98, Math.PI, Math.PI * 2, 22);
    const sector = [[0, 42]].concat(arcPts(0, 42, 104, -Math.PI / 2 - 0.82, -Math.PI / 2 + 0.82, 22));
    const defs = [
      { id: 'tri',       name: '삼각형',     label: '삼각형',     scale: 1.6, pts: [[0, -100], [86.6, 50], [-86.6, 50]] },
      { id: 'tritall',   name: '긴 삼각형',  label: '삼각형',     scale: 1.8, pts: [[0, -100], [92, 100], [-92, 100]] },
      { id: 'triR',      name: '직각삼각형', label: '직각삼각형', scale: 1.6, pts: [[-100, 100], [-100, -100], [100, 100]] },
      { id: 'rhombus',   name: '마름모',     label: '마름모',     scale: 1.5, pts: [[0, -100], [74, 0], [0, 100], [-74, 0]] },
      { id: 'square',    name: '정사각형',   label: '정사각형',   scale: 1.4, pts: [[-88, -88], [88, -88], [88, 88], [-88, 88]] },
      { id: 'rect',      name: '직사각형',   label: '직사각형',   scale: 1.4, pts: [[-100, -60], [100, -60], [100, 60], [-100, 60]] },
      { id: 'hex',       name: '육각형',     label: '육각형',     scale: 1.4, pts: regular(6, 100) },
      { id: 'sector',    name: '부채꼴',     label: '부채꼴',     scale: 1.5, pts: sector },
      { id: 'half',      name: '반원',       label: '반원',       scale: 1.5, pts: half },
      { id: 'circle',    name: '원',         label: '원',         scale: 1.3, pts: regular(72, 98) },
      { id: 'star5',     name: '오각별',     label: '오각별',     scale: 1.4, pts: starPts(5, 100, 0.45) },
      { id: 'star8',     name: '팔각별',     label: '팔각별',     scale: 1.4, pts: starPts(8, 100, 52) },
      { id: 'trapezoid', name: '사다리꼴',   label: '사다리꼴',   scale: 1.4, pts: [[-37, -72], [37, -72], [78, 72], [-78, 72]] },
      { id: 'bar',       name: '막대',       label: '막대',       scale: 1.5, pts: [[-22, -96], [22, -96], [22, 96], [-22, 96]] },
      // 선물상자에 리본을 묶은 모양 — 가로·세로 팔을 직각으로 교차(팔 두께 = 전체 폭의 22%)
      { id: 'cross',     name: '십자가',     label: '십자가',     scale: 1.4, pts: [[-22, -100], [22, -100], [22, -22], [100, -22], [100, 22], [22, 22], [22, 100], [-22, 100], [-22, 22], [-100, 22], [-100, -22], [-22, -22]] },
    ];
    MT.SHAPES = defs.map(function (d) {
      const pts = centerPts(d.pts);
      return { id: d.id, name: d.name, label: d.label, scale: d.scale, pts: pts, bbox: geo.bboxOfPolys([pts]) };
    });
  })();
  const shape = function (id) { return MT.SHAPES.find(function (s) { return s.id === id; }); };

  /* ================= 상태 ================= */
  const state = {
    bg: 'cream',
    pieces: [],
    selected: null,
  };
  let history = [];
  let histIdx = -1;
  let stage = null, sctx = null;
  let cssW = 350, cssH = 622;
  let ui = {};              // app.js 콜백
  let liveBase = null, liveActive = null;
  let ptrs = new Map();
  let gesture = null;
  let seq = 0;
  let lastTap = { id: null, t: 0 }; // 글자 조각 두 번 탭 → 편집

  function uiScale() { return W / Math.max(1, cssW); }
  function notify() { if (ui.onChange) ui.onChange(); }

  /* ================= 그리기 ================= */
  function pathOf(polys) {
    return function (c) {
      c.beginPath();
      for (const poly of polys) {
        if (!poly.length) continue;
        c.moveTo(poly[0][0], poly[0][1]);
        for (let i = 1; i < poly.length; i++) c.lineTo(poly[i][0], poly[i][1]);
        c.closePath();
      }
    };
  }
  function drawPolysLocal(ctx, polys, paper, opts) {
    opts = opts || {};
    const build = pathOf(polys);
    if (opts.shadow !== false) {
      const ss = opts.shadowScale == null ? 1 : opts.shadowScale;
      const boost = opts.shadowBoost == null ? 1 : opts.shadowBoost;
      ctx.save();
      ctx.shadowColor = 'rgba(45,35,25,' + (opts.shadowAlpha == null ? 0.22 : opts.shadowAlpha) + ')';
      ctx.shadowBlur = (14 * ss + 4) * boost;
      ctx.shadowOffsetY = 5 * ss * boost;
      build(ctx);
      ctx.fillStyle = P.colorHex(paper.color);
      ctx.fill();
      ctx.restore();
    }
    P.paintShape(ctx, build, paper, { grainScale: opts.grainScale || 1 });
    ctx.save();
    build(ctx);
    ctx.lineJoin = 'round';
    ctx.lineWidth = opts.edgeWidth == null ? 1.2 : opts.edgeWidth;
    ctx.strokeStyle = 'rgba(42,32,22,0.085)';
    ctx.stroke();
    ctx.restore();
  }
  function drawRing(ctx, p) {
    const top = p.bbox.y0;
    const r = 5.6;
    const cy = top - r * 2.3;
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
  // opts.pose: { x, y, rot, scale } — 동영상 만들기에서 조각이 날아오는 중간 자세를 그릴 때 쓴다
  // opts.flight: true면 날아가는 동안 그림자를 조금 더 깊게
  function drawPiece(ctx, p, opts) {
    opts = opts || {};
    const pose = opts.pose || null;
    const px = pose ? pose.x : p.x;
    const py = pose ? pose.y : p.y;
    const prot = pose ? pose.rot : p.rot;
    const pscale = pose && pose.scale != null ? pose.scale : p.scale;
    const ss = Math.max(0.45, Math.min(2.6, pscale));
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(prot);
    ctx.scale(pscale * p.flip, pscale);
    if (p.kind === 'text' && MT.TextTool) {
      // 글자 조각 — 종이 대신 벡터 글자를 또박또박 그린다 (내보내기·동영상에도 그대로)
      MT.TextTool.draw(ctx, p, { flight: !!opts.flight });
    } else if (p.kind === 'pencil' && MT.PencilTool) {
      // 색연필 스트로크 — 그림자 없이 종이 결 느낌 그대로
      MT.PencilTool.draw(ctx, p);
    } else {
      drawPolysLocal(ctx, p.polys, p.paper, {
        shadowScale: ss,
        edgeWidth: 1.15 / pscale,
        shadowBoost: opts.flight ? 1.45 : 1,
        shadowAlpha: opts.flight ? 0.27 : 0.22,
      });
      if (p.ring) drawRing(ctx, p);
    }
    ctx.restore();
  }
  /* 사용한 도형 개수 — 종이 밖 UI 칩(app.js)에만 표시하고 캔버스·내보내기에는 그리지 않는다 */
  function countLabel(p) {
    // v6까지의 선대칭 조각(kind 'ornament' / label '오너먼트')도 '선대칭'으로 함께 센다
    if (p.kind === 'ornament' || p.label === '오너먼트') return '선대칭';
    return p.label || '도형';
  }
  function getCounts() {
    const m = new Map();
    state.pieces.forEach(function (p) {
      const k = countLabel(p);
      m.set(k, (m.get(k) || 0) + 1);
    });
    return Array.from(m.entries());
  }
  function drawScene(ctx) {
    P.paintBackground(ctx, state.bg, W, H);
    for (const p of state.pieces) drawPiece(ctx, p);
  }

  /* ---------- 선택 표시 ---------- */
  function pieceById(id) { return state.pieces.find(function (p) { return p.id === id; }) || null; }
  function localToWorld(p, lx, ly) {
    const sx = p.scale * p.flip, sy = p.scale;
    const c = Math.cos(p.rot), s = Math.sin(p.rot);
    return [p.x + lx * sx * c - ly * sy * s, p.y + lx * sx * s + ly * sy * c];
  }
  function worldToLocal(p, x, y) {
    const dx = x - p.x, dy = y - p.y;
    const c = Math.cos(p.rot), s = Math.sin(p.rot);
    const rx = dx * c + dy * s;
    const ry = -dx * s + dy * c;
    return [rx / (p.scale * p.flip), ry / p.scale];
  }
  function handlePoints(p) {
    const b = p.bbox;
    return [
      localToWorld(p, b.x0, b.y0),
      localToWorld(p, b.x1, b.y0),
      localToWorld(p, b.x1, b.y1),
      localToWorld(p, b.x0, b.y1),
    ];
  }
  function drawSelection(ctx, p) {
    const s = uiScale();
    const hp = handlePoints(p);
    ctx.save();
    ctx.strokeStyle = 'rgba(53,50,47,0.55)';
    ctx.lineWidth = 1.5 * s;
    ctx.setLineDash([6 * s, 5 * s]);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(hp[0][0], hp[0][1]);
    for (let i = 1; i < 4; i++) ctx.lineTo(hp[i][0], hp[i][1]);
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
    hp.forEach(function (pt) {
      ctx.beginPath();
      ctx.arc(pt[0], pt[1], 7.5 * s, 0, Math.PI * 2);
      ctx.fillStyle = '#FAF7F0';
      ctx.fill();
      ctx.lineWidth = 1.6 * s;
      ctx.strokeStyle = 'rgba(53,50,47,0.8)';
      ctx.stroke();
    });
    ctx.restore();
  }

  /* ================= 렌더 ================= */
  function render() {
    if (!sctx) return;
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.clearRect(0, 0, W, H);
    drawScene(sctx);
    if (MT.PencilTool && MT.PencilTool.isActive()) {
      MT.PencilTool.drawActiveOverlay(sctx);
    }
    if (state.selected) {
      const p = pieceById(state.selected);
      if (p) drawSelection(sctx, p);
    }
    notify();
  }
  function startLive(p) {
    if (!liveBase) { liveBase = document.createElement('canvas'); liveBase.width = W; liveBase.height = H; }
    const c = liveBase.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, W, H);
    P.paintBackground(c, state.bg, W, H);
    for (const q of state.pieces) if (q !== p) drawPiece(c, q);
    liveActive = p.id;
  }
  function liveDraw() {
    if (!liveBase || !liveActive) { render(); return; }
    const p = pieceById(liveActive);
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.clearRect(0, 0, W, H);
    sctx.drawImage(liveBase, 0, 0);
    if (p) {
      drawPiece(sctx, p);
      drawSelection(sctx, p);
    }
  }
  function endLive() { liveActive = null; }

  /* ================= 기록(실행취소) · 저장 ================= */
  function snapshot() { return JSON.stringify({ bg: state.bg, pieces: state.pieces }); }
  function commit() {
    const s = snapshot();
    if (histIdx >= 0 && history[histIdx] === s) { saveLocal(); notify(); return; }
    history = history.slice(0, histIdx + 1);
    history.push(s);
    if (history.length > 60) history.shift();
    histIdx = history.length - 1;
    saveLocal();
    notify();
  }
  function applySnapshot(str) {
    const d = JSON.parse(str);
    state.bg = d.bg;
    state.pieces = d.pieces || [];
    state.pieces.forEach(function (p) { if (!p.bbox) p.bbox = geo.bboxOfPolys(p.polys); });
    if (state.selected && !pieceById(state.selected)) state.selected = null;
    endLive();
    render();
  }
  function undo() {
    if (histIdx <= 0) return;
    histIdx--;
    applySnapshot(history[histIdx]);
    saveLocal();
  }
  function redo() {
    if (histIdx >= history.length - 1) return;
    histIdx++;
    applySnapshot(history[histIdx]);
    saveLocal();
  }
  function saveLocal() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({
        v: 1, bg: state.bg, pieces: state.pieces,
      }));
    } catch (e) { /* 저장소가 막혀 있어도 동작 */ }
  }
  function loadLocal() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      if (!d || d.v !== 1 || !Array.isArray(d.pieces)) return false;
      state.bg = P.BG_MAP[d.bg] ? d.bg : 'cream';
      state.pieces = d.pieces.filter(function (p) { return p && Array.isArray(p.polys) && p.polys.length; });
      state.pieces.forEach(function (p) {
        p.bbox = geo.bboxOfPolys(p.polys);
        if (p.kind === 'text') {
          p.text = typeof p.text === 'string' ? p.text : '';
          p.font = p.font || 'gothic';
          p.color = p.color || 'charcoal';
          p.align = p.align || 'center';
          p.label = p.label || '글자';
          p.ring = false;
        } else if (p.kind === 'pencil') {
          p.points = Array.isArray(p.points)
            ? p.points.filter(function (q) { return Array.isArray(q) && isFinite(q[0]) && isFinite(q[1]); })
            : [];
          p.color = p.color || 'charcoal';
          p.width = p.width || 16;
          p.seed = p.seed || 7;
          p.label = '색연필';
          p.ring = false;
        } else {
          p.paper = P.normalizePaper(p.paper);
        }
        if (p.flip !== -1) p.flip = 1;
        // 예전 이름('오너먼트')으로 저장된 조각도 이제 '선대칭'으로 보여 준다
        if (p.kind === 'ornament' || p.label === '오너먼트') p.label = '선대칭';
      });
      // 예전 버전이 저장해 둔 showGuide/showCount/snap 값은 더 이상 쓰지 않는다(있어도 무시).
      return true;
    } catch (e) { return false; }
  }

  /* ================= 조각 API ================= */
  function newId() { seq++; return 'p' + Date.now().toString(36) + seq.toString(36); }
  function addPiece(p) {
    const piece = {
      id: p.id || newId(),
      kind: p.kind,
      shape: p.shape || null,
      label: p.label || '도형',
      polys: geo.clonePolys(p.polys),
      x: p.x, y: p.y,
      scale: p.scale || 1.4,
      rot: p.rot || 0,
      flip: p.flip === -1 ? -1 : 1,
      paper: P.normalizePaper(p.paper),
      ring: !!p.ring,
      meta: p.meta || null,
    };
    if (p.kind === 'text') {
      piece.text = String(p.text || '');
      piece.font = p.font || 'gothic';
      piece.color = p.color || 'charcoal';
      piece.align = p.align || 'center';
      piece.label = p.label || '글자';
      piece.ring = false;
    } else if (p.kind === 'pencil') {
      // 색연필 획 — 점·색·굵기·결 씨앗을 그대로 보존한다(내보내기·저장 복원에 필요)
      piece.points = Array.isArray(p.points) ? p.points : [];
      piece.color = p.color || 'charcoal';
      piece.width = p.width || 16;
      piece.seed = p.seed || 7;
      piece.label = p.label || '색연필';
      piece.ring = false;
    }
    piece.bbox = geo.bboxOfPolys(piece.polys);
    state.pieces.push(piece);
    state.selected = piece.id;
    commit();
    render();
    return piece;
  }
  let addSeq = 0;
  function centerJitter() {
    addSeq++;
    const jx = ((addSeq * 37) % 5 - 2) * 30;
    const jy = ((addSeq * 53) % 5 - 2) * 30;
    return [W / 2 + jx, H * 0.5 + jy];
  }
  function addShape(shapeId, paper) {
    const sh = shape(shapeId);
    if (!sh) return null;
    const pos = centerJitter();
    return addPiece({
      kind: 'shape', shape: sh.id, label: sh.label, polys: [sh.pts],
      x: pos[0], y: pos[1], scale: sh.scale, rot: 0, paper: paper,
    });
  }
  function deleteSelected() {
    if (!state.selected) return;
    state.pieces = state.pieces.filter(function (p) { return p.id !== state.selected; });
    state.selected = null;
    commit();
    render();
  }
  function duplicateSelected() {
    const p = pieceById(state.selected);
    if (!p) return;
    const q = JSON.parse(JSON.stringify(p));
    q.id = newId();
    q.x = Math.min(W - 40, p.x + 46);
    q.y = Math.min(H - 40, p.y + 46);
    const idx = state.pieces.indexOf(p);
    state.pieces.splice(idx + 1, 0, q);
    state.selected = q.id;
    commit();
    render();
  }
  function flipSelected() {
    const p = pieceById(state.selected);
    if (!p) return;
    p.flip = p.flip === 1 ? -1 : 1;
    commit();
    render();
  }
  function bringForward() {
    const p = pieceById(state.selected);
    if (!p) return;
    const i = state.pieces.indexOf(p);
    if (i < state.pieces.length - 1) {
      state.pieces.splice(i, 1);
      state.pieces.push(p);
      commit();
      render();
    }
  }
  function sendBackward() {
    const p = pieceById(state.selected);
    if (!p) return;
    const i = state.pieces.indexOf(p);
    if (i > 0) {
      state.pieces.splice(i, 1);
      state.pieces.unshift(p);
      commit();
      render();
    }
  }
  function clearAll() {
    if (!state.pieces.length) return;
    state.pieces = [];
    state.selected = null;
    commit();
    render();
  }
  function select(id) {
    state.selected = id || null;
    render();
  }
  function mutateSelected(fn) {
    const p = pieceById(state.selected);
    if (!p) return;
    fn(p);
    render();
  }

  /* ================= 포인터 조작 ================= */
  function evDesign(e) {
    const r = stage.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
  }
  function hitPiece(x, y) {
    for (let i = state.pieces.length - 1; i >= 0; i--) {
      const p = state.pieces[i];
      const l = worldToLocal(p, x, y);
      if (geo.pointInPolys(l[0], l[1], p.polys)) return p;
    }
    return null;
  }
  function hitHandle(x, y) {
    const p = pieceById(state.selected);
    if (!p) return -1;
    const s = uiScale();
    const hp = handlePoints(p);
    const rad = Math.max(18 * s, 40);
    let best = Infinity, idx = -1;
    for (let i = 0; i < hp.length; i++) {
      const d = Math.hypot(x - hp[i][0], y - hp[i][1]);
      if (d < best) { best = d; idx = i; }
    }
    if (best > rad) return -1;
    // 조각 몸통 안을 누르면(아주 모서리 근처만 예외) 옮기기가 우선
    const l = worldToLocal(p, x, y);
    if (geo.pointInPolys(l[0], l[1], p.polys) && best > 8 * s) return -1;
    return idx;
  }
  function onDown(e) {
    if (e.button != null && e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    try { stage.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
    const pt = evDesign(e);
    ptrs.set(e.pointerId, pt);
    if (ptrs.size === 1 && MT.PencilTool && MT.PencilTool.isActive()) {
      MT.PencilTool.startStroke(pt);
      gesture = { type: 'pencil', moved: false };
      render();
      return;
    }
    if (ptrs.size === 1) {
      const sel = pieceById(state.selected);
      const hi = hitHandle(pt[0], pt[1]);
      if (sel && hi >= 0) {
        gesture = {
          type: 'handle', pid: sel.id, corner: hi, moved: false,
          start: pt, base: { x: sel.x, y: sel.y, scale: sel.scale, rot: sel.rot },
        };
        gesture.startDist = Math.hypot(pt[0] - sel.x, pt[1] - sel.y) || 1;
        gesture.startAng = Math.atan2(pt[1] - sel.y, pt[0] - sel.x);
        startLive(sel);
        return;
      }
      const hit = hitPiece(pt[0], pt[1]);
      if (hit) {
        if (state.selected !== hit.id) { state.selected = hit.id; render(); }
        gesture = {
          type: 'drag', pid: hit.id, moved: false, start: pt,
          base: { x: hit.x, y: hit.y },
        };
        startLive(hit);
      } else {
        gesture = { type: 'empty', start: pt, moved: false };
      }
      return;
    }
    if (ptrs.size === 2) {
      let p = null;
      if (gesture && (gesture.type === 'drag' || gesture.type === 'handle')) p = pieceById(gesture.pid);
      else if (state.selected) p = pieceById(state.selected);
      if (p) {
        if (state.selected !== p.id) state.selected = p.id;
        const arr = Array.from(ptrs.values());
        gesture = {
          type: 'pinch', pid: p.id, moved: false,
          base: { x: p.x, y: p.y, scale: p.scale, rot: p.rot },
          mid0: [(arr[0][0] + arr[1][0]) / 2, (arr[0][1] + arr[1][1]) / 2],
          dist0: Math.hypot(arr[0][0] - arr[1][0], arr[0][1] - arr[1][1]) || 1,
          ang0: Math.atan2(arr[1][1] - arr[0][1], arr[1][0] - arr[0][0]),
        };
        startLive(p);
        liveDraw();
      }
    }
  }
  function onMove(e) {
    if (!ptrs.has(e.pointerId) || !gesture) return;
    e.preventDefault();
    const pt = evDesign(e);
    ptrs.set(e.pointerId, pt);
    if (gesture.type === 'pencil' && MT.PencilTool) {
      if (MT.PencilTool.moveStroke(pt)) render();
      return;
    }
    if (gesture.type === 'drag') {
      const p = pieceById(gesture.pid);
      if (!p) return;
      const dx = pt[0] - gesture.start[0], dy = pt[1] - gesture.start[1];
      if (!gesture.moved && Math.hypot(dx, dy) * (cssW / W) < 3) return;
      gesture.moved = true;
      p.x = gesture.base.x + dx;
      p.y = gesture.base.y + dy;
      liveDraw();
    } else if (gesture.type === 'handle') {
      const p = pieceById(gesture.pid);
      if (!p) return;
      gesture.moved = true;
      const dx = pt[0] - p.x, dy = pt[1] - p.y;
      const d = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      p.scale = Math.max(0.16, Math.min(9.5, gesture.base.scale * (d / gesture.startDist)));
      p.rot = gesture.base.rot + (ang - gesture.startAng);
      liveDraw();
    } else if (gesture.type === 'pinch' && ptrs.size >= 2) {
      const p = pieceById(gesture.pid);
      if (!p) return;
      const arr = Array.from(ptrs.values());
      const mid = [(arr[0][0] + arr[1][0]) / 2, (arr[0][1] + arr[1][1]) / 2];
      const d = Math.hypot(arr[0][0] - arr[1][0], arr[0][1] - arr[1][1]) || 1;
      const ang = Math.atan2(arr[1][1] - arr[0][1], arr[1][0] - arr[0][0]);
      gesture.moved = true;
      p.scale = Math.max(0.16, Math.min(9.5, gesture.base.scale * (d / gesture.dist0)));
      p.rot = gesture.base.rot + (ang - gesture.ang0);
      p.x = gesture.base.x + (mid[0] - gesture.mid0[0]);
      p.y = gesture.base.y + (mid[1] - gesture.mid0[1]);
      liveDraw();
    } else if (gesture.type === 'empty') {
      if (Math.hypot(pt[0] - gesture.start[0], pt[1] - gesture.start[1]) * (cssW / W) > 4) gesture.moved = true;
    }
  }
  function onUp(e) {
    if (!ptrs.has(e.pointerId)) return;
    e.preventDefault();
    ptrs.delete(e.pointerId);
    try { stage.releasePointerCapture(e.pointerId); } catch (err) { /* noop */ }
    const g = gesture;
    if (!g) return;
    if (g.type === 'pencil' && MT.PencilTool) {
      gesture = null;
      const stroke = MT.PencilTool.endStroke();
      if (stroke) {
        // 그린 직후엔 선택 핸들을 숨겨 다음 선을 바로 이어 그릴 수 있게 함
        state.selected = null;
        render();
      }
      return;
    }
    if (g.type === 'empty') {
      if (!g.moved && !ptrs.size) {
        gesture = null;
        if (state.selected) { state.selected = null; render(); }
      }
      if (!ptrs.size) gesture = null;
      return;
    }
    if (ptrs.size === 1 && g.type === 'pinch') {
      // 두 손가락 중 하나가 먼저 떨어짐 → 남은 포인터로 드래그 이어가기
      const p = pieceById(g.pid);
      if (p) {
        const rest = Array.from(ptrs.values())[0];
        gesture = { type: 'drag', pid: p.id, moved: true, start: rest, base: { x: p.x, y: p.y } };
        liveDraw();
      }
      return;
    }
    if (ptrs.size > 0) return;
    gesture = null;
    endLive();
    if (g.moved) commit();
    else if (g.type === 'drag' && g.pid) {
      const p = pieceById(g.pid);
      const now = performance.now();
      if (p && p.kind === 'text' && lastTap.id === p.id && now - lastTap.t < 380) {
        lastTap = { id: null, t: 0 };
        if (ui.onEditText) ui.onEditText(p);
      } else {
        lastTap = { id: p ? p.id : null, t: now };
      }
    }
    render();
  }
  function onCancel(e) {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (ptrs.size === 0) {
      gesture = null;
      endLive();
      render();
    }
  }

  /* ================= 초기화 ================= */
  function init(opts) {
    ui = opts || {};
    stage = document.getElementById('stage');
    sctx = stage.getContext('2d');
    stage.width = W; stage.height = H;
    stage.style.touchAction = 'none';
    stage.addEventListener('pointerdown', onDown);
    stage.addEventListener('pointermove', onMove);
    stage.addEventListener('pointerup', onUp);
    stage.addEventListener('pointercancel', onCancel);
    stage.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    // `contextmenu` 차단은 캔버스 위에서만 — iOS 길게 누르기 저장은 내보내기 img 이므로 무관
    if (!loadLocal()) {
      history = [snapshot()]; histIdx = 0;
    } else {
      history = [snapshot()]; histIdx = 0;
    }
    render();
  }
  function setCssSize(w, h) { cssW = w; cssH = h; }
  function setBg(id) {
    if (!P.BG_MAP[id] || state.bg === id) return;
    state.bg = id;
    commit();
    render();
  }
  function renderExport() {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const x = c.getContext('2d');
    // 내보내기(1080×1920 PNG)에는 작품만 — 안내선·개수 표시 없음
    drawScene(x);
    return c;
  }

  MT.geo = geo;
  MT.Stage = {
    W: W, H: H, state: state,
    init: init, render: render, setCssSize: setCssSize,
    addPiece: addPiece, addShape: addShape, select: select,
    deleteSelected: deleteSelected, duplicateSelected: duplicateSelected,
    flipSelected: flipSelected, bringForward: bringForward, sendBackward: sendBackward,
    clearAll: clearAll, mutateSelected: mutateSelected, pieceById: pieceById,
    undo: undo, redo: redo, commit: commit, snapshot: snapshot,
    canUndo: function () { return histIdx > 0; },
    canRedo: function () { return histIdx < history.length - 1; },
    setBg: setBg,
    renderExport: renderExport,
    drawPiece: drawPiece,
    getCounts: getCounts,
    centerJitter: centerJitter,
    fontSize: FONT,
  };
})();

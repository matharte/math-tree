/* Snip Snip — 색종이 싹둑 오리기 스튜디오 (공통 엔진)
   같은 그리기·가위·접기 엔진으로 두 스튜디오를 만든다.
   · 싹둑 (MT.Snip)      : 펼친 색종이를 자유롭게 오리기 (접기 없음, fold 0 고정)
   · 접어서 싹둑 (MT.FoldSnip) : 1번 접기(좌우 대칭) · 2번 접기(네 방향 대칭) + 결과에서 고리 달기 */
(function () {
  'use strict';
  const MT = window.MT;
  const P = MT.Patterns;
  const geo = MT.geo;
  const FONT = '"Noto Sans CJK KR","Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",system-ui,sans-serif';
  const MARGIN = 0.085;
  // 화면 기준(css px) 허용 거리 — 기기 크기와 상관없이 같은 느낌이 나도록 L로 나눠 쓴다
  const CLOSE_PX = 16;         // 끝점이 시작점 이만큼 가까우면 곧바로 스스로 닫은 모양(동그라미)으로 본다
  const SELF_CLOSE_PX = 48;    // v9: 손가락으로 그린 닫힌 모양 — 끝점이 시작점에서 이만큼 안이면 유연하게 닫아 준다
  const SELF_CLOSE_REL = 0.2;  // v9: 펼친 종이에서 끊긴 자리가 둘레의 이 비율 안이면 루프(닫힌 모양)로 본다
  const POP_PX = 12;           // 시작점에 겹친 끝점을 떼어 낼 거리(기존 기준)
  const GENTLE_PX = 14;        // v9(7→14): 끝점이 종이 경계(접는 선·가장자리)에 이만큼 가까우면 경계 위로 살짝 붙인다
  const JOINT_PX = 72;         // v9(66→72): 안에서 끝난 끝점을 경계까지 잇는 직선의 최대 길이
  const TOUCH_PX = 18;         // v9(6→18): 오린 선이 종이 경계에 닿았다고 보는 거리(손가락 그리기 여유)
  const EDGE_GRAB = 135;       // v9: 종이 바깥(캔버스 여백)에서 시작하는 손가락도 받아 종이 가장자리로 당긴다
  const HALO_CSS = 2.4;        // v9: 먹선 뒤에 까는 고대비 보조 테두리의 두께(css px)

  function createStudio(cfg) {
    let modal = null, wrap = null, canvas = null, ctx = null, scissor = null;
    let tipEl = null, btnRedraw = null, btnCut = null, btnRing = null, btnAdd = null;
    let foldBtns = [];
    let paperBar = null;
    let paper = P.normalizePaper(cfg.paper);

    let C = 720, k = 3, cssSize = 360, L = 1.5;   // L = css px per local unit
    let phase = 'draw';                            // draw | ready | cutting | drop | unfolding | result
    let fold = cfg.defaultFold;
    let pts = [], drawing = false, activePointer = null;
    let ghostPts = [];       // v9: 그리다 잘리지 못한 획을 옅은 점선으로 남겨 보여 주는 미리보기
    let poly = null;         // 완성된 조각 윤곽 (접힌 영역 좌표, 접는 선·가장자리로 닫힌 부분 포함)
    let cutPath = null;      // 사용자가 실제로 그린 오린 선 (열린 선: 시작→끝). 스스로 닫은 동그라미면 null
    let cutClosed = false;   // 시작점 근처로 돌아와 스스로 닫은 모양인지
    let polys = null;        // 펼친 결과 조각들 (시트 좌표, ±100)
    let ring = cfg.ringDefault !== false;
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

    /* ---------- 종이 밝기에 맞춘 고대비 먹선 (v9) ---------- */
    // 밝은 종이 위에는 먹선(#24211E) + 밝은 보조 테두리, 어두운 종이 위에는 크림선(#FAF5EA) + 어두운 보조 테두리
    const INK_DARK = '#24211E';
    const INK_LIGHT = '#FAF5EA';
    function hexLum(hex) {
      const n = parseInt(hex.slice(1), 16);
      const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
      const lin = ch.map(function (v) {
        const s = v / 255;
        return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
    }
    function contrastRatio(a, b) {
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    }
    function inkTheme() {
      // 종이 바탕색의 밝기(WCAG 상대 휘도)로 먹선과 보조 테두리를 고른다 — 무늬가 있어도 보조 테두리가 받쳐 준다
      const lum = hexLum(P.colorHex(paper.color));
      if (contrastRatio(lum, hexLum(INK_LIGHT)) > contrastRatio(lum, hexLum(INK_DARK))) {
        return {
          onDark: true, ink: INK_LIGHT,
          halo: 'rgba(14,12,10,0.52)', accent: '#FFA98F',
          groove: 'rgba(16,14,12,0.94)', grooveLine: 'rgba(250,245,234,0.58)',
          dim: 'rgba(4,6,10,0.22)',
        };
      }
      return {
        onDark: false, ink: INK_DARK,
        halo: 'rgba(255,252,246,0.70)', accent: '#C84339',
        groove: 'rgba(255,252,246,0.96)', grooveLine: 'rgba(36,33,30,0.40)',
        dim: 'rgba(40,32,22,0.13)',
      };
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

    /* ---------- 오린 선 길이 · 가위가 지나갈 길 ---------- */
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
    // 스스로 닫은 동그라미면 둘레 전체, 열린 오린 선이면 사용자가 그린 선만 따라간다
    function cutIsLoop() { return cutClosed || !cutPath || cutPath.length < 2; }
    function cutTravelLength() { return cutIsLoop() ? geo.polyLength(poly) : openLength(cutPath); }
    function cutPointAt(d) { return cutIsLoop() ? geo.pointAtLength(poly, d) : openPointAt(cutPath, d); }
    function cutTravelPoints(t) {
      const loop = cutIsLoop();
      const arr = loop ? poly : cutPath;
      const dNow = cutTravelLength() * t;
      const n = arr.length;
      const out = [arr[0]];
      let acc = 0;
      for (let i = 0; i < (loop ? n : n - 1); i++) {
        const a = arr[i], b = arr[(i + 1) % n];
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

    /* ---------- 종이 경계(접는 선 · 가장자리)를 따라 조용히 닫기 ---------- */
    function boundaryInfo(f) {
      let edges;
      if (f === 1) edges = [
        { a: [0, -100], b: [100, -100], fold: false },   // 아래 가장자리
        { a: [100, -100], b: [100, 100], fold: false },  // 오른쪽 가장자리
        { a: [100, 100], b: [0, 100], fold: false },     // 위 가장자리
        { a: [0, 100], b: [0, -100], fold: true },       // 왼쪽 접는 선
      ];
      else if (f === 2) edges = [
        { a: [0, -100], b: [100, -100], fold: false },   // 아래 가장자리
        { a: [100, -100], b: [100, 0], fold: false },    // 오른쪽 가장자리
        { a: [100, 0], b: [0, 0], fold: true },          // 위 접는 선
        { a: [0, 0], b: [0, -100], fold: true },         // 왼쪽 접는 선
      ];
      else edges = [
        { a: [-100, -100], b: [100, -100], fold: false },
        { a: [100, -100], b: [100, 100], fold: false },
        { a: [100, 100], b: [-100, 100], fold: false },
        { a: [-100, 100], b: [-100, -100], fold: false },
      ];
      let acc = 0;
      edges.forEach(function (e) {
        e.len = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]);
        e.u0 = acc;
        acc += e.len;
      });
      return { edges: edges, perim: acc };
    }
    function projectToEdge(p, e) {
      const dx = e.b[0] - e.a[0], dy = e.b[1] - e.a[1];
      let t = ((p[0] - e.a[0]) * dx + (p[1] - e.a[1]) * dy) / (e.len * e.len);
      t = Math.max(0, Math.min(1, t));
      const q = [e.a[0] + dx * t, e.a[1] + dy * t];
      return { t: t, q: q, dist: Math.hypot(p[0] - q[0], p[1] - q[1]), u: e.u0 + e.len * t };
    }
    function edgeAt(info, u) {
      const per = info.perim;
      u = ((u % per) + per) % per;
      for (let i = 0; i < info.edges.length; i++) {
        const e = info.edges[i];
        if (u < e.u0 + e.len - 1e-9 || i === info.edges.length - 1) return i;
      }
      return info.edges.length - 1;
    }
    // 경계 위 u에서 dir 방향으로 arcLen만큼 갈 때 거쳐 가는 모서리 점들과, 그 구간 중 접는 선 길이
    function walkBoundary(info, u, dir, arcLen) {
      const per = info.perim;
      const evs = [{ d: 0, p: null }];
      for (let i = 0; i < info.edges.length; i++) {
        const cu = info.edges[i].u0;
        const d = (((dir > 0 ? cu - u : u - cu) % per) + per) % per;
        if (d > 1e-6 && d < arcLen - 1e-6) evs.push({ d: d, p: info.edges[i].a });
      }
      evs.push({ d: arcLen, p: null });
      evs.sort(function (x, y) { return x.d - y.d; });
      let foldLen = 0;
      const corners = [];
      for (let j = 0; j < evs.length - 1; j++) {
        const d0 = evs[j].d, d1 = evs[j + 1].d;
        if (d1 - d0 < 1e-9) continue;
        const ei = edgeAt(info, u + dir * (d0 + d1) / 2);
        if (info.edges[ei].fold) foldLen += d1 - d0;
        if (evs[j + 1].p) corners.push(evs[j + 1].p);
      }
      return { corners: corners, foldLen: foldLen };
    }
    function betterClosure(a, b) {
      const d = a.cost - b.cost;
      if (d < -1.2) return true;
      if (d > 1.2) return false;
      // 길이가 같으면 끝점을 경계에 덜 끌고 가는 쪽(끝점이 이미 경계에 가까운 쪽)
      const da = a.pe.dist + a.ps.dist, db = b.pe.dist + b.ps.dist;
      if (da < db - 1.2) return true;
      if (db < da - 1.2) return false;
      // 그래도 같으면 접는 선을 더 많이 타는 쪽(펼쳤을 때 이어진 조각)
      if (a.foldLen > b.foldLen + 1.2) return true;
      if (b.foldLen > a.foldLen + 1.2) return false;
      return a.cost < b.cost;
    }
    // 열린 오린 선을 종이 경계(접는 선·가장자리)를 따라 닫아, 잘라 남을 조각(poly)을 만든다.
    // 시작점과 끝점을 종이 한가운데를 가로지르는 직선으로 잇지 않는다.
    function buildOpenPiece(rawPts, f) {
      const info = boundaryInfo(f);
      const stroke = rawPts.map(function (p) { return [p[0], p[1]]; });
      const s = stroke[0], e = stroke[stroke.length - 1];
      // 오린 선이 종이 경계(접는 선 포함)에 닿아 있어야 조각이 떨어진다
      let touch = Infinity;
      for (let i = 0; i < stroke.length; i++) {
        for (let j = 0; j < info.edges.length; j++) {
          const d = projectToEdge(stroke[i], info.edges[j]).dist;
          if (d < touch) touch = d;
        }
      }
      if (touch > TOUCH_PX / L) return { error: 'touch' };
      // 끝점이 JOINT_PX 안쪽 거리에 있는 경계 후보만 — 멀리 있는 경계로 가로질러 잇지 않는다
      const maxJoint = JOINT_PX / L;
      const projS = info.edges.map(function (ed) { return projectToEdge(s, ed); }).filter(function (p) { return p.dist <= maxJoint; });
      const projE = info.edges.map(function (ed) { return projectToEdge(e, ed); }).filter(function (p) { return p.dist <= maxJoint; });
      if (!projS.length || !projE.length) return { error: 'far' };
      let best = null;
      for (let i = 0; i < projS.length; i++) {
        for (let j = 0; j < projE.length; j++) {
          const ps = projS[i], pe = projE[j];
          for (let di = 0; di < 2; di++) {
            const dir = di === 0 ? -1 : 1;   // 끝점에서 시작점 쪽으로 경계를 도는 방향
            const arcLen = (((dir > 0 ? ps.u - pe.u : pe.u - ps.u) % info.perim) + info.perim) % info.perim;
            const w = walkBoundary(info, pe.u, dir, arcLen);
            const cand = { ps: ps, pe: pe, arcLen: arcLen, cost: pe.dist + arcLen + ps.dist, foldLen: w.foldLen, corners: w.corners };
            if (!best || betterClosure(cand, best)) best = cand;
          }
        }
      }
      if (!best) return { error: 'far' };
      const gentle = GENTLE_PX / L;
      if (best.ps.dist <= gentle) stroke[0] = best.ps.q.slice();
      if (best.pe.dist <= gentle) stroke[stroke.length - 1] = best.pe.q.slice();
      const smooth = smoothOpenStroke(stroke, f);
      const polyArr = smooth.map(function (p) { return [p[0], p[1]]; });
      const push = function (p) {
        const last = polyArr[polyArr.length - 1];
        if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.05) polyArr.push([p[0], p[1]]);
      };
      if (best.pe.dist > gentle) push(best.pe.q);
      best.corners.forEach(push);
      if (best.ps.dist > gentle) push(best.ps.q);
      if (polyArr.length < 4) return { error: 'small' };
      return { poly: polyArr, cutPath: smooth };
    }
    // 손가락 떨림만 살짝 덜어 내는 아주 가벼운 평활 (끝점·종이 경계 위의 점은 그대로 둔다)
    function smoothOpenStroke(arr, f) {
      if (arr.length < 3) return arr.map(function (p) { return [p[0], p[1]]; });
      const r = foldRect(f);
      const onEdge = function (p) {
        return p[0] <= r.x0 + 0.02 || p[0] >= r.x1 - 0.02 || p[1] <= r.y0 + 0.02 || p[1] >= r.y1 - 0.02;
      };
      const out = [arr[0].slice()];
      for (let i = 1; i < arr.length - 1; i++) {
        const a = arr[i - 1], b = arr[i], c = arr[i + 1];
        if (onEdge(b)) { out.push([b[0], b[1]]); continue; }
        out.push([a[0] * 0.25 + b[0] * 0.5 + c[0] * 0.25, a[1] * 0.25 + b[1] * 0.5 + c[1] * 0.25]);
      }
      out.push(arr[arr.length - 1].slice());
      return out;
    }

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
    // 접는 선 위에 놓인 변(접힌 자리)인지 — 접힌 자리는 오린 끝이 아니라서 테두리를 긋지 않는다
    function onFoldLine(a, b) {
      if (fold === 0) return false;
      if (Math.abs(a[0]) < 0.05 && Math.abs(b[0]) < 0.05) return true;
      if (fold === 2 && Math.abs(a[1]) < 0.05 && Math.abs(b[1]) < 0.05) return true;
      return false;
    }
    function traceEdgesNoFold(c, polyArr) {
      let pen = false;
      const n = polyArr.length;
      for (let i = 0; i < n; i++) {
        const a = polyArr[i], b = polyArr[(i + 1) % n];
        if (onFoldLine(a, b)) { pen = false; continue; }
        if (!pen) { c.moveTo(a[0], a[1]); pen = true; }
        c.lineTo(b[0], b[1]);
      }
    }
    function drawPaperFill(polyList, opts) {
      opts = opts || {};
      const build = function (c) {
        c.beginPath();
        for (const pl of polyList) tracePath(c, pl);
      };
      const buildEdges = function (c) {
        c.beginPath();
        for (const pl of polyList) traceEdgesNoFold(c, pl);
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
      buildEdges(ctx);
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
      const th = inkTheme();
      setT();
      ctx.save();
      ctx.strokeStyle = rgba(th.ink, th.onDark ? 0.62 : 0.55);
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
      ctx.fillStyle = rgba(th.ink, th.onDark ? 0.74 : 0.58);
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
    // v9: 종이 밝기에 맞는 먹선 + 그 뒤의 보조 테두리를 함께 그린다
    function inkOpen(arr, lwCss, alpha) {
      if (!arr || arr.length < 2) return;
      const th = inkTheme();
      const a = alpha == null ? 1 : alpha;
      strokeOpen(arr, lwCss + HALO_CSS, th.halo, a);
      strokeOpen(arr, lwCss, th.ink, a);
    }
    function inkClosed(polyArr, lwCss, alpha) {
      if (!polyArr || polyArr.length < 3) return;
      const th = inkTheme();
      const a = alpha == null ? 1 : alpha;
      strokeClosed(polyArr, lwCss + HALO_CSS, th.halo, a);
      strokeClosed(polyArr, lwCss, th.ink, a);
    }
    function drawLiveStroke() {
      if (!pts.length) return;
      setT();
      const th = inkTheme();
      mirrorCopies(pts).forEach(function (m) { inkOpen(m, 2.0, 0.26); });
      inkOpen(pts, 2.4, 0.95);
      // 끝점이 시작점 가까이 오면(또는 닫힌 모양으로 잡히면) 닫힘 표시
      if (pts.length > 5 && selfCloseReady(pts)) {
        ctx.save();
        ctx.strokeStyle = th.halo;
        ctx.lineWidth = 4.4 / L;
        ctx.beginPath();
        ctx.arc(pts[0][0], pts[0][1], 5.2 / L, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = th.accent;
        ctx.lineWidth = 2 / L;
        ctx.beginPath();
        ctx.arc(pts[0][0], pts[0][1], 5.2 / L, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
    // v9: 잘리지 못한 획을 곧바로 지우지 않고 옅은 점선 자국 + 끝점 표시로 남기고, 시작·끝점을 짚어 준다
    function drawGhostStroke() {
      if (!ghostPts || ghostPts.length < 2) return;
      const th = inkTheme();
      setT();
      ctx.save();
      ctx.globalAlpha = 0.42;
      ctx.strokeStyle = th.ink;
      ctx.lineWidth = 2.0 / L;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.setLineDash([5 / L, 5 / L]);
      ctx.beginPath();
      traceOpen(ctx, ghostPts);
      ctx.stroke();
      ctx.setLineDash([]);
      const s = ghostPts[0], e = ghostPts[ghostPts.length - 1];
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = th.ink;
      ctx.beginPath();
      ctx.arc(s[0], s[1], 2.6 / L, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = th.accent;
      ctx.lineWidth = 1.8 / L;
      ctx.beginPath();
      ctx.arc(e[0], e[1], 4.4 / L, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    function drawReady() {
      // 접힌 상태: 사용자가 실제로 그린 오린 선 + 거울 미리보기만 보여 준다
      // (접는 선·가장자리로 닫히는 부분은 종이의 윤곽이라 가짜 선을 긋지 않는다)
      setT();
      if (cutIsLoop()) {
        mirrorCopies(poly).forEach(function (m) { inkClosed(m, 2.0, 0.26); });
        inkClosed(poly, 2.4, 0.95);
      } else {
        mirrorCopies(cutPath).forEach(function (m) { inkOpen(m, 2.0, 0.26); });
        inkOpen(cutPath, 2.4, 0.95);
      }
    }
    function drawCutting(t) {
      const fr = foldRect(fold);
      const th = inkTheme();
      drawSheetStack();
      // 잘려 나갈 부분(종이 − 오린 모양) 살짝 어둡게
      setT();
      ctx.save();
      ctx.beginPath();
      roundRectPath(ctx, fr.x0, fr.y0, fr.x1 - fr.x0, fr.y1 - fr.y0, 2.2);
      tracePath(ctx, poly);
      ctx.fillStyle = th.dim;
      ctx.fill('evenodd');
      ctx.restore();
      // 오린 선: 아직 안 간 곳은 먹선, 지나간 곳은 오려진 홈 (사용자가 그린 선만)
      ctx.save();
      setT();
      if (cutIsLoop()) inkClosed(poly, 2.4, 0.9);
      else inkOpen(cutPath, 2.4, 0.9);
      // 지나간 구간 — 밝은 종이는 밝은 홈, 어두운 종이는 어두운 홈에 가는 밝은 선
      const trav = cutTravelPoints(t);
      strokeOpen(trav, 2.9, th.groove, 1);
      strokeOpen(trav, 0.9, th.grooveLine, 0.9);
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
      // 오린 자리 가장자리 (오린 선만 밝게)
      setT();
      if (cutIsLoop()) strokeClosed(poly, 2.2, 'rgba(250,246,238,0.85)', 0.9);
      else strokeOpen(cutPath, 2.2, 'rgba(250,246,238,0.85)', 0.9);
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
      drawPaperFill(polys, { shadow: true });
      if (cfg.allowRing && ring) {
        setT();
        drawRingLocal(polys);
      }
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
        else { drawGhostStroke(); drawLiveStroke(); }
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
        const pt = cutPointAt(cutTravelLength() * t);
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
      const total = cutTravelLength();
      const dur = Math.max(1150, Math.min(2200, total * 3.4));
      anim = { kind: 'cut', t0: performance.now(), dur: dur };
      const p0 = cutPointAt(0);
      showScissor();
      setScissor(p0.x, p0.y, p0.ang);
      updateUI();
      draw();
      rafId = requestAnimationFrame(animLoop);
    }

    /* ---------- 포인터 ---------- */
    function onDown(e) {
      if (phase !== 'draw') return;
      e.preventDefault();
      const raw = evLocal(e);
      // v9: 종이 바깥(캔버스 여백)에 살짝 걸쳐 시작해도 받아 종이 가장자리로 당겨 붙인다
      if (Math.abs(raw[0]) > EDGE_GRAB || Math.abs(raw[1]) > EDGE_GRAB) return;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
      activePointer = e.pointerId;
      drawing = true;
      tipMsg = null;
      ghostPts = [];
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
      tipMsg = null;
      const stroke = pts.slice();
      if (stroke.length >= 4) {
        const gap = geo.dist(stroke[stroke.length - 1], stroke[0]);
        // 1) 거의 정확히 시작점으로 돌아온 모양 — 그린 선 그대로 닫힌 모양으로 오린다
        if (gap < CLOSE_PX / L) {
          if (commitClosedLoop(stroke)) return;
          failStroke('small');
          return;
        }
        // 2) 열린 오린 선 — 시작과 끝을 대각선으로 잇지 않고, 종이 경계(접는 선·가장자리)를 따라 닫는다 (v5 그대로)
        const piece = buildOpenPiece(stroke, fold);
        if (piece.poly && Math.abs(geo.area(piece.poly)) >= 60) {
          poly = piece.poly;
          cutPath = piece.cutPath;
          cutClosed = false;
          pts = [];
          ghostPts = [];
          phase = 'ready';
          updateUI();
          draw();
          return;
        }
        // 3) v9: 손가락으로 그린 닫힌 모양 — 끝이 시작점 근처(또는 루프 모양)면 유연하게 이어 닫아 준다
        if (canSelfClose(stroke, gap, piece.error) && commitClosedLoop(stroke)) return;
        failStroke(piece.error);
        return;
      }
      failStroke('small');
    }
    function commitClosedLoop(stroke) {
      const arr = stroke.slice();
      if (geo.dist(arr[arr.length - 1], arr[0]) <= POP_PX / L) arr.pop();
      if (arr.length < 3) return false;
      const sm = geo.chaikinClosed(arr, 2);
      if (Math.abs(geo.area(sm)) < 60) return false;
      poly = sm;
      cutPath = null;
      cutClosed = true;
      pts = [];
      ghostPts = [];
      tipMsg = null;
      phase = 'ready';
      updateUI();
      draw();
      return true;
    }
    // 끊긴 자리가 가까우면(또는 루프 모양이면) 닫힌 모양으로 본다.
    // 접는 선·가장자리로 닫히는 열린 오리기(buildOpenPiece)가 먼저 시도되고, 그게 안 될 때만 여기까지 온다.
    function canSelfClose(stroke, gap, err) {
      if (gap <= SELF_CLOSE_PX / L) return true;
      if (fold !== 0 && err !== 'touch') return false;
      if (stroke.length < 8) return false;
      const len = openLength(stroke);
      if (len < 80) return false;
      if (gap > len * SELF_CLOSE_REL) return false;
      if (Math.abs(geo.area(stroke)) < 260) return false;
      const bb = geo.bboxOfPolys([stroke]);
      return Math.hypot(bb.x1 - bb.x0, bb.y1 - bb.y0) >= 24;
    }
    function selfCloseReady(p) {
      if (p.length < 6) return false;
      const gap = geo.dist(p[p.length - 1], p[0]);
      if (gap < SELF_CLOSE_PX / L) return true;
      return canSelfClose(p, gap, 'touch');
    }
    function compactPts(arr) {
      if (arr.length <= 220) return arr;
      const out = [];
      const step = arr.length / 220;
      for (let i = 0; i < 220; i++) out.push(arr[Math.floor(i * step)]);
      out.push(arr[arr.length - 1]);
      return out;
    }
    function failStroke(err) {
      // v9: 실패한 획을 곧바로 지워 버리지 않고 아주 옅은 점선 자국으로 남겨, 어디가 아쉬웠는지 보이게 한다
      ghostPts = pts.length >= 2 ? compactPts(pts.slice()) : [];
      tipMsg = err === 'touch' || err === 'far'
        ? (fold === 0 ? '끝과 시작이 닿거나, 끝이 종이 가장자리에 닿게 그려 주세요' : '끝과 시작이 닿거나, 끝이 접는 선·가장자리에 닿게 그려 주세요')
        : '조금 더 크게 그려 주세요';
      pts = [];
      poly = null;
      cutPath = null;
      cutClosed = false;
      phase = 'draw';
      updateUI();
      draw();
    }

    /* ---------- UI ---------- */
    function defaultTip() {
      if (phase === 'ready') return '가위로 싹둑 잘라 볼까요?';
      if (phase === 'cutting' || phase === 'drop') return '싹둑싹둑…';
      if (phase === 'unfolding') return '우와, 펼쳐 볼까요?';
      if (phase === 'result') return fold === 0 ? '우와! 오린 모양이 나왔어요' : '우와! 펼치니까 이 모양이 나왔어요';
      if (fold === 0) return cfg.fold0Tip;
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
      btnRedraw.disabled = (phase === 'draw' && !pts.length && !ghostPts.length);
      btnRedraw.textContent = '다시 그리기';
      btnCut.hidden = !(phase === 'draw' || phase === 'ready');
      btnCut.disabled = !(phase === 'ready' && poly);
      if (btnRing) {
        btnRing.hidden = phase !== 'result';
        btnRing.classList.toggle('is-on', ring);
        btnRing.setAttribute('aria-pressed', ring ? 'true' : 'false');
      }
      btnAdd.hidden = phase !== 'result';
      btnAdd.disabled = !(phase === 'result' && polys);
      modal.dataset.phase = phase;
    }
    function resetWork(keepFold) {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      anim = null;
      pts = [];
      ghostPts = [];
      poly = null;
      cutPath = null;
      cutClosed = false;
      polys = null;
      drawing = false;
      activePointer = null;
      tipMsg = null;
      phase = 'draw';
      if (!keepFold) fold = cfg.defaultFold;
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
      fold = cfg.defaultFold;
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
      const piece = {
        kind: 'cut', label: cfg.pieceLabel, polys: polys, x: pos[0], y: pos[1],
        scale: 2.0, rot: 0, flip: 1, paper: P.clonePaper(paper), meta: { fold: fold },
      };
      if (cfg.allowRing) piece.ring = ring;
      MT.Stage.addPiece(piece);
      close();
      if (MT.app && MT.app.toast) MT.app.toast(cfg.addToast);
    }

    function init() {
      modal = document.getElementById(cfg.modalId);
      wrap = document.getElementById(cfg.wrapId);
      canvas = document.getElementById(cfg.canvasId);
      scissor = document.getElementById(cfg.scissorId);
      tipEl = document.getElementById(cfg.tipId);
      btnRedraw = document.getElementById(cfg.redrawId);
      btnCut = document.getElementById(cfg.cutId);
      btnAdd = document.getElementById(cfg.addId);
      btnRing = cfg.ringId ? document.getElementById(cfg.ringId) : null;
      foldBtns = Array.prototype.slice.call(modal.querySelectorAll('.fold-btn'));
      ctx = canvas.getContext('2d');

      paperBar = P.createPaperBar({
        mount: document.getElementById(cfg.paperMountId),
        paper: paper,
        onChange: function (p) { paper = p; ghostPts = []; tipMsg = null; updateUI(); draw(); },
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
      if (btnRing) {
        btnRing.addEventListener('click', function () {
          ring = !ring;
          updateUI();
          draw();
        });
      }
      btnAdd.addEventListener('click', addToCanvas);
      modal.querySelectorAll('[data-close]').forEach(function (b) {
        b.addEventListener('click', close);
      });
      modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
      window.addEventListener('resize', function () { if (isOpen) resize(); });
      // 앱 시작 시점의 높이 계산
      setTimeout(function () { if (isOpen) resize(); }, 0);
    }

    function state() {
      const th = inkTheme();
      return { phase: phase, fold: fold, poly: poly, cutPath: cutPath, cutClosed: cutClosed, polys: polys, paper: paper, ring: ring,
        ghost: ghostPts.length, ink: th.ink, onDark: th.onDark };
    }
    return { init: init, open: open, close: close, isOpen: function () { return isOpen; }, _state: state };
  }

  /* ---------- 두 스튜디오 ---------- */
  // 싹둑 — 펼친 색종이를 자유롭게 오리기 (접기 없음)
  MT.Snip = createStudio({
    key: 'snip',
    modalId: 'modal-snip', wrapId: 'snip-wrap', canvasId: 'snip-canvas', scissorId: 'snip-scissor',
    tipId: 'snip-tip', redrawId: 'snip-redraw', cutId: 'snip-cut', addId: 'snip-add', paperMountId: 'snip-paper',
    paper: { color: 'cherry', pattern: 'dot', pcolor: 'white', pscale: 1 },
    defaultFold: 0, allowRing: false, ringDefault: false,
    fold0Tip: '색종이에 원하는 모양을 손가락으로 그려 주세요',
    pieceLabel: '싹둑', addToast: '싹둑 조각을 붙였어요',
  });
  // 접어서 싹둑 — 1번 접기 · 2번 접기 대칭 오리기 + 결과에서 고리 달기
  MT.FoldSnip = createStudio({
    key: 'fold',
    modalId: 'modal-cutter', wrapId: 'cutter-wrap', canvasId: 'cutter-canvas', scissorId: 'cutter-scissor',
    tipId: 'cutter-tip', redrawId: 'cutter-redraw', cutId: 'cutter-cut', addId: 'cutter-add', ringId: 'cutter-ring',
    paperMountId: 'cutter-paper',
    paper: { color: 'sky', pattern: 'dot', pcolor: 'white', pscale: 1 },
    defaultFold: 1, allowRing: true, ringDefault: true,
    pieceLabel: '접어서 싹둑', addToast: '접어서 싹둑 조각을 붙였어요',
  });
})();

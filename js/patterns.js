/* Snip Snip — 색종이 팔레트 · 무늬 · 종이 질감 · 종이 설정 UI */
(function () {
  'use strict';
  const MT = (window.MT = window.MT || {});

  /* ---------- 팔레트 ---------- */
  // 2줄 × 7칸 — 1줄: 파인 · 세이지 · 딥 네이비 · 체리 · 테라코타 · 버터 · 크림
  //                   2줄: 스카이 · 슬레이트 · 더스티 로즈 · 플럼 · 코코아 · 차콜 · 화이트
  const COLORS = [
    { id: 'pine',       name: '파인',       hex: '#2F5D46', pair: 'cream' },
    { id: 'sage',       name: '세이지',     hex: '#7C9A7F', pair: 'white' },
    { id: 'navy',       name: '딥 네이비',  hex: '#263854', pair: 'cream' },
    { id: 'cherry',     name: '체리',       hex: '#C84339', pair: 'white' },
    { id: 'terracotta', name: '테라코타',   hex: '#C96E4B', pair: 'cream' },
    { id: 'butter',     name: '버터',       hex: '#EBC65E', pair: 'cocoa' },
    { id: 'cream',      name: '크림',       hex: '#F6F0E4', pair: 'pine' },
    { id: 'sky',        name: '스카이',     hex: '#78A9C8', pair: 'white' },
    { id: 'slate',      name: '슬레이트',   hex: '#4C647E', pair: 'butter' },
    { id: 'rose',       name: '더스티 로즈', hex: '#D99395', pair: 'white' },
    { id: 'plum',       name: '플럼',       hex: '#856B91', pair: 'cream' },
    { id: 'cocoa',      name: '코코아',     hex: '#6E4E3A', pair: 'cream' },
    { id: 'charcoal',   name: '차콜',       hex: '#35322F', pair: 'butter' },
    { id: 'white',      name: '화이트',     hex: '#FCFBF7', pair: 'sky' },
  ];
  // 예전 저장 데이터 호환 — 팔레트에서는 빠졌지만(모스·웜 골드) 예전 색종이 ID로 저장된 작품은 그 색 그대로 그려 준다
  const LEGACY_COLORS = [
    { id: 'moss', name: '모스',    hex: '#4D6B4A', pair: 'butter' },
    { id: 'gold', name: '웜 골드', hex: '#D4A843', pair: 'pine' },
  ];
  const COLOR_MAP = {};
  COLORS.concat(LEGACY_COLORS).forEach(function (c) { COLOR_MAP[c.id] = c; });

  const PATTERNS = [
    { id: 'solid',  name: '민무늬',   base: 0 },
    { id: 'dot',    name: '도트',     base: 13 },
    { id: 'stripe', name: '줄무늬',   base: 14 },
    { id: 'check',  name: '체크',     base: 17 },
    { id: 'star',   name: '작은 별',  base: 19 },
    { id: 'diag',   name: '사선',     base: 14 },
  ];
  const PATTERN_MAP = {};
  PATTERNS.forEach(function (p) { PATTERN_MAP[p.id] = p; });

  const BGS = [
    { id: 'cream', name: '크림',         hex: '#F5EFE2', dark: false },
    { id: 'oat',   name: '오트밀',       hex: '#E9DCC3', dark: false },
    { id: 'green', name: '더스티 그린',  hex: '#C3D1BF', dark: false },
    { id: 'navy',  name: '미드나잇 네이비', hex: '#27384E', dark: true },
    { id: 'sky',   name: '연하늘',       hex: '#D3E3ED', dark: false },
    { id: 'cocoa', name: '코코아',       hex: '#C7A688', dark: false },
  ];
  const BG_MAP = {};
  BGS.forEach(function (b) { BG_MAP[b.id] = b; });

  function colorHex(id) { return (COLOR_MAP[id] || COLORS[0]).hex; }
  function defaultPair(id) { return (COLOR_MAP[id] || COLORS[0]).pair; }
  function clonePaper(p) {
    return { color: p.color, pattern: p.pattern, pcolor: p.pcolor, pscale: p.pscale };
  }
  function normalizePaper(p) {
    p = p || {};
    const color = COLOR_MAP[p.color] ? p.color : 'pine';
    const pattern = PATTERN_MAP[p.pattern] ? p.pattern : 'dot';
    const pcolor = COLOR_MAP[p.pcolor] ? p.pcolor : defaultPair(color);
    let pscale = Number(p.pscale);
    if (!(pscale > 0)) pscale = 1;
    pscale = Math.max(0.55, Math.min(2.3, pscale));
    return { color: color, pattern: pattern, pcolor: pcolor, pscale: pscale };
  }

  /* ---------- 무늬 타일 ---------- */
  const tileCache = new Map();
  const SS = 2;

  function buildTile(paper, pat) {
    const P = pat.base * paper.pscale;
    let tw = P, th = P;
    if (pat.id === 'check') { tw = 2 * P; th = 2 * P; }
    if (pat.id === 'star') { tw = P; th = P; }
    const cw = Math.max(8, Math.round(tw * SS));
    const ch = Math.max(8, Math.round(th * SS));
    const c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    const g = c.getContext('2d');
    const sx = cw / tw, sy = ch / th;
    const hex = colorHex(paper.color);
    const phex = colorHex(paper.pcolor);

    // 종이 바탕색 (불투명)
    g.fillStyle = hex;
    g.fillRect(0, 0, cw, ch);
    g.fillStyle = phex;

    if (pat.id === 'dot') {
      // 엇갈린 도트 (벽돌 배열)
      const r = 0.195 * P * sx;
      [[0.25, 0.25], [0.75, 0.75]].forEach(function (pt) {
        g.beginPath();
        g.arc(pt[0] * cw, pt[1] * ch, r, 0, Math.PI * 2);
        g.fill();
      });
    } else if (pat.id === 'stripe') {
      g.fillRect(0, 0, 0.42 * cw, ch);
    } else if (pat.id === 'check') {
      // 깅엄 체크
      g.globalAlpha = 0.5;
      g.fillRect(0, 0, cw / 2, ch);
      g.fillRect(0, 0, cw, ch / 2);
      g.globalAlpha = 1;
    } else if (pat.id === 'star') {
      const cx = cw * 0.5, cy = ch * 0.5;
      const R = 0.31 * P * sx, rr = R * 0.46;
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 5;
        const rad = (i % 2 === 0) ? R : rr;
        const x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath();
      g.fill();
      // 모서리에 작은 점 (타일 이음새에서 온전한 점으로 합쳐짐)
      const dr = 0.075 * P * sx;
      [[0, 0], [cw, 0], [0, ch], [cw, ch]].forEach(function (pt) {
        g.beginPath();
        g.arc(pt[0], pt[1], dr, 0, Math.PI * 2);
        g.fill();
      });
    } else if (pat.id === 'diag') {
      const c0 = 0.42 * P * sx;
      const W = cw, H = ch;
      g.beginPath();
      g.moveTo(0, 0); g.lineTo(c0, 0); g.lineTo(0, c0); g.closePath();
      g.fill();
      g.beginPath();
      g.moveTo(0, H); g.lineTo(W, 0); g.lineTo(W, c0); g.lineTo(c0, H); g.closePath();
      g.fill();
    }
    return { canvas: c, ss: SS };
  }

  function getTile(paper) {
    const pat = PATTERN_MAP[paper.pattern];
    if (!pat || pat.id === 'solid') return null;
    const key = [paper.color, paper.pattern, paper.pcolor, paper.pscale.toFixed(3)].join('|');
    let t = tileCache.get(key);
    if (t) return t;
    t = buildTile(paper, pat);
    if (tileCache.size > 260) tileCache.clear();
    tileCache.set(key, t);
    return t;
  }

  /* ---------- 종이 결 (그레인) ---------- */
  let grainTile = null;
  let mottleTile = null;
  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }
  function getGrainTile() {
    if (grainTile) return grainTile;
    const S = 220;
    const c = document.createElement('canvas');
    c.width = S; c.height = S;
    const g = c.getContext('2d');
    const id = g.createImageData(S, S);
    const d = id.data;
    const rnd = rng(20261225);
    for (let i = 0; i < S * S; i++) {
      const r = rnd();
      const o = i * 4;
      if (r < 0.42) {            // 어두운 결
        d[o] = 58; d[o + 1] = 44; d[o + 2] = 30;
        d[o + 3] = 8 + rnd() * 17;
      } else if (r < 0.86) {     // 밝은 결
        d[o] = 255; d[o + 1] = 250; d[o + 2] = 240;
        d[o + 3] = 6 + rnd() * 16;
      }
    }
    g.putImageData(id, 0, 0);
    grainTile = c;
    return c;
  }
  function getMottleTile() {
    if (mottleTile) return mottleTile;
    const small = 26, big = 208;
    const c0 = document.createElement('canvas');
    c0.width = c0.height = small;
    const g0 = c0.getContext('2d');
    const id = g0.createImageData(small, small);
    const rnd = rng(1225);
    for (let i = 0; i < small * small; i++) {
      const v = rnd();
      const o = i * 4;
      if (v < 0.5) { d0dark(id.data, o, rnd()); }
      else { d0light(id.data, o, rnd()); }
    }
    g0.putImageData(id, 0, 0);
    const c = document.createElement('canvas');
    c.width = c.height = big;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = true;
    g.drawImage(c0, 0, 0, big, big);
    mottleTile = c;
    return c;
  }
  function d0dark(d, o, r) { d[o] = 70; d[o + 1] = 55; d[o + 2] = 40; d[o + 3] = 12 + r * 22; }
  function d0light(d, o, r) { d[o] = 255; d[o + 1] = 252; d[o + 2] = 245; d[o + 3] = 10 + r * 22; }

  const propCache = new WeakMap();
  function patternFrom(ctx, tileCanvas, scale) {
    let m = propCache.get(ctx);
    if (!m) { m = new Map(); propCache.set(ctx, m); }
    const key = tileCanvas.__id || (tileCanvas.__id = 't' + Math.random().toString(36).slice(2));
    const k2 = key + '@' + scale;
    let p = m.get(k2);
    if (p) return p;
    p = ctx.createPattern(tileCanvas, 'repeat');
    if (p && p.setTransform && typeof DOMMatrix !== 'undefined') {
      p.setTransform(new DOMMatrix([scale, 0, 0, scale, 0, 0]));
    }
    m.set(k2, p);
    return p;
  }

  /**
   * 종이 모양을 칠한다. build(ctx) 는 beginPath() 후 서브패스를 그려야 한다.
   * ctx 의 현재 좌표계는 '로컬 단위' (색종이 한 장 = 200 단위).
   * opts: { grain: true, grainScale: 1, rule: 'nonzero' }
   */
  function paintShape(ctx, build, paper, opts) {
    opts = opts || {};
    const rule = opts.rule || 'nonzero';
    ctx.save();
    build(ctx);
    ctx.fillStyle = colorHex(paper.color);
    ctx.fill(rule);
    const tile = getTile(paper);
    if (tile) {
      const p = patternFrom(ctx, tile.canvas, 1 / tile.ss);
      if (p) { ctx.fillStyle = p; ctx.fill(rule); }
    }
    if (opts.grain !== false) {
      const gs = opts.grainScale || 1;
      const gp = patternFrom(ctx, getGrainTile(), gs);
      if (gp) { ctx.fillStyle = gp; ctx.fill(rule); }
    }
    ctx.restore();
  }

  /** 바탕지 칠하기 (1080×1920 절대 좌표계) */
  function paintBackground(ctx, bgId, W, H) {
    const bg = BG_MAP[bgId] || BGS[0];
    ctx.save();
    ctx.fillStyle = bg.hex;
    ctx.fillRect(0, 0, W, H);
    // 아주 옅은 비네팅
    const g = ctx.createRadialGradient(W / 2, H * 0.44, W * 0.28, W / 2, H * 0.5, H * 0.72);
    g.addColorStop(0, 'rgba(40,30,20,0)');
    g.addColorStop(1, bg.dark ? 'rgba(10,14,22,0.26)' : 'rgba(74,58,40,0.07)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const m = patternFrom(ctx, getMottleTile(), 1.7);
    if (m) { ctx.save(); ctx.globalAlpha = 0.20; ctx.fillStyle = m; ctx.fillRect(0, 0, W, H); ctx.restore(); }
    const gr = patternFrom(ctx, getGrainTile(), 1);
    if (gr) { ctx.save(); ctx.globalAlpha = 0.55; ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H); ctx.restore(); }
    ctx.restore();
    return bg;
  }

  /* ---------- 스와치 ---------- */
  function drawSwatch(canvas, paper, opts) {
    opts = opts || {};
    const cssSize = opts.size || canvas.clientWidth || 56;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    const px = Math.max(16, Math.round(cssSize * dpr));
    if (canvas.width !== px) { canvas.width = px; canvas.height = px; }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, px, px);
    const span = opts.span || 26;  // 로컬 단위로 보여 줄 폭
    const k = px / span;
    ctx.setTransform(k, 0, 0, k, px / 2, px / 2);
    const h = span / 2;
    const build = function (c) { c.beginPath(); c.rect(-h, -h, span, span); };
    paintShape(ctx, build, normalizePaper(paper), { grainScale: 1 / k });
  }

  function drawBgSwatch(canvas, bg, cssSize) {
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    const px = Math.max(16, Math.round((cssSize || canvas.clientWidth || 56) * dpr));
    if (canvas.width !== px) { canvas.width = px; canvas.height = px; }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, px, px);
    const k = px / 26;
    ctx.setTransform(k, 0, 0, k, px / 2, px / 2);
    const build = function (c) { c.beginPath(); c.rect(-13, -13, 26, 26); };
    // 바탕지색 + 그레인
    ctx.fillStyle = bg.hex; build(ctx); ctx.fill();
    const m = patternFrom(ctx, getMottleTile(), 1 / k * 0.08);
    if (m) { ctx.save(); ctx.globalAlpha = 0.3; ctx.fillStyle = m; ctx.fill(); ctx.restore(); }
    const g = patternFrom(ctx, getGrainTile(), 1 / k);
    if (g) { ctx.save(); ctx.globalAlpha = 0.5; ctx.fillStyle = g; ctx.fill(); ctx.restore(); }
  }

  /* ---------- 종이 설정 바 (종이색 · 무늬 · 무늬색 · 크기·간격) ---------- */
  function createPaperBar(opts) {
    const state = {
      paper: normalizePaper(opts.paper),
      tab: opts.initialTab || 'color',
    };
    const root = document.createElement('div');
    root.className = 'pbar';
    root.innerHTML =
      '<div class="pbar-panel" role="tabpanel"></div>' +
      '<div class="pbar-tabs" role="tablist" aria-label="색종이 설정">' +
      '  <button type="button" class="pbar-tab" data-tab="color" role="tab">종이색</button>' +
      '  <button type="button" class="pbar-tab" data-tab="pattern" role="tab">무늬</button>' +
      '  <button type="button" class="pbar-tab" data-tab="pcolor" role="tab">무늬색</button>' +
      '  <button type="button" class="pbar-tab" data-tab="size" role="tab">크기·간격</button>' +
      '</div>';
    const panel = root.querySelector('.pbar-panel');
    const tabs = Array.prototype.slice.call(root.querySelectorAll('.pbar-tab'));

    function emit() {
      if (opts.onChange) opts.onChange(clonePaper(state.paper));
    }

    function renderTabs() {
      tabs.forEach(function (b) {
        const on = b.dataset.tab === state.tab;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
    }

    function renderPanel() {
      renderTabs();
      const p = state.paper;
      const oldScroll = panel.scrollTop;
      if (state.tab === 'color' || state.tab === 'pcolor') {
        const gridCls = state.tab === 'color' ? 'sw-grid' : 'sw-grid sw-grid-dots';
        let html = '<div class="' + gridCls + '">';
        COLORS.forEach(function (c) {
          const on = (state.tab === 'color' ? p.color : p.pcolor) === c.id;
          html += '<button type="button" class="sw' + (on ? ' is-on' : '') + '" data-id="' + c.id +
            '" style="--c:' + c.hex + '" aria-label="' + c.name + '" title="' + c.name + '"></button>';
        });
        html += '</div>';
        panel.innerHTML = html;
        panel.querySelectorAll('.sw').forEach(function (b) {
          b.addEventListener('click', function () {
            const id = b.dataset.id;
            if (state.tab === 'color') {
              const prevDefault = defaultPair(p.color);
              p.color = id;
              if (p.pcolor === prevDefault) p.pcolor = defaultPair(id);
            } else {
              p.pcolor = id;
            }
            renderPanel();
            emit();
          });
        });
      } else if (state.tab === 'pattern') {
        let html = '<div class="pat-grid">';
        PATTERNS.forEach(function (pt) {
          const on = p.pattern === pt.id;
          html += '<button type="button" class="pat' + (on ? ' is-on' : '') + '" data-id="' + pt.id + '" aria-label="' + pt.name + '">' +
            '<canvas></canvas><span>' + pt.name + '</span></button>';
        });
        html += '</div>';
        panel.innerHTML = html;
        panel.querySelectorAll('.pat').forEach(function (b) {
          const cv = b.querySelector('canvas');
          drawSwatch(cv, Object.assign({}, p, { pattern: b.dataset.id }), { size: 54, span: 26 });
          b.addEventListener('click', function () {
            p.pattern = b.dataset.id;
            renderPanel();
            emit();
          });
        });
      } else {
        const pct = Math.round((p.pscale - 0.55) / (2.3 - 0.55) * 100);
        panel.innerHTML =
          '<div class="size-panel">' +
          '  <div class="size-head"><span>촘촘하게</span><b id="pbar-size-val">' + sizeWord(p.pscale) + '</b><span>크게</span></div>' +
          '  <input type="range" min="0.6" max="2.2" step="0.05" value="' + p.pscale + '" aria-label="무늬 크기와 간격">' +
          '</div>';
        const input = panel.querySelector('input');
        const val = panel.querySelector('#pbar-size-val');
        input.addEventListener('input', function () {
          p.pscale = Math.round(parseFloat(input.value) * 100) / 100;
          val.textContent = sizeWord(p.pscale);
          emit();
        });
        void pct;
      }
      panel.scrollTop = oldScroll;
    }
    function sizeWord(v) {
      if (v < 0.85) return '아주 촘촘';
      if (v < 1.12) return '보통';
      if (v < 1.55) return '조금 큼';
      return '아주 큼';
    }

    tabs.forEach(function (b) {
      b.addEventListener('click', function () {
        state.tab = b.dataset.tab;
        renderPanel();
      });
    });

    renderPanel();
    if (opts.mount) {
      if (typeof opts.mount === 'string') document.querySelector(opts.mount).appendChild(root);
      else opts.mount.appendChild(root);
    }

    return {
      el: root,
      getPaper: function () { return clonePaper(state.paper); },
      setPaper: function (np) { state.paper = normalizePaper(np); renderPanel(); },
      setTab: function (t) { state.tab = t; renderPanel(); },
      refresh: renderPanel,
    };
  }

  MT.Patterns = {
    COLORS: COLORS, LEGACY_COLORS: LEGACY_COLORS, COLOR_MAP: COLOR_MAP, PATTERNS: PATTERNS, PATTERN_MAP: PATTERN_MAP,
    BGS: BGS, BG_MAP: BG_MAP,
    colorHex: colorHex, defaultPair: defaultPair,
    clonePaper: clonePaper, normalizePaper: normalizePaper,
    getTile: getTile, paintShape: paintShape, paintBackground: paintBackground,
    drawSwatch: drawSwatch, drawBgSwatch: drawBgSwatch,
    createPaperBar: createPaperBar,
  };
})();

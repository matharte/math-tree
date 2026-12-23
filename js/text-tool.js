/* Snip Snip — 글자 넣기 (카드·새해 인사 글자를 캔버스 조각처럼 올리고 꾸민다) */
(function () {
  'use strict';
  const MT = (window.MT = window.MT || {});
  const P = MT.Patterns;

  // 글자 조각은 로컬 단위(색종이 한 장 = 200 단위)와 같은 좌표계에서 그린다
  const BASE = 72;        // 기본 글자 크기 (로컬 단위)
  const LINE_H = 88;      // 줄 간격
  const PAD_X = 14;       // 선택 상자 여유
  const PAD_Y = 12;
  const MAX_BLOCK_W = 880;

  const FONTS = [
    {
      id: 'gothic', name: '깔끔 고딕', weight: 600, google: null,
      stack: '"Pretendard Variable","Pretendard","Apple SD Gothic Neo","Noto Sans KR","Noto Sans CJK KR","Malgun Gothic",system-ui,sans-serif',
    },
    {
      id: 'serif', name: '따뜻한 명조', weight: 700, google: 'Gowun Batang',
      stack: '"Gowun Batang","Apple SD Gothic Neo","Noto Serif KR","Nanum Myeongjo",serif',
    },
    {
      id: 'hand', name: '손글씨', weight: 700, google: 'Gaegu',
      stack: '"Gaegu","Apple SD Gothic Neo","Nanum Pen Script",cursive',
    },
    {
      id: 'round', name: '둥근 제목', weight: 400, google: 'Jua',
      stack: '"Jua","Apple SD Gothic Neo","Noto Sans KR",sans-serif',
    },
  ];
  const FONT_MAP = {};
  FONTS.forEach(function (f) { FONT_MAP[f.id] = f; });

  let els = null;
  let ui = { openSheet: null, closeSheets: null, toast: function () {} };
  let cur = { font: 'gothic', color: 'charcoal', align: 'center' };
  let editing = null;
  let mctx = null;

  function $(id) { return document.getElementById(id); }
  function fontDef(id) { return FONT_MAP[id] || FONTS[0]; }
  function fontStack(id) { return fontDef(id).stack; }
  function normalizeText(raw) {
    return String(raw == null ? '' : raw).replace(/\r\n?/g, '\n').split('\n').map(function (s) {
      return s.replace(/\s+$/g, '');
    }).join('\n').replace(/^\n+|\n+$/g, '');
  }
  function measureCtx() {
    if (!mctx) { const c = document.createElement('canvas'); c.width = 16; c.height = 16; mctx = c.getContext('2d'); }
    return mctx;
  }
  function layout(text, fontId) {
    const fd = fontDef(fontId);
    const lines = (text || '').split('\n');
    const ctx = measureCtx();
    ctx.font = fd.weight + ' ' + BASE + 'px ' + fd.stack;
    let maxW = 0;
    const widths = lines.map(function (ln) {
      const w = ctx.measureText(ln || ' ').width;
      if (w > maxW) maxW = w;
      return w;
    });
    if (maxW < 1) maxW = 1;
    const w = Math.ceil(maxW + PAD_X * 2);
    const h = Math.ceil(lines.length * LINE_H + PAD_Y * 2);
    return { w: w, h: h, maxW: maxW, widths: widths, lines: lines, lineH: LINE_H, padX: PAD_X, padY: PAD_Y, base: BASE, font: fontId };
  }
  function polysFor(lay) {
    const x0 = -lay.w / 2, y0 = -lay.h / 2, x1 = lay.w / 2, y1 = lay.h / 2;
    return [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]];
  }

  /* ---------- 캔버스 그리기 (canvas.js drawPiece 안에서 로컬 변환된 상태로 호출) ---------- */
  function draw(ctx, p, opts) {
    opts = opts || {};
    const lay = layout(p.text || '', p.font);
    const fd = fontDef(p.font);
    const align = p.align === 'left' ? 'left' : p.align === 'right' ? 'right' : 'center';
    const boost = opts.flight ? 1.45 : 1;
    ctx.save();
    ctx.font = fd.weight + ' ' + BASE + 'px ' + fd.stack;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = P.colorHex(p.color);
    ctx.shadowColor = 'rgba(30,22,14,' + (opts.flight ? 0.30 : 0.20) + ')';
    ctx.shadowBlur = 9 * boost;
    ctx.shadowOffsetY = 3 * boost;
    const left = -lay.maxW / 2, right = lay.maxW / 2;
    const x = align === 'left' ? left : align === 'right' ? right : 0;
    const top = -lay.h / 2 + lay.padY;
    for (let i = 0; i < lay.lines.length; i++) {
      const y = top + lay.lineH * (i + 0.5);
      ctx.fillText(lay.lines[i], x, y);
    }
    ctx.restore();
  }

  function createPiece(text) {
    const lay = layout(text, cur.font);
    const scale = Math.round(Math.max(0.45, Math.min(1.45, MAX_BLOCK_W / lay.w)) * 100) / 100;
    const pos = MT.Stage.centerJitter();
    return MT.Stage.addPiece({
      kind: 'text', label: '글자', polys: polysFor(lay),
      x: pos[0], y: pos[1], scale: scale, rot: 0,
      text: text, font: cur.font, color: cur.color, align: cur.align,
    });
  }
  function applyToPiece(p, text) {
    const lay = layout(text, cur.font);
    p.text = text;
    p.font = cur.font;
    p.color = cur.color;
    p.align = cur.align;
    p.polys = polysFor(lay);
    p.bbox = MT.geo.bboxOfPolys(p.polys);
  }

  /* ---------- 시트 UI ---------- */
  function refreshUi() {
    if (!els) return;
    els.title.textContent = editing ? '글자 편집' : '글자 넣기';
    els.submit.textContent = editing ? '수정 완료' : '캔버스에 올리기';
    els.fontGrid.querySelectorAll('.text-font-btn').forEach(function (b) {
      const on = b.dataset.font === cur.font;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    els.alignGroup.querySelectorAll('.text-align-btn').forEach(function (b) {
      const on = b.dataset.align === cur.align;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    els.colorGrid.querySelectorAll('.sw').forEach(function (b) {
      const on = b.dataset.id === cur.color;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function buildFontGrid() {
    els.fontGrid.innerHTML = '';
    FONTS.forEach(function (fd) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'text-font-btn';
      b.dataset.font = fd.id;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', 'false');
      b.innerHTML = '<b class="tf-' + fd.id + '">' + fd.name + '</b><small class="tf-' + fd.id + '">Merry Christmas</small>';
      b.addEventListener('click', function () {
        cur.font = fd.id;
        refreshUi();
        preloadFont(fd, '새해 복 많이 받으세요 Merry Christmas');
      });
      els.fontGrid.appendChild(b);
    });
  }
  function buildColorGrid() {
    els.colorGrid.innerHTML = '';
    P.COLORS.forEach(function (c) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sw';
      b.dataset.id = c.id;
      b.style.setProperty('--c', c.hex);
      b.setAttribute('aria-label', c.name);
      b.title = c.name;
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', function () { cur.color = c.id; refreshUi(); });
      els.colorGrid.appendChild(b);
    });
  }
  function defaultColor() {
    const bg = P.BG_MAP[MT.Stage.state.bg] || P.BG_MAP.cream;
    return bg && bg.dark ? 'cream' : 'charcoal';
  }

  function openNew() {
    editing = null;
    cur = { font: 'gothic', color: defaultColor(), align: 'center' };
    els.input.value = '';
    refreshUi();
    ui.openSheet('sheet-text', function () { editing = null; });
  }
  function openEdit(piece) {
    if (!piece || piece.kind !== 'text') return;
    editing = piece;
    cur = { font: piece.font || 'gothic', color: piece.color || 'charcoal', align: piece.align || 'center' };
    els.input.value = piece.text || '';
    refreshUi();
    ui.openSheet('sheet-text', function () { editing = null; });
    preloadFont(fontDef(cur.font), piece.text || '');
  }

  function preloadFont(fd, sample) {
    if (!fd || !fd.google || !document.fonts || !document.fonts.load) return;
    try {
      document.fonts.load(fd.weight + ' ' + BASE + 'px "' + fd.google + '"', sample || '새해 복 많이 받으세요').then(function () {
        try { if (MT.Stage && MT.Stage.render) MT.Stage.render(); } catch (e) { /* noop */ }
      }).catch(function () { /* 시스템 글꼴로 대체 */ });
    } catch (e) { /* noop */ }
  }

  function submit() {
    if (!els || els.submit.disabled) return;
    const text = normalizeText(els.input.value);
    if (!text.trim()) {
      ui.toast('글자를 입력해 주세요');
      try { els.input.focus(); } catch (e) { /* noop */ }
      return;
    }
    const fd = fontDef(cur.font);
    const editTarget = editing;
    const finish = function () {
      els.submit.disabled = false;
      const wasEdit = !!editTarget;
      if (wasEdit) {
        const p = MT.Stage.pieceById(editTarget.id);
        if (p && p.kind === 'text') { applyToPiece(p, text); MT.Stage.commit(); MT.Stage.render(); }
      } else {
        createPiece(text);
      }
      editing = null;
      ui.closeSheets();
      ui.toast(wasEdit ? '글자를 수정했어요' : '글자를 캔버스에 올렸어요');
    };
    els.submit.disabled = true;
    if (fd.google && document.fonts && document.fonts.load) {
      let settled = false;
      const go = function () { if (settled) return; settled = true; finish(); };
      try {
        document.fonts.load(fd.weight + ' ' + BASE + 'px "' + fd.google + '"', text).then(go, go);
        setTimeout(go, 700);
      } catch (e) { finish(); }
    } else {
      finish();
    }
  }

  function init(opts) {
    opts = opts || {};
    if (opts.openSheet) ui.openSheet = opts.openSheet;
    if (opts.closeSheets) ui.closeSheets = opts.closeSheets;
    if (opts.toast) ui.toast = opts.toast;
    els = {
      sheet: $('sheet-text'), title: $('text-sheet-title'), input: $('text-input'),
      fontGrid: $('text-font-grid'), alignGroup: $('text-align-group'), colorGrid: $('text-color-grid'),
      submit: $('text-submit'), cancel: $('text-cancel'),
    };
    if (!els.sheet) return;
    buildFontGrid();
    buildColorGrid();
    els.alignGroup.querySelectorAll('.text-align-btn').forEach(function (b) {
      b.addEventListener('click', function () { cur.align = b.dataset.align; refreshUi(); });
    });
    els.submit.addEventListener('click', submit);
    els.cancel.addEventListener('click', function () { if (ui.closeSheets) ui.closeSheets(); });
    els.input.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); submit(); }
    });
    refreshUi();
    // 글꼴 미리 불러오기 — 시트를 열기 전에 카드 글꼴이 준비되도록
    FONTS.forEach(function (fd) { preloadFont(fd, '새해 복 많이 받으세요 Merry Christmas'); });
  }

  MT.TextTool = {
    FONTS: FONTS, BASE: BASE, LINE_H: LINE_H,
    fontDef: fontDef, fontStack: fontStack,
    normalizeText: normalizeText, layout: layout, polysFor: polysFor,
    draw: draw, init: init, openNew: openNew, openEdit: openEdit,
    getState: function () { return { font: cur.font, color: cur.color, align: cur.align, editing: editing ? editing.id : null, sheetOpen: !!(els && els.sheet.classList.contains('is-open')) }; },
  };
})();

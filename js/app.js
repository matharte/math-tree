/* Snip Snip — 앱 UI 연결 (서랍 · 시트 · 선택 바 · 저장/공유 · 단축키) */
(function () {
  'use strict';
  const MT = window.MT;
  const P = MT.Patterns;
  const Stage = MT.Stage;
  const UI_KEY = 'math-tree-ui-v1';

  const $ = function (id) { return document.getElementById(id); };
  const mqDesktop = window.matchMedia('(min-width: 1024px)');

  let pieceBar = null;
  // 도형 시트에는 색·무늬 설정이 없다 — 마지막으로 쓰던 색종이(기본: 파인 도트)로 조각을 붙인다
  let uiPaper = P.normalizePaper({ color: 'pine', pattern: 'dot', pcolor: 'white', pscale: 1 });
  let currentSheet = null;
  let sheetOnClose = null;
  let confirmCb = null;
  let exportUrl = null, exportFile = null, exportBlob = null;
  let toastTimer = 0;
  let pieceBaseSnap = null;

  /* ---------- 토스트 ---------- */
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-on'); }, 2100);
  }

  /* ---------- 포스터 크기 맞추기 ---------- */
  let lastPosterW = 0, lastPosterH = 0;
  // 제목 줄과 도구 모음(바탕지 · 되돌리기 · 전체 지우기)을 종이 가운데에 맞춘다
  // (모바일에서는 종이가 이미 가운데라 0px, 데스크톱에서 개수 칩이 종이를 왼쪽으로 밀면 그만큼 함께 옮긴다)
  function alignHeaderToPoster() {
    const poster = $('poster');
    const strip = document.querySelector('.strip');
    const titleRow = document.querySelector('.title-row');
    if (!poster || !strip || !titleRow) return;
    strip.style.transform = '';
    titleRow.style.transform = '';
    const pr = poster.getBoundingClientRect();
    const sr = strip.getBoundingClientRect();
    const dx = Math.round((pr.left + pr.width / 2) - (sr.left + sr.width / 2));
    if (dx) {
      strip.style.transform = 'translateX(' + dx + 'px)';
      titleRow.style.transform = 'translateX(' + dx + 'px)';
    }
  }
  function fitPoster() {
    const area = $('stage-area');
    const poster = $('poster');
    const counts = $('counts');
    const r = area.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) return;
    const pad = 10;
    const desktop = mqDesktop.matches;
    // 종이 밖에 붙는 '사용한 도형' 칩이 차지하는 자리(데스크톱: 오른쪽 옆, 모바일: 아래)만큼 종이 크기를 줄인다
    let takeW = 0, takeH = 0;
    if (counts && !counts.hidden) {
      if (desktop) takeW = counts.offsetWidth + 18;
      else takeH = counts.offsetHeight + 9;
    }
    const aw = Math.max(60, r.width - pad * 2 - takeW);
    // v9: stage-area 아래쪽에 늘 비워 두는 선택 조각 바 자리(패딩)만큼은 종이 높이에서 뺀다 — 바가 종이를 가리지 않는다
    const reserveH = parseFloat(getComputedStyle(area).paddingBottom) || 0;
    const ah = Math.max(60, r.height - pad * 2 - takeH - reserveH);
    const ratio = 9 / 16;
    const w = Math.floor(Math.min(aw, ah * ratio));
    const h = Math.floor(w / ratio);
    if (w !== lastPosterW || h !== lastPosterH) {
      lastPosterW = w; lastPosterH = h;
      poster.style.width = w + 'px';
      poster.style.height = h + 'px';
      // 두 번째 줄 도구 모음이 종이 너비에 맞춰 정렬되도록
      document.documentElement.style.setProperty('--poster-w', w + 'px');
      Stage.setCssSize(w, h);
      Stage.render();
    }
    alignHeaderToPoster();
  }

  /* ---------- 시트 ---------- */
  function closeSheets() {
    document.querySelectorAll('.sheet.is-open').forEach(function (s) { s.classList.remove('is-open'); });
    const bd = $('backdrop');
    bd.classList.remove('is-on');
    bd.hidden = true;
    const cb = sheetOnClose;
    currentSheet = null;
    sheetOnClose = null;
    if (cb) cb();
  }
  function openSheet(id, onClose) {
    if (currentSheet === id) { closeSheets(); return; }
    if (currentSheet) closeSheets();
    const el = $(id);
    if (!el) return;
    currentSheet = id;
    sheetOnClose = onClose || null;
    el.classList.add('is-open');
    const bd = $('backdrop');
    bd.hidden = false;
    requestAnimationFrame(function () { bd.classList.add('is-on'); });
  }

  /* ---------- 모달 ---------- */
  function openModal(id) {
    closeSheets();
    document.querySelectorAll('.modal.is-open').forEach(function (m) { m.classList.remove('is-open'); m.setAttribute('aria-hidden', 'true'); });
    const m = $(id);
    if (!m) return;
    m.classList.add('is-open');
    m.setAttribute('aria-hidden', 'false');
  }
  function closeModal(id) {
    const m = $(id);
    if (!m) return;
    // 저장 모달을 닫으면 진행 중인 동영상 만들기는 조용히 멈춘다
    if (id === 'modal-export' && MT.VideoExport && MT.VideoExport.cancelQuiet) MT.VideoExport.cancelQuiet();
    m.classList.remove('is-open');
    m.setAttribute('aria-hidden', 'true');
  }
  function anyModalOpen() {
    return !!document.querySelector('.modal.is-open');
  }

  /* ---------- 상태 반영 ---------- */
  function onStageChange() {
    const st = Stage.state;
    $('btn-undo').disabled = !Stage.canUndo();
    $('btn-redo').disabled = !Stage.canRedo();
    $('btn-clear').disabled = !st.pieces.length;
    $('selbar').hidden = !st.selected;
    const selPiece = st.selected ? Stage.pieceById(st.selected) : null;
    const isTextSel = !!(selPiece && selPiece.kind === 'text');
    $('sel-text').hidden = !isTextSel;
    $('sel-color').hidden = isTextSel;
    $('empty-hint').hidden = st.pieces.length > 0;
    const bg = P.BG_MAP[st.bg] || P.BGS[0];
    $('pill-bg-swatch').style.background = bg.hex;
    updateCounts();
  }

  /* ---------- 사용한 도형 개수 (종이 밖 UI 칩) ---------- */
  let lastCountSig = null;
  function escHtml(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
    });
  }
  function updateCounts() {
    const el = $('counts');
    const list = $('counts-list');
    const items = Stage.getCounts();
    const sig = items.map(function (it) { return it[0] + ':' + it[1]; }).join('|');
    if (sig === lastCountSig) return;
    lastCountSig = sig;
    if (!items.length) {
      el.hidden = true;
      list.innerHTML = '';
      fitPoster();
      return;
    }
    el.hidden = false;
    list.innerHTML = items.map(function (it) {
      return '<span class="cnt"><span class="cnt-name">' + escHtml(it[0]) + '</span><b>' + it[1] + '</b></span>';
    }).join('<span class="cnt-sep" aria-hidden="true">·</span>');
    fitPoster();
  }

  /* ---------- 도형 조각 트레이 ---------- */
  function shapeSwatch(canvas, sh, paper) {
    const cssSize = 60;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    const px = Math.round(cssSize * dpr);
    canvas.width = px; canvas.height = px;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, px, px);
    const k = px / 264;
    ctx.setTransform(k, 0, 0, k, px / 2, px / 2);
    const pts = sh.pts;
    const build = function (c) {
      c.beginPath();
      c.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
      c.closePath();
    };
    ctx.save();
    ctx.shadowColor = 'rgba(45,35,25,0.22)';
    ctx.shadowBlur = k * 5;
    ctx.shadowOffsetY = k * 2.4;
    build(ctx);
    ctx.fillStyle = P.colorHex(paper.color);
    ctx.fill();
    ctx.restore();
    P.paintShape(ctx, build, paper, { grainScale: 1 / k });
  }
  function buildShapeGrid() {
    const grid = $('shape-grid');
    grid.innerHTML = '';
    MT.SHAPES.forEach(function (sh) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'shape-btn';
      b.dataset.shape = sh.id;
      b.innerHTML = '<canvas></canvas><span>' + sh.name + '</span>';
      b.addEventListener('click', function () {
        Stage.addShape(sh.id, uiPaper);
        if (!mqDesktop.matches) closeSheets();
      });
      grid.appendChild(b);
    });
    refreshShapeSwatches();
  }
  function refreshShapeSwatches() {
    const paper = uiPaper;
    document.querySelectorAll('#shape-grid .shape-btn').forEach(function (b) {
      const sh = MT.SHAPES.find(function (s) { return s.id === b.dataset.shape; });
      if (sh) shapeSwatch(b.querySelector('canvas'), sh, paper);
    });
  }
  function saveUi() {
    try { localStorage.setItem(UI_KEY, JSON.stringify({ paper: uiPaper })); } catch (e) { /* noop */ }
  }
  function loadUi() {
    try {
      const raw = localStorage.getItem(UI_KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      if (d && d.paper) uiPaper = P.normalizePaper(d.paper);
    } catch (e) { /* noop */ }
  }

  /* ---------- 바탕지 ---------- */
  function buildBgGrid() {
    const grid = $('bg-grid');
    grid.innerHTML = '';
    P.BGS.forEach(function (bg) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'bg-btn';
      b.dataset.bg = bg.id;
      b.innerHTML = '<canvas></canvas><span>' + bg.name + '</span>';
      b.addEventListener('click', function () {
        Stage.setBg(bg.id);
        closeSheets();
      });
      grid.appendChild(b);
    });
    refreshBg();
  }
  function refreshBg() {
    document.querySelectorAll('#bg-grid .bg-btn').forEach(function (b) {
      const bg = P.BG_MAP[b.dataset.bg];
      const cv = b.querySelector('canvas');
      P.drawBgSwatch(cv, bg, 78);
      b.classList.toggle('is-on', Stage.state.bg === bg.id);
    });
  }

  /* ---------- 선택 조각 색·무늬 ---------- */
  function openPieceSheet() {
    const p = Stage.pieceById(Stage.state.selected);
    if (!p) return;
    pieceBar.setPaper(p.paper);
    pieceBaseSnap = Stage.snapshot();
    openSheet('sheet-piece', function () {
      if (pieceBaseSnap !== null && Stage.snapshot() !== pieceBaseSnap) Stage.commit();
      pieceBaseSnap = null;
    });
  }

  /* ---------- 이미지 저장 ---------- */
  function showExportFallback() {
    // 공유 저장(navigator.share files)을 지원하지 않는 브라우저: 버튼 대신 길게 눌러 저장 안내
    $('btn-share').hidden = true;
    $('export-note').hidden = false;
  }
  function openExport() {
    closeSheets();
    const modal = $('modal-export');
    const img = $('export-img');
    const shareBtn = $('btn-share');
    if (MT.VideoExport && MT.VideoExport.reset) MT.VideoExport.reset();
    exportFile = null;
    shareBtn.hidden = false;
    shareBtn.disabled = true;
    $('export-note').hidden = true;
    const prev = $('export-preview');
    exportUrl = null;
    prev.classList.add('is-loading');
    img.removeAttribute('src');
    openModal('modal-export');
    // 로딩 문구가 먼저 그려진 뒤에 무거운 렌더를 한다
    requestAnimationFrame(function () {
      setTimeout(function () {
        const canvas = Stage.renderExport();
        const done = function (blob) {
          if (!blob) { toast('이미지를 만들지 못했어요'); prev.classList.remove('is-loading'); showExportFallback(); return; }
          if (exportUrl) URL.revokeObjectURL(exportUrl);
          exportBlob = blob;
          exportUrl = URL.createObjectURL(blob);
          img.src = exportUrl;
          prev.classList.remove('is-loading');
          try {
            exportFile = new File([blob], 'snip-snip.png', { type: 'image/png' });
          } catch (e) { exportFile = null; }
          const canShare = !!(exportFile && navigator.canShare && navigator.share && navigator.canShare({ files: [exportFile] }));
          if (canShare) shareBtn.disabled = false;
          else showExportFallback();
        };
        if (canvas.toBlob) {
          canvas.toBlob(done, 'image/png');
        } else {
          const url = canvas.toDataURL('image/png');
          img.src = url;
          exportUrl = url;
          prev.classList.remove('is-loading');
          showExportFallback();
        }
      }, 30);
    });
  }
  function doShare() {
    if (!exportFile) return;
    navigator.share({ files: [exportFile], title: 'Snip Snip' }).then(function () {
      toast('사진첩에 저장하거나 공유할 수 있어요');
    }).catch(function (err) {
      if (err && err.name === 'AbortError') return;
      toast('공유 창을 열지 못했어요. 그림을 길게 눌러 저장해 보세요');
    });
  }

  /* ---------- 확인 대화 ---------- */
  function openConfirm(opts) {
    $('confirm-title').textContent = opts.title;
    $('confirm-desc').textContent = opts.desc;
    $('confirm-ok').textContent = opts.okLabel || '확인';
    confirmCb = opts.onOk;
    openSheet('sheet-confirm');
  }

  /* ---------- 초기화 ---------- */
  function init() {
    loadUi();

    Stage.init({
      onChange: onStageChange,
      onEditText: function (piece) { if (MT.TextTool) MT.TextTool.openEdit(piece); },
    });

    // 도형 시트는 도형 조각만 — 색·무늬는 선택 조각의 '색·무늬' 시트에서 바꾼다
    buildShapeGrid();

    // 선택 조각 색·무늬 (바꾼 색종이는 다음에 붙일 도형의 기본 색종이로도 이어진다)
    pieceBar = P.createPaperBar({
      mount: $('piece-paper'),
      paper: uiPaper,
      onChange: function (p) {
        uiPaper = p; saveUi(); refreshShapeSwatches();
        Stage.mutateSelected(function (piece) { piece.paper = p; });
      },
    });

    buildBgGrid();

    // 상단 버튼
    $('btn-undo').addEventListener('click', function () { Stage.undo(); });
    $('btn-redo').addEventListener('click', function () { Stage.redo(); });
    $('btn-clear').addEventListener('click', function () {
      if (!Stage.state.pieces.length) return;
      openConfirm({
        title: '전체 지우기',
        desc: '작품을 모두 지울까요? 실행 취소로 되돌릴 수 있어요.',
        okLabel: '지우기',
        onOk: function () { Stage.clearAll(); },
      });
    });

    // 필 설정 (바탕지 하나만)
    $('pill-bg').addEventListener('click', function () { openSheet('sheet-bg'); });

    // 독
    $('dock-tray').addEventListener('click', function () {
      if (mqDesktop.matches) {
        // 데스크톱에서는 사이드바가 항상 보이므로 살짝 강조만
        const sb = $('sheet-tray');
        sb.classList.remove('flash');
        void sb.offsetWidth;
        sb.classList.add('flash');
      } else {
        refreshShapeSwatches();
        openSheet('sheet-tray');
      }
    });
    $('dock-snip').addEventListener('click', function () {
      if (MT.PencilTool && MT.PencilTool.isActive()) MT.PencilTool.setActive(false);
      closeSheets(); MT.Snip.open();
    });
    $('dock-cutter').addEventListener('click', function () {
      if (MT.PencilTool && MT.PencilTool.isActive()) MT.PencilTool.setActive(false);
      closeSheets(); MT.FoldSnip.open();
    });
    $('dock-text').addEventListener('click', function () {
      if (!MT.TextTool) return;
      if (MT.PencilTool && MT.PencilTool.isActive()) MT.PencilTool.setActive(false);
      if (currentSheet === 'sheet-text') { closeSheets(); return; }
      closeSheets();
      MT.TextTool.openNew();
    });
    const dockPencil = $('dock-pencil');
    if (dockPencil) {
      dockPencil.addEventListener('click', function () {
        if (!MT.PencilTool) return;
        closeSheets();
        MT.PencilTool.toggle();
      });
    }
    $('dock-save').addEventListener('click', function () {
      if (MT.PencilTool && MT.PencilTool.isActive()) MT.PencilTool.setActive(false);
      openExport();
    });

    // 선택 바
    $('selbar').addEventListener('click', function (e) {
      const b = e.target.closest('.sel-btn');
      if (!b) return;
      const act = b.dataset.act;
      if (act === 'front') Stage.bringForward();
      else if (act === 'back') Stage.sendBackward();
      else if (act === 'flip') Stage.flipSelected();
      else if (act === 'dup') Stage.duplicateSelected();
      else if (act === 'color') openPieceSheet();
      else if (act === 'text') {
        const p = Stage.pieceById(Stage.state.selected);
        if (p && p.kind === 'text' && MT.TextTool) MT.TextTool.openEdit(p);
      }
      else if (act === 'del') Stage.deleteSelected();
    });

    // 시트 공통 닫기
    document.querySelectorAll('.sheet [data-close]').forEach(function (b) {
      b.addEventListener('click', closeSheets);
    });
    $('backdrop').addEventListener('click', closeSheets);
    $('confirm-cancel').addEventListener('click', closeSheets);
    $('confirm-ok').addEventListener('click', function () {
      const cb = confirmCb;
      confirmCb = null;
      closeSheets();
      if (cb) cb();
    });

    // 내보내기 모달
    $('btn-share').addEventListener('click', doShare);
    $('modal-export').querySelectorAll('[data-close]').forEach(function (b) {
      b.addEventListener('click', function () { closeModal('modal-export'); });
    });
    $('modal-export').addEventListener('click', function (e) {
      if (e.target === $('modal-export')) closeModal('modal-export');
    });

    MT.Snip.init();
    MT.FoldSnip.init();
    if (MT.TextTool && MT.TextTool.init) MT.TextTool.init({ openSheet: openSheet, closeSheets: closeSheets, toast: toast });
    if (MT.PencilTool && MT.PencilTool.init) MT.PencilTool.init({ toast: toast, onToggle: function () { fitPoster(); } });
    if (MT.VideoExport && MT.VideoExport.init) MT.VideoExport.init({ toast: toast });

    // 포스터 크기
    fitPoster();
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(function () { fitPoster(); });
      ro.observe($('stage-area'));
    }
    window.addEventListener('resize', fitPoster);
    window.addEventListener('orientationchange', function () { setTimeout(fitPoster, 120); });

    // 키보드
    window.addEventListener('keydown', function (e) {
      const tag = (e.target && e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;
      const mod = e.metaKey || e.ctrlKey;
      if (e.key === 'Escape') {
        if (anyModalOpen()) {
          if (MT.Snip.isOpen()) MT.Snip.close();
          if (MT.FoldSnip.isOpen()) MT.FoldSnip.close();
          closeModal('modal-export');
        } else if (currentSheet) {
          closeSheets();
        } else if (Stage.state.selected) {
          Stage.select(null);
        }
        return;
      }
      if (mod && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        if (e.shiftKey) Stage.redo(); else Stage.undo();
        return;
      }
      if (mod && (e.key === 'y' || e.key === 'Y')) {
        e.preventDefault();
        Stage.redo();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && Stage.state.selected) {
        e.preventDefault();
        Stage.deleteSelected();
      }
    });
  }

  MT.app = {
    toast: toast, openExport: openExport, openSheet: openSheet, closeSheets: closeSheets,
    closeModal: closeModal, openModal: openModal,
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

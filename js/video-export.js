/* Snip Snip — 릴스 동영상 만들기 (조각이 가장자리에서 제자리로 모여드는 1080×1920 영상) */
(function () {
  'use strict';
  const MT = (window.MT = window.MT || {});
  const W = 1080, H = 1920;
  const FPS = 30;
  const DEFAULT_HINT = '만든 순서대로 조각이 가장자리에서 모여 1080×1920 영상이 돼요.';
  // MP4(H.264)를 우선으로, 지원하지 않는 브라우저에서는 WebM으로
  const MIME_CANDIDATES = [
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4;codecs=avc1',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];

  let els = null;
  let notify = function (m) { if (MT.app && MT.app.toast) MT.app.toast(m); };
  let running = false;
  let job = null;
  let videoUrl = null;
  let videoFile = null;
  let lastResult = null;

  function $(id) { return document.getElementById(id); }

  /* ---------- 지원 여부 · 코덱 ---------- */
  function isSupported() {
    return typeof MediaRecorder !== 'undefined' &&
      typeof HTMLCanvasElement !== 'undefined' &&
      typeof HTMLCanvasElement.prototype.captureStream === 'function';
  }
  function pickMime() {
    if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return '';
    for (let i = 0; i < MIME_CANDIDATES.length; i++) {
      try { if (MediaRecorder.isTypeSupported(MIME_CANDIDATES[i])) return MIME_CANDIDATES[i]; } catch (e) { /* 다음 후보 */ }
    }
    return '';
  }

  /* ---------- 결정적 난수 (같은 작품이면 늘 같은 등장 순서·방향) ---------- */
  function det(i, x, y, salt) {
    let h = (Math.imul(i + 1, 374761393) ^
      Math.imul(Math.round(x * 7) + 4096, 668265263) ^
      Math.imul(Math.round(y * 11) + 8192, 2246822519) ^
      Math.imul(salt + 1, 3266489917)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
    h = (h ^ (h >>> 16)) >>> 0;
    return (h % 100000) / 100000;
  }

  /* ---------- 길이 계산: 조각 수 N에 맞춰 자동으로 ---------- */
  // N=3 ~4.5초 · N=12 ~9초 · N=25+ ~16초 상한 (도입 0.45초 + 겹쳐 들어오기 + 마지막 1.5초 정지 포함)
  function timelineFor(n) {
    const intro = 0.45, hold = 1.5, cap = 16;
    if (!n || n < 1) return { n: 0, intro: 0, hold: 0, glide: 0, stagger: 0, animEnd: 0, total: 0 };
    const target = Math.min(cap, 3.0 + 0.5 * n);
    const glide = Math.max(0.9, Math.min(1.5, 1.5 - 0.022 * n));
    let stagger = n > 1 ? (target - intro - hold - glide) / (n - 1) : 0;
    if (stagger < 0.2) stagger = 0.2;
    let total = intro + (n - 1) * stagger + glide + hold;
    if (total > cap + 0.02 && n > 1) {
      stagger = (cap - intro - hold - glide) / (n - 1);
      total = intro + (n - 1) * stagger + glide + hold;
    }
    return { n: n, intro: intro, hold: hold, glide: glide, stagger: stagger, animEnd: intro + (n - 1) * stagger + glide, total: total };
  }

  /* ---------- 조각 하나의 등장 계획 ---------- */
  function pieceExtents(p, rot, scale) {
    const b = p.bbox || { x0: -100, y0: -100, x1: 100, y1: 100 };
    const c = Math.cos(rot), s = Math.sin(rot);
    let hw = 0, hh = 0;
    const xs = [b.x0, b.x1], ys = [b.y0, b.y1];
    for (let a = 0; a < 2; a++) for (let d = 0; d < 2; d++) {
      const lx = xs[a] * scale * p.flip, ly = ys[d] * scale;
      hw = Math.max(hw, Math.abs(lx * c - ly * s));
      hh = Math.max(hh, Math.abs(lx * s + ly * c));
    }
    return { hw: hw, hh: hh };
  }
  function planPiece(p, i, tl) {
    const start = tl.intro + i * tl.stagger;
    const dists = [['left', p.x], ['right', W - p.x], ['top', p.y], ['bottom', H - p.y]];
    const minD = Math.min(p.x, W - p.x, p.y, H - p.y);
    const cands = dists.filter(function (d) { return d[1] <= minD + 0.5; });
    const edge = cands[Math.min(cands.length - 1, Math.floor(det(i, p.x, p.y, 3) * cands.length))][0];
    const sign = det(i, p.x, p.y, 5) < 0.5 ? -1 : 1;
    const tiltDeg = sign * (8 + 6 * det(i, p.x, p.y, 7));
    const rot0 = p.rot + tiltDeg * Math.PI / 180;
    const scale0 = p.scale * (0.88 + 0.12 * det(i, p.x, p.y, 11));
    const ext = pieceExtents(p, rot0, scale0);
    const margin = 60; // 화면 밖에서 완전히 벗어난 자리에서 출발
    let x0 = p.x, y0 = p.y;
    if (edge === 'left') x0 = -(ext.hw + margin);
    else if (edge === 'right') x0 = W + ext.hw + margin;
    else if (edge === 'top') y0 = -(ext.hh + margin);
    else y0 = H + ext.hh + margin;
    return { piece: p, start: start, edge: edge, rot0: rot0, scale0: scale0, x0: x0, y0: y0, tiltDeg: tiltDeg };
  }

  /* ---------- UI ---------- */
  function refresh() {
    if (!els) return;
    if (running) return;
    const n = MT.Stage && MT.Stage.state ? MT.Stage.state.pieces.length : 0;
    if (!isSupported()) {
      els.btnVideo.disabled = true;
      els.hint.textContent = '이 브라우저에서는 동영상 만들기를 쓸 수 없어요.';
      return;
    }
    if (!n) {
      els.btnVideo.disabled = true;
      els.hint.textContent = '먼저 조각을 하나 이상 놓아 주세요.';
      return;
    }
    els.btnVideo.disabled = false;
    els.hint.textContent = DEFAULT_HINT;
  }

  function clearResult() {
    if (videoUrl) { try { URL.revokeObjectURL(videoUrl); } catch (e) { /* noop */ } videoUrl = null; }
    videoFile = null;
    lastResult = null;
    if (els) {
      if (els.video) {
        try { els.video.pause(); } catch (e) { /* noop */ }
        els.video.removeAttribute('src');
        els.video.removeAttribute('poster');
        try { els.video.load(); } catch (e) { /* noop */ }
      }
      els.result.hidden = true;
      els.previewWrap.hidden = true;
      els.progress.hidden = true;
      els.panel.hidden = true;
    }
  }

  function stopStream(stream) {
    if (!stream) return;
    try {
      stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) { /* noop */ } });
    } catch (e) { /* noop */ }
  }

  function finishJobUi() {
    if (running) return;
    if (els) {
      els.progress.hidden = true;
      els.cancel.disabled = false;
    }
    refresh();
  }

  function cancel(quiet) {
    const j = job;
    if (!j) return;
    j.cancelled = true;
    if (j.raf) { cancelAnimationFrame(j.raf); j.raf = 0; }
    try { if (j.recorder && j.recorder.state !== 'inactive') j.recorder.stop(); } catch (e) { /* noop */ }
    stopStream(j.stream);
    job = null;
    running = false;
    if (els) {
      els.progress.hidden = true;
      els.result.hidden = true;
      els.previewWrap.hidden = true;
      els.panel.hidden = true;
    }
    refresh();
    if (!quiet) notify('동영상 만들기를 취소했어요');
  }

  function reset() {
    if (job) cancel(true);
    clearResult();
    if (els) refresh();
  }

  function fail(msg) {
    const j = job;
    if (j) {
      j.cancelled = true;
      if (j.raf) { cancelAnimationFrame(j.raf); j.raf = 0; }
      try { if (j.recorder && j.recorder.state !== 'inactive') j.recorder.stop(); } catch (e) { /* noop */ }
      stopStream(j.stream);
    }
    job = null;
    running = false;
    if (els) {
      els.progress.hidden = true;
      els.panel.hidden = true;
      els.result.hidden = true;
      els.previewWrap.hidden = true;
    }
    refresh();
    notify(msg || '영상을 만들지 못했어요');
  }

  /* ---------- 녹화 시작 ---------- */
  function start() {
    if (running) return;
    if (!isSupported()) { refresh(); notify('이 브라우저에서는 동영상 만들기를 쓸 수 없어요.'); return; }
    const Stage = MT.Stage;
    const P = MT.Patterns;
    const pieces = Stage.state.pieces;
    if (!pieces.length) { refresh(); notify('먼저 조각을 하나 이상 놓아 주세요.'); return; }

    clearResult();

    const renderCanvas = document.createElement('canvas');
    renderCanvas.width = W; renderCanvas.height = H;
    const rctx = renderCanvas.getContext('2d');

    // 바탕지(색·무늬·종이 질감)는 맨 처음 한 번만 그려 매 프레임 복사한다
    const bgCanvas = document.createElement('canvas');
    bgCanvas.width = W; bgCanvas.height = H;
    P.paintBackground(bgCanvas.getContext('2d'), Stage.state.bg, W, H);

    // 제자리에 놓인 조각 누적 레이어 — 이미 도착한 조각을 매 프레임 다시 그리지 않는다
    const settledCanvas = document.createElement('canvas');
    settledCanvas.width = W; settledCanvas.height = H;
    const settledCtx = settledCanvas.getContext('2d');

    const tl = timelineFor(pieces.length);
    const plans = pieces.map(function (p, i) { return planPiece(p, i, tl); });

    let stream;
    try { stream = renderCanvas.captureStream(FPS); }
    catch (e) { notify('이 브라우저에서는 동영상 만들기를 쓸 수 없어요.'); refresh(); return; }

    const mime = pickMime();
    let recorder;
    try {
      const opts = { videoBitsPerSecond: 8000000 };
      if (mime) opts.mimeType = mime;
      recorder = new MediaRecorder(stream, opts);
    } catch (e) {
      try { recorder = new MediaRecorder(stream); }
      catch (e2) { stopStream(stream); notify('이 브라우저에서는 동영상 만들기를 쓸 수 없어요.'); refresh(); return; }
    }

    const j = {
      cancelled: false, recorder: recorder, stream: stream, mime: mime,
      tl: tl, plans: plans, chunks: [], settledCount: 0, lastDraw: -1, lastPct: -1,
      raf: 0, t0: 0, renderCanvas: renderCanvas, poster: '',
      ctx: rctx, bgCanvas: bgCanvas, settledCanvas: settledCanvas, settledCtx: settledCtx,
    };

    function drawFrame(t) {
      rctx.setTransform(1, 0, 0, 1, 0, 0);
      rctx.globalAlpha = 1;
      rctx.drawImage(bgCanvas, 0, 0);
      // 도착한 조각은 순서대로 정착 레이어에 한 번씩 그린다
      while (j.settledCount < plans.length) {
        const pl = plans[j.settledCount];
        if (t >= pl.start + tl.glide) {
          Stage.drawPiece(settledCtx, pl.piece, null);
          j.settledCount++;
        } else break;
      }
      if (j.settledCount > 0) rctx.drawImage(settledCanvas, 0, 0);
      // 날아오는 중인 조각들 — 100% 불투명하게, 그림자만 살짝 띄워서
      for (let i = j.settledCount; i < plans.length; i++) {
        const pl = plans[i];
        if (t < pl.start) break;
        const u = Math.max(0, Math.min(1, (t - pl.start) / tl.glide));
        const e = 1 - Math.pow(1 - u, 3); // easeOutCubic
        const p = pl.piece;
        const pose = {
          x: pl.x0 + (p.x - pl.x0) * e,
          y: pl.y0 + (p.y - pl.y0) * e,
          rot: pl.rot0 + (p.rot - pl.rot0) * e,
          scale: pl.scale0 + (p.scale - pl.scale0) * e,
        };
        Stage.drawPiece(rctx, p, { pose: pose, flight: true });
      }
    }

    function updateProgress(t) {
      const pct = Math.max(0, Math.min(100, Math.floor((t / tl.total) * 100)));
      if (pct === j.lastPct) return;
      j.lastPct = pct;
      if (els) {
        els.fill.style.width = pct + '%';
        els.status.textContent = '영상 만드는 중… ' + pct + '%';
      }
    }

    function loop(now) {
      if (j.cancelled || job !== j) return;
      const t = (now - j.t0) / 1000;
      if (j.lastDraw < 0 || t - j.lastDraw >= (1 / FPS) - 0.006) {
        j.lastDraw = t;
        drawFrame(t);
        updateProgress(t);
      }
      if (t >= tl.total) {
        j.raf = 0;
        drawFrame(tl.total);
        updateProgress(tl.total);
        if (els) { els.fill.style.width = '100%'; els.status.textContent = '영상 만드는 중… 100%'; }
        try { j.poster = renderCanvas.toDataURL('image/png'); } catch (e) { j.poster = ''; }
        try { if (recorder.state !== 'inactive') recorder.stop(); } catch (e) { /* onstop에서 마무리 */ }
        return;
      }
      j.raf = requestAnimationFrame(loop);
    }

    function handleStop() {
      stopStream(j.stream);
      if (j.cancelled || job !== j) return;
      job = null;
      running = false;
      const mimeNow = (recorder && recorder.mimeType) || j.mime || 'video/webm';
      let blob;
      try { blob = new Blob(j.chunks, { type: mimeNow }); } catch (e) { blob = null; }
      if (!blob || !blob.size) {
        if (els) { els.progress.hidden = true; els.panel.hidden = true; }
        refresh();
        notify('영상을 만들지 못했어요');
        return;
      }
      showResult(blob, mimeNow, j);
    }

    recorder.ondataavailable = function (ev) {
      if (ev.data && ev.data.size) j.chunks.push(ev.data);
    };
    recorder.onerror = function () {
      if (j.cancelled || job !== j) return;
      fail('영상을 만들지 못했어요');
    };
    recorder.onstop = handleStop;

    // 들어오기 전 화면(빈 바탕지)을 먼저 한 프레임 그려 두고 녹화를 시작한다
    drawFrame(0);

    running = true;
    job = j;
    if (els) {
      els.btnVideo.disabled = true;
      els.panel.hidden = false;
      els.progress.hidden = false;
      els.previewWrap.hidden = true;
      els.result.hidden = true;
      els.fill.style.width = '0%';
      els.status.textContent = '영상 만드는 중… 0%';
      els.cancel.disabled = false;
      try { els.progress.scrollIntoView({ block: 'nearest' }); } catch (e) { /* noop */ }
    }

    try { recorder.start(500); } catch (e) {
      fail('영상을 만들지 못했어요');
      return;
    }
    j.t0 = performance.now();
    j.raf = requestAnimationFrame(loop);
  }

  /* ---------- 완성: 미리보기 · 저장/공유 ---------- */
  function showResult(blob, mimeNow, j) {
    const isMp4 = /mp4/i.test(mimeNow);
    const ext = isMp4 ? 'mp4' : 'webm';
    const baseMime = isMp4 ? 'video/mp4' : 'video/webm';
    if (videoUrl) { try { URL.revokeObjectURL(videoUrl); } catch (e) { /* noop */ } }
    videoUrl = URL.createObjectURL(blob);
    let file = null;
    try { file = new File([blob], 'snip-snip.' + ext, { type: baseMime }); } catch (e) { file = null; }
    videoFile = file;
    lastResult = { blob: blob, mime: mimeNow, ext: ext, size: blob.size, duration: j.tl.total, pieces: j.tl.n };

    const v = els.video;
    try { v.pause(); } catch (e) { /* noop */ }
    v.removeAttribute('src');
    v.controls = true;
    v.playsInline = true;
    v.muted = true;
    v.loop = true;
    v.poster = j.poster || '';
    // src를 넣으면 브라우저가 알아서 불러온다 — 곱바로 load()를 또 부르면 첫 요청이 끊겨 버린다
    v.src = videoUrl;

    els.format.textContent = (isMp4 ? 'MP4' : 'WebM') + ' · 약 ' + Math.round(j.tl.total) + '초';
    const canShare = !!(file && navigator.canShare && navigator.share && navigator.canShare({ files: [file] }));
    if (canShare) {
      els.shareBtn.hidden = false;
      els.downloadLink.hidden = true;
    } else {
      els.shareBtn.hidden = true;
      els.downloadLink.hidden = false;
      els.downloadLink.href = videoUrl;
      els.downloadLink.download = 'snip-snip.' + ext;
    }

    els.panel.hidden = false;
    els.progress.hidden = true;
    els.previewWrap.hidden = false;
    els.result.hidden = false;
    refresh();
    try { els.panel.scrollIntoView({ block: 'nearest' }); } catch (e) { /* noop */ }
    notify('동영상이 완성됐어요');
  }

  function doShare() {
    if (!videoFile) return;
    const res = navigator.share({ files: [videoFile], title: 'Snip Snip' });
    if (!res || !res.then) return;
    res.then(function () {
      notify('사진첩에 저장하거나 공유할 수 있어요');
    }).catch(function (err) {
      if (err && err.name === 'AbortError') return;
      // 공유 창을 못 열면 바로 저장할 수 있게 다운로드 링크를 함께 보여 준다
      if (els && videoUrl && videoFile) {
        els.downloadLink.hidden = false;
        els.downloadLink.href = videoUrl;
        els.downloadLink.download = 'snip-snip.' + (/mp4/i.test(videoFile.type) ? 'mp4' : 'webm');
      }
      notify('공유 창을 열지 못했어요. 저장 버튼으로 내려받아 주세요');
    });
  }

  function init(opts) {
    opts = opts || {};
    if (opts.toast) notify = opts.toast;
    els = {
      btnVideo: $('btn-video'),
      hint: $('video-hint'),
      panel: $('video-panel'),
      video: $('video-preview'),
      previewWrap: $('video-preview-wrap'),
      progress: $('video-progress'),
      fill: $('video-progress-fill'),
      status: $('video-status'),
      cancel: $('video-cancel'),
      result: $('video-result'),
      format: $('video-format'),
      shareBtn: $('btn-video-save'),
      downloadLink: $('video-download'),
    };
    if (!els.btnVideo) return;
    els.btnVideo.addEventListener('click', start);
    els.cancel.addEventListener('click', function () { cancel(false); });
    els.shareBtn.addEventListener('click', doShare);
    // 미리보기에는 완성 작품 포스터가 서 있고, 재생을 누르면 처음(빈 바탕지)부터 다시 돈다
    refresh();
  }

  MT.VideoExport = {
    init: init, reset: reset, refresh: refresh, start: start,
    cancel: cancel, cancelQuiet: function () { cancel(true); },
    isSupported: isSupported, pickMime: pickMime, timelineFor: timelineFor,
    debugPlans: function () {
      const pieces = MT.Stage ? MT.Stage.state.pieces : [];
      const tl = timelineFor(pieces.length);
      return {
        timeline: tl,
        plans: pieces.map(function (p, i) {
          const pl = planPiece(p, i, tl);
          return {
            i: i, edge: pl.edge, tiltDeg: pl.tiltDeg, rot0: pl.rot0, scale0: pl.scale0,
            x0: pl.x0, y0: pl.y0, start: pl.start,
            x: p.x, y: p.y, rot: p.rot, scale: p.scale, bbox: p.bbox,
          };
        }),
      };
    },
    getState: function () {
      return {
        running: running,
        supported: isSupported(),
        mime: job ? ((job.recorder && job.recorder.mimeType) || job.mime) : (lastResult ? lastResult.mime : ''),
        total: job ? job.tl.total : (lastResult ? lastResult.duration : 0),
        pieces: job ? job.tl.n : (lastResult ? lastResult.pieces : (MT.Stage ? MT.Stage.state.pieces.length : 0)),
        blobSize: lastResult ? lastResult.size : 0,
        ext: lastResult ? lastResult.ext : '',
        videoUrl: videoUrl || '',
      };
    },
  };
})();

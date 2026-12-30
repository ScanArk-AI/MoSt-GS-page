'use strict';

const $ = (selector, parent = document) => parent.querySelector(selector);
const all = (selector, parent = document) => Array.from(parent.querySelectorAll(selector));
// Both paper links use the same release setting. Leave them inactive until publication.
function setPaperLinks(url) {
  if (!url) return;
  try {
    const target = new URL(url);
    if (target.protocol !== 'https:' || !['arxiv.org','www.arxiv.org'].includes(target.hostname)
        || !/^\/(abs|pdf)\/.+/.test(target.pathname)) return;
    for (const link of all('[data-paper]')) {
      link.href = target.href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.removeAttribute('aria-disabled');
      link.removeAttribute('title');
    }
    const citation = document.createElement('meta');
    citation.name = 'citation_pdf_url';
    citation.content = target.href.replace('/abs/', '/pdf/');
    document.head.append(citation);
  } catch { /* An incomplete release setting must not affect the demos. */ }
}
setPaperLinks(window.MOST_GS_ARXIV?.trim());
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const players = [];
const autoPlayOK = () => !reducedMotion.matches && !navigator.connection?.saveData;
const clamp = (n, end) => Math.max(0, Math.min(n, end));

function setIcon(button, id, label) {
  $('use', button).setAttribute('href', '#' + id);
  button.setAttribute('aria-label', label);
  button.title = label;
}

function fullscreenActive(root) {
  return document.fullscreenElement === root || root.classList.contains('immersive');
}
function refreshFullscreen() {
  for (const player of players) {
    const active = fullscreenActive(player.root);
    setIcon($('.fullscreen', player.root), active ? 'shrink' : 'expand', active ? 'Exit fullscreen' : 'Enter fullscreen');
    player.sync();
  }
}
async function toggleFullscreen(root) {
  if (document.fullscreenElement) return document.exitFullscreen();
  if (!root.classList.contains('immersive') && root.requestFullscreen) {
    try {
      await root.requestFullscreen();
      return;
    } catch { /* Preserve the comparison labels on browsers without element fullscreen. */ }
  }
  root.classList.toggle('immersive');
  refreshFullscreen();
}
document.addEventListener('fullscreenchange', refreshFullscreen);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('.immersive')) {
    $('.immersive').classList.remove('immersive');
    refreshFullscreen();
  }
});

// A single video contains the twelve synchronized cells for each sequence.
// The source clips show 0.800 s of physical time at quarter speed, with a final hold.
function makePlayer(root) {
  const isComparison = root.dataset.player === 'comparison';
  const video = $('video', root);
  const controls = $('.transport', root);
  const toggle = $('.toggle', root);
  const timeline = $('input', root);
  const clock = $('.time span', root);
  const speed = $('.speed', root);
  const errorBox = $('.video-error', root);
  const frameCount = Number(timeline.max);
  const speeds = ['¼×', '½×', '1×', '⅛×'];
  const videoRates = [1, 2, 4, .5];
  let rateIndex = 0;
  let visible = false, userChoice = null, scrubbing = false, loading = false;
  let animation = 0, readyPosition = isComparison ? 85 : 0;
  let queuePlay = false, firstVisit = true, generation = 0;

  function paintFrame(n) {
    const frame = clamp(n, frameCount);
    timeline.value = frame;
    timeline.style.setProperty('--percent', (frame * 100 / frameCount) + '%');
    clock.textContent = isComparison ? (frame / 120).toFixed(3) : '0:' + String(Math.floor(frame / 30)).padStart(2, '0');
    timeline.setAttribute('aria-valuetext', isComparison ? clock.textContent + ' seconds' : (frame / 30).toFixed(2) + ' seconds');
  }
  function updateFrame() {
    if (!scrubbing && video.readyState >= 1) paintFrame(Math.round(video.currentTime * 30));
  }
  function tick() {
    if (video.paused) return;
    updateFrame();
    animation = requestAnimationFrame(tick);
  }
  function updateToggle() {
    const playing = !video.paused;
    if (!playing) updateFrame();
    setIcon(toggle, playing ? 'pause' : 'play', playing ? 'Pause' : 'Play');
    cancelAnimationFrame(animation);
    if (playing) tick();
  }
  function requestPlay() {
    if (queuePlay || !video.paused || !errorBox.hidden) return;
    const token = generation;
    queuePlay = true;
    video.play().catch(e => {
      if (token !== generation || e.name === 'AbortError') return;
      if (e.name === 'NotAllowedError') userChoice = false;
      if (e.name === 'NotSupportedError') errorBox.hidden = false;
      updateToggle();
    }).finally(() => { if (token === generation) queuePlay = false; });
  }
  function sync() {
    const present = fullscreenActive(root) || (visible && !document.fullscreenElement && !$('.immersive'));
    const canShow = present && !document.hidden && !$('dialog[open]');
    const wanted = userChoice ?? autoPlayOK();
    if (canShow && wanted && !scrubbing) {
      if (firstVisit && video.readyState === 0) readyPosition = 0;
      firstVisit = false;
      requestPlay();
    } else {
      video.pause();
    }
  }
  function manualToggle() {
    userChoice = video.paused;
    if (userChoice) {
      if (firstVisit) readyPosition = 0;
      firstVisit = false;
      requestPlay();
    } else video.pause();
  }
  function setTime(frame) {
    firstVisit = false;
    readyPosition = clamp(frame, frameCount);
    paintFrame(readyPosition);
    if (video.readyState >= 1) {
      video.currentTime = readyPosition / 30;
    } else if (!loading) {
      loading = true;
      video.preload = 'auto';
      video.load();
    }
  }
  function loadCase(slug, title) {
    const resume = userChoice ?? autoPlayOK();
    generation += 1;
    queuePlay = false;
    const frame = resume ? 0 : Number(timeline.value);
    video.pause();
    errorBox.hidden = true;
    video.poster = 'assets/images/' + slug + '-poster.webp';
    video.setAttribute('aria-label', title + '. Reference, MonoPhysics and MoSt-GS compared at the same time.');
    for (const source of all('source', video)) {
      const ext = source.type.split('/')[1];
      source.src = 'assets/video/' + slug + '.' + ext;
    }
    $('a', errorBox).href = 'assets/video/' + slug + '.mp4';
    readyPosition = frame;
    firstVisit = false;
    loading = true;
    video.preload = 'auto';
    video.load();
    paintFrame(frame);
    sync();
  }
  video.muted = true;
  video.controls = false;
  controls.hidden = false;
  root.classList.add('enhanced');
  paintFrame(readyPosition);
  video.addEventListener('loadedmetadata', () => {
    loading = false;
    video.playbackRate = videoRates[rateIndex];
    if (readyPosition > 0) video.currentTime = readyPosition / 30;
    updateFrame();
  });
  ['pause', 'play', 'emptied', 'ended'].forEach(name => video.addEventListener(name, updateToggle));
  video.addEventListener('seeked', updateFrame);
  video.addEventListener('error', () => { errorBox.hidden = false; });
  const lastSource = $('source:last-of-type', video);
  lastSource.addEventListener('error', () => { if (video.networkState === 3) errorBox.hidden = false; });
  video.addEventListener('click', manualToggle);
  toggle.addEventListener('click', manualToggle);
  $('.fullscreen', root).addEventListener('click', () => toggleFullscreen(root));
  if (speed) speed.addEventListener('click', () => {
    rateIndex = (rateIndex + 1) % videoRates.length;
    video.defaultPlaybackRate = video.playbackRate = videoRates[rateIndex];
    speed.textContent = speeds[rateIndex];
    speed.setAttribute('aria-label', 'Playback speed, ' + (videoRates[rateIndex] / 4) + ' times real time');
  });
  function stopScrub() {
    if (!scrubbing) return;
    scrubbing = false;
    sync();
  }
  timeline.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    scrubbing = true;
    video.pause();
    timeline.setPointerCapture(e.pointerId);
  });
  ['pointerup', 'pointercancel', 'lostpointercapture', 'blur'].forEach(name => timeline.addEventListener(name, stopScrub));
  timeline.addEventListener('input', () => setTime(Number(timeline.value)));
  timeline.addEventListener('keydown', e => {
    if (e.key.startsWith('Arrow') || ['Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) {
      userChoice = false;
      video.pause();
    }
  });
  const keyScope = isComparison ? root.parentElement : root;
  keyScope.addEventListener('keydown', e => {
    if (e.target.closest('button,input,a') || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.code === 'Space') { e.preventDefault(); manualToggle(); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      userChoice = false;
      video.pause();
      setTime(Number(timeline.value) + (e.key === 'ArrowRight' ? 1 : -1));
    }
    if (e.key.toLowerCase() === 'f') toggleFullscreen(root);
  });

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio > .12;
      sync();
    }, {threshold:[0,.12,.25]});
    observer.observe(root);
  } else { visible = true; }
  return {root, sync, loadCase};
}

for (const root of all('.player')) players.push(makePlayer(root));
const comparison = players[0];
document.addEventListener('visibilitychange', () => players.forEach(p => p.sync()));
reducedMotion.addEventListener?.('change', () => players.forEach(p => p.sync()));

const tabs = all('[role=tab]');
function selectSequence(tab) {
  if (tab.getAttribute('aria-selected') === 'true') return;
  for (const item of tabs) {
    item.setAttribute('aria-selected', String(item === tab));
    item.tabIndex = item === tab ? 0 : -1;
  }
  $('#comparison').setAttribute('aria-labelledby', tab.id);
  const scale = $('#color-key img');
  scale.src = 'assets/images/' + tab.dataset.sequence + '-scale.png';
  scale.alt = 'Reference stress from 0 to ' + tab.dataset.maximum + ' kPa. RGB MAE from 0 to 1.';
  comparison.loadCase(tab.dataset.sequence, tab.innerText.trim().replace(/\s*\n\s*/g, ', '));
}
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => selectSequence(tab));
  tab.addEventListener('keydown', e => {
    const step = getComputedStyle($('.sequences')).gridTemplateColumns.split(' ').length;
    const keys = {ArrowRight:i+1, ArrowLeft:i-1, ArrowUp:i-step, ArrowDown:i+step, Home:0, End:tabs.length-1};
    if (!(e.key in keys) || (step === tabs.length && ['ArrowUp','ArrowDown'].includes(e.key))) return;
    e.preventDefault();
    const next = tabs[(keys[e.key]+tabs.length)%tabs.length];
    next.focus();
    selectSequence(next);
  });
});

for (const op of all('[data-dialog]')) {
  const panel = document.getElementById(op.dataset.dialog);
  op.addEventListener('click', e => {
    if (!panel.showModal) return;
    e.preventDefault();
    panel.showModal();
    players.forEach(player => player.sync());
  });
  $('.dismiss', panel).addEventListener('click', () => panel.close());
  panel.addEventListener('click', e => {
    if (e.target !== panel) return;
    const b = panel.getBoundingClientRect();
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) panel.close();
  });
  panel.addEventListener('close', () => players.forEach(player => player.sync()));
}

const zoom = $('#zoom');
zoom.addEventListener('click', e => {
  const pan = $('.pan'), area = zoom.getBoundingClientRect();
  const x = e.detail ? (e.clientX - area.x)/area.width : .5;
  const y = e.detail ? (e.clientY - area.y)/area.height : .5;
  const large = zoom.classList.toggle('large');
  zoom.setAttribute('aria-label', large ? 'Zoom out' : 'Zoom in');
  pan.scrollTo(x * zoom.offsetWidth - pan.clientWidth/2, y * zoom.offsetHeight - pan.clientHeight/2);
});
$('#enlarged').addEventListener('close', () => {
  zoom.classList.remove('large');
  zoom.setAttribute('aria-label','Zoom in');
});
let resetCopy;
$('#copy-bib').addEventListener('click', async () => {
  const source = $('#citation code');
  const label = $('#copy-bib span');
  let ok = false;
  try {
    await navigator.clipboard.writeText(source.textContent);
    ok = true;
  } catch {
    const range = document.createRange();
    range.selectNodeContents(source);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    try { ok = document.execCommand('copy'); } catch { /* The citation stays selected. */ }
    if (ok) selection.removeAllRanges();
  }
  label.textContent = ok ? 'Copied' : 'Selected — copy manually';
  clearTimeout(resetCopy);
  resetCopy = setTimeout(() => { label.textContent = 'Copy BibTeX'; }, 2300);
});

// タイトル画面のタップ時に、音と全画面表示を有効にする。
const $ = id => document.getElementById(id);
export const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
export const lite = new URLSearchParams(location.search).get('lite') === '1';

export let ac = null;
export function audio() { if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { ac = null; } } if (ac && ac.state === 'suspended') ac.resume(); return ac; }

const screenRoot = document.documentElement;
const fullscreenButton = $('fullscreen');
const installed = () => navigator.standalone ||
  matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches ||
  window.Capacitor?.isNativePlatform();
const inFullscreen = () => document.fullscreenElement || document.webkitFullscreenElement;
const canExpand = () => (document.fullscreenEnabled && screenRoot.requestFullscreen) ||
  (document.webkitFullscreenEnabled && screenRoot.webkitRequestFullscreen);

function syncScreen() {
  const active = inFullscreen();
  fullscreenButton.hidden = !!active || !!installed() || !canExpand();
  $('screenHint').hidden = !!active || !!installed() || !!canExpand();
}

export async function expandScreen() {
  if (inFullscreen() || installed() || !canExpand()) return;
  try {
    if (document.fullscreenEnabled && screenRoot.requestFullscreen) {
      await screenRoot.requestFullscreen({ navigationUI: 'hide' });
    } else {
      await screenRoot.webkitRequestFullscreen();
    }
  } catch {
    $('screenHint').hidden = false;
    return;
  }
  if (isTouch && inFullscreen()) {
    try { await screen.orientation?.lock?.('landscape'); } catch { /* 端末の向きに追従 */ }
  }
}

fullscreenButton.onclick = expandScreen;
document.addEventListener('fullscreenchange', syncScreen);
document.addEventListener('webkitfullscreenchange', syncScreen);
syncScreen();

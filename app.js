// The install button, offline use, and the visitor count.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

const install = document.getElementById('install');
let offer = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer = e; install.hidden = false; });
addEventListener('appinstalled', () => { install.hidden = true; });
install.addEventListener('click', async () => { if (!offer) return; offer.prompt(); await offer.userChoice; offer = null; install.hidden = true; });

// Once a day, a random number, so I can count visitors. Nothing you type is sent.
const KEY = 'stackly-desk-count';
const toggle = document.getElementById('count-toggle');
let saved = {};
try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
const refused = navigator.doNotTrack === '1' || navigator.globalPrivacyControl === true;
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch {} };
const label = () => { toggle.textContent = refused || saved.off ? 'Counting is off' : 'Turn counting off'; toggle.disabled = refused; };
toggle.addEventListener('click', () => { saved.off = !saved.off; save(); label(); });
label();
// Only the published site counts, and only after the notice has been on screen for a while.
if (location.hostname === 'stackly-desk.vercel.app') setTimeout(() => {
  const day = new Date().toISOString().slice(0, 10);
  if (refused || saved.off || saved.day === day || !navigator.sendBeacon) return;
  saved.id ||= crypto.randomUUID();
  saved.day = day;
  save();
  const os = /android/i.test(navigator.userAgent) ? 'android' : /mac|iphone|ipad/i.test(navigator.userAgent) ? 'mac' : /linux/i.test(navigator.userAgent) ? 'linux' : 'windows';
  navigator.sendBeacon('https://vqpaedwnplaidxbchcww.supabase.co/functions/v1/track', JSON.stringify({ p: 'stackly-desk', k: 'user', id: saved.id, os }));
}, 10000);

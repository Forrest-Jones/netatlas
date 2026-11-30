export const $ = (s, r = document) => r.querySelector(s);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmt = (n) => (n == null ? '—' : Number(n).toLocaleString('en-US'));
export const short = (n) => (n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(n >= 1e4 ? 0 : 1) + 'k' : String(n));
export const bw = (b) => { const bits = b * 8; return bits >= 1e9 ? (bits / 1e9).toFixed(1) + ' Gbit/s' : bits >= 1e6 ? (bits / 1e6).toFixed(0) + ' Mbit/s' : (bits / 1e3).toFixed(0) + ' kbit/s'; };
export const flag = (cc) => (!cc || cc.length !== 2 || cc === '??' ? '🏳️' : String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0))));
const cache = new Map();
export async function getJSON(url, { timeout = 15000, headers } = {}) {
  if (cache.has(url)) return cache.get(url);
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    cache.set(url, j);
    return j;
  } finally { clearTimeout(t); }
}
export const data = (f) => getJSON(new URL(`data/${f}`, document.baseURI).href, { timeout: 60000 });
let toastT;
export function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 3500); }
// URL state lives in the hash: #view=backbone&as=13335
export function readState() { return Object.fromEntries(new URLSearchParams(location.hash.slice(1))); }
export function writeState(patch, push = false) {
  const s = { ...readState(), ...patch };
  for (const k of Object.keys(s)) if (s[k] == null || s[k] === '') delete s[k];
  const h = '#' + new URLSearchParams(s).toString();
  if (h !== location.hash) history[push ? 'pushState' : 'replaceState'](null, '', h);
}

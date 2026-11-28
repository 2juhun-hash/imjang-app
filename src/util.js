export const $ = (s, r = document) => r.querySelector(s);

// 안전한 DOM 생성: h('div.cls', {onclick}, child...)
export function h(tag, attrs, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v; // 내부 고정 문자열(아이콘)에만 사용
    else if (k === 'value' || (k in el && k !== 'list' && typeof v !== 'string')) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return el;
}

export const PYEONG = 3.3058;
export const toPyeong = m2 => (m2 ? Math.round((m2 / PYEONG) * 10) / 10 : null);

// 만원 단위 → "3억 2,000만"
export function won(man) {
  if (man == null || man === '' || isNaN(man)) return '';
  man = Number(man);
  const eok = Math.floor(man / 10000);
  const rest = Math.round(man % 10000);
  if (eok && rest) return `${eok}억 ${rest.toLocaleString()}만`;
  if (eok) return `${eok}억`;
  return `${rest.toLocaleString()}만`;
}

export function priceLabel(p) {
  if (p.deal === '월세') return [won(p.deposit), p.rent ? `${p.rent}` : ''].filter(Boolean).join(' / ');
  if (p.deal === '전세') return won(p.deposit || p.price);
  return won(p.price);
}

export const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

export function toast(msg, ms = 2400) {
  let t = document.getElementById('toast');
  if (!t) { t = h('div', { id: 'toast', role: 'status' }); document.body.append(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove('show'), ms);
}

// 페이지 안 확인창 (confirm() 대신)
export function ask(message, okLabel = '확인', danger = false) {
  return new Promise(resolve => {
    const close = v => { back.remove(); resolve(v); };
    const back = h('div.sheet-back', { onclick: e => e.target === back && close(false) },
      h('div.sheet',
        h('p.sheet-msg', message),
        h('div.row-btns',
          h('button.btn.ghost', { onclick: () => close(false) }, '취소'),
          h(`button.btn${danger ? '.danger' : '.primary'}`, { onclick: () => close(true) }, okLabel))));
    document.body.append(back);
  });
}

// 사진 축소 (원본 그대로 저장하면 휴대폰 용량이 금방 찹니다)
export async function compressImage(file, max = 1920, quality = 0.82) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return new Promise(r => c.toBlob(r, 'image/jpeg', quality));
}

export function getPosition(timeout = 12000) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('이 기기는 위치를 지원하지 않습니다.'));
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }),
      e => reject(new Error(e.code === 1 ? '위치 권한이 꺼져 있습니다. 브라우저 설정에서 위치를 허용하세요.' : '현재 위치를 찾지 못했습니다.')),
      { enableHighAccuracy: true, timeout, maximumAge: 30000 });
  });
}

// 좌표 → 주소 (OpenStreetMap Nominatim, 무료)
export async function reverseGeocode(lat, lng) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&accept-language=ko`);
    if (!r.ok) return '';
    const j = await r.json();
    const a = j.address || {};
    const parts = [a.province || a.state, a.city, a.borough || a.county, a.suburb || a.quarter || a.village || a.town, a.road, a.house_number]
      .filter(Boolean);
    const line = [...new Set(parts)].join(' ');
    return line || j.display_name || '';
  } catch { return ''; }
}

export async function geocode(q) {
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(q)}&countrycodes=kr&limit=5&accept-language=ko`);
  if (!r.ok) return [];
  return (await r.json()).map(x => ({ name: x.display_name, lat: +x.lat, lng: +x.lon }));
}

export const fmtDur = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const fmtSize = b => (b > 1048576 ? `${(b / 1048576).toFixed(1)}MB` : `${Math.ceil(b / 1024)}KB`);

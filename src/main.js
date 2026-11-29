import './style.css';
import { loadKakao, hasKakaoKey, LL, kakaoAddress, kakaoSearch } from './kakao.js';
import JSZip from 'jszip';
import * as db from './db.js';
import { I } from './icons.js';
import { settings } from './settings.js';
import { transcribe, summarize, testOpenAI, testAnthropic, analyzeDoc, synthesizeAuction, AI_MODES } from './ai.js';
import { reportBlocks, reportText, reportPdf } from './share.js';
import {
  $, h, won, priceLabel, toPyeong, PYEONG, today, toast, ask, compressImage,
  getPosition, reverseGeocode, fmtDur, fmtSize,
} from './util.js';

const TYPES = ['아파트', '빌라', '오피스텔', '단독/다가구', '상가', '토지', '기타'];
const DEALS = ['매매', '전세', '월세', '경매', '공매'];
const STATUSES = ['관심', '검토중', '보류', '제외', '계약'];
const DIRS = ['남향', '남동향', '남서향', '동향', '서향', '북향', '북동향', '북서향'];
const TAGS = ['역세권', '초품아', '학원가', '대단지', '평지', '언덕', '주차여유', '주차부족', '채광좋음', '소음', '조망', '수리필요', '올수리', '신축', '재건축기대', '상권', '공원'];
const STATUS_CLS = { 관심: 's-like', 검토중: 's-review', 보류: 's-hold', 제외: 's-out', 계약: 's-done' };

const view = $('#view');
const mapWrap = $('#mapwrap');
let urls = [];
const url = blob => { const u = URL.createObjectURL(blob); urls.push(u); return u; };
const icon = (name, label) => h('span.ic', { html: I[name], title: label });

/* ================= 홈 화면 아이콘 (앱 설치) ================= */

const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let installPrompt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; });
window.addEventListener('appinstalled', () => { installPrompt = null; toast('홈 화면에 임장노트를 추가했습니다'); });

const SHARE_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';

async function openInstall() {
  if (isStandalone()) return toast('이미 홈 화면 아이콘으로 실행 중입니다');
  if (installPrompt) {
    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
      installPrompt = null;
      return;
    } catch { /* 설치 창을 못 띄우면 아래 안내로 */ }
  }
  const inApp = /KAKAOTALK|NAVER|Instagram|FBAN|Line\//i.test(navigator.userAgent);
  const step = (n, ...kids) => h('li', h('span.step-n', n), h('div', ...kids));
  const iosChrome = isIOS && /CriOS/.test(navigator.userAgent);
  const steps = iosChrome
    ? [
      step(1, '주소창 오른쪽 ', h('span.inline-ic', { html: SHARE_ICON }), h('b', ' 공유'), ' 버튼을 누릅니다. (안 보이면 아래쪽 ⋯ → 공유)'),
      step(2, '목록에서 ', h('b', '홈 화면에 추가'), '를 누릅니다.'),
      step(3, '오른쪽 위 ', h('b', '추가'), '를 누르면 홈 화면에 임장노트 아이콘이 생깁니다.'),
    ]
    : isIOS
    ? [
      inApp ? step(0, h('b', '먼저 Safari로 여세요. '), '카카오톡 등에서 열었다면 오른쪽 아래(또는 ⋯) 메뉴의 "Safari로 열기"를 누릅니다.') : null,
      step(1, '화면 아래쪽 ', h('span.inline-ic', { html: SHARE_ICON }), h('b', ' 공유'), ' 버튼을 누릅니다.'),
      step(2, '목록을 위로 올려 ', h('b', '홈 화면에 추가'), '를 누릅니다.'),
      step(3, '오른쪽 위 ', h('b', '추가'), '를 누르면 홈 화면에 임장노트 아이콘이 생깁니다.'),
    ]
    : [
      inApp ? step(0, h('b', '먼저 Chrome으로 여세요. '), '메뉴(⋮)에서 "다른 브라우저로 열기"를 누릅니다.') : null,
      step(1, 'Chrome 오른쪽 위 ', h('b', '⋮ 메뉴'), '를 누릅니다.'),
      step(2, h('b', '홈 화면에 추가'), ' 또는 ', h('b', '앱 설치'), '를 누릅니다.'),
      step(3, h('b', '설치'), '를 누르면 홈 화면에 임장노트 아이콘이 생깁니다.'),
    ];
  const close = () => back.remove();
  const back = h('div.sheet-back', { onclick: e => e.target === back && close() },
    h('div.sheet.install',
      h('div.install-head', h('img', { src: './icon-192.png', alt: '' }), h('div', h('b', '임장노트를 홈 화면에'), h('small.muted', '아이콘을 누르면 앱처럼 전체 화면으로 열립니다'))),
      h('ol.steps', steps),
      h('p.muted.small', '홈 화면 앱은 브라우저와 저장 공간이 따로입니다. 브라우저에서 저장한 기록이 있다면 설정 → 전체 백업 후 앱에서 불러오세요.'),
      h('button.btn.primary.block', { onclick: close }, '확인')));
  document.body.append(back);
}

function installBanner() {
  let dismissed = false;
  try { dismissed = localStorage.getItem('imjang.installDismissed') === '1'; } catch {}
  if (isStandalone() || dismissed) return null;
  const bar = h('div.install-banner',
    h('img', { src: './icon-192.png', alt: '' }),
    h('div', h('b', '홈 화면에 아이콘 추가'), h('small', '현장에서 바로 열 수 있어요')),
    h('button.btn.primary.sm', { onclick: openInstall }, '방법 보기'),
    h('button.icon-btn', { 'aria-label': '닫기', html: I.x, onclick: () => { try { localStorage.setItem('imjang.installDismissed', '1'); } catch {} bar.remove(); } }));
  return bar;
}

/* ================= 라우터 ================= */

async function route() {
  urls.forEach(URL.revokeObjectURL); urls = [];
  const [name, id] = location.hash.replace(/^#/, '').split('/');
  const isMap = !name || name === 'map';
  mapWrap.hidden = !isMap;
  view.hidden = isMap;
  document.querySelectorAll('.tabbar a').forEach(a => a.classList.toggle('on', a.dataset.tab === (isMap ? 'map' : name)));
  document.body.dataset.view = isMap ? 'map' : name;
  view.replaceChildren();
  window.scrollTo(0, 0);
  try {
    if (isMap) await showMap();
    else if (name === 'list') await renderList();
    else if (name === 'p') await renderDetail(id);
    else if (name === 'new') await renderEdit(null);
    else if (name === 'edit') await renderEdit(id);
    else if (name === 'settings') renderSettings();
    else location.hash = '#map';
  } catch (e) {
    console.error(e);
    view.append(h('p.empty', `화면을 여는 중 문제가 생겼습니다: ${e.message}`));
  }
}
window.addEventListener('hashchange', route);

/* ================= 지도 (카카오맵) ================= */

let map, meOverlay, popOverlay, pinOverlays = [];
let pendingPin = null;

function kakaoSetupCard(err) {
  return h('div.map-setup',
    h('b', err && err.message !== 'NO_KEY' ? '카카오맵을 열지 못했습니다' : '카카오맵 연결이 필요합니다'),
    err && err.message !== 'NO_KEY' ? h('p.small', err.message) : null,
    h('ol.small',
      h('li', 'developers.kakao.com 로그인 → 내 애플리케이션 → 애플리케이션 추가'),
      h('li', '앱 → 플랫폼 키 → JavaScript 키 → JavaScript SDK 도메인에 이 앱 주소 등록'),
      h('li', '카카오맵 → 사용 설정 → 상태 ON'),
      h('li', '앱 키의 "JavaScript 키"를 복사해 설정 화면에 붙여넣기')),
    h('a.btn.primary', { href: '#settings' }, '설정으로 가기'));
}

// 길게 누르기(휴대폰) / 우클릭(PC) → 그 자리에 새 물건
function bindLongPress(k, m, el, cb) {
  let t = null, start = null;
  const cancel = () => { clearTimeout(t); t = null; };
  el.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) return cancel();
    const r = el.getBoundingClientRect();
    start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    const pt = new k.maps.Point(start.x - r.left, start.y - r.top);
    t = setTimeout(() => { t = null; cb(m.getProjection().coordsFromContainerPoint(pt)); }, 650);
  }, { passive: true });
  el.addEventListener('touchmove', e => { if (start && Math.hypot(e.touches[0].clientX - start.x, e.touches[0].clientY - start.y) > 10) cancel(); }, { passive: true });
  el.addEventListener('touchend', cancel);
  k.maps.event.addListener(m, 'rightclick', e => cb(e.latLng));
}

function showPop(k, pos, content) {
  popOverlay?.setMap(null);
  popOverlay = new k.maps.CustomOverlay({ position: pos, content: h('div.pop', content), yAnchor: 1, zIndex: 10, clickable: true });
  popOverlay.setMap(map);
}

async function initMap() {
  if (map) return window.kakao;
  const k = await loadKakao();
  const last = settings.get('lastView') || { lat: 37.5665, lng: 126.978, level: 7 };
  const el = $('#map');
  map = new k.maps.Map(el, { center: LL(last.lat, last.lng), level: last.level || 7 });
  k.maps.event.addListener(map, 'idle', () => {
    const c = map.getCenter();
    settings.set('lastView', { lat: c.getLat(), lng: c.getLng(), level: map.getLevel() });
  });
  k.maps.event.addListener(map, 'click', e => {
    popOverlay?.setMap(null);
    if (rvMode) openRoadview(e.latLng.getLat(), e.latLng.getLng());
  });
  bindLongPress(k, map, el, latlng => {
    showPop(k, latlng, h('div.pop-card',
      h('b', '여기에 물건을 추가할까요?'),
      h('button.btn.primary.sm', { onclick: () => { pendingPin = { lat: latlng.getLat(), lng: latlng.getLng() }; location.hash = '#new'; } }, '새 물건 등록')));
  });

  // 검색
  const input = h('input', { id: 'map-q', type: 'search', placeholder: '주소, 단지명, 장소, 내 물건 검색', enterkeyhint: 'search' });
  const results = h('ul.map-results');
  const go = (lat, lng) => { results.replaceChildren(); input.blur(); map.setLevel(3); map.setCenter(LL(lat, lng)); };
  const search = h('form.map-search', {
    onsubmit: async e => {
      e.preventDefault();
      const q = input.value.trim();
      if (!q) return results.replaceChildren();
      results.replaceChildren(h('li.muted', '찾는 중…'));
      const props = (await db.allProps()).filter(p => p.lat != null && `${p.name} ${p.address} ${p.caseNo || ''}`.includes(q));
      const places = await kakaoSearch(q).catch(() => []);
      results.replaceChildren(
        ...props.map(p => h('li', { onclick: () => go(p.lat, p.lng) }, h('b', p.name || '이름 없음'), h('small.tag', '내 물건'))),
        ...places.map(x => h('li', { onclick: () => go(x.lat, x.lng) }, h('b', x.name), x.sub ? h('small.muted', x.sub) : null)));
      if (!props.length && !places.length) results.replaceChildren(h('li.muted', '검색 결과가 없습니다.'));
    },
  }, icon('search'), input);
  mapWrap.append(h('div.map-top', search, results));

  // 지도 종류: 스카이뷰, 지적편집도
  const T = k.maps.MapTypeId;
  const sky = h('button.map-chip', { onclick: () => { const on = sky.classList.toggle('on'); map.setMapTypeId(on ? T.HYBRID : T.ROADMAP); } }, '스카이뷰');
  const cad = h('button.map-chip', { onclick: () => { const on = cad.classList.toggle('on'); on ? map.addOverlayMapTypeId(T.USE_DISTRICT) : map.removeOverlayMapTypeId(T.USE_DISTRICT); } }, '지적편집도');
  // 로드뷰: 켜면 로드뷰가 있는 길이 파랗게 보이고, 누르면 그 자리 로드뷰가 열림
  const rvHint = h('div.rv-hint', { hidden: true }, '파란 길을 누르면 로드뷰가 열립니다');
  const rv = h('button.map-chip', {
    onclick: () => {
      rvMode = rv.classList.toggle('on');
      rvMode ? map.addOverlayMapTypeId(T.ROADVIEW) : map.removeOverlayMapTypeId(T.ROADVIEW);
      rvHint.hidden = !rvMode;
    },
  }, '로드뷰');
  mapWrap.append(h('div.map-types', rv, sky, cad), rvHint);
  mapWrap.append(h('button.map-btn.locate', { 'aria-label': '내 위치', onclick: locateMe, html: I.locate }));
  return k;
}

let rvMode = false;

// 로드뷰 전체 화면 (가장 가까운 50m 안의 로드뷰를 찾음)
async function openRoadview(lat, lng, title) {
  let k;
  try { k = await loadKakao(); } catch (e) { return toast('카카오맵을 불러오지 못해 로드뷰를 열 수 없습니다'); }
  const pos = LL(lat, lng);
  new k.maps.RoadviewClient().getNearestPanoId(pos, 50, panoId => {
    if (!panoId) return toast('이 근처(50m)에는 로드뷰가 없습니다. 큰 길 쪽을 눌러 보세요.', 3000);
    const box = h('div.rv-box');
    const close = () => { panel.remove(); window.removeEventListener('popstate', onPop); if (history.state?.rv) history.back(); };
    const onPop = () => { panel.remove(); window.removeEventListener('popstate', onPop); };
    const panel = h('div.rv-panel',
      h('div.rv-top',
        h('button.back-btn.light', { onclick: close }, icon('back'), '지도로'),
        h('b.ellipsis', title || '로드뷰'),
        h('a.btn.sm', { href: `https://map.kakao.com/link/roadview/${lat},${lng}`, target: '_blank', rel: 'noopener' }, '카카오맵')),
      box);
    document.body.append(panel);
    history.pushState({ rv: 1 }, '', location.href);
    window.addEventListener('popstate', onPop);
    const view = new k.maps.Roadview(box);
    view.setPanoId(panoId, pos);
    // 물건 위치를 바라보도록 표시
    k.maps.event.addListener(view, 'init', () => {
      new k.maps.CustomOverlay({ position: pos, content: h('div.rv-pin', title || '여기'), xAnchor: 0.5, yAnchor: 1, map: view });
    });
  });
}

async function locateMe() {
  try {
    const p = await getPosition();
    const pos = LL(p.lat, p.lng);
    map.setLevel(3); map.setCenter(pos);
    if (meOverlay) meOverlay.setPosition(pos);
    else { meOverlay = new window.kakao.maps.CustomOverlay({ position: pos, content: h('div.me-dot'), zIndex: 5 }); meOverlay.setMap(map); }
  } catch (e) { toast(e.message); }
}

async function showMap() {
  // 홈 화면 아이콘 안내 배너 (지도 로딩과 상관없이 표시)
  if (!mapWrap.querySelector('.map-banner')) {
    const b = installBanner();
    if (b) mapWrap.append(h('div.map-banner', b));
  }
  let k;
  try { k = await initMap(); }
  catch (e) {
    $('#map').replaceChildren(kakaoSetupCard(e));
    return;
  }
  map.relayout();
  const focus = settings.get('focus');
  if (focus) { settings.set('focus', null); map.setLevel(3); map.setCenter(LL(focus.lat, focus.lng)); }
  popOverlay?.setMap(null);
  pinOverlays.forEach(o => o.setMap(null));
  pinOverlays = [];
  const props = await db.allProps();
  for (const p of props) {
    if (p.lat == null) continue;
    const pos = LL(p.lat, p.lng);
    const pinEl = h(`button.pin.${STATUS_CLS[p.status] || 's-like'}`, { 'aria-label': p.name || '물건', title: p.name || '' }, h('span'));
    pinEl.addEventListener('click', e => {
      e.stopPropagation();
      const card = h('div.pop-card',
        h('b', p.name || '이름 없음'),
        h('div.muted', [p.type, p.deal, priceLabel(p)].filter(Boolean).join(' · ')),
        p.rating ? h('div.stars', '★'.repeat(p.rating) + '☆'.repeat(5 - p.rating)) : null,
        h('div.row-btns',
          h('button.btn.sm', { onclick: () => openRoadview(p.lat, p.lng, p.name) }, '로드뷰'),
          h('a.btn.primary.sm', { href: `#p/${p.id}` }, '자세히')));
      db.firstPhoto(p.id).then(ph => ph && card.prepend(h('img.pop-img', { src: url(ph.thumb || ph.blob), alt: '' })));
      showPop(k, pos, card);
    });
    const o = new k.maps.CustomOverlay({ position: pos, content: pinEl, yAnchor: 1, clickable: true });
    o.setMap(map);
    pinOverlays.push(o);
  }
}

/* ================= 목록 ================= */

async function renderList() {
  const all = await db.allProps();
  const filter = settings.get('listFilter') || '전체';
  const header = h('header.bar', h('h1', '임장 기록'), h('span.count', `${all.length}건`));
  const chips = h('div.chips.scroll',
    ['전체', ...STATUSES].map(s => h(`button.chip${s === filter ? '.on' : ''}`, {
      onclick: () => { settings.set('listFilter', s); route(); },
    }, s)));
  const shown = filter === '전체' ? all : all.filter(p => p.status === filter);
  const list = h('div.cards');
  if (!all.length) {
    list.append(h('div.empty',
      h('p', '아직 기록한 물건이 없습니다.'),
      h('p.muted', '현장에서 아래 + 버튼을 누르면 현재 위치로 새 물건이 만들어집니다.'),
      h('a.btn.primary', { href: '#new' }, '첫 물건 등록')));
  } else if (!shown.length) list.append(h('p.empty', `'${filter}' 상태인 물건이 없습니다.`));
  for (const p of shown) {
    const thumb = h('div.card-thumb');
    db.firstPhoto(p.id).then(ph => ph && thumb.append(h('img', { src: url(ph.thumb || ph.blob), alt: '', loading: 'lazy' })));
    list.append(h('a.card', { href: `#p/${p.id}` },
      thumb,
      h('div.card-body',
        h('div.card-top', h(`span.status.${STATUS_CLS[p.status] || ''}`, p.status || '관심'), h('span.muted', p.visitDate || '')),
        h('b.card-title', p.name || '이름 없음'),
        p.caseNo && ['경매', '공매'].includes(p.deal) ? h('div.small.case-mini', p.caseNo) : null,
        h('div.card-price', priceLabel(p) || h('span.muted', '가격 미입력')),
        h('div.muted.small', [p.type, p.area ? `${p.area}㎡(${toPyeong(p.area)}평)` : '', p.floor ? `${p.floor}층` : ''].filter(Boolean).join(' · ')),
        p.rating ? h('div.stars', '★'.repeat(p.rating) + '☆'.repeat(5 - p.rating)) : null)));
  }
  view.append(header, chips, list);
}

/* ================= 상세 ================= */

async function renderDetail(id) {
  const p = await db.getProp(id);
  if (!p) { view.append(h('p.empty', '삭제되었거나 없는 물건입니다.'), h('a.btn', { href: '#list' }, '목록으로')); return; }
  const photos = await db.photosOf(id);
  const audios = await db.audiosOf(id);

  view.append(h('header.bar',
    h('a.icon-btn', { href: '#list', 'aria-label': '뒤로', html: I.back }),
    h('h1.ellipsis', p.name || '이름 없음'),
    h('a.icon-btn', { href: `#edit/${id}`, 'aria-label': '수정', html: I.edit })));

  // 사진
  const strip = h('div.photo-strip');
  photos.forEach((ph, i) => strip.append(h('button.photo', { onclick: () => openViewer(photos, i, id) }, h('img', { src: url(ph.thumb || ph.blob), alt: `사진 ${i + 1}` }))));
  const galIn = pickerInput(files => addPhotos(id, files));
  strip.prepend(
    h('button.photo.add', { onclick: () => openCamera(files => addPhotos(id, files)) }, icon('camera'), h('span', '연속 촬영')),
    h('button.photo.add', { onclick: () => galIn.click() }, icon('image'), h('span', '앨범'), h('small', '여러 장 선택')),
    galIn);
  view.append(h('section.sec', h('h2', `사진 ${photos.length ? photos.length + '장' : ''}`), strip, driveLink('앨범 → 구글 드라이브 사진 올리는 법')));

  // 핵심 정보
  const fact = (k, v) => (v ? h('div.fact', h('dt', k), h('dd', v)) : null);
  view.append(h('section.sec',
    h('div.card-top', h(`span.status.${STATUS_CLS[p.status] || ''}`, p.status || '관심'), p.rating ? h('span.stars', '★'.repeat(p.rating) + '☆'.repeat(5 - p.rating)) : null),
    h('div.big-price', priceLabel(p) || h('span.muted', '가격 미입력'), p.deal ? h('small', ` ${p.deal}`) : null),
    p.caseNo && ['경매', '공매'].includes(p.deal) ? h('div.case-row',
      h('span.case-lbl', p.deal === '공매' ? '물건관리번호' : '사건번호'),
      h('b.case-no', p.caseNo),
      h('button.btn.sm', { onclick: () => copy(p.caseNo) }, '복사'),
      h('a.btn.sm', { href: p.deal === '공매' ? 'https://www.onbid.co.kr/' : 'https://www.courtauction.go.kr/', target: '_blank', rel: 'noopener' }, p.deal === '공매' ? '온비드' : '법원경매')) : null,
    p.address ? h('p.addr', icon('pin'), p.address) : null,
    h('dl.facts',
      fact('유형', p.type),
      fact('전용면적', p.area ? `${p.area}㎡ · ${toPyeong(p.area)}평` : ''),
      fact('층', p.floor ? `${p.floor}${p.floorTotal ? ' / ' + p.floorTotal : ''}층` : ''),
      fact('방향', p.direction),
      fact('준공', p.year ? `${p.year}년 (${new Date().getFullYear() - p.year}년차)` : ''),
      fact('방문일', p.visitDate),
      fact('연락처', p.contact)),
    p.tags?.length ? h('div.chips', p.tags.map(t => h('span.chip.on', t))) : null,
    p.memo ? h('div.memo', p.memo) : null));

  // 서류 · 주변 시세 (경매·공매는 서류를 먼저)
  const docSec = await docsSection(p);
  const compSec = compsSection(p);
  const docsNow = await db.docsOf(id);
  const auctionSec = (['경매', '공매'].includes(p.deal) || docsNow.length) ? auctionSection(p, docsNow, audios, photos) : null;
  view.append(...(['경매', '공매'].includes(p.deal) ? [docSec, auctionSec, compSec] : [compSec, docSec, auctionSec]).filter(Boolean));

  // 녹음 & AI 정리
  const audioIn = h('input', { type: 'file', accept: 'audio/*,.m4a,.mp3,.wav,.aac,.ogg,.webm', hidden: true, onchange: e => addAudioFiles(id, e.target.files) });
  const audioSec = h('section.sec',
    h('h2', '녹음 · AI 정리'),
    h('div.row-btns',
      h('button.btn.primary', { onclick: () => openRecorder(id) }, icon('mic'), '녹음하기'),
      h('button.btn', { onclick: () => audioIn.click() }, icon('upload'), '파일 올리기'), audioIn),
    driveLink());
  if (!audios.length) audioSec.append(h('p.muted.small', '현장에서 말로 남기거나, 휴대폰 음성메모 파일을 올리면 텍스트로 바꾼 뒤 입지·가격·장단점별로 정리해 드립니다.'));
  audios.forEach(a => audioSec.append(audioCard(a, p)));
  view.append(audioSec);

  // 지도 앱 연결
  if (p.lat != null) {
    const q = encodeURIComponent(p.name || p.address || '');
    view.append(h('section.sec', h('h2', '지도 앱에서 보기'),
      h('div.row-btns.wrap',
        h('a.btn', { href: `https://map.kakao.com/link/map/${q || '물건'},${p.lat},${p.lng}`, target: '_blank', rel: 'noopener' }, '카카오맵'),
        h('a.btn', { href: `https://map.kakao.com/link/roadview/${p.lat},${p.lng}`, target: '_blank', rel: 'noopener' }, '로드뷰'),
        h('a.btn', { href: `https://map.naver.com/p/search/${encodeURIComponent(p.address || p.name || `${p.lat},${p.lng}`)}`, target: '_blank', rel: 'noopener' }, '네이버지도'),
        h('a.btn', { href: '#map', onclick: () => settings.set('focus', { lat: p.lat, lng: p.lng }) }, '내 지도'))));
  }

  view.append(h('section.sec.row-btns',
    h('button.btn', { onclick: () => shareProp(p, photos, audios) }, icon('share'), '공유'),
    h('button.btn.danger', {
      onclick: async () => {
        if (!(await ask(`'${p.name || '이 물건'}'과 사진·녹음을 모두 삭제할까요? 되돌릴 수 없습니다.`, '삭제', true))) return;
        await db.deleteProp(id); toast('삭제했습니다'); location.hash = '#list';
      },
    }, icon('trash'), '삭제')));
}

/* ---------- 구글 드라이브에서 올리기 안내 ---------- */
// 휴대폰의 기본 파일 선택 창에 구글 드라이브가 연결되어 있으면 그대로 고를 수 있음

function driveLink(label = '구글 드라이브에서 올리는 법') {
  return h('button.drive-link', { type: 'button', onclick: openDriveHelp }, h('span.drive-dot'), label);
}

function openDriveHelp() {
  const step = (n, ...kids) => h('li', h('span.step-n', n), h('div', ...kids));
  const ios = [
    step(1, 'App Store에서 ', h('b', 'Google Drive'), ' 앱을 설치하고 로그인합니다. (처음 한 번만)'),
    step(2, '아이폰 ', h('b', '파일'), ' 앱 → 아래 ', h('b', '둘러보기'), ' → 오른쪽 위 ⋯ → ', h('b', '편집'), ' → ', h('b', 'Drive'), ' 켜기 → 완료. 위치 목록에 이미 Drive가 있으면 건너뜁니다.'),
    step(3, '임장노트에서 ', h('b', '파일 올리기'), '를 누르고 ', h('b', '둘러보기'), ' → ', h('b', 'Drive'), '에서 파일을 고릅니다.'),
    step(4, '사진은 ', h('b', '앨범'), ' → ', h('b', '파일 선택'), ' → 둘러보기 → Drive에서 고르면 됩니다.'),
  ];
  const android = [
    step(1, '임장노트에서 ', h('b', '파일 올리기'), ' 또는 ', h('b', '앨범'), '을 누릅니다.'),
    step(2, '파일 선택 창 왼쪽 위 ', h('b', '☰ 메뉴'), '를 누르고 ', h('b', 'Drive'), '를 고릅니다. (사진 선택 창이 뜨면 ', h('b', '찾아보기'), ' 또는 ', h('b', '⋮ → 둘러보기'), ')'),
    step(3, '드라이브 폴더에서 파일을 고르면 바로 올라갑니다.'),
  ];
  const close = () => back.remove();
  const back = h('div.sheet-back', { onclick: e => e.target === back && close() },
    h('div.sheet.install',
      h('div.sheet-head', h('button.back-btn', { onclick: close }, icon('back'), '뒤로'), h('b', '구글 드라이브에서 올리기'), h('span.sheet-spacer')),
      h('ol.steps', isIOS ? ios : android),
      h('p.muted.small', '구글 문서·시트로 만든 파일은 드라이브 앱에서 먼저 PDF로 저장(⋮ → 다운로드 또는 사본 보내기 → PDF)해야 고를 수 있습니다. 파일을 고를 때 인터넷이 연결되어 있어야 합니다.'),
      h('button.btn.primary.block', { onclick: close }, '확인')));
  document.body.append(back);
}

/* ---------- 서류 (감정평가서, 매각물건명세서, 등기부등본, 건축물대장 …) ---------- */

const DOC_TYPES = ['감정평가서', '매각물건명세서', '등기부등본', '건축물대장', '현황조사서', '토지이용계획확인원', '기타'];
const AUCTION_DOCS = DOC_TYPES.slice(0, 4);

async function docsSection(p) {
  const docs = await db.docsOf(p.id);
  const isAuction = ['경매', '공매'].includes(p.deal);
  const typeSel = h('select', { id: 'doc-type' }, DOC_TYPES.map(t => h('option', { value: t }, t)));
  const fileIn = h('input', {
    type: 'file', accept: 'application/pdf,image/*,.pdf,.hwp,.hwpx,.doc,.docx,.xls,.xlsx,.zip', multiple: true, hidden: true,
    onchange: async e => {
      const files = [...e.target.files];
      if (!files.length) return;
      for (const f of files) await db.putDoc({ id: db.uid(), propId: p.id, kind: typeSel.value, name: f.name, mime: f.type, blob: f, createdAt: Date.now() });
      toast(`${typeSel.value} ${files.length}개를 저장했습니다`);
      route();
    },
  });
  const pick = kind => { typeSel.value = kind; fileIn.click(); };

  const sec = h('section.sec', h('h2', `서류${docs.length ? ` ${docs.length}개` : ''}`));
  if (isAuction) {
    const have = new Set(docs.map(d => d.kind));
    sec.append(h('div.doc-check',
      AUCTION_DOCS.map(k => h(`button.doc-chip${have.has(k) ? '.on' : ''}`, { type: 'button', onclick: () => pick(k) },
        h('span.doc-mark', have.has(k) ? '✓' : '+'), k))),
      h('p.muted.small', '경매 필수 서류 4종. 눌러서 바로 올릴 수 있습니다.'));
  }
  sec.append(h('div.doc-upload', typeSel, h('button.btn', { type: 'button', onclick: () => fileIn.click() }, icon('upload'), '파일 올리기'), fileIn), driveLink());
  if (!docs.length && !isAuction) sec.append(h('p.muted.small', 'PDF나 사진(서류를 찍은 것)을 올려 두면 현장에서 바로 열어볼 수 있습니다.'));

  const list = h('ul.doc-list');
  for (const d of docs) {
    list.append(h('li.doc-row',
      h('span.doc-kind', d.kind),
      h('a.doc-name', { href: url(d.blob), target: '_blank', rel: 'noopener' },
        h('b', d.name || d.kind),
        h('small.muted', `${fmtSize(d.blob.size)} · ${new Date(d.createdAt).toLocaleDateString('ko-KR')}`)),
      h('button.icon-btn', {
        'aria-label': `${d.name} 삭제`, html: I.trash,
        onclick: async () => {
          if (!(await ask(`'${d.name}' 파일을 삭제할까요?`, '삭제', true))) return;
          await db.deleteDoc(d.id); route();
        },
      })));
  }
  if (docs.length) sec.append(list);
  return sec;
}

/* ---------- 서류 AI 분석 → 최종 보고서 ---------- */
// 흐름: 임장(사진·녹음·시세) → 서류 올리기 → AI 서류 분석 → 종합 의견 → 최종 보고서 PDF 공유

const VERDICT_CLS = { '입찰 검토 가능': 'good', '주의 필요': 'warn', '입찰 비추천': 'bad', '판단 보류': 'muted' };

function auctionSection(p, docs, audios, photos) {
  const sec = h('section.sec.auction', h('h2', '서류 AI 분석 · 최종 보고서'));
  const status = h('p.ai-status.small');
  const have = new Set(docs.map(d => d.kind));
  const analyzed = docs.filter(d => d.analysis);
  const pending = docs.filter(d => !d.analysis);

  // 1) 준비 상태
  sec.append(h('ol.flow',
    h(`li${photos.length || audios.length || p.memo ? '.done' : ''}`, h('b', '임장 기록'), h('small', `사진 ${photos.length} · 녹음 ${audios.length}${p.memo ? ' · 메모' : ''}`)),
    h(`li${AUCTION_DOCS.every(k => have.has(k)) ? '.done' : ''}`, h('b', '필수 서류'), h('small', `${AUCTION_DOCS.filter(k => have.has(k)).length}/4 · ${AUCTION_DOCS.filter(k => !have.has(k)).join(', ') || '모두 올림'}`)),
    h(`li${docs.length && !pending.length ? '.done' : ''}`, h('b', 'AI 서류 분석'), h('small', docs.length ? `${analyzed.length}/${docs.length}개 분석됨` : '서류를 먼저 올리세요')),
    h(`li${p.auction ? '.done' : ''}`, h('b', '종합 의견'), h('small', p.auction ? new Date(p.auction.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '아직 없음'))));

  const run = async (all) => {
    btn.disabled = true; status.classList.remove('err');
    try {
      const targets = all ? docs : pending;
      for (let i = 0; i < targets.length; i++) {
        const d = targets[i];
        status.textContent = `서류 읽는 중 (${i + 1}/${targets.length}) · ${d.kind}`;
        try { d.analysis = await analyzeDoc(d, p); d.analyzedAt = Date.now(); d.analysisError = null; }
        catch (e) { d.analysisError = e.message; }
        await db.putDoc(d);
      }
      const ok = docs.filter(d => d.analysis);
      status.textContent = '종합 의견 작성 중…';
      p.auction = { ...(await synthesizeAuction(p, ok, audios)), at: Date.now(), docCount: ok.length };
      await db.putProp(p);
      const failed = docs.filter(d => d.analysisError);
      toast(failed.length ? `분석 완료 (${failed.length}개 서류는 읽지 못함)` : '분석을 마쳤습니다', 3000);
      route();
    } catch (e) {
      status.textContent = e.message; status.classList.add('err'); btn.disabled = false;
    }
  };
  const btn = h('button.btn.primary', { disabled: !docs.length, onclick: () => run(false) }, icon('sparkle'),
    !docs.length ? '서류를 올리면 분석할 수 있습니다' : pending.length ? `AI 서류 분석 (${pending.length}개)` : '종합 의견 다시 만들기');
  const actions = h('div.row-btns.wrap', btn);
  if (analyzed.length) actions.append(h('button.btn', { onclick: () => run(true) }, '전체 다시 분석'));
  sec.append(actions, status);
  docs.filter(d => d.analysisError).forEach(d => sec.append(h('p.small.err-line', `${d.kind}: ${d.analysisError}`)));

  // 2) 종합 의견
  const a = p.auction;
  if (a) {
    const kv = (k, v) => (v ? h('div.fact', h('dt', k), h('dd', v)) : null);
    const list = (title, items) => (items?.length ? h('div.note-block', h('h3', title), h('ul', items.map(t => h('li', t)))) : null);
    sec.append(
      h('div.verdict-row', h(`span.verdict-pill.${VERDICT_CLS[a.verdict] || 'muted'}`, a.verdict), h('b', a.one_line)),
      h('dl.facts', kv('감정가', a.appraisal), kv('최저매각가', a.min_price), kv('말소기준권리', a.base_right), kv('임차인', a.tenants_summary)),
      a.checks?.length ? h('div.note-block', h('h3', '확인 체크'),
        h('ul.check-list', a.checks.map(c => h('li', h(`span.chk.${c.status === '확인' ? 'ok' : c.status === '주의' ? 'warn' : 'none'}`, c.status), h('div', h('b', c.item), c.note ? h('small', c.note) : null))))) : null,
      list('인수되는 권리', a.assumed),
      list('위험 요소', a.risks),
      list('추가로 확인할 것', a.todo));
  }

  // 3) 서류별 상세 (접어서)
  for (const d of analyzed) {
    const x = d.analysis;
    sec.append(h('details.doc-detail',
      h('summary', `${d.kind} 분석 · ${d.name}`),
      x.key_facts?.length ? h('dl.facts', x.key_facts.map(f => h('div.fact', h('dt', f.label), h('dd', f.value)))) : null,
      x.rights?.length ? h('div.note-block', h('h3', '권리 (접수일 순)'), h('ul', x.rights.map(r => h('li', [r.order, r.date, r.type, r.holder, r.amount].filter(Boolean).join(' · ') + (r.extinguished !== '불명' ? ` (${r.extinguished})` : '') + (r.note ? ` — ${r.note}` : ''))))) : null,
      x.tenants?.length ? h('div.note-block', h('h3', '점유자 · 임차인'), h('ul', x.tenants.map(t => h('li', [t.name, t.part, t.move_in && `전입 ${t.move_in}`, t.fixed_date && `확정 ${t.fixed_date}`, t.deposit && `보증금 ${t.deposit}`, t.rent && `차임 ${t.rent}`, t.claimed && `배당요구 ${t.claimed}`].filter(Boolean).join(' · ') + (t.note ? ` — ${t.note}` : ''))))) : null,
      x.assumed_rights?.length ? h('div.note-block', h('h3', '소멸되지 않는 권리'), h('ul', x.assumed_rights.map(t => h('li', t)))) : null,
      x.risks?.length ? h('div.note-block', h('h3', '주의'), h('ul', x.risks.map(t => h('li', t)))) : null));
  }

  sec.append(
    h('button.btn.block.final-btn', { onclick: () => shareProp(p, photos, audios) }, icon('share'), '최종 보고서 PDF 보내기'),
    h('p.muted.small', 'AI가 서류를 읽고 정리한 검토 보조 자료입니다. 권리 인수 여부 등 최종 판단은 서류 원문과 전문가 확인을 거치세요.'));
  return sec;
}

/* ---------- 주변 시세 ---------- */

const COMP_DEALS = ['매매', '전세', '월세'];
const COMP_SOURCES = ['실거래가', '호가', '중개사', '낙찰사례'];
const perPyeong = (price, area) => (price && area ? price / toPyeong(area) : null);
const avg = l => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);

function compsSection(p) {
  const comps = (p.comps || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const sec = h('section.sec', h('h2', `주변 시세${comps.length ? ` ${comps.length}건` : ''}`));

  // 요약: 평당가 비교
  const mine = perPyeong(p.price, p.area);
  const saleAvg = avg(comps.filter(c => c.deal === '매매').map(c => perPyeong(c.price, c.area)).filter(Boolean));
  const jeonseAvg = avg(comps.filter(c => c.deal === '전세').map(c => perPyeong(c.price, c.area)).filter(Boolean));
  const stats = [];
  if (mine) stats.push(['이 물건 평당', `${won(Math.round(mine))}`]);
  if (saleAvg) stats.push(['주변 매매 평당', won(Math.round(saleAvg))]);
  if (jeonseAvg) stats.push(['주변 전세 평당', won(Math.round(jeonseAvg))]);
  if (saleAvg && jeonseAvg) stats.push(['전세가율', `${Math.round((jeonseAvg / saleAvg) * 100)}%`]);
  if (stats.length) sec.append(h('dl.facts', stats.map(([k, v]) => h('div.fact', h('dt', k), h('dd', v)))));
  if (mine && saleAvg) {
    const diff = Math.round(((mine - saleAvg) / saleAvg) * 100);
    sec.append(h(`p.verdict.${diff <= 0 ? 'good' : 'bad'}`,
      diff === 0 ? '주변 매매 평균과 같은 수준입니다.'
        : `주변 매매 평균보다 평당 ${Math.abs(diff)}% ${diff < 0 ? '낮습니다' : '높습니다'}.`));
  } else if (comps.length && !mine) {
    sec.append(h('p.muted.small', '이 물건의 가격과 전용면적을 입력하면 평당가를 비교해 드립니다.'));
  }

  if (comps.length) {
    sec.append(h('ul.comp-list', comps.map(c => h('li', h('button.comp-row', { type: 'button', onclick: () => compSheet(p, c) },
      h('div.comp-main',
        h('b', c.name || '이름 없음'),
        h('small.muted', [c.area ? `${toPyeong(c.area)}평` : '', c.floor ? `${c.floor}층` : '', c.date, c.source].filter(Boolean).join(' · '))),
      h('div.comp-price',
        h(`span.comp-deal.d-${COMP_DEALS.indexOf(c.deal)}`, c.deal),
        h('b', c.deal === '월세' ? `${won(c.price)} / ${c.rent || 0}` : won(c.price)),
        perPyeong(c.price, c.area) && c.deal !== '월세' ? h('small.muted', `평당 ${won(Math.round(perPyeong(c.price, c.area)))}`) : null))))));
  } else {
    sec.append(h('p.muted.small', '같은 단지나 근처 비슷한 물건의 실거래가·호가를 적어 두면 평당가와 전세가율을 계산해 드립니다.'));
  }

  const q = encodeURIComponent(p.name || p.address || '');
  sec.append(
    h('button.btn.primary', { type: 'button', onclick: () => compSheet(p, null) }, icon('plus'), '시세 추가'),
    h('p.muted.small', '사이트를 다 본 뒤 뒤로 가기(홈 화면 앱은 "완료")를 누르면 이 화면으로 돌아옵니다.'),
    h('div.link-row', { onclick: e => { const a = e.target.closest('a.ext'); if (a && isStandalone()) { a.target = '_blank'; a.rel = 'noopener'; } } },
      h('span.muted.small', '시세 찾아보기'),
      h('a.ext', { href: 'https://rt.molit.go.kr/' }, '국토부 실거래가'),
      h('a.ext', { href: `https://m.land.naver.com/search/result/${q}` }, '네이버부동산'),
      h('a.ext', { href: 'https://hogangnono.com/' }, '호갱노노'),
      h('a.ext', { href: 'https://asil.kr/' }, '아실'),
      h('a.ext', { href: 'https://www.disco.re/' }, '디스코')));
  return sec;
}

function compSheet(p, c) {
  const isNew = !c;
  c = c ? { ...c } : { id: db.uid(), name: p.name || '', deal: '매매', source: '실거래가', area: p.area ?? null, date: today().slice(0, 7) };
  const inp = (key, attrs = {}) => h('input', { id: `c-${key}`, value: c[key] ?? '', ...attrs });
  const numIn = (key, attrs = {}) => inp(key, { type: 'number', inputmode: 'decimal', step: 'any', ...attrs });
  const name = inp('name', { placeholder: '예: 래미안 84㎡ / 옆 단지 101동' });
  const deal = h('select', { id: 'c-deal' }, COMP_DEALS.map(d => h('option', { value: d, selected: c.deal === d }, d)));
  const price = numIn('price', { placeholder: '만원' });
  const priceWon = h('small.muted.won');
  price.oninput = () => { priceWon.textContent = won(price.value); };
  price.oninput();
  const rent = numIn('rent', { placeholder: '만원' });
  const rentField = h('label.field', h('span.lbl', '월세'), rent);
  const priceLbl = h('span.lbl');
  const syncDeal = () => { rentField.hidden = deal.value !== '월세'; priceLbl.textContent = { 매매: '매매가 (만원)', 전세: '전세금 (만원)', 월세: '보증금 (만원)' }[deal.value]; };
  deal.onchange = syncDeal; syncDeal();
  const area = numIn('area', { placeholder: '㎡' });
  const areaPy = h('small.muted');
  area.oninput = () => { areaPy.textContent = area.value ? `${toPyeong(+area.value)}평` : ''; };
  area.oninput();
  const floor = numIn('floor');
  const date = inp('date', { type: 'month' });
  const source = h('select', { id: 'c-source' }, COMP_SOURCES.map(d => h('option', { value: d, selected: c.source === d }, d)));
  const memo = inp('memo', { placeholder: '예: 로열층, 올수리, 급매' });

  const onPop = () => { back.remove(); window.removeEventListener('popstate', onPop); };
  const close = () => {
    if (!back.isConnected) return;
    back.remove(); window.removeEventListener('popstate', onPop);
    if (history.state?.sheet) history.back();
  };
  history.pushState({ sheet: 1 }, '', location.href);
  window.addEventListener('popstate', onPop);
  const save = async e => {
    e.preventDefault();
    const n = v => (v === '' ? null : Number(v));
    Object.assign(c, { name: name.value.trim(), deal: deal.value, price: n(price.value), rent: deal.value === '월세' ? n(rent.value) : null, area: n(area.value), floor: n(floor.value), date: date.value, source: source.value, memo: memo.value.trim() });
    if (!c.price) { toast('금액을 입력하세요'); return; }
    p.comps = [...(p.comps || []).filter(x => x.id !== c.id), c];
    await db.putProp(p); close(); toast('시세를 저장했습니다'); route();
  };
  const back = h('div.sheet-back', { onclick: e => e.target === back && close() },
    h('form.sheet.comp-sheet', { onsubmit: save },
      h('div.sheet-head', h('button.back-btn', { type: 'button', onclick: close }, icon('back'), '뒤로'), h('b', isNew ? '주변 시세 추가' : '주변 시세 수정'), h('span.sheet-spacer')),
      h('label.field', h('span.lbl', '단지 / 물건'), name),
      h('div.grid2', h('label.field', h('span.lbl', '거래'), deal), h('label.field', h('span.lbl', '출처'), source)),
      h('label.field', priceLbl, price, priceWon),
      rentField,
      h('div.grid3', h('label.field', h('span.lbl', '전용 ㎡'), area, areaPy), h('label.field', h('span.lbl', '층'), floor), h('label.field', h('span.lbl', '거래 시기'), date)),
      h('label.field', h('span.lbl', '메모'), memo),
      h('div.row-btns',
        !isNew ? h('button.btn.danger', {
          type: 'button',
          onclick: async () => { p.comps = (p.comps || []).filter(x => x.id !== c.id); await db.putProp(p); close(); toast('삭제했습니다'); route(); },
        }, '삭제') : null,
        h('button.btn.primary', { type: 'submit' }, '저장'))));
  document.body.append(back);
  name.focus();
}

/* ---------- 사진: 앨범 여러 장 선택 + 연속 촬영 ---------- */

// 앨범에서 여러 장 고르기
function pickerInput(onFiles) {
  const inp = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
  inp.onchange = () => { const files = [...inp.files]; inp.value = ''; if (files.length) onFiles(files); };
  return inp;
}

// 카메라는 한 번에 한 장만 찍히므로, 찍을 때마다 "한 장 더"를 물어 계속 찍게 함
const camInput = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true });
document.body.append(camInput);
let camHandler = null, camCount = 0;
camInput.onchange = async () => {
  const files = [...camInput.files];
  camInput.value = '';
  if (!files.length) return;
  camCount += files.length;
  await camHandler(files);
  const close = () => back.remove();
  const back = h('div.sheet-back', { onclick: e => e.target === back && close() },
    h('div.sheet',
      h('p.sheet-msg', h('b', `사진 ${camCount}장`), ' 찍었습니다.'),
      h('div.row-btns',
        h('button.btn', { onclick: close }, '완료'),
        h('button.btn.primary', { onclick: () => { close(); camInput.click(); } }, icon('camera'), '한 장 더 찍기'))));
  document.body.append(back);
};
function openCamera(handler) { camHandler = handler; camCount = 0; camInput.click(); }

async function addPhotos(propId, files) {
  if (!files?.length) return;
  toast(`사진 ${files.length}장 저장 중…`);
  for (const f of files) {
    try {
      const blob = await compressImage(f);
      const thumb = await compressImage(f, 480, 0.7);
      await db.putPhoto({ id: db.uid(), propId, blob, thumb, createdAt: Date.now() });
    } catch (e) { toast(`사진 하나를 저장하지 못했습니다: ${e.message}`); }
  }
  toast('사진을 저장했습니다');
  if (location.hash === `#p/${propId}`) route();
}

function openViewer(photos, i, propId) {
  const img = h('img', { alt: '' });
  const counter = h('span');
  const show = () => { img.src = url(photos[i].blob); counter.textContent = `${i + 1} / ${photos.length}`; };
  const close = () => { back.remove(); document.removeEventListener('keydown', key); };
  const key = e => { if (e.key === 'Escape') close(); if (e.key === 'ArrowLeft') prev(); if (e.key === 'ArrowRight') next(); };
  const prev = () => { i = (i - 1 + photos.length) % photos.length; show(); };
  const next = () => { i = (i + 1) % photos.length; show(); };
  let x0 = null;
  const back = h('div.viewer', {
    ontouchstart: e => { x0 = e.touches[0].clientX; },
    ontouchend: e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) (dx > 0 ? prev : next)(); x0 = null; },
  },
    h('div.viewer-top', counter,
      h('button.icon-btn', {
        'aria-label': '사진 삭제', html: I.trash,
        onclick: async () => {
          if (!(await ask('이 사진을 삭제할까요?', '삭제', true))) return;
          await db.deletePhoto(photos[i].id); close(); route();
        },
      }),
      h('button.icon-btn', { 'aria-label': '닫기', html: I.x, onclick: close })),
    img,
    photos.length > 1 ? h('button.viewer-nav.l', { 'aria-label': '이전', html: I.chevL, onclick: prev }) : null,
    photos.length > 1 ? h('button.viewer-nav.r', { 'aria-label': '다음', html: I.chevR, onclick: next }) : null);
  document.addEventListener('keydown', key);
  document.body.append(back);
  show();
}

/* ---------- 녹음 카드 ---------- */

function audioCard(a, prop) {
  const status = h('p.ai-status.small');
  const card = h('div.audio-card',
    h('div.audio-head',
      h('b', a.name || '녹음'),
      h('span.muted.small', `${new Date(a.createdAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} · ${fmtSize(a.blob.size)}${a.duration ? ' · ' + fmtDur(a.duration) : ''}`)),
    h('audio', { controls: true, preload: 'none', src: url(a.blob) }));

  const run = async (onlySummary) => {
    btn.disabled = true;
    try {
      if (!onlySummary || !a.transcript) {
        a.transcript = await transcribe(a, m => { status.textContent = m; });
        await db.putAudio(a);
      }
      status.textContent = 'Claude가 임장 노트로 정리하는 중…';
      a.summary = await summarize(a.transcript, prop);
      a.summarizedAt = Date.now();
      await db.putAudio(a);
      toast('정리를 마쳤습니다');
      route();
    } catch (e) {
      status.textContent = e.message;
      status.classList.add('err');
      btn.disabled = false;
      if (a.transcript) route();
    }
  };
  const btn = h('button.btn.primary', { onclick: () => run(false) }, icon('sparkle'), a.transcript ? '다시 변환·정리' : '텍스트 변환 + 정리');
  const actions = h('div.row-btns.wrap', btn);
  if (a.transcript && !a.summary) actions.append(h('button.btn', { onclick: () => run(true) }, '정리만 다시'));
  actions.append(h('button.btn.ghost', {
    onclick: async () => {
      if (!(await ask('이 녹음과 정리 내용을 삭제할까요?', '삭제', true))) return;
      await db.deleteAudio(a.id); route();
    },
  }, '삭제'));
  card.append(actions, status);

  if (a.summary) card.append(summaryView(a.summary, prop));
  if (a.transcript) {
    card.append(h('details.transcript',
      h('summary', `원문 텍스트 (${a.transcript.length.toLocaleString()}자)`),
      h('p', a.transcript),
      h('button.btn.sm', { onclick: () => copy(a.transcript) }, '복사')));
  }
  return card;
}

function summaryView(s, prop) {
  const block = (title, items) => (items?.length ? h('div.note-block', h('h3', title), h('ul', items.map(t => h('li', t)))) : null);
  const ex = s.extracted || {};
  const exRows = [
    ['name', '이름'], ['type', '유형'], ['deal', '거래'], ['price', '가격', won], ['deposit', '보증금', won], ['rent', '월세', v => `${v}만`],
    ['area', '전용면적', v => `${v}㎡`], ['floor', '층'], ['floorTotal', '총층'], ['direction', '방향'], ['year', '준공'],
  ].filter(([k]) => ex[k] != null && ex[k] !== '');
  const box = h('div.note',
    h('p.one-line', s.one_line),
    block('입지 · 교통', s.location),
    block('학군 · 생활', s.living),
    block('건물 · 내부', s.building),
    block('가격 · 시세', s.price),
    block('장점', s.pros),
    block('단점 · 리스크', s.cons),
    block('추가로 확인할 것', s.todo));
  if (exRows.length) {
    box.append(h('div.note-block', h('h3', '녹음에서 찾은 물건 정보'),
      h('dl.facts', exRows.map(([k, label, f]) => h('div.fact', h('dt', label), h('dd', f ? f(ex[k]) : ex[k])))),
      h('button.btn.sm', {
        onclick: async () => {
          const filled = [];
          for (const [k, label] of exRows) if (prop[k] == null || prop[k] === '') { prop[k] = ex[k]; filled.push(label); }
          if (!filled.length) return toast('비어 있는 칸이 없어 바꾼 것이 없습니다');
          await db.putProp(prop); toast(`${filled.join(', ')} 입력했습니다`); route();
        },
      }, '빈 칸에 채우기')));
  }
  box.append(h('div.row-btns',
    h('button.btn.sm', { onclick: () => copy(noteText(s)) }, '정리 복사'),
    h('button.btn.sm', {
      onclick: async () => {
        prop.memo = [prop.memo, noteText(s)].filter(Boolean).join('\n\n');
        await db.putProp(prop); toast('메모에 추가했습니다'); route();
      },
    }, '메모에 추가')));
  return box;
}

function noteText(s) {
  const sec = (t, l) => (l?.length ? `[${t}]\n${l.map(x => '- ' + x).join('\n')}` : '');
  return [s.one_line, sec('입지·교통', s.location), sec('학군·생활', s.living), sec('건물·내부', s.building), sec('가격·시세', s.price),
    sec('장점', s.pros), sec('단점·리스크', s.cons), sec('추가 확인', s.todo)].filter(Boolean).join('\n\n');
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('복사했습니다'); } catch { toast('복사하지 못했습니다'); }
}

async function addAudioFiles(propId, files) {
  for (const f of files || []) {
    await db.putAudio({ id: db.uid(), propId, blob: f, mime: f.type, name: f.name, createdAt: Date.now() });
  }
  toast('녹음 파일을 저장했습니다. "텍스트 변환 + 정리"를 누르세요.', 3200);
  route();
}

/* ---------- 녹음기 ---------- */

async function openRecorder(propId) {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return toast('이 브라우저는 녹음을 지원하지 않습니다. 음성메모 앱으로 녹음 후 파일을 올리세요.', 3600);
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch { return toast('마이크 권한이 필요합니다. 브라우저 설정에서 허용하세요.', 3200); }

  const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(m => MediaRecorder.isTypeSupported(m)) || '';
  const rec = new MediaRecorder(stream, { mimeType: mime || undefined, audioBitsPerSecond: 48000 });
  const chunks = [];
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  let wake = null;
  try { wake = await navigator.wakeLock?.request('screen'); } catch {}
  const t0 = Date.now();
  const timer = h('div.rec-time', '0:00');
  const tick = setInterval(() => { timer.textContent = fmtDur((Date.now() - t0) / 1000); }, 500);
  let cancelled = false;

  const finish = () => new Promise(r => { rec.onstop = r; rec.stop(); });
  const cleanup = () => { clearInterval(tick); stream.getTracks().forEach(t => t.stop()); wake?.release?.(); back.remove(); };

  const back = h('div.sheet-back',
    h('div.sheet.rec',
      h('div.rec-dot'),
      timer,
      h('p.muted.small', '화면을 켜 둔 채로 말하세요. 다른 앱으로 넘어가면 녹음이 멈출 수 있습니다.'),
      h('div.row-btns',
        h('button.btn.ghost', { onclick: async () => { cancelled = true; await finish(); cleanup(); } }, '취소'),
        h('button.btn.danger', {
          onclick: async () => {
            await finish();
            const dur = (Date.now() - t0) / 1000;
            cleanup();
            if (cancelled) return;
            const blob = new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' });
            await db.putAudio({ id: db.uid(), propId, blob, mime: blob.type, name: `현장 녹음 ${new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}`, duration: dur, createdAt: Date.now() });
            toast('녹음을 저장했습니다');
            route();
          },
        }, icon('stop'), '녹음 끝내기'))));
  document.body.append(back);
  rec.start(1000);
}

/* ---------- 공유 ---------- */

// 공유: 카톡 등은 파일과 글을 같이 보내면 글을 버리므로, 전체 내용을 보고서 이미지로 만들어 파일과 함께 보냄
// 공유: 최종 결과물은 "임장보고서 PDF" 한 파일 (보고서 + 현장 사진). 녹음 원본은 보내지 않음
async function shareProp(p, photos, audios) {
  const docs = await db.docsOf(p.id);
  const base = (p.name || '임장').replace(/[\\/:*?"<>|]/g, '').slice(0, 40);
  const blocks = reportBlocks(p, { audios, docs });
  const text = reportText(blocks);

  const reportName = p.auction ? '최종 보고서' : '임장보고서';
  const status = h('p.muted.small', `${reportName} PDF 만드는 중…`);
  const btns = h('div.share-btns');
  const close = () => back.remove();
  const back = h('div.sheet-back', { onclick: e => e.target === back && close() },
    h('div.sheet.share-sheet',
      h('div.sheet-head', h('button.back-btn', { onclick: close }, icon('back'), '뒤로'), h('b', '공유하기'), h('span.sheet-spacer')),
      status, btns));
  document.body.append(back);

  // 버튼을 누르는 순간 공유 창이 떠야 하므로 PDF를 미리 만들어 둠
  let pdfFile = null;
  try {
    const blob = await reportPdf(blocks, photos.map(ph => ph.blob));
    pdfFile = new File([blob], `${base}_${reportName.replace(' ', '')}.pdf`, { type: 'application/pdf' });
    status.textContent = `${reportName} PDF 준비됨 (${fmtSize(blob.size)} · 사진 ${photos.length}장 포함)`;
  } catch (e) {
    console.error(e);
    status.textContent = `PDF를 만들지 못했습니다: ${e.message}`;
  }
  const photoFiles = photos.map((ph, i) => new File([ph.blob], `${base}_사진${i + 1}.jpg`, { type: 'image/jpeg' }));
  const docFiles = docs.map(d => new File([d.blob], d.name || `${d.kind}.pdf`, { type: d.mime || d.blob.type || 'application/octet-stream' }));

  const canFiles = fs => fs.length && fs.every(Boolean) && navigator.canShare?.({ files: fs });
  const doShare = async (data, label) => {
    try { await navigator.share({ title: p.name || '임장노트', ...data }); }
    catch (e) {
      if (e.name === 'AbortError') return;
      if (data.files) toast(`${label}을(를) 이 앱으로 보낼 수 없습니다.`, 3500);
      else copy(text);
    }
  };
  // 파일 공유가 안 되는 환경(PC 등)에서는 PDF를 내려받기
  const savePdf = () => {
    const a = h('a', { href: URL.createObjectURL(pdfFile), download: pdfFile.name });
    document.body.append(a); a.click(); a.remove();
  };
  const opt = (title, desc, files, data, primary) => {
    const ok = data ? !!navigator.share : canFiles(files);
    return h(`button.share-opt${primary ? '.primary' : ''}`, { disabled: !ok, onclick: () => doShare(data || { files }, title) },
      h('b', title), h('small', ok ? desc : '이 브라우저에서는 보낼 수 없습니다'));
  };

  btns.append(...[
    pdfFile && canFiles([pdfFile])
      ? opt(`${reportName} PDF 보내기`, p.auction ? '서류 분석 · 종합 의견 · 임장 기록 · 현장 사진을 담은 PDF 한 파일' : '전체 내용 + 현장 사진이 담긴 PDF 한 파일', [pdfFile], null, true)
      : pdfFile ? h('button.share-opt.primary', { onclick: savePdf }, h('b', `${reportName} PDF 저장`), h('small', '이 기기에서는 바로 보낼 수 없어 파일로 저장합니다')) : null,
    docFiles.length && pdfFile ? opt(`PDF + 서류 ${docFiles.length}개`, '보고서와 감정평가서·등기부 등 첨부 서류를 함께', [pdfFile, ...docFiles]) : null,
    opt('내용 글로 보내기', '메시지 글로 전체 내용 (녹음 원문 포함)', null, { text }),
    photoFiles.length ? opt(`사진 ${photoFiles.length}장`, '사진 원본만 보내기', photoFiles) : null,
    docFiles.length ? opt(`서류 ${docFiles.length}개`, '첨부 서류만 보내기', docFiles) : null,
    h('button.share-opt', { onclick: () => copy(text) }, h('b', '내용 복사'), h('small', '글을 복사해서 원하는 곳에 붙여넣기')),
    h('p.muted.small', '녹음 원본 파일은 보내지 않습니다. 녹음 내용은 AI 정리로 보고서에 들어갑니다.'),
  ].filter(Boolean));
}

/* ================= 입력/수정 ================= */

async function renderEdit(id) {
  const isNew = !id;
  const p = isNew
    ? { id: db.uid(), status: '관심', visitDate: today(), tags: [], createdAt: Date.now() }
    : await db.getProp(id);
  if (!p) { location.hash = '#list'; return; }
  const pendingPhotos = [];

  const f = {}; // 입력칸 모음
  const field = (label, el, hint) => h('label.field', h('span.lbl', label), el, hint ? h('small.muted', hint) : null);
  const sel = (key, opts) => (f[key] = h('select', { id: `f-${key}` }, h('option', { value: '' }, '선택'), opts.map(o => h('option', { value: o, selected: p[key] === o }, o))));
  const txt = (key, attrs = {}) => (f[key] = h('input', { id: `f-${key}`, value: p[key] ?? '', ...attrs }));
  const num = (key, attrs = {}) => txt(key, { type: 'number', inputmode: 'decimal', step: 'any', ...attrs });

  // 면적 ㎡ ↔ 평
  const pyeong = h('input', { id: 'f-pyeong', type: 'number', inputmode: 'decimal', step: 'any', value: toPyeong(p.area) ?? '', placeholder: '평' });
  num('area', { placeholder: '㎡' });
  f.area.oninput = () => { pyeong.value = f.area.value ? toPyeong(+f.area.value) : ''; };
  pyeong.oninput = () => { f.area.value = pyeong.value ? Math.round(pyeong.value * PYEONG * 100) / 100 : ''; };

  // 가격 미리보기
  const pricePreview = key => { const s = h('small.muted.won'); const upd = () => { s.textContent = won(f[key].value); }; f[key].addEventListener('input', upd); upd(); return s; };

  // 위치
  const locInfo = h('small.muted', p.lat != null ? '지도의 핀을 끌어서 위치를 바꿀 수 있습니다.' : '');
  const mini = h('div.mini-map');
  let miniMap, pin;
  const placePin = () => {
    if (!miniMap || p.lat == null) return;
    const pos = LL(p.lat, p.lng);
    if (pin) pin.setPosition(pos);
    else {
      pin = new window.kakao.maps.Marker({ position: pos, draggable: true, map: miniMap });
      window.kakao.maps.event.addListener(pin, 'dragend', () => { const ll = pin.getPosition(); setLoc(ll.getLat(), ll.getLng(), true); });
    }
    miniMap.setCenter(pos);
  };
  const lookupAddress = async (lat, lng) => {
    if (hasKakaoKey()) {
      const r = await kakaoAddress(lat, lng).catch(() => null);
      if (r) return r;
    }
    return { address: await reverseGeocode(lat, lng), building: '' };
  };
  const setLoc = (lat, lng, fill) => {
    p.lat = lat; p.lng = lng;
    placePin();
    locInfo.textContent = miniMap ? '핀을 끌거나 지도를 눌러 위치를 바꿀 수 있습니다.' : `위치 저장됨 (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
    if (fill) lookupAddress(lat, lng).then(r => {
      if (r.address && (!f.address.value || fill === 'force')) f.address.value = r.address;
      if (r.building && !f.name.value) f.name.value = r.building;
    });
  };
  const useGps = async () => {
    locInfo.textContent = '현재 위치를 찾는 중…';
    try { const g = await getPosition(); setLoc(g.lat, g.lng, 'force'); }
    catch (e) { locInfo.textContent = e.message; }
  };

  // 태그
  const tagSet = new Set(p.tags || []);
  const tagBox = h('div.chips');
  const drawTags = () => tagBox.replaceChildren(...[...new Set([...TAGS, ...tagSet])].map(t => h(`button.chip${tagSet.has(t) ? '.on' : ''}`, {
    type: 'button', onclick: () => { tagSet.has(t) ? tagSet.delete(t) : tagSet.add(t); drawTags(); },
  }, t)));
  drawTags();
  const tagIn = h('input', { id: 'f-tag', placeholder: '태그 직접 입력 후 Enter', enterkeyhint: 'done' });
  tagIn.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); const v = tagIn.value.trim(); if (v) { tagSet.add(v); tagIn.value = ''; drawTags(); } } };

  // 별점
  let rating = p.rating || 0;
  const stars = h('div.star-input');
  const drawStars = () => stars.replaceChildren(...[1, 2, 3, 4, 5].map(n => h(`button${n <= rating ? '.on' : ''}`, { type: 'button', 'aria-label': `${n}점`, onclick: () => { rating = rating === n ? 0 : n; drawStars(); } }, '★')));
  drawStars();

  // 사진 (새 물건일 때 같이 저장)
  const photoRow = h('div.photo-strip');
  const galIn = pickerInput(files => queuePhotos(files));
  const drawPhotos = () => photoRow.replaceChildren(
    h('button.photo.add', { type: 'button', onclick: () => openCamera(files => queuePhotos(files)) }, icon('camera'), h('span', '연속 촬영')),
    h('button.photo.add', { type: 'button', onclick: () => galIn.click() }, icon('image'), h('span', '앨범'), h('small', '여러 장 선택')),
    galIn,
    ...pendingPhotos.map(b => h('div.photo', h('img', { src: url(b), alt: '' }))));
  const queuePhotos = files => { pendingPhotos.push(...files); drawPhotos(); toast(`사진 ${pendingPhotos.length}장 (저장 버튼을 누르면 함께 저장됩니다)`); };
  drawPhotos();

  // 경매·공매 사건번호 (거래에서 경매/공매를 고르면 나타남)
  f.caseNo = h('input', { id: 'f-caseNo', value: p.caseNo || '', autocapitalize: 'off', autocomplete: 'off' });
  const caseLbl = h('span.lbl');
  const caseHint = h('small.muted');
  const caseField = h('label.field.case-field', caseLbl, f.caseNo, caseHint);
  const syncCase = () => {
    const d = f.deal?.value;
    caseField.hidden = !['경매', '공매'].includes(d);
    caseLbl.textContent = d === '공매' ? '공매 물건관리번호' : '경매 사건번호';
    f.caseNo.placeholder = d === '공매' ? '예: 2025-01234-001' : '예: 2025타경12345';
    caseHint.textContent = d === '공매' ? '온비드 물건관리번호' : '법원 사건번호 (물건번호가 있으면 뒤에 (1)처럼 적기)';
  };

  const form = h('form.form', {
    onsubmit: async e => {
      e.preventDefault();
      for (const k of ['name', 'address', 'contact', 'direction']) p[k] = f[k].value.trim();
      if (['경매', '공매'].includes(f.deal.value)) p.caseNo = f.caseNo.value.trim().replace(/\s+/g, '');
      for (const k of ['type', 'deal', 'status']) p[k] = f[k].value;
      for (const k of ['price', 'deposit', 'rent', 'area', 'floor', 'floorTotal', 'year']) p[k] = f[k].value === '' ? null : Number(f[k].value);
      p.visitDate = f.visitDate.value;
      p.memo = f.memo.value;
      p.tags = [...tagSet];
      p.rating = rating;
      if (!p.name) p.name = p.address ? p.address.split(' ').slice(-2).join(' ') : `${p.visitDate} 임장`;
      await db.putProp(p);
      if (pendingPhotos.length) await addPhotos(p.id, pendingPhotos);
      toast('저장했습니다');
      location.hash = `#p/${p.id}`;
    },
  },
    h('section.sec', h('h2', '위치'),
      mini, locInfo,
      h('div.row-btns', h('button.btn.sm', { type: 'button', onclick: useGps }, icon('locate'), '현재 위치로'))),
    h('section.sec', h('h2', '사진'), photoRow, !isNew ? h('small.muted', '기존 사진은 상세 화면에서 관리합니다.') : null),
    h('section.sec', h('h2', '기본 정보'),
      field('이름 / 단지명', txt('name', { placeholder: '예: 래미안 101동 1203호' })),
      field('주소', txt('address', { placeholder: '위치를 잡으면 자동으로 채워집니다' })),
      h('div.grid2', field('유형', sel('type', TYPES)), field('거래', sel('deal', DEALS))),
      caseField,
      h('div.grid2', field('상태', sel('status', STATUSES)), field('방문일', txt('visitDate', { type: 'date' })))),
    h('section.sec', h('h2', '가격 (만원)'),
      h('div.grid2',
        field('매매가 / 감정가', h('div', num('price', { placeholder: '예: 32000' }), pricePreview('price'))),
        field('보증금 / 전세금', h('div', num('deposit'), pricePreview('deposit')))),
      field('월세', num('rent', { placeholder: '만원' }))),
    h('section.sec', h('h2', '물건 상세'),
      h('div.field', h('span.lbl', '전용면적'), h('div.grid2.tight', h('div.unit', f.area, h('span', '㎡')), h('div.unit', pyeong, h('span', '평')))),
      h('div.grid3', field('층', num('floor')), field('총층', num('floorTotal')), field('준공년도', num('year', { placeholder: '2008' }))),
      field('방향', txt('direction', { list: 'dirs', placeholder: '남향' })),
      h('datalist', { id: 'dirs' }, DIRS.map(d => h('option', { value: d }))),
      field('중개사 / 연락처', txt('contact', { placeholder: '○○공인 010-…' }))),
    h('section.sec', h('h2', '현장 평가'),
      h('div.field', h('span.lbl', '평점'), stars),
      h('div.field', h('span.lbl', '특징'), tagBox, tagIn),
      field('메모', (f.memo = h('textarea', { id: 'f-memo', rows: 6, value: p.memo || '', placeholder: '느낀 점, 중개사 설명, 주변 환경…' })))),
    h('div.save-bar', h('button.btn.primary.block', { type: 'submit' }, isNew ? '물건 저장' : '수정 저장')));

  f.deal.addEventListener('change', syncCase);
  syncCase();

  view.append(h('header.bar',
    h('a.icon-btn', { href: isNew ? '#map' : `#p/${p.id}`, 'aria-label': '뒤로', html: I.back }),
    h('h1', isNew ? '새 물건' : '물건 수정')), form);

  // 미니 지도
  loadKakao().then(k => {
    miniMap = new k.maps.Map(mini, { center: p.lat != null ? LL(p.lat, p.lng) : LL(37.5665, 126.978), level: p.lat != null ? 3 : 7 });
    k.maps.event.addListener(miniMap, 'click', e => setLoc(e.latLng.getLat(), e.latLng.getLng(), true));
    placePin();
  }).catch(() => {
    mini.replaceChildren(h('div.mini-off', h('span', '카카오맵 키를 설정하면 여기서 위치를 고를 수 있습니다.'), h('a.btn.sm', { href: '#settings' }, '설정')));
  });
  if (p.lat != null) setLoc(p.lat, p.lng, false);
  else if (pendingPin) { setLoc(pendingPin.lat, pendingPin.lng, 'force'); pendingPin = null; }
  else if (isNew) useGps();
}

/* ================= 설정 ================= */

function renderSettings() {
  const keyField = (k, label, ph, help) => {
    const inp = h('input', { id: `s-${k}`, type: 'password', autocomplete: 'off', value: settings.get(k) || '', placeholder: ph, onchange: () => { settings.set(k, inp.value.trim()); toast('저장했습니다'); } });
    return h('label.field', h('span.lbl', label), inp, h('small.muted', help));
  };
  const stt = h('select', { id: 's-stt', onchange: () => settings.set('sttModel', stt.value) },
    [['gpt-4o-mini-transcribe', 'gpt-4o-mini-transcribe (기본, 저렴)'], ['gpt-4o-transcribe', 'gpt-4o-transcribe (더 정확, 약 2배)'], ['whisper-1', 'whisper-1']]
      .map(([v, t]) => h('option', { value: v, selected: (settings.get('sttModel') || 'gpt-4o-mini-transcribe') === v }, t)));
  const aiSel = h('select', { id: 's-aimode', onchange: () => { settings.set('aiMode', aiSel.value); toast('저장했습니다'); } },
    Object.entries(AI_MODES).map(([v, m]) => h('option', { value: v, selected: (settings.get('aiMode') || 'save') === v }, m.label)));
  const usage = h('p.muted.small', '저장 공간 확인 중…');
  navigator.storage?.estimate?.().then(e => { usage.textContent = `이 휴대폰에 ${fmtSize(e.usage || 0)} 사용 중 (여유 ${fmtSize((e.quota || 0) - (e.usage || 0))})`; });
  const importIn = h('input', { type: 'file', accept: '.zip,application/zip', hidden: true, onchange: e => importZip(e.target.files[0]) });

  view.append(
    h('header.bar', h('h1', '설정')),
    h('section.sec', h('h2', '카카오맵'),
      h('label.field', h('span.lbl', 'JavaScript 키'),
        h('input', { id: 's-kakaoKey', autocomplete: 'off', value: settings.get('kakaoKey') || '', placeholder: import.meta.env.VITE_KAKAO_KEY ? '비워 두면 앱에 내장된 키 사용' : '32자리 영문·숫자',
          onchange: e => { settings.set('kakaoKey', e.target.value.trim()); toast('저장했습니다. 지도를 다시 불러옵니다'); setTimeout(() => { location.hash = '#map'; location.reload(); }, 900); } }),
        h('small.muted', 'developers.kakao.com → 앱 → 플랫폼 키 → JavaScript 키')),
      h('div.field', h('span.lbl', '카카오에 등록할 사이트 도메인'),
        h('div.copy-row', h('code', location.origin), h('button.btn.sm', { type: 'button', onclick: () => copy(location.origin) }, '복사')),
        h('small.muted', '앱 → 플랫폼 키 → JavaScript 키 → JavaScript SDK 도메인에 위 주소를 추가해야 지도가 열립니다.'))),
    h('section.sec', h('h2', 'AI 연결'),
      h('p.muted.small', '키는 이 휴대폰 안에만 저장되고, 변환·정리할 때 각 회사 서버로 직접 보내집니다.'),
      keyField('openaiKey', 'OpenAI API 키 (음성 → 텍스트)', 'sk-…', 'platform.openai.com → API keys에서 발급'),
      h('label.field', h('span.lbl', '음성 변환 모델'), stt),
      h('label.field', h('span.lbl', 'AI 품질 (녹음 정리 · 서류 분석)'), aiSel,
        h('small.muted', '절약 모드로도 정리·서류 읽기는 충분합니다. 결과가 부족하거나 "자동 분석할 수 없습니다"가 나올 때만 균형으로 바꿔 다시 분석하세요.')),
      keyField('anthropicKey', 'Anthropic API 키 (Claude 정리)', 'sk-ant-…', 'console.anthropic.com → API Keys에서 발급'),
      aiTestBox()),
    h('section.sec', h('h2', '백업'),
      usage,
      h('p.muted.small', '기록은 이 휴대폰의 브라우저 저장소에만 있습니다. 앱을 지우거나 사이트 데이터를 삭제하면 사라지니 주기적으로 백업하세요.'),
      h('div.row-btns.wrap',
        h('button.btn.primary', { onclick: exportZip }, '전체 백업 (ZIP)'),
        h('button.btn', { onclick: () => importIn.click() }, '백업 불러오기'), importIn)),
    h('section.sec', h('h2', '홈 화면 아이콘'),
      h('p.muted.small', isStandalone() ? '지금 홈 화면 아이콘으로 실행 중입니다.' : '홈 화면에 아이콘을 만들면 현장에서 한 번에 열 수 있습니다.'),
      isStandalone() ? null : h('button.btn.primary', { onclick: openInstall }, '홈 화면에 추가하기')),
    h('section.sec', h('h2', '이 앱에 대해'),
      h('p.muted.small', '지도: 카카오맵. 음성 변환: OpenAI. 정리: Anthropic Claude.')));
}

function aiTestBox() {
  const row = (name) => {
    const st = h('span.test-st', '확인 전');
    const msg = h('small.muted');
    return { el: h('div.test-row', h('b', name), st, msg), st, msg };
  };
  const o = row('OpenAI (음성 → 텍스트)');
  const a = row('Anthropic (Claude 정리)');
  const set = (r, res) => { r.st.textContent = res.ok ? '✓ 정상' : '✕ 문제'; r.st.className = `test-st ${res.ok ? 'ok' : 'bad'}`; r.msg.textContent = res.msg; };
  const btn = h('button.btn.primary', {
    onclick: async () => {
      btn.disabled = true;
      for (const r of [o, a]) { r.st.textContent = '확인 중…'; r.st.className = 'test-st'; r.msg.textContent = ''; }
      const [ro, ra] = await Promise.all([testOpenAI(), testAnthropic()]);
      set(o, ro); set(a, ra);
      btn.disabled = false;
    },
  }, '연결 확인');
  return h('div.test-box', btn, o.el, a.el, h('small.muted', '키를 붙여넣은 뒤 칸 밖을 한 번 누르고(저장) 확인하세요. 확인할 때 아주 짧은 요청을 실제로 보내므로 1원 미만이 쓰일 수 있습니다.'));
}

async function exportZip() {
  toast('백업 파일 만드는 중…');
  const { props, photos, audios, docs } = await db.dumpAll();
  const zip = new JSZip();
  const meta = { version: 2, exportedAt: new Date().toISOString(), props, photos: [], audios: [], docs: [] };
  for (const ph of photos) {
    zip.file(`photos/${ph.id}.jpg`, ph.blob);
    if (ph.thumb) zip.file(`photos/${ph.id}_t.jpg`, ph.thumb);
    meta.photos.push({ id: ph.id, propId: ph.propId, createdAt: ph.createdAt, thumb: !!ph.thumb });
  }
  for (const a of audios) {
    const { blob, ...rest } = a;
    zip.file(`audio/${a.id}`, blob);
    meta.audios.push(rest);
  }
  for (const d of docs) {
    const { blob, ...rest } = d;
    zip.file(`docs/${d.id}`, blob);
    meta.docs.push(rest);
  }
  zip.file('data.json', JSON.stringify(meta, null, 1));
  const blob = await zip.generateAsync({ type: 'blob' });
  const name = `임장기록_${today()}.zip`;
  const file = new File([blob], name, { type: 'application/zip' });
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
}

async function importZip(file) {
  if (!file) return;
  try {
    const zip = await JSZip.loadAsync(file);
    const meta = JSON.parse(await zip.file('data.json').async('string'));
    const photos = [];
    for (const m of meta.photos) {
      const blob = new Blob([await zip.file(`photos/${m.id}.jpg`).async('arraybuffer')], { type: 'image/jpeg' });
      const t = m.thumb && zip.file(`photos/${m.id}_t.jpg`);
      const thumb = t ? new Blob([await t.async('arraybuffer')], { type: 'image/jpeg' }) : null;
      photos.push({ ...m, blob, thumb });
    }
    const audios = [];
    for (const m of meta.audios) {
      audios.push({ ...m, blob: new Blob([await zip.file(`audio/${m.id}`).async('arraybuffer')], { type: m.mime || 'audio/mp4' }) });
    }
    await db.bulkPut('props', meta.props);
    await db.bulkPut('photos', photos);
    await db.bulkPut('audios', audios);
    const docs = [];
    for (const m of meta.docs || []) {
      docs.push({ ...m, blob: new Blob([await zip.file(`docs/${m.id}`).async('arraybuffer')], { type: m.mime || 'application/octet-stream' }) });
    }
    await db.bulkPut('docs', docs);
    toast(`물건 ${meta.props.length}건을 불러왔습니다`);
  } catch (e) { toast(`불러오기 실패: 올바른 백업 파일인지 확인하세요 (${e.message})`, 4000); }
}

/* ================= 시작 ================= */

// QR 코드로 연 경우: 주소에 담긴 카카오 키를 저장하고 주소에서 지움 (?kakao=KEY)
{
  const qs = new URLSearchParams(location.search);
  const k = qs.get('kakao');
  if (k && /^[0-9a-f]{32}$/i.test(k)) {
    settings.set('kakaoKey', k);
    history.replaceState(null, '', location.pathname + (location.hash || '#map'));
    setTimeout(() => toast('카카오맵 키를 저장했습니다'), 500);
  }
}
navigator.storage?.persist?.();
if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('./sw.js');
route();

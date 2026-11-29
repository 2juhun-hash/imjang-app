// PDF 라이브러리는 앱과 한 파일로 묶어, 인터넷이 끊겨도(오프라인) PDF를 만들 수 있게 함
import { jsPDF } from 'jspdf';
// 공유용 보고서 만들기: 전체 내용을 글(텍스트)과 이미지(카톡에서 바로 보이는 JPG)로
import { won, priceLabel, toPyeong } from './util.js';

const sec = (title, list) => (list?.length ? { title, items: list } : null);
const stars = n => (n ? '★'.repeat(n) + '☆'.repeat(5 - n) : '');
const perPy = (price, area) => (price && area ? Math.round(price / toPyeong(area)) : null);

export function noteSections(s) {
  return [
    sec('입지 · 교통', s.location), sec('학군 · 생활', s.living), sec('건물 · 내부', s.building),
    sec('가격 · 시세', s.price), sec('장점', s.pros), sec('단점 · 리스크', s.cons), sec('추가로 확인할 것', s.todo),
  ].filter(Boolean);
}

// 보고서 구조 (글과 이미지가 같은 내용을 씀)
export function reportBlocks(p, { audios = [], docs = [] } = {}) {
  const B = [];
  const isFinal = !!p.auction;
  B.push({ t: 'kicker', text: `${isFinal ? (['경매', '공매'].includes(p.deal) ? '경매 물건 최종 보고서' : '물건 최종 보고서') : '임장 보고서'} · 작성 ${new Date().toLocaleDateString('ko-KR')}` });
  B.push({ t: 'title', text: p.name || '이름 없음' });
  const sub = [p.status, p.visitDate && `방문 ${p.visitDate}`, stars(p.rating)].filter(Boolean).join('  ·  ');
  if (sub) B.push({ t: 'sub', text: sub });
  if (p.caseNo && ['경매', '공매'].includes(p.deal)) B.push({ t: 'kv', k: p.deal === '공매' ? '물건관리번호' : '사건번호', v: p.caseNo });
  if (p.address) B.push({ t: 'kv', k: '주소', v: p.address });
  const price = priceLabel(p);
  if (price || p.deal) B.push({ t: 'kv', k: p.deal || '가격', v: price || '-' });
  if (p.type) B.push({ t: 'kv', k: '유형', v: p.type });
  if (p.area) B.push({ t: 'kv', k: '전용면적', v: `${p.area}㎡ (${toPyeong(p.area)}평)${perPy(p.price, p.area) ? ` · 평당 ${won(perPy(p.price, p.area))}` : ''}` });
  if (p.floor) B.push({ t: 'kv', k: '층', v: `${p.floor}${p.floorTotal ? ` / ${p.floorTotal}` : ''}층 ${p.direction || ''}`.trim() });
  else if (p.direction) B.push({ t: 'kv', k: '방향', v: p.direction });
  if (p.year) B.push({ t: 'kv', k: '준공', v: `${p.year}년 (${new Date().getFullYear() - p.year}년차)` });
  if (p.contact) B.push({ t: 'kv', k: '연락처', v: p.contact });
  if (p.tags?.length) B.push({ t: 'kv', k: '특징', v: p.tags.join(', ') });

  // 종합 의견 (서류 AI 분석 + 임장)
  const a = p.auction;
  if (a) {
    B.push({ t: 'h', text: '종합 의견' });
    B.push({ t: 'verdict', text: a.verdict });
    if (a.one_line) B.push({ t: 'p', text: a.one_line, bold: true });
    if (a.appraisal) B.push({ t: 'kv', k: '감정가', v: a.appraisal });
    if (a.min_price) B.push({ t: 'kv', k: '최저매각가', v: a.min_price });
    if (a.base_right) B.push({ t: 'kv', k: '말소기준권리', v: a.base_right });
    if (a.tenants_summary) B.push({ t: 'kv', k: '임차인', v: a.tenants_summary });
    if (a.checks?.length) { B.push({ t: 'h2', text: '확인 체크' }); a.checks.forEach(c => B.push({ t: 'li', text: `[${c.status}] ${c.item}${c.note ? ` — ${c.note}` : ''}` })); }
    if (a.assumed?.length) { B.push({ t: 'h2', text: '인수되는 권리' }); a.assumed.forEach(x => B.push({ t: 'li', text: x })); }
    if (a.risks?.length) { B.push({ t: 'h2', text: '위험 요소' }); a.risks.forEach(x => B.push({ t: 'li', text: x })); }
    if (a.todo?.length) { B.push({ t: 'h2', text: '추가로 확인할 것' }); a.todo.forEach(x => B.push({ t: 'li', text: x })); }
  }

  // 서류별 분석
  const REQUIRED = ['매각물건명세서', '감정평가서', '등기부등본', '건축물대장'];
  if (['경매', '공매'].includes(p.deal) || docs.some(d => d.analysis)) {
    B.push({ t: 'h', text: '서류 확인' });
    for (const k of REQUIRED) {
      const d = docs.find(x => x.kind === k);
      B.push({ t: 'kv', k, v: !d ? '없음 (미확인)' : d.analysis ? '확인 · AI 분석 완료' : '첨부됨 · 분석 전' });
    }
    for (const d of docs.filter(x => x.analysis)) {
      const x = d.analysis;
      B.push({ t: 'h2', text: `${d.kind}` });
      (x.key_facts || []).forEach(f => B.push({ t: 'li', text: `${f.label}: ${f.value}` }));
      (x.rights || []).forEach(r => B.push({ t: 'li', text: [r.order, r.date, r.type, r.holder, r.amount].filter(Boolean).join(' · ') + (r.extinguished && r.extinguished !== '불명' ? ` (${r.extinguished})` : '') }));
      (x.tenants || []).forEach(t => B.push({ t: 'li', text: ['임차인', t.name, t.move_in && `전입 ${t.move_in}`, t.fixed_date && `확정 ${t.fixed_date}`, t.deposit && `보증금 ${t.deposit}`, t.claimed && `배당요구 ${t.claimed}`].filter(Boolean).join(' · ') }));
      (x.assumed_rights || []).forEach(t => B.push({ t: 'li', text: `소멸되지 않는 권리: ${t}` }));
      (x.risks || []).forEach(t => B.push({ t: 'li', text: `주의: ${t}` }));
    }
  }

  if (p.memo) { B.push({ t: 'h', text: '임장 메모' }); B.push({ t: 'p', text: p.memo }); }

  // 주변 시세
  const comps = (p.comps || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  if (comps.length) {
    B.push({ t: 'h', text: `주변 시세 ${comps.length}건` });
    const avg = l => (l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : null);
    const sale = avg(comps.filter(c => c.deal === '매매').map(c => perPy(c.price, c.area)).filter(Boolean));
    const jeon = avg(comps.filter(c => c.deal === '전세').map(c => perPy(c.price, c.area)).filter(Boolean));
    const mine = perPy(p.price, p.area);
    if (mine) B.push({ t: 'kv', k: '이 물건 평당', v: won(mine) });
    if (sale) B.push({ t: 'kv', k: '주변 매매 평당', v: won(sale) });
    if (jeon) B.push({ t: 'kv', k: '주변 전세 평당', v: won(jeon) });
    if (sale && jeon) B.push({ t: 'kv', k: '전세가율', v: `${Math.round((jeon / sale) * 100)}%` });
    if (mine && sale) {
      const d = Math.round(((mine - sale) / sale) * 100);
      B.push({ t: 'p', text: d === 0 ? '주변 매매 평균과 같은 수준' : `주변 매매 평균보다 평당 ${Math.abs(d)}% ${d < 0 ? '낮음' : '높음'}` });
    }
    for (const c of comps) {
      const amt = c.deal === '월세' ? `${won(c.price)} / ${c.rent || 0}` : won(c.price);
      B.push({ t: 'li', text: [`[${c.deal}] ${c.name || ''}`, amt, c.area && `${toPyeong(c.area)}평`, c.floor && `${c.floor}층`, c.date, c.source, c.memo].filter(Boolean).join(' · ') });
    }
  }

  // AI 정리 + 녹음 원문
  audios.forEach((a, i) => {
    const label = audios.length > 1 ? ` ${i + 1}` : '';
    if (a.summary) {
      B.push({ t: 'h', text: `녹음 정리${label}` });
      if (a.summary.one_line) B.push({ t: 'p', text: a.summary.one_line, bold: true });
      for (const s of noteSections(a.summary)) {
        B.push({ t: 'h2', text: s.title });
        s.items.forEach(x => B.push({ t: 'li', text: x }));
      }
    }
    if (a.transcript) { B.push({ t: 'h', text: `녹음 원문${label}`, textOnly: !!a.summary }); B.push({ t: 'p', text: a.transcript, textOnly: !!a.summary }); }
  });

  if (docs.length) {
    B.push({ t: 'h', text: `첨부 서류 ${docs.length}개` });
    docs.forEach(d => B.push({ t: 'li', text: `${d.kind} · ${d.name}` }));
  }
  if (a) B.push({ t: 'note', text: '이 보고서의 서류 분석과 종합 의견은 AI가 서류를 읽고 정리한 검토 보조 자료입니다. 권리 인수 여부 등 최종 판단은 서류 원문과 전문가 확인을 거치세요.' });
  if (p.lat != null) {
    // 지도 링크는 글 공유에만 (보고서 이미지에서는 뺌)
    B.push({ t: 'h', text: '위치', textOnly: true });
    B.push({ t: 'p', text: `https://map.kakao.com/link/map/${encodeURIComponent(p.name || '물건')},${p.lat},${p.lng}`, textOnly: true });
  }
  return B;
}

export function reportText(blocks) {
  const out = [];
  for (const b of blocks) {
    if (b.t === 'kicker') out.push(b.text);
    else if (b.t === 'verdict') out.push(`판단: ${b.text}`);
    else if (b.t === 'title') out.push(`■ ${b.text}`);
    else if (b.t === 'sub') out.push(b.text);
    else if (b.t === 'kv') out.push(`${b.k}: ${b.v}`);
    else if (b.t === 'h') out.push('', `[${b.text}]`);
    else if (b.t === 'h2') out.push(`< ${b.text} >`);
    else if (b.t === 'li') out.push(`- ${b.text}`);
    else out.push(b.text);
  }
  return out.join('\n');
}

/* ---------- 보고서 이미지 (여러 장으로 나눔) ---------- */

const W = 1080, PAD = 64, PAGE_H = Math.round(W * 297 / 210); // A4 비율
const FONT = '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';
const C = { bg: '#ffffff', ink: '#17211d', muted: '#5f6d66', accent: '#1f4d3f', soft: '#e2ece6', line: '#dde3dc', gold: '#b07d0c' };

function wrap(ctx, text, maxW) {
  const lines = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const ch of para) {
      const t = line + ch;
      if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = ch.trimStart(); } else line = t;
    }
    lines.push(line);
  }
  return lines;
}

export async function reportImages(blocks, firstPhoto, { fullLastPage = false } = {}) {
  const pages = [];
  let c, ctx, y;
  const newPage = () => {
    c = document.createElement('canvas'); c.width = W; c.height = PAGE_H;
    ctx = c.getContext('2d'); ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, PAGE_H);
    ctx.textBaseline = 'top';
    y = PAD; pages.push(c);
    if (pages.length > 1) { ctx.font = `500 26px ${FONT}`; ctx.fillStyle = C.muted; ctx.fillText(`(이어서 ${pages.length}쪽)`, PAD, y); y += 50; }
  };
  const need = h => { if (y + h > PAGE_H - PAD) newPage(); };
  const text = (str, size, weight, color, x = PAD, gap = 1.5) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    for (const ln of wrap(ctx, str, W - x - PAD)) { need(size * gap); ctx.fillStyle = color; ctx.fillText(ln, x, y); y += size * gap; }
  };
  newPage();

  // 머리 띠
  ctx.fillStyle = C.accent; ctx.fillRect(0, 0, W, 14);
  const kicker = blocks.find(b => b.t === 'kicker')?.text || '임장노트';
  ctx.font = `700 26px ${FONT}`; ctx.fillStyle = C.accent; ctx.fillText(kicker, PAD, y); y += 48;

  if (firstPhoto) {
    try {
      const bmp = await createImageBitmap(firstPhoto);
      const h = Math.round(Math.min(560, ((W - PAD * 2) / bmp.width) * bmp.height));
      const sw = bmp.width, sh = Math.round((h / (W - PAD * 2)) * bmp.width);
      ctx.drawImage(bmp, 0, Math.max(0, (bmp.height - sh) / 2), sw, Math.min(sh, bmp.height), PAD, y, W - PAD * 2, h);
      y += h + 32;
    } catch { /* 사진 없이 진행 */ }
  }

  for (const b of blocks) {
    if (b.textOnly) continue; // 긴 녹음 원문은 글 공유에만
    if (b.t === 'kicker') continue;
    if (b.t === 'title') text(b.text, 52, 800, C.ink, PAD, 1.3);
    else if (b.t === 'verdict') {
      const col = { '입찰 검토 가능': '#1f7a5a', '주의 필요': '#b07d0c', '입찰 비추천': '#b4382c' }[b.text] || '#5f6d66';
      need(70); ctx.font = `800 32px ${FONT}`;
      const w = ctx.measureText(b.text).width + 40;
      ctx.fillStyle = col; ctx.globalAlpha = 0.12; ctx.fillRect(PAD, y, w, 56); ctx.globalAlpha = 1;
      ctx.fillStyle = col; ctx.fillText(b.text, PAD + 20, y + 11); y += 72;
    }
    else if (b.t === 'note') { y += 20; text(b.text, 24, 400, C.muted, PAD, 1.5); }
    else if (b.t === 'sub') { text(b.text, 30, 500, C.muted); y += 10; }
    else if (b.t === 'kv') {
      ctx.font = `600 28px ${FONT}`;
      need(46); ctx.fillStyle = C.muted; ctx.fillText(b.k, PAD, y);
      const yy = y; ctx.font = `700 32px ${FONT}`;
      const lines = wrap(ctx, b.v, W - PAD * 2 - 230);
      lines.forEach((ln, i) => { if (i) { y += 46; need(46); } ctx.fillStyle = C.ink; ctx.fillText(ln, PAD + 230, i ? y : yy); });
      y += 54;
    } else if (b.t === 'h') {
      y += 22; need(80 + 46 * 2); // 제목만 쪽 끝에 남지 않게
      ctx.fillStyle = C.line; ctx.fillRect(PAD, y, W - PAD * 2, 2); y += 24;
      text(b.text, 36, 800, C.accent, PAD, 1.4); y += 4;
    } else if (b.t === 'h2') { y += 8; need(45 + 46 * 2); text(b.text, 30, 700, C.gold, PAD, 1.4); }
    else if (b.t === 'li') {
      ctx.font = `400 30px ${FONT}`;
      const lines = wrap(ctx, b.text, W - PAD * 2 - 36);
      lines.forEach((ln, i) => { need(46); ctx.fillStyle = C.ink; if (!i) ctx.fillText('•', PAD + 4, y); ctx.fillText(ln, PAD + 36, y); y += 46; });
    } else text(b.text, 30, b.bold ? 700 : 400, C.ink, PAD, 1.55);
  }

  // 마지막 쪽은 내용 길이에 맞게 자름
  const last = pages[pages.length - 1];
  const used = Math.min(PAGE_H, Math.ceil(y + PAD));
  if (used < PAGE_H && !fullLastPage) {
    const t = document.createElement('canvas'); t.width = W; t.height = used;
    t.getContext('2d').drawImage(last, 0, 0); pages[pages.length - 1] = t;
  }
  return Promise.all(pages.map(pg => new Promise(r => pg.toBlob(r, 'image/jpeg', 0.9))));
}

/* ---------- 임장보고서 PDF (보고서 쪽 + 현장 사진 쪽) ---------- */

const blobToBytes = async b => new Uint8Array(await b.arrayBuffer());

export async function reportPdf(blocks, photos = []) {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
  const PW = 210, PH = 297;

  // 1) 보고서 쪽: 한글이 깨지지 않도록 화면 글꼴로 그린 이미지를 쪽마다 넣음
  const pages = await reportImages(blocks, photos[0], { fullLastPage: true });
  for (let i = 0; i < pages.length; i++) {
    if (i) pdf.addPage();
    pdf.addImage(await blobToBytes(pages[i]), 'JPEG', 0, 0, PW, PH, undefined, 'FAST');
  }

  // 2) 현장 사진 쪽: 한 쪽에 2장씩, 사진 번호를 위에 적음
  if (photos.length) {
    const M = 12, GAP = 8, LABEL = 7;
    const boxW = PW - M * 2, boxH = (PH - M * 2 - GAP - LABEL * 2) / 2;
    for (let i = 0; i < photos.length; i++) {
      const slot = i % 2;
      if (!slot) pdf.addPage();
      const bmp = await createImageBitmap(photos[i]);
      const r = Math.min(boxW / bmp.width, boxH / bmp.height);
      const w = bmp.width * r, h = bmp.height * r;
      bmp.close?.();
      const top = M + slot * (boxH + LABEL + GAP);
      // 라벨은 한글 대신 숫자만 써서 글꼴 문제를 피함
      pdf.setFontSize(10); pdf.setTextColor(95, 109, 102);
      pdf.text(`${i + 1} / ${photos.length}`, M, top + 5);
      pdf.addImage(await blobToBytes(photos[i]), 'JPEG', M + (boxW - w) / 2, top + LABEL + (boxH - h) / 2, w, h, undefined, 'FAST');
    }
  }
  return pdf.output('blob');
}

import Anthropic from '@anthropic-ai/sdk';
import { settings } from './settings.js';

const MAX_UPLOAD = 24 * 1024 * 1024; // OpenAI 전사 API 한도 25MB
const CHUNK_SEC = 10 * 60;           // 큰 파일은 10분 단위로 나눠 전사

/* ---------- 음성 → 텍스트 (OpenAI) ---------- */

async function transcribeBlob(blob, filename, onStatus) {
  const key = settings.get('openaiKey');
  if (!key) throw new Error('설정에서 OpenAI API 키를 먼저 입력하세요.');
  const fd = new FormData();
  fd.append('file', blob, filename);
  fd.append('model', settings.get('sttModel') || 'gpt-4o-transcribe');
  fd.append('language', 'ko');
  fd.append('response_format', 'json');
  fd.append('prompt', '부동산 임장 현장 녹음입니다. 평, 전용면적, 매매가, 전세, 월세, 보증금, 역세권, 학군, 재건축, 리모델링 같은 용어가 나옵니다.');
  let res;
  try {
    res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}` },
      body: fd,
    });
  } catch (e) {
    if (onStatus === undefined) throw e; // 연결 확인에서 따로 처리
    throw new Error(navigator.onLine === false ? '인터넷 연결이 끊겼습니다. 녹음은 저장되어 있으니 나중에 다시 하세요.' : '음성 변환 실패: OpenAI 키가 올바르지 않거나 연결 문제입니다. 설정 → 연결 확인을 눌러 보세요.');
  }
  if (!res.ok) {
    let msg = `${res.status}`;
    try { msg = (await res.json()).error?.message || msg; } catch {}
    const err = new Error(`음성 변환 실패: ${msg}`);
    err.status = res.status;
    throw err;
  }
  return (await res.json()).text || '';
}

function extOf(mime, name) {
  const m = (name || '').match(/\.(\w+)$/);
  if (m) return m[1];
  if (mime.includes('mp4') || mime.includes('m4a') || mime.includes('aac')) return 'm4a';
  if (mime.includes('webm')) return 'webm';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('wav')) return 'wav';
  return 'mp3';
}

// 16kHz 모노 WAV 조각으로 나누기 (긴 녹음용)
async function splitToWavChunks(blob) {
  const buf = await blob.arrayBuffer();
  const ctx = new OfflineAudioContext(1, 1, 16000);
  const audio = await ctx.decodeAudioData(buf);
  const rate = audio.sampleRate;
  const len = audio.length;
  // 모노 믹스다운
  const mono = new Float32Array(len);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const d = audio.getChannelData(c);
    for (let i = 0; i < len; i++) mono[i] += d[i] / audio.numberOfChannels;
  }
  const per = CHUNK_SEC * rate;
  const chunks = [];
  for (let s = 0; s < len; s += per) chunks.push(encodeWav(mono.subarray(s, Math.min(len, s + per)), rate));
  return chunks;
}

function encodeWav(samples, rate) {
  const b = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(b);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVE');
  w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Blob([b], { type: 'audio/wav' });
}

export async function transcribe(audio, onStatus = () => {}) {
  const { blob, mime = '', name } = audio;
  if (blob.size <= MAX_UPLOAD) {
    try {
      onStatus('음성을 텍스트로 바꾸는 중…');
      return await transcribeBlob(blob, `audio.${extOf(mime, name)}`, onStatus);
    } catch (e) {
      // 길이 제한 등으로 거절되면 조각내서 다시 시도
      if (e.status !== 400) throw e;
    }
  }
  onStatus('긴 녹음이라 나눠서 처리하는 중…');
  const chunks = await splitToWavChunks(blob);
  const parts = [];
  for (let i = 0; i < chunks.length; i++) {
    onStatus(`음성 변환 중 (${i + 1}/${chunks.length})…`);
    parts.push(await transcribeBlob(chunks[i], `part${i + 1}.wav`, onStatus));
  }
  return parts.join('\n');
}

/* ---------- 텍스트 → 임장 노트 정리 (Claude) ---------- */

const nullable = t => ({ anyOf: [{ type: t }, { type: 'null' }] });
const strList = { type: 'array', items: { type: 'string' } };

const NOTE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['one_line', 'location', 'living', 'building', 'price', 'pros', 'cons', 'todo', 'extracted'],
  properties: {
    one_line: { type: 'string', description: '이 물건에 대한 한 줄 평' },
    location: strList,   // 입지·교통
    living: strList,     // 학군·생활편의
    building: strList,   // 건물·단지·내부 상태
    price: strList,      // 가격·시세·협상
    pros: strList,
    cons: strList,       // 단점·리스크
    todo: strList,       // 추가 확인할 것
    extracted: {
      type: 'object',
      additionalProperties: false,
      required: ['name', 'type', 'deal', 'price', 'deposit', 'rent', 'area', 'floor', 'floorTotal', 'direction', 'year'],
      properties: {
        name: nullable('string'),
        type: { anyOf: [{ type: 'string', enum: ['아파트', '빌라', '오피스텔', '단독/다가구', '상가', '토지', '기타'] }, { type: 'null' }] },
        deal: { anyOf: [{ type: 'string', enum: ['매매', '전세', '월세', '경매', '공매'] }, { type: 'null' }] },
        price: nullable('number'),
        deposit: nullable('number'),
        rent: nullable('number'),
        area: nullable('number'),
        floor: nullable('number'),
        floorTotal: nullable('number'),
        direction: nullable('string'),
        year: nullable('number'),
      },
    },
  },
};

const SYSTEM = `당신은 부동산 임장(현장 답사) 기록을 정리하는 비서입니다.
사용자가 현장에서 말로 남긴 녹음의 전사문이 주어집니다. 전사문에는 오타, 잡음, 중개사와의 대화가 섞여 있을 수 있습니다.
- 녹음에 실제로 나온 내용만 정리하세요. 추측하거나 지어내지 마세요. 나오지 않은 항목은 빈 배열로 두세요.
- 각 항목은 짧은 한국어 문장 하나로, 숫자(가격, 평수, 층, 도보 시간 등)는 그대로 살리세요.
- todo에는 녹음에서 "확인해봐야", "물어봐야" 등으로 언급된 것과, 내용상 확인이 필요해 보이는 것(등기, 관리비, 하자 등)을 넣으세요.
- extracted의 금액은 모두 '만원' 단위 숫자입니다 (예: 3억2천 → 32000). 면적은 전용면적 ㎡ 숫자입니다 (평으로만 말했다면 ×3.3058 해서 ㎡로). 녹음에 없으면 null.
- price는 매매가 또는 경매 감정가/최저가, deposit은 전세금 또는 월세 보증금, rent는 월세입니다.`;

export async function summarize(transcript, prop) {
  const key = settings.get('anthropicKey');
  if (!key) throw new Error('설정에서 Anthropic(Claude) API 키를 먼저 입력하세요.');
  const client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true });

  const known = prop ? `\n\n[이미 입력된 물건 정보]\n이름: ${prop.name || '-'}\n주소: ${prop.address || '-'}\n유형: ${prop.type || '-'} / 거래: ${prop.deal || '-'}` : '';

  let res;
  try {
    res = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: NOTE_SCHEMA } },
      system: SYSTEM,
      messages: [{ role: 'user', content: `[녹음 전사문]\n${transcript}${known}` }],
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error('Claude API 키가 올바르지 않습니다. 설정을 확인하세요.');
    if (e instanceof Anthropic.RateLimitError) throw new Error('요청이 많아 잠시 막혔습니다. 1분 뒤 다시 시도하세요.');
    if (e instanceof Anthropic.APIConnectionError) throw new Error('인터넷 연결을 확인하세요. 녹음은 저장되어 있으니 나중에 다시 정리할 수 있습니다.');
    if (e instanceof Anthropic.APIError) throw new Error(`정리 실패: ${e.message}`);
    throw e;
  }
  if (res.stop_reason === 'refusal') throw new Error('이 녹음은 자동 정리할 수 없습니다. 전사문을 직접 확인하세요.');
  if (res.stop_reason === 'max_tokens') throw new Error('녹음이 너무 길어 정리가 잘렸습니다. 나눠서 올려주세요.');
  const text = res.content.filter(b => b.type === 'text').map(b => b.text).join('');
  return JSON.parse(text);
}

/* ---------- 키 연결 확인 (설정 화면) ---------- */

// OpenAI: 0.5초짜리 무음으로 실제 변환까지 해 봄 (비용 거의 0)
export async function testOpenAI() {
  const key = settings.get('openaiKey');
  if (!key) return { ok: false, msg: '키가 비어 있습니다.' };
  if (!key.startsWith('sk-')) return { ok: false, msg: 'OpenAI 키는 sk-로 시작합니다. 다른 키를 넣지 않았는지 확인하세요.' };
  try {
    const silent = encodeWav(new Float32Array(8000), 16000);
    await transcribeBlob(silent, 'test.wav');
    return { ok: true, msg: '연결됨. 음성 변환을 쓸 수 있습니다.' };
  } catch (e) {
    const m = e.message || '';
    if (e.status === 401) return { ok: false, msg: '키가 올바르지 않습니다. 다시 복사해서 붙여넣으세요.' };
    if (e.status === 429 || /quota|billing/i.test(m)) return { ok: false, msg: '크레딧이 없습니다. platform.openai.com → Billing에서 충전하세요.' };
    // OpenAI는 키가 틀리면 브라우저가 읽을 수 없는 응답을 보내 네트워크 오류처럼 보임
    if (e instanceof TypeError) return { ok: false, msg: navigator.onLine === false ? '인터넷 연결을 확인하세요.' : '키가 올바르지 않거나 만료되었습니다. platform.openai.com에서 새 키를 만들어 다시 붙여넣으세요.' };
    return { ok: false, msg: m };
  }
}

// Anthropic: 아주 짧은 요청 하나를 보내 봄 (비용 1원 미만)
export async function testAnthropic() {
  const key = settings.get('anthropicKey');
  if (!key) return { ok: false, msg: '키가 비어 있습니다.' };
  if (!key.startsWith('sk-ant-')) return { ok: false, msg: 'Anthropic 키는 sk-ant-로 시작합니다. 다른 키를 넣지 않았는지 확인하세요.' };
  const client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true });
  try {
    await client.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 256,
      output_config: { effort: 'low' },
      messages: [{ role: 'user', content: '연결 확인입니다. "확인"이라고만 답하세요.' }],
    });
    return { ok: true, msg: '연결됨. Claude 정리를 쓸 수 있습니다.' };
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return { ok: false, msg: '키가 올바르지 않습니다. 다시 복사해서 붙여넣으세요.' };
    if (e instanceof Anthropic.PermissionDeniedError) return { ok: false, msg: '이 키로는 사용 권한이 없습니다. 콘솔에서 키 상태를 확인하세요.' };
    if (e instanceof Anthropic.RateLimitError) return { ok: false, msg: '요청이 많아 잠시 막혔습니다. 1분 뒤 다시 확인하세요.' };
    if (e instanceof Anthropic.BadRequestError && /credit|balance/i.test(e.message)) return { ok: false, msg: '크레딧이 없습니다. console.anthropic.com → Billing에서 충전하세요.' };
    if (e instanceof Anthropic.APIConnectionError) return { ok: false, msg: '인터넷 연결을 확인하세요.' };
    if (e instanceof Anthropic.APIError) return { ok: false, msg: e.message };
    return { ok: false, msg: String(e.message || e) };
  }
}

/* ---------- 경매 서류 AI 분석 (Claude가 PDF·사진을 직접 읽음) ---------- */

const MAX_DOC_BYTES = 22 * 1024 * 1024; // 요청 한도(32MB)에서 base64 증가분을 뺀 크기

const blobToB64 = blob => new Promise((res, rej) => {
  const fr = new FileReader();
  fr.onload = () => res(String(fr.result).split(',')[1]);
  fr.onerror = () => rej(fr.error);
  fr.readAsDataURL(blob);
});

// 사진 서류는 JPEG로 줄여서 보냄 (HEIC 등도 처리)
async function imageToJpeg(blob) {
  const bmp = await createImageBitmap(blob);
  const s = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(r, 'image/jpeg', 0.88));
}

const str = { type: 'string' };
const strArr = { type: 'array', items: str };
const obj = (props) => ({ type: 'object', additionalProperties: false, required: Object.keys(props), properties: props });

const DOC_SCHEMA = obj({
  doc_type: str,
  key_facts: { type: 'array', items: obj({ label: str, value: str }) },
  rights: { type: 'array', items: obj({ order: str, date: str, type: str, holder: str, amount: str, extinguished: { type: 'string', enum: ['말소', '인수', '불명'] }, note: str }) },
  tenants: { type: 'array', items: obj({ name: str, part: str, move_in: str, fixed_date: str, deposit: str, rent: str, claimed: str, note: str }) },
  assumed_rights: strArr,
  risks: strArr,
  notes: strArr,
});

const DOC_SYSTEM = `당신은 한국 부동산 법원경매 서류를 읽고 핵심을 뽑는 보조자입니다.
- 서류에 실제로 적힌 내용만 옮기세요. 추측하거나 지어내지 마세요. 서류에 없는 칸은 빈 문자열이나 빈 배열로 두세요.
- 날짜는 YYYY-MM-DD, 금액은 서류 표기 그대로(예: 240,000,000원) 적으세요.
- 서류 종류별로 다음을 중점적으로 뽑으세요.
  · 매각물건명세서: 사건번호, 최선순위 설정일자, 배당요구종기, 점유자·임차인(전입일, 확정일자, 보증금, 차임, 배당요구 여부), 매각으로 소멸하지 않는 권리, 지상권 개요, 비고란.
  · 감정평가서: 감정평가액, 평가 기준일, 토지·건물 면적과 평가액, 이용 상태, 위치·교통·주변 환경, 특이사항.
  · 등기사항전부증명서(등기부등본): 소유자, 갑구(압류·가압류·경매개시결정 등)와 을구(근저당·전세권 등) 권리를 접수일 순서로 rights에, 말소기준권리가 될 수 있는 최선순위 권리.
  · 건축물대장: 주용도, 구조, 층수, 연면적·전용면적, 사용승인일, 위반건축물 표시 여부, 주차·승강기.
  · 현황조사서: 점유 관계, 임차인 조사 내용, 현장 상황.
- rights.extinguished는 서류에 근거가 있을 때만 '말소' 또는 '인수'로, 아니면 '불명'으로 하세요.
- risks에는 입찰자에게 불리할 수 있는 점(대항력 있는 임차인, 인수 권리, 위반건축물, 유치권·법정지상권 신고, 지분 매각 등)을 서류 근거와 함께 짧게 적으세요.`;

function client() {
  const key = settings.get('anthropicKey');
  if (!key) throw new Error('설정에서 Anthropic(Claude) API 키를 먼저 입력하세요.');
  return new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true });
}

async function askJson(c, { system, content, schema }) {
  let res;
  try {
    res = await c.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'high', format: { type: 'json_schema', schema } },
      system,
      messages: [{ role: 'user', content }],
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error('Claude API 키가 올바르지 않습니다. 설정 → 연결 확인을 눌러 보세요.');
    if (e instanceof Anthropic.RateLimitError) throw new Error('요청이 많아 잠시 막혔습니다. 1분 뒤 다시 시도하세요.');
    if (e instanceof Anthropic.APIConnectionError) throw new Error('인터넷 연결을 확인하세요.');
    if (e instanceof Anthropic.BadRequestError && /credit|balance/i.test(e.message)) throw new Error('Anthropic 크레딧이 없습니다. console.anthropic.com → Billing에서 충전하세요.');
    if (e instanceof Anthropic.APIError) throw new Error(`분석 실패: ${e.message}`);
    throw e;
  }
  if (res.stop_reason === 'refusal') throw new Error('이 서류는 자동 분석할 수 없습니다.');
  if (res.stop_reason === 'max_tokens') throw new Error('서류가 너무 길어 분석이 잘렸습니다. 필요한 쪽만 PDF로 저장해서 올려 주세요.');
  return JSON.parse(res.content.filter(b => b.type === 'text').map(b => b.text).join(''));
}

// 서류 1개 분석
export async function analyzeDoc(doc, prop) {
  const c = client();
  const mime = doc.mime || doc.blob.type || '';
  let block;
  if (mime === 'application/pdf' || /\.pdf$/i.test(doc.name || '')) {
    if (doc.blob.size > MAX_DOC_BYTES) throw new Error(`'${doc.name}'이(가) 너무 큽니다(22MB 초과). 필요한 쪽만 PDF로 저장해서 올려 주세요.`);
    block = { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: await blobToB64(doc.blob) } };
  } else if (mime.startsWith('image/') || /\.(jpe?g|png|heic|webp)$/i.test(doc.name || '')) {
    block = { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: await blobToB64(await imageToJpeg(doc.blob)) } };
  } else {
    throw new Error(`'${doc.name}'은(는) PDF나 사진이 아니라 읽을 수 없습니다. PDF로 저장해서 다시 올려 주세요.`);
  }
  return askJson(c, {
    system: DOC_SYSTEM,
    schema: DOC_SCHEMA,
    content: [block, { type: 'text', text: `이 서류는 '${doc.kind}'(으)로 올려졌습니다. 물건: ${prop.name || '-'} / 사건번호: ${prop.caseNo || '-'} / 주소: ${prop.address || '-'}\n서류 내용을 정리하세요.` }],
  });
}

const SYNTH_SCHEMA = obj({
  verdict: { type: 'string', enum: ['입찰 검토 가능', '주의 필요', '입찰 비추천', '판단 보류'] },
  one_line: str,
  appraisal: str,
  min_price: str,
  base_right: str,
  tenants_summary: str,
  assumed: strArr,
  risks: strArr,
  checks: { type: 'array', items: obj({ item: str, status: { type: 'string', enum: ['확인', '주의', '미확인'] }, note: str }) },
  todo: strArr,
});

const SYNTH_SYSTEM = `당신은 부동산 법원경매 물건의 서류 분석 결과와 현장 임장 기록을 종합해 투자자에게 보고하는 보조자입니다.
- 주어진 자료에 근거해서만 판단하세요. 자료가 없거나 서로 맞지 않으면 '미확인' 또는 '판단 보류'로 두고 todo에 무엇을 확인해야 하는지 적으세요.
- checks에는 반드시 다음 항목을 포함하세요: 말소기준권리, 인수되는 권리, 대항력 있는 임차인, 배당요구 여부, 위반건축물, 유치권·법정지상권, 감정가 대비 시세, 현장 상태(임장).
- base_right에는 말소기준권리로 보이는 권리와 날짜를 적으세요(예: 2019-03-02 근저당 ○○은행).
- 금액·날짜는 서류 표기를 그대로 쓰세요. 법률 자문이 아니라 검토 보조라는 전제로, 단정하지 말고 근거를 짧게 붙이세요.`;

// 서류 분석 + 임장 기록 종합
export async function synthesizeAuction(prop, docs, audios = []) {
  const c = client();
  const material = {
    물건: { 이름: prop.name, 사건번호: prop.caseNo, 주소: prop.address, 유형: prop.type, 거래: prop.deal, '감정가/가격(만원)': prop.price, 전용면적: prop.area, 층: prop.floor, 준공: prop.year, 메모: prop.memo, 특징: prop.tags },
    주변시세: (prop.comps || []).map(x => ({ 거래: x.deal, 금액_만원: x.price, 면적: x.area, 시기: x.date, 출처: x.source })),
    임장_녹음정리: audios.filter(a => a.summary).map(a => a.summary),
    서류분석: docs.filter(d => d.analysis).map(d => ({ 서류: d.kind, 파일: d.name, ...d.analysis })),
    올리지_않은_필수서류: ['매각물건명세서', '감정평가서', '등기부등본', '건축물대장'].filter(k => !docs.some(d => d.kind === k)),
  };
  return askJson(c, {
    system: SYNTH_SYSTEM,
    schema: SYNTH_SCHEMA,
    content: [{ type: 'text', text: `다음 자료로 최종 검토 의견을 작성하세요.\n${JSON.stringify(material, null, 1)}` }],
  });
}

// 카카오맵 SDK 로더 + 주소/장소 도우미
import { settings } from './settings.js';

let loading = null;

// 설정에 넣은 키가 우선, 없으면 앱에 내장된 키(.env의 VITE_KAKAO_KEY) 사용
export const kakaoKey = () => settings.get('kakaoKey') || import.meta.env.VITE_KAKAO_KEY || '';
export const hasKakaoKey = () => !!kakaoKey();

export function loadKakao() {
  if (window.kakao?.maps?.services) return Promise.resolve(window.kakao);
  if (loading) return loading;
  const key = kakaoKey();
  if (!key) return Promise.reject(new Error('NO_KEY'));
  loading = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(key)}&autoload=false&libraries=services`;
    s.onload = () => {
      if (!window.kakao?.maps) { loading = null; return reject(new Error('카카오맵을 불러오지 못했습니다. 키와 등록한 도메인을 확인하세요.')); }
      window.kakao.maps.load(() => resolve(window.kakao));
    };
    s.onerror = () => { loading = null; s.remove(); reject(new Error('카카오맵을 불러오지 못했습니다. 인터넷 연결, JavaScript 키, 사이트 도메인 등록을 확인하세요.')); };
    document.head.append(s);
  });
  return loading;
}

export const LL = (lat, lng) => new window.kakao.maps.LatLng(lat, lng);

// 좌표 → { address, building } (도로명 우선, 없으면 지번)
export async function kakaoAddress(lat, lng) {
  const k = await loadKakao();
  return new Promise(resolve => {
    new k.maps.services.Geocoder().coord2Address(lng, lat, (res, status) => {
      if (status !== k.maps.services.Status.OK || !res[0]) return resolve(null);
      const r = res[0];
      resolve({
        address: r.road_address?.address_name || r.address?.address_name || '',
        jibun: r.address?.address_name || '',
        building: r.road_address?.building_name || '',
      });
    });
  });
}

// 장소·주소 검색
export async function kakaoSearch(q) {
  const k = await loadKakao();
  const S = k.maps.services;
  const places = await new Promise(r => new S.Places().keywordSearch(q, (res, st) => r(st === S.Status.OK ? res : []), { size: 8 }));
  const out = places.map(p => ({ name: p.place_name, sub: p.road_address_name || p.address_name, lat: +p.y, lng: +p.x }));
  if (out.length) return out;
  const addrs = await new Promise(r => new S.Geocoder().addressSearch(q, (res, st) => r(st === S.Status.OK ? res : [])));
  return addrs.map(a => ({ name: a.address_name, sub: a.road_address?.building_name || '', lat: +a.y, lng: +a.x }));
}

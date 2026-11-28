# 임장노트

부동산 임장용 개인 휴대폰 앱 (PWA). 카카오맵에 물건 핀 찍기(스카이뷰·지적편집도), 현장 사진, 녹음 → 텍스트 변환 → Claude 정리.

## 실행
- 개발: `npm run dev`
- 빌드: `npm run build` → `dist/` 폴더를 HTTPS 정적 호스팅(GitHub Pages, Netlify, Vercel 등)에 올림
- 휴대폰에서 주소 열기 → iPhone: 공유 → 홈 화면에 추가 / Android: 메뉴 → 앱 설치

## 구조
- `src/main.js` 화면(지도·목록·상세·입력·설정), 녹음, 공유, 백업
- `src/db.js` IndexedDB 저장 (물건, 사진, 녹음)
- `src/ai.js` OpenAI 음성 변환 + Claude(claude-opus-5-5) 임장 노트 정리
- `public/sw.js` 오프라인 캐시

데이터는 기기 브라우저 안에만 저장됨. 설정 → 전체 백업(ZIP)으로 보관.

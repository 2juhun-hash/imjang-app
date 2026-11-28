export default {
  base: './',
  build: { target: 'es2020' },
  // 휴대폰 테스트용 임시 HTTPS 주소(cloudflared) 허용
  server: { allowedHosts: ['.trycloudflare.com'] },
  preview: { allowedHosts: ['.trycloudflare.com'] },
};

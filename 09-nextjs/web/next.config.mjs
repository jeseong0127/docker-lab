/** @type {import('next').NextConfig} */
const nextConfig = {
  // 실행에 필요한 파일만 .next/standalone에 모아서 출력 (Docker 이미지 크기 감소)
  output: 'standalone',
};

export default nextConfig;

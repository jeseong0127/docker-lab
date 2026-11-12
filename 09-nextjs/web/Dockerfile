# ===== 1단계: 의존성 설치 =====
FROM node:22-alpine AS deps
WORKDIR /app

# package.json이 바뀌지 않으면 이 단계는 캐시 사용
COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi

# ===== 2단계: 빌드 =====
FROM node:22-alpine AS build
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# ===== 3단계: 실행 =====
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# root가 아닌 전용 사용자로 실행
RUN addgroup --system --gid 1001 nodejs \
 && adduser --system --uid 1001 --ingroup nodejs nextjs

# standalone 결과물과 정적 파일만 복사
COPY --from=build --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

EXPOSE 3000
ENV PORT=3000
# 컨테이너 외부(Nginx)에서 접속할 수 있도록 모든 네트워크 인터페이스에서 대기
ENV HOSTNAME=0.0.0.0

CMD ["node", "server.js"]

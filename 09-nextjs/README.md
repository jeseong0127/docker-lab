# 09. Next.js

## 1. 학습 목표

- Next.js 애플리케이션을 Docker 이미지로 만들 수 있다.
- Next.js의 `standalone` 출력으로 이미지 크기를 줄일 수 있다.
- Nginx에서 경로에 따라 Next.js와 Spring Boot로 요청을 나누어 전달할 수 있다.
- 서버에서 실행되는 코드와 브라우저에서 실행되는 코드의 API 주소 차이를 이해한다.
- Compose로 Nginx + Next.js + Spring Boot + MariaDB를 함께 실행할 수 있다.

---

## 2. 실습 구성

08장에서는 Nginx가 정적 HTML 파일을 직접 제공했다. 이번에는 그 자리에 **Next.js 애플리케이션**을 넣는다.

| 서비스 | 이미지 | 역할 | 외부 공개 |
|---|---|---|---|
| `proxy` | `nginx:1.27` | 리버스 프록시 (경로별 요청 분배) | `8092` 포트 |
| `web` | `docker-lab-web:0.0.1` (직접 빌드) | Next.js 프론트엔드 | 공개 안 함 |
| `app` | `docker-lab-app:0.0.1` (08장 프로젝트) | Spring Boot REST API | 공개 안 함 |
| `db` | `mariadb:11` | 데이터베이스 | 공개 안 함 |

```text
                              Host PC
                      http://localhost:8092
                               |
+------------------------------|----------------------------------+
|                              v                                  |
|                       +-------------+                           |
|                       |    proxy    |                           |
|                       |   (nginx)   |                           |
|                       +-------------+                           |
|                        |           |                            |
|              /  요청   |           |  /api/ 요청                 |
|                        v           v                            |
|               +-------------+   +--------------+                |
|               |     web     |   |     app      |                |
|               |  (Next.js)  |   | (Spring Boot)|                |
|               |    :3000    |   |    :8080     |                |
|               +-------------+   +--------------+                |
|                      |            ^      |                      |
|                      +------------+      v                      |
|               서버에서 직접 호출    +-------------+                |
|               http://app:8080     |     db      |                |
|                                   |  (mariadb)  |                |
|                                   +-------------+                |
|                                                                 |
|                    09-nextjs_default (Network)                  |
+-----------------------------------------------------------------+
```

### 디렉터리 구조

```text
09-nextjs
├── README.md
├── compose.yaml
├── .env                  # 실제 환경 변수 (Git에 올리지 않음)
├── .env.example
├── .gitignore
├── nginx
│   └── conf.d
│       └── default.conf
└── web                   # Next.js 프로젝트
    ├── Dockerfile
    ├── .dockerignore
    ├── .gitignore
    ├── package.json
    ├── next.config.mjs
    └── app
        ├── layout.js
        ├── page.js        # 회원 목록 (서버 컴포넌트)
        └── member-form.js # 회원 추가 폼 (클라이언트 컴포넌트)
```

Spring Boot 프로젝트는 복사하지 않고 **08장의 `08-spring-boot/app`을 그대로 사용**한다. (8장 참고)

---

## 3. Next.js 애플리케이션

### 사용 기술

| 항목 | 버전 / 내용 |
|---|---|
| Node.js | 22 (`node:22-alpine` 이미지) |
| Next.js | 16 (App Router) |
| React | 19 |

**참고:** 08장과 마찬가지로 빌드도 Docker 안에서 하기 때문에 **PC에 Node.js를 설치하지 않아도** 실습할 수 있다.

### 화면 구성

| 파일 | 실행 위치 | 역할 |
|---|---|---|
| `app/page.js` | **서버** (Next.js 컨테이너) | Spring Boot에서 회원 목록을 가져와 HTML로 렌더링 |
| `app/member-form.js` | **브라우저** | 회원 추가 요청을 보내고 목록 새로고침 |

### 서버 컴포넌트와 클라이언트 컴포넌트

Next.js(App Router)의 컴포넌트는 기본적으로 **서버에서 실행**된다. 파일 맨 위에 `'use client'`를 적은 컴포넌트만 **브라우저에서 실행**된다.

이 차이 때문에 **같은 Spring Boot API를 호출해도 사용하는 주소가 다르다.** 이번 장에서 가장 중요한 부분이다.

**page.js (서버에서 실행)**

```js
const response = await fetch(`${process.env.API_INTERNAL_URL}/api/members`, {
  cache: 'no-store',
});
```

- Next.js 컨테이너 안에서 실행되므로 Compose Network의 **서비스 이름(`app`)** 으로 Spring Boot에 직접 접속할 수 있다.
- `API_INTERNAL_URL`은 `compose.yaml`에서 `http://app:8080`으로 넣어 준다.

**member-form.js (브라우저에서 실행)**

```js
'use client';
...
await fetch('/api/members', { method: 'POST', ... });
```

- 사용자 PC의 브라우저에서 실행되므로 `app`이라는 이름을 알 수 없다. (`app`은 Docker Network 안에서만 사용할 수 있는 이름이다.)
- 그래서 현재 접속한 주소 기준의 **상대 경로(`/api/members`)** 로 요청하고, Nginx가 Spring Boot로 전달한다.

```text
[서버 컴포넌트 page.js]
  web 컨테이너 ──→ http://app:8080/api/members ──→ app
                  (Docker Network 내부, Nginx 거치지 않음)

[클라이언트 컴포넌트 member-form.js]
  브라우저 ──→ http://localhost:8092/api/members ──→ Nginx ──→ app
               (호스트 PC → 공개된 포트)
```

| 구분 | 실행 위치 | 사용하는 주소 |
|---|---|---|
| 서버 컴포넌트 | Next.js 컨테이너 | `http://app:8080` (내부 서비스 이름) |
| 클라이언트 컴포넌트 | 사용자 브라우저 | `/api/...` (Nginx 경유) |

### force-dynamic

```js
export const dynamic = 'force-dynamic';
```

Next.js는 가능하면 **빌드할 때 페이지를 미리 HTML로 만들어** 둔다. (정적 렌더링)

하지만 `docker build` 중에는 Spring Boot와 DB가 실행되어 있지 않다. 빌드 단계에서 API를 호출하면 실패하고, 성공하더라도 빌드 당시의 회원 목록이 고정되어 버린다.

`force-dynamic`을 설정하면 빌드할 때 미리 만들지 않고 **요청이 올 때마다 서버에서 렌더링**한다.

---

## 4. standalone 출력

`next.config.mjs`:

```js
/** @type {import('next').NextConfig} */
const nextConfig = {
  // 실행에 필요한 파일만 .next/standalone에 모아서 출력 (Docker 이미지 크기 감소)
  output: 'standalone',
};

export default nextConfig;
```

일반적으로 Next.js를 실행하려면 `node_modules` 전체가 필요하다. `node_modules`에는 빌드할 때만 사용하는 패키지도 많이 들어 있어서 크기가 수백 MB가 된다.

`output: 'standalone'`을 설정하면 `npm run build` 결과로 **실행에 필요한 파일만 골라 `.next/standalone` 디렉터리에 모은다.**

```text
.next/
├── standalone/          ← 실행에 필요한 최소 파일
│   ├── server.js        ← 실행 파일 (node server.js)
│   ├── node_modules/    ← 실행에 필요한 패키지만 포함
│   └── .next/
└── static/              ← CSS, JS 같은 정적 파일 (standalone에 포함되지 않음)
```

**주의:** `.next/static`(그리고 `public` 디렉터리가 있다면 `public`)은 `standalone`에 자동으로 포함되지 않는다. Dockerfile에서 **따로 복사**해야 한다. 빠뜨리면 화면은 나오지만 CSS와 JS가 404로 깨진다.

| 실행 방법 | 필요한 파일 |
|---|---|
| `npm start` (일반) | 프로젝트 전체 + `node_modules` 전체 |
| `node server.js` (standalone) | `.next/standalone` + `.next/static` |

08장의 Spring Boot에서 jar 하나만 실행 이미지로 옮겼던 것과 같은 개념이다.

---

## 5. Dockerfile 작성하기

`web/Dockerfile`:

```dockerfile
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
```

### 3단계 구성

08장은 빌드·실행 2단계였는데, 이번에는 **의존성 설치 단계를 따로 분리**했다.

```text
[1. deps]                  [2. build]                    [3. runner]
package.json         →     node_modules (COPY)     
npm ci                     소스 코드 (COPY)
node_modules               npm run build
                           .next/standalone  ──COPY──→   server.js 등
                           .next/static      ──COPY──→   .next/static
                                                          (최종 이미지)
```

| 단계 | 하는 일 | 캐시가 유지되는 조건 |
|---|---|---|
| `deps` | `npm ci`로 패키지 설치 | `package.json`, `package-lock.json`이 바뀌지 않으면 |
| `build` | `npm run build` | 소스 코드가 바뀌지 않으면 |
| `runner` | 실행 파일만 복사 | - |

화면 코드만 수정했을 때는 `deps` 단계가 캐시를 사용하므로 패키지를 다시 설치하지 않는다. 패키지 설치는 시간이 오래 걸리기 때문에 이 순서가 중요하다.

### Alpine 이미지

`node:22-alpine`은 **Alpine Linux** 기반의 작은 이미지이다. 일반 `node:22` 이미지보다 크기가 훨씬 작다.

Alpine은 사용자 생성 명령어가 Ubuntu와 다르다. 08장에서는 `useradd`를 사용했지만, Alpine에서는 `addgroup`, `adduser`를 사용한다.

| 기반 OS | 사용자 생성 명령어 | 사용한 이미지 |
|---|---|---|
| Ubuntu / Debian | `useradd` | `eclipse-temurin:21-jre` (08장) |
| Alpine | `adduser` | `node:22-alpine` (09장) |

### HOSTNAME=0.0.0.0

```dockerfile
ENV HOSTNAME=0.0.0.0
```

Next.js standalone 서버는 `HOSTNAME` 환경 변수의 주소에서 요청을 기다린다.

그런데 Docker는 컨테이너마다 `HOSTNAME`에 **컨테이너 ID**를 자동으로 넣는다. 그대로 두면 Next.js가 예상하지 못한 주소에서만 대기해서 Nginx가 접속하지 못할 수 있다.

`0.0.0.0`은 "컨테이너의 모든 네트워크 주소에서 요청을 받는다"는 뜻이다. 컨테이너 안에서 실행하는 서버는 외부(다른 컨테이너, 호스트)에서 접속할 수 있도록 `0.0.0.0`으로 대기해야 한다.

### .dockerignore

`web/.dockerignore`:

```text
node_modules/
.next/
npm-debug.log*
Dockerfile
.dockerignore
```

PC에서 `npm install`이나 `npm run dev`를 실행한 적이 있으면 `node_modules`와 `.next`가 생긴다. 이 디렉터리는 크기가 크고, Windows용으로 설치된 파일이 Linux 컨테이너에 섞이면 오류가 날 수 있으므로 반드시 제외한다.

### package-lock.json

```dockerfile
COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi
```

| 명령어 | 동작 |
|---|---|
| `npm install` | `package.json`의 버전 범위(`^16.0.0`) 안에서 최신 버전 설치, lock 파일 생성·수정 |
| `npm ci` | `package-lock.json`에 기록된 **정확한 버전**으로 설치 |

`package-lock.json`이 없으면 빌드할 때마다 설치되는 버전이 달라질 수 있다. 실제 프로젝트에서는 lock 파일을 만들어서 Git에 함께 올리고 `npm ci`로 설치하는 것이 좋다.

PC에 Node.js가 없어도 Docker로 lock 파일만 만들 수 있다. `09-nextjs/web` 디렉터리에서 실행한다.

```powershell
docker run --rm -v "${PWD}:/app" -w /app node:22-alpine npm install --package-lock-only
```

`--package-lock-only`는 `node_modules`를 설치하지 않고 `package-lock.json`만 만든다. 이후 빌드부터는 Dockerfile이 자동으로 `npm ci`를 사용한다.

---

## 6. Nginx 설정

`nginx/conf.d/default.conf`:

```nginx
upstream web_server {
    zone web_server 64k;
    server web:3000;
}

upstream app_server {
    zone app_server 64k;
    server app:8080;
}

server {
    listen 80;
    server_name localhost;

    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;

    # /api/ 요청은 Spring Boot로 전달
    location /api/ {
        proxy_pass http://app_server;
    }

    # 나머지 모든 요청은 Next.js로 전달
    location / {
        proxy_pass http://web_server;
    }
}
```

### 경로별 분배

| 요청 경로 | 일치하는 location | 전달 대상 |
|---|---|---|
| `/` | `location /` | Next.js |
| `/_next/static/...` | `location /` | Next.js (CSS, JS 파일) |
| `/api/members` | `location /api/` | Spring Boot |
| `/api/info` | `location /api/` | Spring Boot |

07장에서 배운 것처럼 `/api/members`는 `/`와 `/api/` 둘 다에 해당하지만 **더 길게 일치하는 `/api/`** 가 선택된다.

08장과 달리 `location /`도 정적 파일이 아니라 `proxy_pass`로 Next.js에 전달한다.

### proxy_set_header 위치

이번에는 `proxy_set_header`를 `location`이 아니라 **`server` 블록에 한 번만** 작성했다.

`server` 블록에 작성한 설정은 그 안의 `location`에 상속된다. 두 `location` 모두 같은 헤더를 보내므로 중복을 줄였다.

**주의:** `location` 안에 `proxy_set_header`를 **하나라도** 작성하면 `server` 블록의 `proxy_set_header`는 그 `location`에 전혀 상속되지 않는다. 일부만 추가하는 것이 아니라 전부 바뀐다는 점에 주의한다.

### Next.js의 /api 경로 주의

Next.js도 `app/api/...` 디렉터리로 API를 만들 수 있다. 하지만 이번 구성에서는 Nginx가 `/api/` 요청을 **모두 Spring Boot로 보내기** 때문에 Next.js의 `/api` 경로에는 요청이 도달하지 않는다.

Next.js에서 API를 따로 만들어야 한다면 `/api`가 아닌 다른 경로를 사용하거나, Nginx 경로를 `/api/v1/`처럼 더 구체적으로 나눈다.

---

## 7. compose.yaml

```yaml
services:
  proxy:
    image: nginx:1.27
    ports:
      - "8092:80"
    volumes:
      - ./nginx/conf.d:/etc/nginx/conf.d:ro
    depends_on:
      - web
      - app

  web:
    build: ./web
    image: docker-lab-web:0.0.1
    environment:
      # 서버(컨테이너)에서 Spring Boot를 호출할 때 사용하는 내부 주소
      API_INTERNAL_URL: http://app:8080
    depends_on:
      - app

  app:
    # 08장에서 만든 Spring Boot 프로젝트를 그대로 사용
    build: ../08-spring-boot/app
    image: docker-lab-app:0.0.1
    environment:
      DB_HOST: db
      DB_PORT: 3306
      DB_NAME: ${MARIADB_DATABASE}
      DB_USERNAME: ${MARIADB_USER}
      DB_PASSWORD: ${MARIADB_PASSWORD}
    depends_on:
      db:
        condition: service_healthy

  db:
    # (08장과 동일)
    ...

volumes:
  mariadb-data:
```

### 다른 디렉터리의 프로젝트 빌드

```yaml
  app:
    build: ../08-spring-boot/app
    image: docker-lab-app:0.0.1
```

`build` 경로는 `compose.yaml` 위치 기준의 상대 경로이다. `../`로 상위 디렉터리의 08장 프로젝트를 가리켜서 **코드를 복사하지 않고** 그대로 빌드한다.

08장에서 이미 `docker-lab-app:0.0.1` 이미지를 빌드했다면 다시 빌드하지 않고 그 이미지를 사용한다.

실제 프로젝트에서도 프론트엔드와 백엔드를 서로 다른 디렉터리(또는 저장소)에서 관리하고, Compose 파일 하나로 묶어서 실행하는 경우가 많다.

### 실행 순서

```text
db (healthy) → app → web → proxy
```

### .env

08장과 같은 형식이다. `.env.example`을 복사해서 `.env`를 만든다.

```powershell
Copy-Item .env.example .env
```

---

## 8. 실행 및 확인

`09-nextjs` 디렉터리에서 실행한다.

```bash
cd 09-nextjs
docker compose up -d --build
```

**참고:** 처음 빌드할 때는 Node.js 이미지와 npm 패키지를 내려받기 때문에 수 분 정도 걸릴 수 있다. 08장 이미지가 없다면 Spring Boot 빌드 시간도 함께 걸린다.

### 상태 확인

```bash
docker compose ps
```

출력 예시:

```text
NAME                IMAGE                  SERVICE   STATUS                    PORTS
09-nextjs-app-1     docker-lab-app:0.0.1   app       Up 20 seconds             8080/tcp
09-nextjs-db-1      mariadb:11             db        Up 35 seconds (healthy)   3306/tcp
09-nextjs-proxy-1   nginx:1.27             proxy     Up 19 seconds             0.0.0.0:8092->80/tcp
09-nextjs-web-1     docker-lab-web:0.0.1   web       Up 19 seconds             3000/tcp
```

### Next.js 로그 확인

```bash
docker compose logs web
```

출력 예시:

```text
web-1  |    ▲ Next.js 16.x.x
web-1  |    - Local:        http://localhost:3000
web-1  |    - Network:      http://0.0.0.0:3000
web-1  |
web-1  |  ✓ Ready in 150ms
```

`Network: http://0.0.0.0:3000`으로 대기하고 있는지 확인한다. (5장 `HOSTNAME` 참고)

### 브라우저에서 확인

[http://localhost:8092](http://localhost:8092) 에 접속한다.

1. `Hello Next.js` 화면과 회원 목록이 보인다. 08장과 다른 Volume(`09-nextjs_mariadb-data`)을 사용하므로 처음에는 목록이 비어 있다.
2. 이름을 입력하고 **추가**를 누르면 목록에 바로 나타난다.

### 요청 흐름 확인

```bash
docker compose logs -f proxy
```

로그를 띄워 둔 상태에서 브라우저로 접속하고 회원을 추가해 본다.

출력 예시:

```text
proxy-1  | 172.21.0.1 - - [...] "GET / HTTP/1.1" 200 ...
proxy-1  | 172.21.0.1 - - [...] "GET /_next/static/chunks/....js HTTP/1.1" 200 ...
proxy-1  | 172.21.0.1 - - [...] "POST /api/members HTTP/1.1" 201 ...
proxy-1  | 172.21.0.1 - - [...] "GET / HTTP/1.1" 200 ...
```

| 로그 | 처리한 서비스 | 설명 |
|---|---|---|
| `GET /` | Next.js | 페이지 요청 |
| `GET /_next/static/...` | Next.js | 화면에 필요한 JS, CSS 파일 |
| `POST /api/members` | Spring Boot | 브라우저(`member-form.js`)가 보낸 회원 추가 요청 |

**Nginx 로그에 `GET /api/members`가 없다**는 점에 주목한다. 회원 목록은 Next.js 서버(`page.js`)가 **Nginx를 거치지 않고** `http://app:8080`으로 직접 가져오기 때문이다. (3장 참고)

### API 직접 호출

Spring Boot API도 08장과 같은 방식으로 호출할 수 있다.

```bash
curl.exe http://localhost:8092/api/members
curl.exe http://localhost:8092/api/info
```

---

## 9. 빌드 시점 환경 변수와 실행 시점 환경 변수

`API_INTERNAL_URL`은 `compose.yaml`의 `environment`로 넣었다. 이 값은 **컨테이너가 실행될 때** 서버 코드에서 읽는다.

Next.js에는 이름이 `NEXT_PUBLIC_`으로 시작하는 환경 변수도 있다. 이 변수는 브라우저 코드에서도 사용할 수 있는 대신, **`npm run build`를 할 때 값이 코드 안에 고정**된다.

| 구분 | 예시 | 값이 정해지는 시점 | 사용 위치 |
|---|---|---|---|
| 일반 환경 변수 | `API_INTERNAL_URL` | 컨테이너 실행 시 | 서버 코드만 |
| `NEXT_PUBLIC_` 환경 변수 | `NEXT_PUBLIC_API_URL` | **이미지 빌드 시** | 서버 + 브라우저 코드 |

따라서 `NEXT_PUBLIC_` 변수를 `compose.yaml`의 `environment`로 바꿔도 **이미 빌드된 이미지에는 반영되지 않는다.** 바꾸려면 이미지를 다시 빌드해야 한다.

이번 실습에서는 브라우저가 상대 경로(`/api/...`)를 사용하기 때문에 `NEXT_PUBLIC_` 변수가 필요 없다. 접속 도메인이 바뀌어도 이미지를 다시 빌드할 필요가 없다는 장점이 있다.

---

## 10. 코드를 수정했을 때

| 수정한 파일 | 반영 방법 |
|---|---|
| `web/app/**` (Next.js 코드) | `docker compose up -d --build web` |
| `08-spring-boot/app/src/**` (Spring Boot 코드) | `docker compose up -d --build app` |
| `nginx/conf.d/default.conf` | `docker compose exec proxy nginx -s reload` |
| `.env`, `compose.yaml` | `docker compose up -d` |

서비스 이름을 지정하면 해당 서비스만 다시 빌드한다.

```bash
docker compose up -d --build web
```

**참고:** 코드를 자주 수정하는 개발 단계에서는 매번 이미지를 빌드하는 것이 번거롭다. 개발할 때는 PC에서 `npm run dev`로 실행하고, Docker는 배포와 통합 테스트에 사용하는 경우가 많다.

---

## 11. 실습 정리

```bash
# 컨테이너, Network 삭제 (DB 데이터 유지)
docker compose down

# DB 데이터까지 삭제
docker compose down -v
```

직접 빌드한 이미지도 삭제하려면 다음 명령어를 사용한다.

```bash
docker rmi docker-lab-web:0.0.1
```

`docker-lab-app:0.0.1`은 08장과 함께 사용하므로 필요할 때만 삭제한다.

---

## 12. 자주 발생하는 문제

### 화면에 "회원 목록을 불러오지 못했습니다"가 표시될 때

Next.js 서버가 Spring Boot에 접속하지 못한 경우이다.

- Spring Boot가 아직 시작 중일 수 있다. `docker compose logs app`에서 `Started DockerLabApplication`을 확인한 뒤 새로고침한다.
- `API_INTERNAL_URL` 값을 확인한다.

```bash
docker compose exec web printenv API_INTERNAL_URL
```

- `localhost:8080`으로 설정하면 안 된다. Next.js 컨테이너 안에서 `localhost`는 **Next.js 컨테이너 자신**을 가리킨다.

### 502 Bad Gateway

- `/`에서 발생하면 Next.js, `/api/`에서 발생하면 Spring Boot 컨테이너 상태를 확인한다.

```bash
docker compose ps -a
docker compose logs web
docker compose logs app
```

- Next.js 로그에 `Network: http://0.0.0.0:3000`이 아닌 다른 주소가 보이면 Dockerfile의 `ENV HOSTNAME=0.0.0.0`을 확인한다.

### CSS, JS가 깨질 때 (404)

`.next/static`을 실행 이미지에 복사하지 않은 경우이다. Dockerfile에 다음 줄이 있는지 확인한다.

```dockerfile
COPY --from=build --chown=nextjs:nodejs /app/.next/static ./.next/static
```

### 빌드 중 API 호출 오류

```text
Error occurred prerendering page "/"
```

`npm run build` 중에 페이지를 미리 만들면서 API를 호출하다 실패한 경우이다. `page.js`에 `export const dynamic = 'force-dynamic';`이 있는지 확인한다. (3장 참고)

### 회원을 추가했는데 목록에 바로 나오지 않을 때

`member-form.js`에서 `router.refresh()`를 호출하는지, `page.js`의 `fetch`에 `cache: 'no-store'`가 있는지 확인한다.

---

## 13. 학습 정리 및 체크리스트

- Next.js 애플리케이션을 Multi-stage Build로 이미지로 만들 수 있다.
- `output: 'standalone'`의 역할과 `.next/static`을 따로 복사해야 하는 이유를 이해했다.
- 의존성 설치 단계를 분리하여 빌드 캐시를 활용하는 이유를 설명할 수 있다.
- 컨테이너 안의 서버가 `0.0.0.0`으로 대기해야 하는 이유를 이해했다.
- Nginx에서 `/`는 Next.js, `/api/`는 Spring Boot로 나누어 전달할 수 있다.
- 서버 컴포넌트와 클라이언트 컴포넌트가 API를 호출하는 주소가 다른 이유를 설명할 수 있다.
- `NEXT_PUBLIC_` 환경 변수가 빌드 시점에 고정된다는 점을 이해했다.
- Compose의 `build`로 다른 디렉터리의 프로젝트를 빌드할 수 있다.

### 핵심 정리

| 항목 | 내용 |
|---|---|
| standalone | `output: 'standalone'` → `node server.js`로 실행 |
| 실행 이미지에 복사 | `.next/standalone`, `.next/static` (+ `public`) |
| 대기 주소 | `HOSTNAME=0.0.0.0`, `PORT=3000` |
| 서버 → API | `http://app:8080` (서비스 이름) |
| 브라우저 → API | `/api/...` (Nginx 경유) |
| 특정 서비스만 재빌드 | `docker compose up -d --build [서비스]` |

---

## 14. 마무리

이번 장에서 다음 구성을 완성했다.

```text
사용자 → Nginx ─┬─→ Next.js (화면) ──┐
               │                     │ (서버에서 직접 호출)
               └─→ Spring Boot (API) ←┘
                        │
                        v
                     MariaDB (Volume)
```

지금까지 만든 구성은 모두 내 PC(Docker Desktop)에서 실행되었다. `compose.yaml`과 Dockerfile만 있으면 **Docker가 설치된 어떤 서버에서도** 같은 구성을 그대로 실행할 수 있다.

### 다음 학습에서 연결할 내용

다음 단계인 `10-aws-ec2`에서는 다음 내용을 실습할 예정이다.

- AWS EC2 인스턴스 생성 및 SSH 접속
- EC2(Linux)에 Docker, Docker Compose 설치
- 보안 그룹으로 필요한 포트만 공개하기
- 프로젝트를 EC2로 옮겨 Compose로 실행하기
- 도메인 연결과 HTTPS 적용 (Nginx + Let's Encrypt)

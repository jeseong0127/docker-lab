# 07. Nginx

## 1. 학습 목표

- Nginx의 역할(웹 서버, 리버스 프록시)을 이해한다.
- Nginx 설정 파일(`nginx.conf`, `default.conf`)의 구조를 이해한다.
- 설정 파일을 Bind Mount로 컨테이너에 연결할 수 있다.
- 리버스 프록시로 다른 컨테이너에 요청을 전달할 수 있다.
- Compose로 Nginx와 애플리케이션 컨테이너를 함께 실행할 수 있다.
- `upstream`으로 여러 컨테이너에 요청을 나누어 보낼 수 있다. (로드 밸런싱)

---

## 2. Nginx란?

Nginx(엔진엑스)는 가볍고 빠른 **웹 서버**이자 **리버스 프록시** 서버이다.

지금까지는 Nginx를 "정적 HTML 파일을 보여 주는 웹 서버"로만 사용했다. 실제 서비스에서는 Nginx를 애플리케이션 앞에 두고 요청을 전달하는 용도로 더 많이 사용한다.

| 역할 | 설명 |
|---|---|
| 웹 서버 | HTML, CSS, JS, 이미지 같은 정적 파일을 직접 응답 |
| 리버스 프록시 | 받은 요청을 뒤쪽 애플리케이션 서버로 전달하고 응답을 돌려줌 |
| 로드 밸런서 | 같은 애플리케이션 여러 대에 요청을 나누어 전달 |
| HTTPS 처리 | SSL/TLS 인증서를 적용하고 암호화 처리 (10장에서 다룰 예정) |

### 리버스 프록시란?

프록시(Proxy)는 "대신 요청을 전달해 주는 서버"이다.

```text
[Forward Proxy] 사용자 쪽에서 대신 요청
  사용자 ──→ Proxy ──→ 인터넷의 여러 서버
           (회사 프록시, VPN 등)

[Reverse Proxy] 서버 쪽에서 대신 요청을 받음
  사용자들 ──→ Nginx ──→ 내부의 애플리케이션 서버
                       (사용자는 내부 서버를 직접 알지 못함)
```

리버스 프록시를 사용하면 다음과 같은 장점이 있다.

- 외부에는 Nginx의 포트(80, 443)만 공개하고, 애플리케이션 서버는 숨길 수 있다.
- URL 경로에 따라 다른 서버로 요청을 나눌 수 있다. (`/` → 프론트엔드, `/api/` → 백엔드)
- 애플리케이션 서버를 여러 대로 늘려도 사용자는 같은 주소로 접속한다.
- HTTPS, 압축, 캐시 같은 공통 기능을 Nginx 한 곳에서 처리한다.

---

## 3. 실습 구성

| 서비스 | 이미지 | 역할 | 외부 공개 |
|---|---|---|---|
| `proxy` | `nginx:1.27` | 정적 파일 제공 + 리버스 프록시 | `8090` 포트 |
| `app` | `traefik/whoami:v1.10` | 받은 요청 정보를 그대로 보여 주는 테스트용 서버 | 공개 안 함 |

**참고:** `whoami`는 받은 HTTP 요청의 내용(헤더, 경로, 컨테이너 이름 등)을 그대로 출력해 주는 작은 서버이다. Nginx가 요청을 어떻게 전달하는지 눈으로 확인하기 좋다. 다음 장에서는 이 자리에 직접 만든 Spring Boot 애플리케이션이 들어간다.

```text
                         Host PC
                 http://localhost:8090
                          |
+-------------------------|----------------------------+
|                         v                            |
|                  +-------------+                     |
|                  |    proxy    |                     |
|                  |   (nginx)   |                     |
|                  +-------------+                     |
|                   |           |                      |
|           /  요청 |           | /api/ 요청           |
|                   v           v                      |
|         ./html (정적 파일)   +-------------+          |
|                              |     app     |          |
|                              |  (whoami)   |          |
|                              +-------------+          |
|                                                      |
|                07-nginx_default (Network)            |
+------------------------------------------------------+
```

### 디렉터리 구조

```text
07-nginx
├── README.md
├── compose.yaml
├── html
│   └── index.html
└── nginx
    └── conf.d
        └── default.conf
```

---

## 4. Nginx 설정 파일 구조

### 기본 설정 파일 확인

Nginx 이미지 안에 어떤 설정 파일이 들어 있는지 확인한다.

```bash
docker run --rm nginx:1.27 cat /etc/nginx/nginx.conf
```

출력 결과:

```nginx
user  nginx;
worker_processes  auto;

error_log  /var/log/nginx/error.log notice;
pid        /run/nginx.pid;


events {
    worker_connections  1024;
}


http {
    include       /etc/nginx/mime.types;
    default_type  application/octet-stream;

    log_format  main  '$remote_addr - $remote_user [$time_local] "$request" '
                      '$status $body_bytes_sent "$http_referer" '
                      '"$http_user_agent" "$http_x_forwarded_for"';

    access_log  /var/log/nginx/access.log  main;

    sendfile        on;
    #tcp_nopush     on;

    keepalive_timeout  65;

    #gzip  on;

    include /etc/nginx/conf.d/*.conf;
}
```

맨 아래 `include /etc/nginx/conf.d/*.conf;`가 중요하다. **`conf.d` 디렉터리의 `.conf` 파일을 모두 불러온다**는 뜻이다.

따라서 `nginx.conf`는 그대로 두고, `conf.d/default.conf`만 바꿔서 서버 설정을 변경하는 것이 일반적이다.

```bash
docker run --rm nginx:1.27 cat /etc/nginx/conf.d/default.conf
```

출력 결과 (주석 제외):

```nginx
server {
    listen       80;
    server_name  localhost;
    location / {
        root   /usr/share/nginx/html;
        index  index.html index.htm;
    }
    error_page   500 502 503 504  /50x.html;
    location = /50x.html {
        root   /usr/share/nginx/html;
    }
}
```

지금까지 Nginx 컨테이너에 접속했을 때 `/usr/share/nginx/html`의 파일이 보였던 이유가 이 설정 때문이다.

### 블록 구조

Nginx 설정은 `{ }` 블록이 계층으로 들어가 있는 구조이다.

```text
main (nginx.conf 최상위)        ← 프로세스, 로그 등 전체 설정
├── events { }                  ← 연결 처리 방식
└── http { }                    ← HTTP 관련 설정
    ├── upstream { }            ← 요청을 전달할 서버 묶음
    └── server { }              ← 가상 서버 1개 (포트, 도메인 단위)
        ├── location / { }      ← URL 경로별 처리 방법
        └── location /api/ { }
```

| 블록 | 설명 |
|---|---|
| `events` | 워커 프로세스 하나가 처리할 수 있는 연결 수 등 |
| `http` | HTTP 서버 전체에 적용되는 설정 |
| `server` | 하나의 웹 사이트. `listen`(포트)과 `server_name`(도메인)으로 구분 |
| `location` | 요청 URL 경로에 따라 어떻게 처리할지 지정 |
| `upstream` | 요청을 전달할 백엔드 서버 목록 |

### 문법 규칙

- 설정 한 줄(지시어, directive)은 **세미콜론(`;`)으로 끝나야** 한다.
- 블록은 `{ }`로 감싼다.
- `#` 뒤는 주석이다.
- `conf.d/default.conf` 내용은 `http { }` 블록 안에 들어간다고 생각하면 된다.

### 주요 경로

| 경로 | 설명 |
|---|---|
| `/etc/nginx/nginx.conf` | 메인 설정 파일 |
| `/etc/nginx/conf.d/` | 추가 설정 파일 디렉터리 (`*.conf`를 자동으로 불러옴) |
| `/usr/share/nginx/html/` | 기본 정적 파일 디렉터리 |
| `/var/log/nginx/` | 로그 디렉터리 |

**참고:** 공식 Nginx 이미지에서는 로그 파일이 표준 출력으로 연결되어 있다. 그래서 파일을 열지 않고 `docker logs`로 로그를 확인할 수 있다.

```text
/var/log/nginx/access.log -> /dev/stdout
/var/log/nginx/error.log  -> /dev/stderr
```

---

## 5. 실습 설정 파일 작성하기

### default.conf

`nginx/conf.d/default.conf`:

```nginx
upstream app_server {
    zone app_server 64k;
    server app:80;
}

server {
    listen 80;
    server_name localhost;

    # 정적 파일 제공
    location / {
        root /usr/share/nginx/html;
        index index.html;
    }

    # /api/ 요청은 app 컨테이너로 전달 (리버스 프록시)
    location /api/ {
        proxy_pass http://app_server/;

        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

| 설정 | 설명 |
|---|---|
| `upstream app_server` | 요청을 전달할 서버 묶음에 `app_server`라는 이름을 붙임 |
| `zone app_server 64k` | upstream 상태를 워커 프로세스끼리 공유 (8장에서 설명) |
| `server app:80` | Compose 서비스 이름 `app`의 80번 포트 |
| `location /` | 나머지 모든 요청은 정적 파일로 응답 |
| `location /api/` | `/api/`로 시작하는 요청은 `app_server`로 전달 |
| `proxy_pass` | 요청을 전달할 주소 |
| `proxy_set_header` | 전달할 때 추가하거나 바꿀 요청 헤더 |

`server app:80`에서 IP 대신 **서비스 이름 `app`** 을 사용했다. 06장에서 확인한 것처럼 Compose Network 안에서는 서비스 이름으로 다른 컨테이너를 찾을 수 있다.

### compose.yaml

```yaml
services:
  proxy:
    image: nginx:1.27
    ports:
      - "8090:80"
    volumes:
      - ./nginx/conf.d:/etc/nginx/conf.d:ro
      - ./html:/usr/share/nginx/html:ro
    depends_on:
      - app

  app:
    image: traefik/whoami:v1.10
```

- 직접 작성한 `nginx/conf.d` 디렉터리를 컨테이너의 `/etc/nginx/conf.d`에 **Bind Mount**로 연결했다. 이미지에 들어 있던 기본 `default.conf` 대신 작성한 파일이 사용된다.
- 설정 파일은 컨테이너가 바꿀 필요가 없으므로 `:ro`(읽기 전용)로 연결했다.
- `app`에는 `ports`가 없다. **외부에서는 Nginx를 통해서만** 접근할 수 있다.
- Nginx는 시작할 때 `app`이라는 이름을 찾기 때문에 `depends_on`으로 `app`을 먼저 실행했다.

**참고:** 파일 하나(`default.conf`)가 아니라 **디렉터리(`conf.d`)를 연결**했다. 일부 편집기는 저장할 때 파일을 새로 만들어 바꿔치기하는데, 파일 하나만 Bind Mount하면 컨테이너에 수정 내용이 반영되지 않는 경우가 있기 때문이다.

---

## 6. 실행 및 확인

`07-nginx` 디렉터리에서 실행한다.

```bash
cd 07-nginx
docker compose up -d
```

출력 예시:

```text
 ✔ Network 07-nginx_default    Created
 ✔ Container 07-nginx-app-1    Started
 ✔ Container 07-nginx-proxy-1  Started
```

```bash
docker compose ps
```

출력 결과:

```text
NAME               IMAGE                  SERVICE   STATUS         PORTS
07-nginx-app-1     traefik/whoami:v1.10   app       Up 2 seconds   80/tcp
07-nginx-proxy-1   nginx:1.27             proxy     Up 1 second    0.0.0.0:8090->80/tcp
```

`app`은 `80/tcp`만 표시되고 호스트 포트가 연결되어 있지 않다.

### 설정 파일 문법 검사

```bash
docker compose exec proxy nginx -t
```

출력 결과:

```text
nginx: the configuration file /etc/nginx/nginx.conf syntax is ok
nginx: configuration file /etc/nginx/nginx.conf test is successful
```

### curl 사용 참고 (PowerShell)

Windows PowerShell에서 `curl`은 `Invoke-WebRequest`의 별칭이라 출력 형식이 다르다. 이번 장에서는 **`curl.exe`** 로 실행한다.

```powershell
curl.exe http://localhost:8090/
```

브라우저로 접속해도 같은 결과를 확인할 수 있다.

### 정적 파일 요청: `/`

```bash
curl.exe http://localhost:8090/
```

출력 결과:

```html
<h1>Hello Nginx</h1>
<p>이 페이지는 Nginx가 직접 제공하는 정적 파일입니다.</p>
<p><a href="/api/">/api/</a> 요청은 app 컨테이너로 전달됩니다.</p>
```

`location /`에 해당하므로 Nginx가 `html/index.html`을 직접 응답했다.

### 프록시 요청: `/api/`

```bash
curl.exe http://localhost:8090/api/
```

출력 결과:

```text
Hostname: c4d8aa497c1c
IP: 127.0.0.1
IP: ::1
IP: 172.19.0.2
RemoteAddr: 172.19.0.3:48660
GET / HTTP/1.1
Host: localhost
User-Agent: curl/8.21.0
Accept: */*
Connection: close
X-Forwarded-For: 172.19.0.1
X-Forwarded-Proto: http
X-Real-Ip: 172.19.0.1
```

이 응답은 Nginx가 아니라 **`app` 컨테이너(whoami)가 보낸 것**이다. 출력 내용을 하나씩 확인해 보자.

| 항목 | 값 | 의미 |
|---|---|---|
| `Hostname` | `c4d8aa497c1c` | 응답한 `app` 컨테이너의 ID |
| `IP` | `172.19.0.2` | `app` 컨테이너의 IP |
| `RemoteAddr` | `172.19.0.3` | `app`에 직접 요청한 곳 = **Nginx 컨테이너** |
| `GET /` | | 사용자는 `/api/`로 요청했지만 `app`은 `/`로 받음 (7장에서 설명) |
| `X-Real-Ip` / `X-Forwarded-For` | `172.19.0.1` | **원래 사용자의 IP** (Docker Desktop에서는 호스트 쪽 게이트웨이 IP) |
| `X-Forwarded-Proto` | `http` | 사용자가 접속한 프로토콜 |

### 프록시 헤더가 필요한 이유

리버스 프록시를 거치면 애플리케이션 입장에서는 **모든 요청이 Nginx에서 온 것**처럼 보인다. (`RemoteAddr`가 Nginx IP)

```text
사용자 (172.19.0.1) ──→ Nginx (172.19.0.3) ──→ app
                                              "요청자가 172.19.0.3이네?"
```

그래서 Nginx가 원래 요청 정보를 헤더에 담아서 전달한다.

| 헤더 | 설정 값 | 전달하는 정보 |
|---|---|---|
| `Host` | `$host` | 사용자가 요청한 도메인 |
| `X-Real-IP` | `$remote_addr` | 사용자 IP |
| `X-Forwarded-For` | `$proxy_add_x_forwarded_for` | 거쳐 온 IP 목록 (프록시가 여러 단계일 때 누적) |
| `X-Forwarded-Proto` | `$scheme` | `http` 또는 `https` |

애플리케이션은 이 헤더를 보고 실제 사용자 IP를 로그에 남기거나, HTTPS 여부를 판단한다. 08장의 Spring Boot에서도 이 헤더를 사용한다.

### 직접 접근 확인

`app` 컨테이너는 포트를 공개하지 않았기 때문에 호스트에서 직접 접속할 수 없다. 반드시 Nginx(`8090`)를 거쳐야 한다.

---

## 7. proxy_pass 경로 규칙

`proxy_pass` 주소 끝에 **`/`가 있는지 없는지**에 따라 전달되는 경로가 달라진다. 실수하기 쉬운 부분이다.

```nginx
location /api/ {
    proxy_pass http://app_server/;    # 끝에 / 있음
}
```

```bash
curl.exe "http://localhost:8090/api/hello?name=nginx"
```

출력 결과 (일부):

```text
GET /hello?name=nginx HTTP/1.1
```

사용자가 요청한 `/api/hello`에서 **`location`에 해당하는 `/api/` 부분이 `/`로 바뀌어** `/hello`로 전달되었다.

| `proxy_pass` 설정 | 사용자 요청 | `app`이 받는 경로 |
|---|---|---|
| `http://app_server/` (끝에 `/` 있음) | `/api/hello` | `/hello` |
| `http://app_server` (끝에 `/` 없음) | `/api/hello` | `/api/hello` |

- **`/` 있음**: `location` 경로를 떼고 전달한다. 백엔드가 `/hello`처럼 `/api` 없이 만들어져 있을 때 사용한다.
- **`/` 없음**: 요청 경로를 그대로 전달한다. 백엔드도 `/api/hello` 경로를 사용할 때 사용한다.

백엔드 애플리케이션의 URL이 어떻게 만들어져 있는지에 맞춰 선택한다.

### location 우선순위 (참고)

요청 URL이 여러 `location`에 해당할 때는 다음 순서로 선택된다.

| 우선순위 | 형식 | 예시 | 의미 |
|---|---|---|---|
| 1 | `= 경로` | `location = /50x.html` | 정확히 일치 |
| 2 | `^~ 경로` | `location ^~ /static/` | 접두사 일치 (정규식 검사 안 함) |
| 3 | `~` / `~*` | `location ~* \.(png\|jpg)$` | 정규식 (`~*`는 대소문자 무시) |
| 4 | `경로` | `location /api/` | 접두사 일치 (가장 긴 것 선택) |

이번 실습에서는 `/api/hello`가 `/`와 `/api/` 둘 다에 해당하지만, **더 길게 일치하는 `/api/`** 가 선택된다.

---

## 8. upstream으로 로드 밸런싱하기

`upstream`에 묶인 서버가 여러 대이면 Nginx는 요청을 **순서대로 돌아가며(Round Robin)** 나누어 보낸다.

### app 컨테이너 3개로 늘리기

Compose의 `--scale` 옵션으로 같은 서비스 컨테이너를 여러 개 실행한다.

```bash
docker compose up -d --scale app=3
docker compose ps
```

출력 결과:

```text
NAME               SERVICE   STATUS
07-nginx-app-1     app       Up 22 seconds
07-nginx-app-2     app       Up Less than a second
07-nginx-app-3     app       Up 1 second
07-nginx-proxy-1   proxy     Up 21 seconds
```

**참고:** `--scale`을 사용하려면 서비스에 `container_name`과 호스트 포트(`ports`)가 없어야 한다. 이름과 포트는 하나의 컨테이너만 사용할 수 있기 때문이다. `app`에 포트를 공개하지 않은 것이 여기서도 도움이 된다.

이제 `app`이라는 이름으로 IP 3개가 조회된다.

```bash
docker compose exec proxy getent ahostsv4 app
```

출력 결과 (일부):

```text
172.19.0.2      STREAM app
172.19.0.5      STREAM
172.19.0.4      STREAM
```

### Nginx 설정 다시 불러오기

Nginx는 **시작할 때(또는 설정을 다시 불러올 때) 한 번만** `app`의 IP를 조회한다. 컨테이너를 늘린 뒤에는 설정을 다시 불러와야 새 컨테이너를 인식한다.

```bash
docker compose exec proxy nginx -s reload
```

`nginx -s reload`는 컨테이너를 재시작하지 않고 설정만 다시 읽는다. 처리 중인 요청은 끊기지 않는다.

### 요청 분산 확인

```bash
curl.exe -s http://localhost:8090/api/
```

여러 번 실행하면서 `Hostname`을 확인한다.

PowerShell에서는 다음과 같이 6번 반복해서 `Hostname` 줄만 볼 수 있다.

```powershell
1..6 | ForEach-Object { curl.exe -s http://localhost:8090/api/ | Select-String Hostname }
```

출력 결과:

```text
Hostname: 223d37315cfb
Hostname: f4331952c761
Hostname: d529662d362a
Hostname: 223d37315cfb
Hostname: f4331952c761
Hostname: d529662d362a
```

3개의 컨테이너가 돌아가며 응답한다.

### zone 설정이 필요한 이유

`upstream`에서 `zone app_server 64k;` 줄을 빼고 같은 실습을 해 보면, 요청이 한 컨테이너에만 몰리는 것처럼 보인다.

```text
Hostname: 7136149c9e9d
Hostname: 7136149c9e9d
Hostname: 7136149c9e9d
...
```

Nginx는 요청을 처리하는 **워커 프로세스**를 여러 개 실행한다. (`worker_processes auto;` → CPU 코어 수만큼)

`zone`이 없으면 워커 프로세스마다 Round Robin 순서를 **따로** 기억한다. 요청이 적을 때는 각 요청이 서로 다른 워커로 들어가고, 각 워커는 자기 기준으로 "첫 번째 서버"에 보내기 때문에 같은 컨테이너로만 가는 것처럼 보인다.

`zone`을 설정하면 upstream 상태를 **공유 메모리**에 두어 모든 워커가 같은 순서를 사용한다.

```text
zone 없음                         zone 있음
worker 1 → app-1                  worker 1 → app-1
worker 2 → app-1                  worker 2 → app-2
worker 3 → app-1                  worker 3 → app-3
(각자 순서 기억)                    (순서를 함께 사용)
```

### 분산 방식 (참고)

| 방식 | 설정 | 설명 |
|---|---|---|
| Round Robin | (기본값) | 순서대로 돌아가며 전달 |
| Least Connections | `least_conn;` | 현재 연결이 가장 적은 서버로 전달 |
| IP Hash | `ip_hash;` | 같은 사용자 IP는 항상 같은 서버로 전달 |
| 가중치 | `server app1:80 weight=3;` | 성능이 좋은 서버에 더 많이 전달 |

```nginx
upstream app_server {
    zone app_server 64k;
    least_conn;
    server app:80;
}
```

### 다시 1개로 줄이기

```bash
docker compose up -d --scale app=1
docker compose exec proxy nginx -s reload
```

---

## 9. 설정 변경과 로그 확인

### 설정 파일을 수정했을 때

`nginx/conf.d/default.conf`는 Bind Mount로 연결되어 있으므로 호스트에서 수정하면 컨테이너 안의 파일도 바로 바뀐다. 하지만 **Nginx가 설정을 다시 읽어야** 적용된다.

```bash
# 1. 문법 검사
docker compose exec proxy nginx -t

# 2. 설정 다시 불러오기
docker compose exec proxy nginx -s reload
```

문법 검사를 먼저 하는 습관이 중요하다. 설정에 오류가 있으면 reload는 적용되지 않고 기존 설정으로 계속 동작하지만, **컨테이너를 재시작하면 Nginx가 시작되지 않는다.**

### 로그 확인

```bash
docker compose logs proxy
```

출력 결과 (일부):

```text
proxy-1  | 172.19.0.1 - - [10/Nov/2026:04:37:42 +0000] "GET /api/ HTTP/1.1" 200 258 "-" "curl/8.21.0" "-"
```

`nginx.conf`의 `log_format main` 형식으로 출력된다.

| 값 | 의미 |
|---|---|
| `172.19.0.1` | 요청한 클라이언트 IP |
| `[10/Nov/2026:04:37:42 +0000]` | 요청 시간 (UTC) |
| `"GET /api/ HTTP/1.1"` | 요청 메서드, 경로, 프로토콜 |
| `200` | 응답 상태 코드 |
| `258` | 응답 크기 (byte) |
| `"curl/8.21.0"` | User-Agent |

실시간으로 확인하려면 `-f` 옵션을 사용한다.

```bash
docker compose logs -f proxy
```

---

## 10. 실습 정리

```bash
docker compose down
```

이번 장에서는 Volume을 사용하지 않았으므로 `-v` 옵션은 필요 없다.

```bash
docker compose ps
```

---

## 11. 자주 발생하는 문제

### 502 Bad Gateway

```bash
docker compose stop app
curl.exe -s -o NUL -w "%{http_code}`n" http://localhost:8090/api/
```

출력 결과:

```text
502
```

로그:

```text
proxy-1  | 172.19.0.1 - - [10/Nov/2026:04:39:01 +0000] "GET /api/ HTTP/1.1" 502 157 "-" "curl/8.21.0" "-"
```

Nginx는 실행 중이지만 **요청을 전달할 백엔드가 응답하지 않을 때** 발생한다.

- 백엔드 컨테이너가 중지되었거나 시작 중인지 확인한다. (`docker compose ps`, `docker compose logs app`)
- `proxy_pass`의 포트가 백엔드가 실제로 사용하는 포트와 같은지 확인한다.

```bash
docker compose start app
```

### Nginx 컨테이너가 바로 종료될 때

```bash
docker compose ps -a
docker compose logs proxy
```

설정 파일에 오류가 있으면 Nginx가 시작되지 않고 종료된다. 로그에 원인과 줄 번호가 표시된다.

```text
[emerg] unexpected "}" in /etc/nginx/conf.d/default.conf:12
[emerg] host not found in upstream "app:80" in /etc/nginx/conf.d/default.conf:3
```

| 오류 | 원인 |
|---|---|
| `unexpected "}"` | 앞 줄에 세미콜론(`;`)이 빠짐 |
| `host not found in upstream` | `app` 컨테이너가 없거나 서비스 이름이 틀림 |

### 404 Not Found

- `location` 경로와 요청 경로가 맞는지 확인한다.
- `proxy_pass` 끝의 `/` 유무에 따라 백엔드가 받는 경로가 달라진다. (7장 참고)
- 정적 파일이라면 `root` 경로에 파일이 있는지 확인한다.

```bash
docker compose exec proxy ls /usr/share/nginx/html
```

### 설정을 바꿨는데 반영되지 않을 때

- `nginx -s reload`를 실행했는지 확인한다.
- 컨테이너 안의 설정 파일이 실제로 바뀌었는지 확인한다.

```bash
docker compose exec proxy cat /etc/nginx/conf.d/default.conf
```

- 현재 Nginx가 사용 중인 전체 설정은 `nginx -T`로 확인할 수 있다.

```bash
docker compose exec proxy nginx -T
```

---

## 12. 학습 정리 및 체크리스트

- 웹 서버와 리버스 프록시의 차이를 설명할 수 있다.
- `nginx.conf`와 `conf.d/default.conf`의 관계를 이해했다.
- `server`, `location`, `upstream` 블록의 역할을 이해했다.
- 설정 파일을 Bind Mount로 연결하고 `nginx -t`, `nginx -s reload`로 적용할 수 있다.
- `proxy_pass`로 다른 컨테이너에 요청을 전달할 수 있다.
- `X-Forwarded-For` 같은 프록시 헤더가 필요한 이유를 설명할 수 있다.
- `proxy_pass` 끝의 `/` 유무에 따른 경로 차이를 이해했다.
- `--scale`과 `upstream`으로 로드 밸런싱을 확인했다.

### 핵심 명령어 정리

| 명령어 | 설명 |
|---|---|
| `docker compose exec proxy nginx -t` | 설정 문법 검사 |
| `docker compose exec proxy nginx -s reload` | 설정 다시 불러오기 |
| `docker compose exec proxy nginx -T` | 적용 중인 전체 설정 출력 |
| `docker compose logs -f proxy` | Nginx 접속 로그 실시간 확인 |
| `docker compose up -d --scale app=3` | 서비스 컨테이너 개수 늘리기 |

### 핵심 설정 정리

| 설정 | 설명 |
|---|---|
| `listen 80;` | 요청을 받을 포트 |
| `root /경로;` | 정적 파일 위치 |
| `location /경로/ { }` | 경로별 처리 방법 |
| `proxy_pass http://주소/;` | 요청을 전달할 서버 |
| `proxy_set_header 이름 값;` | 전달할 요청 헤더 설정 |
| `upstream 이름 { server 주소; }` | 요청을 전달할 서버 묶음 |

---

## 13. 마무리

이번 장에서는 Nginx를 정적 파일 웹 서버로 사용하는 것에서 나아가, **리버스 프록시**로 다른 컨테이너에 요청을 전달하고 여러 컨테이너에 요청을 나누어 보냈다.

외부에는 Nginx 포트 하나만 공개하고, 애플리케이션 컨테이너는 Compose Network 안에 숨겨 두는 구성은 실제 배포에서도 그대로 사용된다.

지금까지 `app` 자리에는 테스트용 이미지(`whoami`)를 사용했다. 다음 장에서는 이 자리에 **직접 만든 애플리케이션**을 넣는다.

### 다음 학습에서 연결할 내용

다음 단계인 `08-spring-boot`에서는 다음 내용을 실습할 예정이다.

- Spring Boot 애플리케이션을 Docker 이미지로 만들기 (Dockerfile)
- Multi-stage Build로 이미지 크기 줄이기
- Compose로 Spring Boot + MariaDB 함께 실행하기
- Nginx 리버스 프록시 뒤에서 Spring Boot 실행하기
- 프록시 헤더(`X-Forwarded-*`)를 Spring Boot에서 인식하기

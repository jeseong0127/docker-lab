# 08. Spring Boot

## 1. 학습 목표

- Spring Boot 애플리케이션을 Docker 이미지로 만들 수 있다.
- Multi-stage Build로 빌드 환경과 실행 환경을 분리하고 이미지 크기를 줄일 수 있다.
- Compose로 Nginx + Spring Boot + MariaDB를 함께 실행할 수 있다.
- 환경 변수로 Spring Boot의 DB 접속 정보를 주입할 수 있다.
- Nginx 프록시 헤더(`X-Forwarded-*`)를 Spring Boot에서 인식하도록 설정할 수 있다.

---

## 2. 실습 구성

07장에서 테스트용 `whoami`가 있던 자리에 **직접 만든 Spring Boot 애플리케이션**을 넣고, 06장의 MariaDB를 연결한다.

| 서비스 | 이미지 | 역할 | 외부 공개 |
|---|---|---|---|
| `proxy` | `nginx:1.27` | 정적 파일 제공 + 리버스 프록시 | `8091` 포트 |
| `app` | `docker-lab-app:0.0.1` (직접 빌드) | Spring Boot REST API | 공개 안 함 |
| `db` | `mariadb:11` | 데이터베이스 | 공개 안 함 |

```text
                           Host PC
                   http://localhost:8091
                            |
+---------------------------|-------------------------------+
|                           v                               |
|                    +-------------+                        |
|                    |    proxy    |                        |
|                    |   (nginx)   |                        |
|                    +-------------+                        |
|                     |           |                         |
|             /  요청 |           | /api/ 요청              |
|                     v           v                         |
|           ./html (정적 파일)  +-------------+              |
|                               |     app     |              |
|                               | (Spring Boot)|             |
|                               |    :8080    |              |
|                               +-------------+              |
|                                      |  db:3306            |
|                                      v                     |
|                               +-------------+              |
|                               |     db      |              |
|                               |  (mariadb)  |              |
|                               +-------------+              |
|                                      |                     |
|                            mariadb-data (Volume)           |
|                                                           |
|               08-spring-boot_default (Network)            |
+-----------------------------------------------------------+
```

### 디렉터리 구조

```text
08-spring-boot
├── README.md
├── compose.yaml
├── .env                  # 실제 환경 변수 (Git에 올리지 않음)
├── .env.example
├── .gitignore
├── html
│   └── index.html        # 회원 목록/추가 화면
├── nginx
│   └── conf.d
│       └── default.conf
└── app                   # Spring Boot 프로젝트
    ├── Dockerfile
    ├── .dockerignore
    ├── .gitignore
    ├── build.gradle
    ├── settings.gradle
    └── src/main
        ├── java/com/example/dockerlab
        │   ├── DockerLabApplication.java
        │   ├── info
        │   │   └── InfoController.java
        │   └── member
        │       ├── Member.java
        │       ├── MemberController.java
        │       └── MemberRepository.java
        └── resources
            └── application.yml
```

---

## 3. Spring Boot 애플리케이션

### 사용 기술

| 항목 | 버전 / 내용 |
|---|---|
| Java | 21 |
| Spring Boot | 3.5.7 |
| 빌드 도구 | Gradle 8.14 (Docker 이미지 안에서 실행) |
| 의존성 | Spring Web, Spring Data JPA, MariaDB JDBC Driver |

**참고:** 빌드도 Docker 컨테이너 안에서 하기 때문에 **PC에 Java나 Gradle을 설치하지 않아도** 실습할 수 있다. (5장 Multi-stage Build)

### API 목록

| 메서드 | 경로 | 설명 |
|---|---|---|
| `GET` | `/api/members` | 회원 목록 조회 |
| `POST` | `/api/members` | 회원 추가 (`{"name": "..."}`) |
| `GET` | `/api/info` | 요청을 처리한 컨테이너와 요청자 정보 |

### application.yml

```yaml
spring:
  application:
    name: docker-lab-app

  datasource:
    url: jdbc:mariadb://${DB_HOST:localhost}:${DB_PORT:3306}/${DB_NAME:testdb}
    username: ${DB_USERNAME:app}
    password: ${DB_PASSWORD:}

  jpa:
    hibernate:
      ddl-auto: update
    open-in-view: false

server:
  port: 8080
  # Nginx가 보내는 X-Forwarded-* 헤더를 요청 정보에 반영
  forward-headers-strategy: framework
```

`${DB_HOST:localhost}`는 **환경 변수 `DB_HOST` 값을 사용하고, 없으면 `localhost`를 사용**한다는 뜻이다.

DB 주소나 비밀번호를 코드에 적지 않고 환경 변수로 받기 때문에, 같은 이미지를 개발·운영 등 다른 환경에서 그대로 사용할 수 있다.

| 환경 변수 | Compose에서 넣는 값 | 의미 |
|---|---|---|
| `DB_HOST` | `db` | MariaDB 서비스 이름 |
| `DB_PORT` | `3306` | MariaDB 포트 |
| `DB_NAME` | `.env`의 `MARIADB_DATABASE` | 데이터베이스 이름 |
| `DB_USERNAME` | `.env`의 `MARIADB_USER` | DB 사용자 |
| `DB_PASSWORD` | `.env`의 `MARIADB_PASSWORD` | DB 비밀번호 |

`ddl-auto: update`는 Entity(`Member`)를 보고 테이블을 자동으로 만들어 주는 설정이다. 06장처럼 SQL로 테이블을 직접 만들지 않아도 된다. (실습용 설정이며, 운영 환경에서는 사용하지 않는다.)

---

## 4. Dockerfile 작성하기

`app/Dockerfile`:

```dockerfile
# ===== 1단계: 빌드 =====
FROM gradle:8.14-jdk21 AS build
WORKDIR /workspace

# 빌드 설정 파일을 먼저 복사 (소스만 바뀌었을 때 이 레이어는 캐시 사용)
COPY settings.gradle build.gradle ./
COPY src ./src

# 다운로드한 라이브러리를 BuildKit 캐시에 보관하여 다음 빌드에서 재사용
RUN --mount=type=cache,target=/home/gradle/.gradle \
    gradle bootJar --no-daemon

# ===== 2단계: 실행 =====
FROM eclipse-temurin:21-jre
WORKDIR /app

# root가 아닌 전용 사용자로 실행
RUN useradd --system --uid 1001 spring
USER spring

COPY --from=build /workspace/build/libs/app.jar app.jar

EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
```

### Spring Boot 이미지의 원리

Spring Boot는 빌드하면 **실행 가능한 jar 파일 하나**가 만들어진다. 이 jar 안에 내장 Tomcat과 모든 라이브러리가 들어 있어서 `java -jar app.jar` 명령어 하나로 실행된다.

따라서 Spring Boot 이미지는 다음 두 가지만 있으면 된다.

```text
+---------------------------+
|  app.jar                  |  ← 빌드 결과물
+---------------------------+
|  Java 실행 환경 (JRE)      |  ← eclipse-temurin:21-jre
+---------------------------+
```

`build.gradle`에서 jar 이름을 `app.jar`로 고정해 두었기 때문에 Dockerfile에서 버전 번호를 신경 쓰지 않아도 된다.

```groovy
tasks.named('bootJar') {
    archiveFileName = 'app.jar'
}
```

---

## 5. Multi-stage Build

### Single-stage의 문제

빌드와 실행을 이미지 하나에서 하면 다음과 같다.

```dockerfile
FROM gradle:8.14-jdk21
WORKDIR /workspace
COPY . .
RUN gradle bootJar --no-daemon
ENTRYPOINT ["java", "-jar", "build/libs/app.jar"]
```

이 이미지에는 실행할 때 필요 없는 것들이 모두 들어간다.

- JDK 전체 (컴파일러 포함)
- Gradle
- 소스 코드
- 빌드 중간 파일

이미지가 커지면 업로드·다운로드·배포 시간이 늘어나고, 불필요한 프로그램이 많을수록 보안 취약점이 생길 가능성도 커진다.

### Multi-stage Build

Multi-stage Build는 Dockerfile 하나에 `FROM`을 여러 번 사용해서 **빌드 단계와 실행 단계를 나누는** 방법이다.

```text
[1단계: build]  gradle:8.14-jdk21          [2단계: 실행]  eclipse-temurin:21-jre
+------------------------------+          +------------------------------+
| JDK, Gradle                  |          |                              |
| 소스 코드                     |          |                              |
| 라이브러리 다운로드             |          |                              |
| build/libs/app.jar  ─────────┼── COPY ─→| app.jar                      |
+------------------------------+          | JRE                          |
        (최종 이미지에 포함 안 됨)            +------------------------------+
                                                 (최종 이미지)
```

| 설정 | 설명 |
|---|---|
| `FROM ... AS build` | 단계에 `build`라는 이름을 붙임 |
| `COPY --from=build [경로] [경로]` | `build` 단계의 결과물만 가져옴 |

**마지막 `FROM` 단계만 최종 이미지가 된다.** 1단계의 JDK, Gradle, 소스 코드는 최종 이미지에 남지 않는다.

이미지 크기는 다음 명령어로 비교할 수 있다.

```bash
docker images gradle
docker images eclipse-temurin
docker images docker-lab-app
```

빌드용 `gradle` 이미지보다 최종 이미지(`docker-lab-app`)가 훨씬 작은 것을 확인할 수 있다. 정확한 크기는 이미지 버전과 환경에 따라 다르다.

### JDK와 JRE

| 구분 | 포함 내용 | 사용 단계 |
|---|---|---|
| JDK (Java Development Kit) | 컴파일러(`javac`) + 실행 환경 | 빌드 |
| JRE (Java Runtime Environment) | 실행 환경만 | 실행 |

실행할 때는 컴파일러가 필요 없으므로 더 작은 JRE 이미지를 사용한다.

### 빌드 캐시

```dockerfile
RUN --mount=type=cache,target=/home/gradle/.gradle \
    gradle bootJar --no-daemon
```

Gradle은 빌드할 때 Spring Boot 라이브러리를 인터넷에서 다운로드한다. 소스 코드 한 줄만 바꿔도 `COPY src` 레이어가 바뀌기 때문에, 다음 `RUN`도 처음부터 다시 실행된다.

`--mount=type=cache`를 사용하면 다운로드한 라이브러리를 **Docker 빌드 캐시에 따로 보관**하고 다음 빌드에서 다시 사용한다. 그래서 두 번째 빌드부터는 라이브러리를 다시 받지 않아 빠르다.

**참고:** 처음 빌드할 때는 Gradle 이미지와 라이브러리를 모두 다운로드하기 때문에 **수 분 정도 걸릴 수 있다.** 두 번째 빌드부터는 훨씬 빨라진다.

### root가 아닌 사용자로 실행

```dockerfile
RUN useradd --system --uid 1001 spring
USER spring
```

컨테이너는 기본적으로 `root` 사용자로 실행된다. 애플리케이션에 보안 문제가 생겼을 때 피해를 줄이기 위해 **권한이 없는 전용 사용자**로 실행하는 것이 권장된다.

### .dockerignore

`app/.dockerignore`:

```text
build/
.gradle/
.idea/
*.iml
Dockerfile
.dockerignore
```

`docker build`는 실행할 때 디렉터리 내용(빌드 컨텍스트)을 Docker에 전달한다. IDE에서 빌드한 `build/` 디렉터리나 설정 파일이 함께 전달되지 않도록 제외한다. `.gitignore`와 비슷한 역할이다.

---

## 6. compose.yaml

```yaml
services:
  proxy:
    image: nginx:1.27
    ports:
      - "8091:80"
    volumes:
      - ./nginx/conf.d:/etc/nginx/conf.d:ro
      - ./html:/usr/share/nginx/html:ro
    depends_on:
      - app

  app:
    build: ./app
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
    image: mariadb:11
    environment:
      MARIADB_ROOT_PASSWORD: ${MARIADB_ROOT_PASSWORD}
      MARIADB_DATABASE: ${MARIADB_DATABASE}
      MARIADB_USER: ${MARIADB_USER}
      MARIADB_PASSWORD: ${MARIADB_PASSWORD}
    volumes:
      - mariadb-data:/var/lib/mysql
    healthcheck:
      test: ["CMD", "healthcheck.sh", "--connect", "--innodb_initialized"]
      interval: 10s
      timeout: 5s
      retries: 5
      start_period: 30s

volumes:
  mariadb-data:
```

### build와 image

```yaml
  app:
    build: ./app
    image: docker-lab-app:0.0.1
```

| 설정 | 설명 |
|---|---|
| `build: ./app` | `./app/Dockerfile`로 이미지를 직접 빌드 |
| `image: docker-lab-app:0.0.1` | 빌드한 이미지에 붙일 이름과 태그 |

`image`를 생략하면 `08-spring-boot-app` 같은 이름이 자동으로 붙는다.

### 실행 순서

```text
db 시작 → healthcheck 통과(healthy) → app 시작 → proxy 시작
```

- `app`은 DB가 준비되기 전에 시작하면 접속에 실패하고 종료된다. 그래서 06장처럼 `condition: service_healthy`로 기다린다.
- `proxy`는 시작할 때 `app`이라는 이름을 찾기 때문에 `app`이 먼저 만들어져 있어야 한다.

### root 대신 전용 DB 사용자

06장에서는 `root` 계정으로 DB에 접속했다. 이번에는 `MARIADB_USER`, `MARIADB_PASSWORD`로 **애플리케이션 전용 사용자**를 만든다.

MariaDB 이미지는 이 사용자를 만들고 `MARIADB_DATABASE`(`testdb`)에 대한 권한만 준다. 애플리케이션이 다른 데이터베이스나 관리 기능에 접근하지 못하게 하기 위해서이다.

### .env

`.env.example`을 복사해서 `.env`를 만든다.

```powershell
Copy-Item .env.example .env
```

`.env` 예시:

```text
MARIADB_ROOT_PASSWORD=root1234
MARIADB_DATABASE=testdb
MARIADB_USER=app
MARIADB_PASSWORD=app1234
```

06장과 마찬가지로 `.env`는 `.gitignore`로 Git에서 제외한다.

### Nginx 설정

`nginx/conf.d/default.conf`:

```nginx
upstream app_server {
    zone app_server 64k;
    server app:8080;
}

server {
    listen 80;
    server_name localhost;

    # 정적 파일 제공
    location / {
        root /usr/share/nginx/html;
        index index.html;
    }

    # /api/ 요청은 Spring Boot로 전달
    # Spring Boot도 /api/... 경로를 사용하므로 끝에 / 없이 경로를 그대로 전달
    location /api/ {
        proxy_pass http://app_server;

        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

07장과 달라진 부분은 두 가지이다.

| 항목 | 07장 | 08장 | 이유 |
|---|---|---|---|
| upstream 포트 | `app:80` | `app:8080` | Spring Boot 기본 포트가 8080 |
| `proxy_pass` 끝 `/` | 있음 | **없음** | Spring Boot가 `/api/members`처럼 `/api`를 포함한 경로를 사용 |

07장 7절의 규칙대로, 끝에 `/`가 없으면 `/api/members` 요청이 Spring Boot에도 `/api/members`로 그대로 전달된다.

---

## 7. 실행 및 확인

`08-spring-boot` 디렉터리에서 실행한다.

```bash
cd 08-spring-boot
docker compose up -d --build
```

| 옵션 | 설명 |
|---|---|
| `--build` | 실행 전에 이미지를 다시 빌드 |

처음 실행할 때는 이미지 빌드 때문에 시간이 걸린다. 빌드만 따로 하려면 다음 명령어를 사용한다.

```bash
docker compose build
```

### 상태 확인

```bash
docker compose ps
```

출력 예시:

```text
NAME                     IMAGE                  SERVICE   STATUS                    PORTS
08-spring-boot-app-1     docker-lab-app:0.0.1   app       Up 20 seconds             8080/tcp
08-spring-boot-db-1      mariadb:11             db        Up 35 seconds (healthy)   3306/tcp
08-spring-boot-proxy-1   nginx:1.27             proxy     Up 19 seconds             0.0.0.0:8091->80/tcp
```

### Spring Boot 로그 확인

```bash
docker compose logs -f app
```

다음과 같은 로그가 보이면 정상적으로 시작된 것이다.

```text
app-1  | ... Tomcat started on port 8080 (http) with context path '/'
app-1  | ... Started DockerLabApplication in 5.123 seconds
```

**참고:** Spring Boot가 시작되는 몇 초 동안은 Nginx로 요청하면 `502 Bad Gateway`가 나올 수 있다. `Started DockerLabApplication` 로그가 나온 뒤에 요청한다.

### API 호출

PowerShell에서는 07장처럼 `curl.exe`를 사용한다.

**회원 추가**

```powershell
curl.exe -X POST http://localhost:8091/api/members `
  -H "Content-Type: application/json" `
  -d '{\"name\": \"docker\"}'
```

**참고:** Windows PowerShell 5.1에서는 JSON 안의 큰따옴표를 `\"`로 감싸야 한다. Git Bash에서는 다음과 같이 실행한다.

```bash
curl -X POST http://localhost:8091/api/members \
  -H "Content-Type: application/json" \
  -d '{"name": "docker"}'
```

출력 예시:

```json
{"id":1,"name":"docker","createdAt":"2026-11-10T05:12:30.123456"}
```

**회원 목록**

```bash
curl.exe http://localhost:8091/api/members
```

출력 예시:

```json
[{"id":1,"name":"docker","createdAt":"2026-11-10T05:12:30.123456"}]
```

### 브라우저에서 확인

[http://localhost:8091](http://localhost:8091) 에 접속한다.

- 화면(`index.html`)은 **Nginx**가 제공한다.
- 화면에서 이름을 입력하고 **추가**를 누르면 `/api/members`로 요청을 보내고, 이 요청은 Nginx를 거쳐 **Spring Boot**가 처리한다.

```text
브라우저 ──→ Nginx ──┬──→ /          → html/index.html
                    └──→ /api/...   → Spring Boot ──→ MariaDB
```

프론트엔드와 백엔드가 **같은 주소(`localhost:8091`)** 를 사용하기 때문에 CORS 설정이 필요 없다. 다음 장에서 Next.js를 연결할 때도 같은 구조를 사용한다.

### DB에서 직접 확인

```bash
docker compose exec db mariadb -uapp -p testdb -e "SELECT * FROM member;"
```

비밀번호는 `.env`의 `MARIADB_PASSWORD` 값이다. JPA가 자동으로 만든 `member` 테이블에 데이터가 저장된 것을 확인할 수 있다.

---

## 8. 프록시 헤더 인식하기

07장에서 Nginx가 `X-Forwarded-For` 같은 헤더로 **원래 사용자 정보**를 전달하는 것을 확인했다. 이번에는 Spring Boot가 이 헤더를 사용하도록 설정한다.

### /api/info 확인

```bash
curl.exe http://localhost:8091/api/info
```

출력 예시 (`forward-headers-strategy: framework` 설정 상태):

```json
{"hostname":"3b7c9e1f2a4d","remoteAddr":"172.20.0.1","scheme":"http","requestUri":"/api/info"}
```

| 항목 | 의미 |
|---|---|
| `hostname` | 요청을 처리한 `app` 컨테이너 ID |
| `remoteAddr` | 요청자 IP (`request.getRemoteAddr()`) |
| `scheme` | 요청 프로토콜 (`request.getScheme()`) |
| `requestUri` | Spring Boot가 받은 경로 |

### 설정이 없을 때와 비교

`application.yml`의 설정을 환경 변수로 덮어써서 비교해 본다. Spring Boot는 `server.forward-headers-strategy`를 환경 변수 `SERVER_FORWARD_HEADERS_STRATEGY`로도 바꿀 수 있다.

`compose.yaml`의 `app.environment`에 다음 줄을 추가한다.

```yaml
      SERVER_FORWARD_HEADERS_STRATEGY: none
```

```bash
docker compose up -d
curl.exe http://localhost:8091/api/info
```

출력 예시:

```json
{"hostname":"3b7c9e1f2a4d","remoteAddr":"172.20.0.4","scheme":"http","requestUri":"/api/info"}
```

`remoteAddr`가 **Nginx 컨테이너의 IP**로 바뀌었다. Spring Boot가 프록시 헤더를 무시하면 모든 요청이 Nginx에서 온 것처럼 보인다.

| 설정 값 | `remoteAddr` | 설명 |
|---|---|---|
| `none` | Nginx IP | 프록시 헤더를 무시 (기본값) |
| `framework` | 원래 사용자 IP | Spring의 `ForwardedHeaderFilter`가 헤더를 반영 |
| `native` | 원래 사용자 IP | 내장 Tomcat이 헤더를 반영 |

확인이 끝나면 추가한 줄을 지우고 다시 `docker compose up -d`를 실행한다.

### 왜 중요한가

- 접속 로그에 실제 사용자 IP를 남길 수 있다.
- IP 기반 요청 제한, 보안 검사가 정상적으로 동작한다.
- 나중에 Nginx에 HTTPS를 적용하면 `X-Forwarded-Proto: https`를 보고 Spring Boot가 **HTTPS 요청으로 인식**한다. 이 설정이 없으면 리다이렉트 주소가 `http://`로 만들어지는 문제가 생긴다.

**주의:** 프록시 헤더는 사용자가 직접 조작해서 보낼 수도 있다. 이 설정은 **반드시 Nginx 같은 프록시 뒤에서만** 사용해야 한다. 이번 구성에서는 `app`의 포트를 외부에 공개하지 않았으므로 모든 요청이 Nginx를 거친다.

---

## 9. 코드를 수정했을 때

Bind Mount로 연결한 Nginx 설정이나 HTML과 달리, Spring Boot 코드는 **이미지 안에 jar로 들어가 있다.** 코드를 수정하면 이미지를 다시 빌드해야 한다.

예를 들어 `InfoController`에 항목을 하나 추가한다.

```java
result.put("message", "Hello Docker");
```

다시 빌드하고 실행한다.

```bash
docker compose up -d --build
```

- `app` 이미지만 다시 빌드되고 `app` 컨테이너만 새로 만들어진다.
- `db`, `proxy`는 그대로 유지된다.
- 빌드 캐시 덕분에 라이브러리를 다시 다운로드하지 않는다.

```bash
curl.exe http://localhost:8091/api/info
```

`message` 항목이 추가된 것을 확인한다.

| 수정한 파일 | 반영 방법 |
|---|---|
| `html/index.html` | 브라우저 새로고침 (Bind Mount) |
| `nginx/conf.d/default.conf` | `docker compose exec proxy nginx -s reload` |
| `app/src/**` (Java 코드) | `docker compose up -d --build` |
| `.env`, `compose.yaml` | `docker compose up -d` |

---

## 10. 데이터 유지 확인

```bash
docker compose down
docker compose up -d
curl.exe http://localhost:8091/api/members
```

06장과 마찬가지로 `down`은 Volume을 삭제하지 않으므로 추가했던 회원이 그대로 조회된다.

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
docker rmi docker-lab-app:0.0.1
```

빌드 캐시까지 정리하려면 다음 명령어를 사용한다. 다음 빌드 때 라이브러리를 다시 다운로드한다.

```bash
docker builder prune
```

---

## 12. 자주 발생하는 문제

### 502 Bad Gateway

- Spring Boot가 아직 시작 중일 수 있다. `docker compose logs -f app`에서 `Started DockerLabApplication`이 나올 때까지 기다린다.
- `app` 컨테이너가 종료되었는지 확인한다. (`docker compose ps -a`)

### app 컨테이너가 바로 종료될 때

```bash
docker compose logs app
```

| 로그 | 원인 | 해결 |
|---|---|---|
| `Access denied for user 'app'` | DB 사용자 비밀번호가 맞지 않음 | 아래 참고 |
| `Could not connect to address=(host=db)` | DB가 준비되지 않았거나 서비스 이름이 틀림 | `db` 상태와 `DB_HOST` 값 확인 |
| `Unknown database 'testdb'` | 데이터베이스가 없음 | `MARIADB_DATABASE`와 `DB_NAME` 값 확인 |

### 비밀번호를 바꿨더니 Access denied가 날 때

06장에서 확인한 것처럼 MariaDB는 **Volume이 비어 있을 때만** `MARIADB_USER`, `MARIADB_PASSWORD`로 사용자를 만든다. Volume이 이미 있는 상태에서 `.env`의 비밀번호를 바꾸면 Spring Boot는 새 비밀번호로 접속하고, DB에는 예전 비밀번호가 남아 있어서 접속에 실패한다.

실습 환경이라면 Volume을 지우고 다시 실행한다.

```bash
docker compose down -v
docker compose up -d
```

### 빌드가 실패할 때

- `gradle bootJar` 단계에서 실패하면 Java 코드 컴파일 오류인 경우가 많다. 빌드 로그의 `error:` 줄에서 파일과 줄 번호를 확인한다.
- 라이브러리 다운로드 중 실패하면 인터넷 연결을 확인하고 다시 빌드한다.
- 처음부터 다시 빌드하려면 캐시를 사용하지 않는다.

```bash
docker compose build --no-cache
```

### 코드를 바꿨는데 반영되지 않을 때

`docker compose up -d`만 실행하면 기존 이미지를 그대로 사용한다. `--build` 옵션을 붙였는지 확인한다.

---

## 13. 학습 정리 및 체크리스트

- Spring Boot 애플리케이션이 jar 하나로 실행되는 원리를 이해했다.
- Dockerfile로 Spring Boot 이미지를 만들 수 있다.
- Multi-stage Build로 빌드 환경과 실행 환경을 분리하는 이유를 설명할 수 있다.
- JDK와 JRE의 차이를 이해했다.
- `.dockerignore`로 빌드 컨텍스트에서 불필요한 파일을 제외할 수 있다.
- 환경 변수로 Spring Boot의 DB 접속 정보를 주입할 수 있다.
- Compose의 `build`로 이미지를 빌드하고 실행할 수 있다.
- `forward-headers-strategy`로 프록시 헤더를 인식하게 할 수 있다.
- 코드 수정 후 `docker compose up -d --build`로 반영할 수 있다.

### 핵심 명령어 정리

| 명령어 | 설명 |
|---|---|
| `docker compose build` | 이미지 빌드 |
| `docker compose up -d --build` | 이미지를 다시 빌드하고 실행 |
| `docker compose build --no-cache` | 캐시 없이 처음부터 빌드 |
| `docker compose logs -f app` | Spring Boot 로그 실시간 확인 |
| `docker builder prune` | 빌드 캐시 정리 |

### 핵심 Dockerfile 문법 정리

| 문법 | 설명 |
|---|---|
| `FROM [이미지] AS [이름]` | 빌드 단계 시작 및 이름 지정 |
| `COPY --from=[단계] [경로] [경로]` | 다른 단계의 파일 복사 |
| `RUN --mount=type=cache,target=[경로]` | 빌드 캐시 디렉터리 사용 |
| `USER [사용자]` | 이후 명령어와 컨테이너 실행 사용자 지정 |
| `EXPOSE [포트]` | 컨테이너가 사용하는 포트 표시 (문서 역할) |
| `ENTRYPOINT ["명령어", ...]` | 컨테이너 시작 시 실행할 명령어 |

---

## 14. 마무리

이번 장에서는 직접 만든 Spring Boot 애플리케이션을 Docker 이미지로 만들고, Nginx·MariaDB와 함께 Compose로 실행했다.

```text
사용자 → Nginx (리버스 프록시) → Spring Boot (API) → MariaDB (Volume)
```

이 구성은 실제 서비스 배포에서도 많이 사용하는 기본 구조이다. 지금은 화면을 정적 HTML 하나로 만들었지만, 실제 서비스에서는 프론트엔드 애플리케이션을 따로 만드는 경우가 많다.

### 다음 학습에서 연결할 내용

다음 단계인 `09-nextjs`에서는 다음 내용을 실습할 예정이다.

- Next.js 애플리케이션을 Docker 이미지로 만들기
- Next.js의 `standalone` 빌드로 이미지 크기 줄이기
- Nginx에서 `/`는 Next.js, `/api/`는 Spring Boot로 나누어 전달하기
- Compose로 Nginx + Next.js + Spring Boot + MariaDB 함께 실행하기

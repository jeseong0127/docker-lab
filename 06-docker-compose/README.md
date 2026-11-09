# 06. Docker Compose

## 1. 학습 목표

- Docker Compose의 개념과 필요성을 이해한다.
- `compose.yaml` 파일의 기본 구조를 이해하고 작성할 수 있다.
- 여러 컨테이너를 명령어 한 번으로 실행하고 종료할 수 있다.
- Compose에서 Network와 Volume을 설정할 수 있다.
- `.env` 파일로 환경 변수를 분리하여 관리할 수 있다.

---

## 2. Docker Compose가 필요한 이유

05장에서 MariaDB 컨테이너를 실행할 때 다음과 같은 명령어를 사용했다.

```bash
docker volume create mariadb-data

docker run -d \
  --name mariadb \
  -e MARIADB_ROOT_PASSWORD=root1234 \
  -e MARIADB_DATABASE=testdb \
  -v mariadb-data:/var/lib/mysql \
  mariadb:11
```

컨테이너가 하나일 때는 괜찮지만, 웹 서버와 DB, 관리 도구까지 함께 실행하려면 다음 작업을 매번 반복해야 한다.

- Network 생성
- Volume 생성
- 컨테이너마다 긴 `docker run` 명령어 실행
- 실행 순서 맞추기 (DB 먼저, 웹 서버 나중)
- 종료할 때 컨테이너를 하나씩 삭제

명령어가 길어질수록 오타가 나기 쉽고, 다른 사람이 같은 환경을 만들기도 어렵다.

**Docker Compose**는 여러 컨테이너의 설정을 **YAML 파일 하나**에 작성하고, 명령어 한 번으로 실행·종료할 수 있게 해 주는 도구이다.

```text
        docker run 방식                      Docker Compose 방식

  docker network create ...              compose.yaml
  docker volume create ...         →     +----------------+
  docker run ... (web)                   | services:      |
  docker run ... (db)                    |   web          |     docker compose up -d
  docker run ... (adminer)               |   db           |  →  (한 번에 실행)
                                         |   adminer      |
                                         | volumes: ...   |
                                         +----------------+
```

| 구분 | `docker run` | Docker Compose |
|---|---|---|
| 설정 위치 | 명령어 옵션 | `compose.yaml` 파일 |
| 여러 컨테이너 실행 | 하나씩 실행 | `docker compose up` 한 번 |
| Network | 직접 생성 및 연결 | 자동 생성 및 연결 |
| 설정 공유 | 명령어를 따로 기록해야 함 | 파일을 Git으로 공유 |

### Compose 버전 참고

- 예전에는 `docker-compose`(하이픈)라는 별도 프로그램을 사용했다. (Compose V1)
- 현재는 Docker CLI에 포함된 `docker compose`(띄어쓰기)를 사용한다. (Compose V2)
- Docker Desktop을 설치하면 Compose V2가 함께 설치된다.

```bash
docker compose version
```

출력 예시:

```text
Docker Compose version v2.x.x
```

---

## 3. 실습 구성

이번 실습에서는 다음 3개의 컨테이너를 Compose로 한 번에 실행한다.

| 서비스 | 이미지 | 역할 | 접속 주소 |
|---|---|---|---|
| `web` | `nginx:1.27` | 정적 웹 페이지 제공 | http://localhost:8087 |
| `db` | `mariadb:11` | 데이터베이스 | (외부 공개 안 함) |
| `adminer` | `adminer:4` | 브라우저용 DB 관리 도구 | http://localhost:8088 |

```text
                       Host PC
   http://localhost:8087        http://localhost:8088
            |                            |
+-----------|----------------------------|-------------------+
|           v                            v                   |
|     +-----------+                +-----------+             |
|     |    web    |                |  adminer  |             |
|     |  (nginx)  |                +-----------+             |
|     +-----------+                      |  db:3306          |
|           |                            v                   |
|      ./html (Bind Mount)         +-----------+             |
|                                  |    db     |             |
|                                  | (mariadb) |             |
|                                  +-----------+             |
|                                        |                    |
|                              mariadb-data (Volume)          |
|                                                            |
|            06-docker-compose_default (Network)             |
+------------------------------------------------------------+
```

### 디렉터리 구조

```text
06-docker-compose
├── README.md
├── compose.yaml
├── .env              # 실제 환경 변수 (Git에 올리지 않음)
├── .env.example      # 환경 변수 예시 (Git에 올림)
├── .gitignore
└── html
    └── index.html
```

---

## 4. compose.yaml 작성하기

### 파일 이름

Compose는 현재 디렉터리에서 다음 이름의 파일을 자동으로 찾는다.

| 파일 이름 | 설명 |
|---|---|
| `compose.yaml` | 현재 권장되는 이름 |
| `compose.yml` | 사용 가능 |
| `docker-compose.yaml` / `docker-compose.yml` | 예전 방식, 하위 호환으로 사용 가능 |

이번 실습에서는 권장 이름인 `compose.yaml`을 사용한다.

### 전체 파일

```yaml
services:
  web:
    image: nginx:1.27
    ports:
      - "8087:80"
    volumes:
      - ./html:/usr/share/nginx/html:ro

  db:
    image: mariadb:11
    environment:
      MARIADB_ROOT_PASSWORD: ${MARIADB_ROOT_PASSWORD}
      MARIADB_DATABASE: ${MARIADB_DATABASE}
    volumes:
      - mariadb-data:/var/lib/mysql
    healthcheck:
      test: ["CMD", "healthcheck.sh", "--connect", "--innodb_initialized"]
      interval: 10s
      timeout: 5s
      retries: 5
      start_period: 30s

  adminer:
    image: adminer:4
    ports:
      - "8088:8080"
    depends_on:
      db:
        condition: service_healthy

volumes:
  mariadb-data:
```

### YAML 기본 문법

- **들여쓰기(공백)로 계층을 구분**한다. 탭(Tab)은 사용할 수 없다.
- `key: value` 형식으로 작성한다. 콜론(`:`) 뒤에는 공백이 필요하다.
- `-`로 시작하는 줄은 목록(배열)의 항목이다.
- `#` 뒤는 주석이다.

```yaml
services:          # 최상위 key
  web:             # 2칸 들여쓰기 → services 아래 항목
    image: nginx   # 4칸 들여쓰기 → web 아래 항목
    ports:
      - "8087:80"  # 목록 항목
```

**참고:** `ports` 값은 `"8087:80"`처럼 따옴표로 감싸는 것이 안전하다. YAML은 `xx:yy` 형태의 숫자를 다른 값으로 해석하는 경우가 있기 때문이다.

### 최상위 항목

| 항목 | 설명 |
|---|---|
| `services` | 실행할 컨테이너(서비스) 목록 |
| `volumes` | 사용할 Named Volume 목록 |
| `networks` | 사용할 Network 목록 (생략하면 기본 Network 자동 생성) |

**참고:** 예전 Compose 파일 맨 위에 있던 `version: "3.8"` 같은 항목은 더 이상 필요하지 않다. 작성하면 `version is obsolete` 경고가 출력된다.

### 서비스 설정 항목과 `docker run` 옵션 비교

| compose.yaml | `docker run` 옵션 | 설명 |
|---|---|---|
| `image` | `[이미지 이름]` | 사용할 이미지 |
| `ports` | `-p` | 포트 연결 (`호스트:컨테이너`) |
| `volumes` | `-v` | Volume 또는 Bind Mount 연결 |
| `environment` | `-e` | 환경 변수 설정 |
| `env_file` | `--env-file` | 파일에서 환경 변수 읽기 |
| `networks` | `--network` | 연결할 Network |
| `container_name` | `--name` | 컨테이너 이름 지정 |
| `restart` | `--restart` | 재시작 정책 |
| `depends_on` | (없음) | 서비스 실행 순서 지정 |
| `healthcheck` | `--health-cmd` 등 | 컨테이너 상태 확인 방법 |

### 서비스별 설명

**web**

```yaml
  web:
    image: nginx:1.27
    ports:
      - "8087:80"
    volumes:
      - ./html:/usr/share/nginx/html:ro
```

- `./html`처럼 **상대 경로**로 Bind Mount를 지정할 수 있다. 기준은 `compose.yaml`이 있는 디렉터리이다.
- 05장에서처럼 `${PWD}`를 붙일 필요가 없어 Windows / Mac / Linux에서 같은 파일을 사용할 수 있다.
- `:ro`로 읽기 전용 연결을 했다.

**db**

```yaml
  db:
    image: mariadb:11
    environment:
      MARIADB_ROOT_PASSWORD: ${MARIADB_ROOT_PASSWORD}
      MARIADB_DATABASE: ${MARIADB_DATABASE}
    volumes:
      - mariadb-data:/var/lib/mysql
```

- `${변수명}`은 `.env` 파일의 값으로 치환된다. (6장에서 설명)
- `ports`를 설정하지 않았기 때문에 **호스트에서는 접속할 수 없고**, 같은 Network의 컨테이너(`adminer`)만 접속할 수 있다.
- `mariadb-data`는 파일 아래쪽 `volumes:`에 선언한 Named Volume이다.

**adminer**

```yaml
  adminer:
    image: adminer:4
    ports:
      - "8088:8080"
    depends_on:
      db:
        condition: service_healthy
```

- Adminer는 브라우저에서 DB를 조회·수정할 수 있는 관리 도구이다.
- `depends_on`으로 `db`가 준비된 뒤에 실행되도록 했다. (5장에서 설명)

---

## 5. depends_on과 healthcheck

`depends_on`은 서비스의 **실행 순서**를 지정한다.

```yaml
    depends_on:
      - db
```

이렇게만 작성하면 `db` **컨테이너가 시작된 후** `adminer`를 실행한다.

하지만 MariaDB는 컨테이너가 시작된 뒤에도 초기화에 몇 초~수십 초가 걸린다. 컨테이너가 "실행 중"이어도 아직 접속을 받을 수 없는 상태일 수 있다.

```text
  db 컨테이너 시작 ──→ DB 초기화 중... ──→ ready for connections
        ↑                                        ↑
  depends_on: [db]                    condition: service_healthy
  (여기서 바로 실행)                     (여기까지 기다렸다가 실행)
```

그래서 `healthcheck`로 DB가 실제로 준비되었는지 확인하고, `condition: service_healthy`로 그 상태까지 기다리게 했다.

```yaml
    healthcheck:
      test: ["CMD", "healthcheck.sh", "--connect", "--innodb_initialized"]
      interval: 10s
      timeout: 5s
      retries: 5
      start_period: 30s
```

| 항목 | 설명 |
|---|---|
| `test` | 상태 확인 명령어. MariaDB 공식 이미지에 포함된 `healthcheck.sh` 사용 |
| `interval` | 확인 주기 |
| `timeout` | 한 번 확인할 때 기다리는 최대 시간 |
| `retries` | 연속 실패 시 `unhealthy`로 판단하는 횟수 |
| `start_period` | 컨테이너 시작 직후 실패를 무시하는 준비 시간 |

| condition 값 | 의미 |
|---|---|
| `service_started` | 컨테이너가 시작되면 실행 (기본값) |
| `service_healthy` | healthcheck가 `healthy`가 되면 실행 |
| `service_completed_successfully` | 대상 컨테이너가 정상 종료되면 실행 |

---

## 6. .env 파일로 환경 변수 관리하기

05장에서 비밀번호를 명령어에 직접 작성했다. 이 방식은 비밀번호가 README나 Git 기록에 남는 문제가 있다.

Compose는 `compose.yaml`과 같은 디렉터리에 있는 `.env` 파일을 **자동으로 읽어** `${변수명}` 자리에 값을 넣는다.

`.env` 파일:

```text
MARIADB_ROOT_PASSWORD=root1234
MARIADB_DATABASE=testdb
```

`compose.yaml`:

```yaml
    environment:
      MARIADB_ROOT_PASSWORD: ${MARIADB_ROOT_PASSWORD}
      MARIADB_DATABASE: ${MARIADB_DATABASE}
```

치환된 결과는 다음 명령어로 확인할 수 있다.

```bash
docker compose config
```

출력 예시 (일부):

```yaml
  db:
    environment:
      MARIADB_DATABASE: testdb
      MARIADB_ROOT_PASSWORD: root1234
```

`docker compose config`는 YAML 문법 오류도 함께 검사해 주므로, 파일을 수정한 뒤 실행해 보는 습관을 들이면 좋다.

### .env는 Git에 올리지 않는다

`.gitignore`에 `.env`를 추가하여 Git에 올라가지 않도록 했다.

```text
# 06-docker-compose/.gitignore
.env
```

대신 어떤 변수가 필요한지 알 수 있도록 값이 없는 예시 파일 `.env.example`을 Git에 올린다.

```text
# .env.example
MARIADB_ROOT_PASSWORD=change-me
MARIADB_DATABASE=testdb
```

저장소를 처음 받은 사람은 예시 파일을 복사해서 `.env`를 만들고 값을 채운다.

```bash
cp .env.example .env
```

PowerShell에서는 다음과 같이 실행한다.

```powershell
Copy-Item .env.example .env
```

### `.env`와 `env_file`의 차이

| 구분 | `.env` (자동) | `env_file` (서비스 설정) |
|---|---|---|
| 용도 | `compose.yaml` 안의 `${변수}` 치환 | 컨테이너에 환경 변수 전달 |
| 적용 범위 | Compose 파일 전체 | 지정한 서비스 컨테이너 |
| 작성 위치 | 따로 설정 없음 | 서비스 아래 `env_file: - 파일명` |

이번 실습에서는 `.env` + `${변수}` 방식을 사용한다.

---

## 7. Compose 실행하기

`06-docker-compose` 디렉터리로 이동해서 명령어를 실행한다.

```bash
cd 06-docker-compose
```

### 실행

```bash
docker compose up -d
```

| 옵션 | 설명 |
|---|---|
| `up` | 서비스 생성 및 실행 (이미지가 없으면 자동으로 pull) |
| `-d` | 백그라운드 실행 (`docker run -d`와 같음) |

출력 예시:

```text
[+] Running 5/5
 ✔ Network 06-docker-compose_default         Created
 ✔ Volume "06-docker-compose_mariadb-data"   Created
 ✔ Container 06-docker-compose-web-1         Started
 ✔ Container 06-docker-compose-db-1          Healthy
 ✔ Container 06-docker-compose-adminer-1     Started
```

`db`가 `Healthy`가 된 다음에 `adminer`가 시작되는 것을 확인할 수 있다.

### 자동으로 만들어지는 이름

Compose는 **프로젝트 이름**(기본값: 디렉터리 이름)을 앞에 붙여 리소스 이름을 만든다.

| 리소스 | 이름 규칙 | 예시 |
|---|---|---|
| Network | `[프로젝트]_default` | `06-docker-compose_default` |
| Volume | `[프로젝트]_[볼륨 이름]` | `06-docker-compose_mariadb-data` |
| Container | `[프로젝트]-[서비스]-[번호]` | `06-docker-compose-db-1` |

덕분에 다른 프로젝트와 이름이 겹치지 않는다. 프로젝트 이름을 바꾸려면 `-p` 옵션을 사용한다.

```bash
docker compose -p mylab up -d
```

### 상태 확인

```bash
docker compose ps
```

출력 예시:

```text
NAME                          IMAGE        SERVICE   STATUS                    PORTS
06-docker-compose-adminer-1   adminer:4    adminer   Up 10 seconds             0.0.0.0:8088->8080/tcp
06-docker-compose-db-1        mariadb:11   db        Up 30 seconds (healthy)   3306/tcp
06-docker-compose-web-1       nginx:1.27   web       Up 30 seconds             0.0.0.0:8087->80/tcp
```

`docker compose ps`는 **현재 Compose 프로젝트의 컨테이너만** 보여 준다. `docker ps`로도 같은 컨테이너를 확인할 수 있다.

### 접속 확인

**web**

[http://localhost:8087](http://localhost:8087) 에 접속하여 `Hello Docker Compose`가 출력되는지 확인한다.

**adminer**

[http://localhost:8088](http://localhost:8088) 에 접속하여 다음 정보로 로그인한다.

| 항목 | 값 |
|---|---|
| 데이터베이스 형식 | MySQL / MariaDB |
| 서버 | `db` |
| 사용자이름 | `root` |
| 비밀번호 | `.env`의 `MARIADB_ROOT_PASSWORD` 값 |
| 데이터베이스 | `testdb` |

서버 주소에 IP가 아니라 **서비스 이름 `db`** 를 입력했다는 점이 중요하다. (8장에서 설명)

### 로그 확인

```bash
# 전체 서비스 로그
docker compose logs

# 특정 서비스 로그
docker compose logs db

# 실시간 로그 (Ctrl + C로 종료)
docker compose logs -f web
```

여러 서비스의 로그가 한 화면에 서비스 이름과 함께 출력된다.

### 컨테이너 내부 명령어 실행

`docker exec`에서는 컨테이너 이름을 사용했지만, `docker compose exec`에서는 **서비스 이름**을 사용한다.

```bash
docker compose exec db mariadb -uroot -p
```

비밀번호를 입력한 후 다음 SQL을 실행한다.

```sql
USE testdb;

CREATE TABLE member (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(50)
);

INSERT INTO member (name) VALUES ('docker'), ('compose');

SELECT * FROM member;
```

출력 결과:

```text
+----+---------+
| id | name    |
+----+---------+
|  1 | docker  |
|  2 | compose |
+----+---------+
```

```sql
exit
```

Adminer에서 `testdb` → `member` 테이블을 선택해도 같은 데이터를 확인할 수 있다.

---

## 8. Compose의 Network

04장에서는 컨테이너끼리 이름으로 통신하기 위해 사용자 정의 Network를 직접 만들고 `--network` 옵션으로 연결했다.

Compose는 이 작업을 자동으로 처리한다.

- `[프로젝트]_default` Network를 자동 생성한다.
- 모든 서비스를 이 Network에 연결한다.
- **서비스 이름으로 다른 컨테이너에 접속**할 수 있다. (`db`, `web`, `adminer`)

```bash
docker network ls
```

출력 예시 (일부):

```text
NETWORK ID     NAME                        DRIVER    SCOPE
xxxxxxxxxxxx   06-docker-compose_default   bridge    local
```

```bash
docker network inspect 06-docker-compose_default
```

`Containers` 항목에 3개의 컨테이너가 연결되어 있는 것을 확인할 수 있다.

### 서비스 이름으로 통신 확인

`web` 컨테이너에서 `db`라는 이름이 IP로 바뀌는지 확인한다.

```bash
docker compose exec web getent hosts db
```

출력 예시:

```text
172.18.0.2      db
```

Adminer에서 서버 주소로 `db`를 입력할 수 있었던 이유가 이것이다.

### 직접 Network 나누기 (참고)

서비스가 많아지면 Network를 나눠서 꼭 필요한 서비스끼리만 통신하게 할 수 있다.

```yaml
services:
  web:
    image: nginx:1.27
    networks:
      - frontend

  adminer:
    image: adminer:4
    networks:
      - frontend
      - backend

  db:
    image: mariadb:11
    networks:
      - backend

networks:
  frontend:
  backend:
```

```text
  frontend:  web  <──>  adminer
  backend:              adminer  <──>  db

  → web은 db에 접속할 수 없다.
```

이번 실습에서는 기본 Network만 사용한다.

---

## 9. Compose의 Volume

`compose.yaml` 맨 아래의 `volumes:`에 선언한 Volume은 Compose가 자동으로 생성한다.

```yaml
volumes:
  mariadb-data:
```

```bash
docker volume ls
```

출력 예시 (일부):

```text
DRIVER    VOLUME NAME
local     06-docker-compose_mariadb-data
```

| 서비스의 `volumes` 값 | 방식 |
|---|---|
| `mariadb-data:/var/lib/mysql` | Named Volume (아래 `volumes:`에 선언 필요) |
| `./html:/usr/share/nginx/html:ro` | Bind Mount (`./` 또는 `/`로 시작하는 경로) |

### 실습: down 후에도 데이터 유지 확인

```bash
# 컨테이너와 Network 삭제
docker compose down
```

출력 예시:

```text
[+] Running 4/4
 ✔ Container 06-docker-compose-adminer-1   Removed
 ✔ Container 06-docker-compose-web-1       Removed
 ✔ Container 06-docker-compose-db-1        Removed
 ✔ Network 06-docker-compose_default       Removed
```

`docker compose down`은 컨테이너와 Network를 삭제하지만 **Volume은 삭제하지 않는다.**

다시 실행한 뒤 데이터를 확인한다.

```bash
docker compose up -d

docker compose exec db mariadb -uroot -p -e "SELECT * FROM testdb.member;"
```

출력 결과:

```text
+----+---------+
| id | name    |
+----+---------+
|  1 | docker  |
|  2 | compose |
+----+---------+
```

컨테이너는 새로 만들어졌지만 Volume에 저장된 데이터는 그대로 남아 있다.

---

## 10. Docker Compose 주요 명령어

| 명령어 | 설명 |
|---|---|
| `docker compose up -d` | 서비스 생성 및 백그라운드 실행 |
| `docker compose ps` | 서비스 상태 확인 |
| `docker compose logs [-f] [서비스]` | 로그 확인 |
| `docker compose exec [서비스] [명령어]` | 실행 중인 컨테이너에서 명령어 실행 |
| `docker compose stop` | 컨테이너 중지 (삭제하지 않음) |
| `docker compose start` | 중지된 컨테이너 다시 시작 |
| `docker compose restart [서비스]` | 컨테이너 재시작 |
| `docker compose down` | 컨테이너와 Network 삭제 |
| `docker compose down -v` | 컨테이너, Network, **Volume까지** 삭제 |
| `docker compose config` | 최종 설정 확인 및 문법 검사 |
| `docker compose pull` | 이미지 미리 다운로드 |

### stop과 down의 차이

| 명령어 | 컨테이너 | Network | Volume |
|---|---|---|---|
| `stop` | 중지 (남아 있음) | 유지 | 유지 |
| `down` | 삭제 | 삭제 | 유지 |
| `down -v` | 삭제 | 삭제 | **삭제** |

### compose.yaml을 수정했을 때

설정을 바꾼 뒤 `docker compose up -d`를 다시 실행하면, **변경된 서비스만** 다시 만들어진다.

예를 들어 `web`의 포트를 `8087`에서 `8089`로 바꾸고 실행해 본다.

```bash
docker compose up -d
```

출력 예시:

```text
 ✔ Container 06-docker-compose-db-1        Healthy
 ✔ Container 06-docker-compose-web-1       Started
 ✔ Container 06-docker-compose-adminer-1   Running
```

`web`만 다시 생성되고 나머지 서비스는 그대로 유지된다. 확인이 끝나면 포트를 `8087`로 되돌린다.

---

## 11. 실습 정리

```bash
docker compose down -v
```

**주의:** `-v` 옵션을 붙이면 `mariadb-data` Volume까지 삭제되어 DB 데이터가 사라진다. 데이터를 남겨 두려면 `docker compose down`만 실행한다.

삭제되었는지 확인한다.

```bash
docker compose ps
docker volume ls
```

Bind Mount로 연결한 `html` 디렉터리와 `.env` 파일은 호스트의 일반 파일이므로 삭제되지 않는다.

---

## 12. 자주 발생하는 문제

### 포트가 이미 사용 중일 때

```text
Bind for 0.0.0.0:8087 failed: port is already allocated
```

이전 장에서 실행한 컨테이너나 다른 프로그램이 같은 포트를 사용하고 있다. `docker ps`로 확인 후 삭제하거나 `compose.yaml`의 호스트 포트를 바꾼다.

### `.env` 파일이 없을 때

```text
WARN[0000] The "MARIADB_ROOT_PASSWORD" variable is not set. Defaulting to a blank string.
```

`.env` 파일이 없거나 `compose.yaml`과 다른 디렉터리에 있다. `.env.example`을 복사하여 `.env`를 만든다.

### 비밀번호를 바꿨는데 적용되지 않을 때

05장에서 확인한 것처럼, MariaDB는 **Volume이 비어 있을 때만** 초기 설정을 적용한다. 이미 데이터가 있는 Volume에서는 `.env`의 비밀번호를 바꿔도 반영되지 않는다.

실습 환경이라면 `docker compose down -v`로 Volume을 삭제하고 다시 실행한다.

### YAML 들여쓰기 오류

```text
yaml: line 5: mapping values are not allowed in this context
```

들여쓰기가 맞지 않거나 탭 문자가 들어간 경우이다. `docker compose config`로 확인하며 공백 2칸 단위로 맞춘다.

---

## 13. 학습 정리 및 체크리스트

- Docker Compose가 필요한 이유를 설명할 수 있다.
- `compose.yaml`의 `services`, `volumes`, `networks` 구조를 이해했다.
- `docker run` 옵션을 `compose.yaml` 항목으로 바꿔 작성할 수 있다.
- `depends_on`과 `healthcheck`로 실행 순서를 제어할 수 있다.
- `.env` 파일로 환경 변수를 분리하고 Git에서 제외할 수 있다.
- Compose가 만든 Network에서 서비스 이름으로 통신할 수 있다.
- `down`과 `down -v`의 차이를 이해했다.

### 핵심 명령어 정리

| 명령어 | 설명 |
|---|---|
| `docker compose up -d` | 서비스 실행 |
| `docker compose ps` | 상태 확인 |
| `docker compose logs -f [서비스]` | 실시간 로그 확인 |
| `docker compose exec [서비스] [명령어]` | 컨테이너 내부 명령어 실행 |
| `docker compose down` | 컨테이너, Network 삭제 |
| `docker compose down -v` | Volume까지 삭제 |
| `docker compose config` | 설정 확인 및 검사 |

---

## 14. 마무리

이번 장에서는 지금까지 `docker run` 옵션으로 하나씩 지정하던 Port, Volume, Network, 환경 변수를 `compose.yaml` 파일 하나로 정리했다.

설정이 파일로 남기 때문에 Git으로 공유할 수 있고, 누구나 `docker compose up -d` 한 번으로 같은 환경을 만들 수 있다.

지금까지는 Docker Hub에 있는 이미지를 그대로 사용했다. 실제 프로젝트에서는 직접 만든 애플리케이션을 이미지로 만들고, Nginx를 앞에 두어 요청을 전달하는 구성이 많이 사용된다.

### 다음 학습에서 연결할 내용

다음 단계인 `07-nginx`에서는 다음 내용을 실습할 예정이다.

- Nginx의 역할 (웹 서버, 리버스 프록시)
- Nginx 설정 파일(`nginx.conf`, `default.conf`) 구조
- 설정 파일을 Bind Mount로 컨테이너에 연결하기
- 리버스 프록시로 다른 컨테이너에 요청 전달하기
- Compose로 Nginx와 애플리케이션 컨테이너 함께 실행하기

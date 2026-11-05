# 05. Docker Volume

## 1. 학습 목표

- 컨테이너를 삭제하면 내부 데이터가 사라지는 이유를 이해한다.
- Docker Volume의 개념과 필요성을 이해한다.
- Volume, Bind Mount, tmpfs Mount의 차이를 이해한다.
- Docker Volume을 생성하고 컨테이너에 연결할 수 있다.
- Bind Mount로 호스트 PC의 파일을 컨테이너와 공유할 수 있다.
- MariaDB 데이터를 Volume에 저장하여 컨테이너를 삭제해도 데이터를 유지할 수 있다.

---

## 2. 컨테이너 데이터가 사라지는 이유

컨테이너는 이미지 위에 **쓰기 가능한 레이어(Container Layer)** 를 하나 추가해서 실행된다.

```text
+---------------------------+
|  Container Layer (R/W)    |  <- 컨테이너 실행 중 생성/수정된 데이터
+---------------------------+
|  Image Layer (Read Only)  |
|  Image Layer (Read Only)  |  <- 이미지 (변경 불가)
|  Image Layer (Read Only)  |
+---------------------------+
```

컨테이너 안에서 파일을 생성하거나 수정하면 그 변경 사항은 Container Layer에 저장된다.

이 레이어는 컨테이너와 생명주기를 함께 하기 때문에 **컨테이너를 삭제하면 같이 삭제된다.**

| 상황 | 데이터 유지 여부 |
|---|---|
| `docker stop` 후 `docker start` | 유지됨 |
| `docker restart` | 유지됨 |
| `docker rm` 후 `docker run`으로 재생성 | 삭제됨 |
| 이미지 업데이트를 위해 컨테이너 재생성 | 삭제됨 |

데이터베이스, 업로드 파일, 로그처럼 계속 보관해야 하는 데이터는 컨테이너 외부에 저장해야 한다.

### 실습: 컨테이너 삭제 시 데이터 확인

```bash
# 컨테이너 실행 후 내부에 파일 생성
docker run -d --name volume-test nginx
docker exec volume-test sh -c "echo 'hello docker' > /usr/share/nginx/html/test.txt"

# 파일 확인
docker exec volume-test cat /usr/share/nginx/html/test.txt
```

출력 결과:

```text
hello docker
```

컨테이너를 삭제한 뒤 같은 이름으로 다시 실행한다.

```bash
docker rm -f volume-test
docker run -d --name volume-test nginx

# 파일 다시 확인
docker exec volume-test cat /usr/share/nginx/html/test.txt
```

출력 결과:

```text
cat: /usr/share/nginx/html/test.txt: No such file or directory
```

컨테이너를 새로 만들었기 때문에 이전에 생성한 파일이 사라졌다.

```bash
# 실습 컨테이너 삭제
docker rm -f volume-test
```

---

## 3. Docker 데이터 저장 방식

Docker는 컨테이너 외부에 데이터를 저장하기 위해 다음 방식을 제공한다.

| 종류 | 저장 위치 | 관리 주체 | 주요 사용 목적 |
|---|---|---|---|
| Volume | Docker가 관리하는 영역 | Docker | DB 데이터 등 영구 데이터 저장 |
| Bind Mount | 호스트 PC의 특정 경로 | 사용자 | 소스 코드, 설정 파일 공유 |
| tmpfs Mount | 호스트 메모리 | Docker | 임시 데이터 (Linux 전용) |

```text
          Host PC
+-----------------------------------+
|                                   |
|  C:\coding\...      Docker Area   |
|  (Bind Mount)       (Volume)      |
|       |                 |         |
+-------|-----------------|---------+
        |                 |
        v                 v
+-----------------------------------+
|            Container              |
|   /usr/share/nginx/html   /data   |
+-----------------------------------+
```

### 3-1. Volume

Volume은 Docker가 직접 생성하고 관리하는 저장 공간이다.

- 컨테이너를 삭제해도 Volume은 유지된다.
- 여러 컨테이너가 같은 Volume을 공유할 수 있다.
- Docker 명령어로 생성, 조회, 삭제를 관리할 수 있다.
- 호스트의 디렉터리 구조와 상관없이 사용할 수 있다.

데이터베이스처럼 **컨테이너가 사용하는 데이터를 영구적으로 보관**할 때 권장되는 방식이다.

### 3-2. Bind Mount

Bind Mount는 호스트 PC의 특정 디렉터리나 파일을 컨테이너에 그대로 연결하는 방식이다.

- 호스트에서 파일을 수정하면 컨테이너에 바로 반영된다.
- 사용자가 경로를 직접 지정하고 관리한다.
- 호스트의 디렉터리 구조에 의존한다.

개발 중인 **소스 코드나 설정 파일을 컨테이너와 공유**할 때 주로 사용한다.

### 3-3. tmpfs Mount

tmpfs Mount는 데이터를 디스크가 아닌 호스트의 메모리에 저장하는 방식이다.

컨테이너가 중지되면 데이터가 사라지기 때문에 민감한 임시 데이터를 다룰 때 사용한다.

Linux 컨테이너에서만 지원되며, 이번 실습에서는 Volume과 Bind Mount에 집중한다.

### Volume과 Bind Mount 비교

| 구분 | Volume | Bind Mount |
|---|---|---|
| 저장 위치 | Docker가 관리하는 경로 | 사용자가 지정한 호스트 경로 |
| 생성 방법 | `docker volume create` 또는 자동 생성 | 호스트에 디렉터리 준비 |
| 관리 명령어 | `docker volume` 명령어 사용 | 일반 파일 시스템으로 관리 |
| 이식성 | 높음 (호스트 경로와 무관) | 낮음 (호스트 경로에 의존) |
| 주요 용도 | DB 데이터, 영구 데이터 | 소스 코드, 설정 파일 |

---

## 4. Docker Volume 기본 명령어

| 명령어 | 설명 |
|---|---|
| `docker volume ls` | Volume 목록 확인 |
| `docker volume create` | Volume 생성 |
| `docker volume inspect` | Volume 상세 정보 확인 |
| `docker volume rm` | Volume 삭제 |
| `docker volume prune` | 사용하지 않는 Volume 삭제 |

### Volume 생성 및 확인

```bash
# Volume 생성
docker volume create my-volume

# Volume 목록 확인
docker volume ls

# Volume 상세 정보 확인
docker volume inspect my-volume
```

출력 예시:

```json
[
    {
        "CreatedAt": "...",
        "Driver": "local",
        "Labels": null,
        "Mountpoint": "/var/lib/docker/volumes/my-volume/_data",
        "Name": "my-volume",
        "Options": null,
        "Scope": "local"
    }
]
```

`Mountpoint`는 Volume 데이터가 실제로 저장되는 경로이다.

**주의:** Docker Desktop(Windows)에서는 이 경로가 Windows 탐색기가 아니라 WSL 2 기반의 Docker 내부 환경에 존재한다. 따라서 Volume 데이터는 Docker 명령어나 컨테이너를 통해 확인하는 것이 일반적이다.

---

## 5. Volume을 컨테이너에 연결하기

컨테이너에 Volume을 연결하는 방법은 `-v` 옵션과 `--mount` 옵션 두 가지가 있다.

### `-v` 옵션 사용

```bash
docker run -d \
  --name nginx-volume \
  -v my-volume:/usr/share/nginx/html \
  -p 8085:80 \
  nginx
```

PowerShell에서는 다음과 같이 실행한다.

```powershell
docker run -d `
  --name nginx-volume `
  -v my-volume:/usr/share/nginx/html `
  -p 8085:80 `
  nginx
```

`-v [Volume 이름]:[컨테이너 경로]` 형식으로 작성한다.

| 구분 | 값 | 설명 |
|---|---|---|
| Volume 이름 | `my-volume` | 연결할 Docker Volume |
| 컨테이너 경로 | `/usr/share/nginx/html` | 컨테이너 내부에서 Volume이 연결될 경로 |

**참고:** 비어 있는 Volume을 컨테이너 경로에 연결하면 이미지에 있던 해당 경로의 파일(Nginx 기본 `index.html` 등)이 Volume으로 복사된다.

### `--mount` 옵션 사용

```bash
docker run -d \
  --name nginx-volume \
  --mount type=volume,source=my-volume,target=/usr/share/nginx/html \
  -p 8085:80 \
  nginx
```

`--mount`는 `key=value` 형식이라 길지만 의미가 명확하다. 두 방식의 결과는 같으므로 이번 실습에서는 `-v` 옵션을 사용한다.

### 실습: 컨테이너를 삭제해도 데이터 유지하기

앞에서 `-v` 옵션으로 실행한 `nginx-volume` 컨테이너에 파일을 생성한다.

```bash
docker exec nginx-volume sh -c "echo 'Hello Docker Volume' > /usr/share/nginx/html/volume.html"
```

브라우저에서 다음 주소로 접속하여 내용을 확인한다.

[http://localhost:8085/volume.html](http://localhost:8085/volume.html)

이제 컨테이너를 삭제하고 같은 Volume을 연결하여 새로 실행한다.

```bash
# 컨테이너 삭제
docker rm -f nginx-volume

# 같은 Volume을 연결하여 다시 실행
docker run -d --name nginx-volume -v my-volume:/usr/share/nginx/html -p 8085:80 nginx

# 파일 확인
docker exec nginx-volume cat /usr/share/nginx/html/volume.html
```

출력 결과:

```text
Hello Docker Volume
```

컨테이너를 삭제했지만 데이터는 Volume에 저장되어 있었기 때문에 그대로 유지된다.

### 여러 컨테이너에서 Volume 공유하기

같은 Volume을 다른 컨테이너에 연결하면 데이터를 공유할 수 있다.

```bash
docker run --rm -v my-volume:/data busybox:1.36 cat /data/volume.html
```

출력 결과:

```text
Hello Docker Volume
```

BusyBox 컨테이너에서는 같은 Volume을 `/data` 경로에 연결했다. 컨테이너마다 연결 경로는 달라도 같은 데이터를 바라본다.

---

## 6. Bind Mount 사용하기

이번에는 호스트 PC의 디렉터리를 컨테이너에 직접 연결한다.

### 실습 디렉터리 준비

`05-docker-volume` 디렉터리 아래에 `html` 디렉터리와 `index.html` 파일을 생성한다.

```text
05-docker-volume
├── README.md
└── html
    └── index.html
```

`html/index.html` 파일 내용:

```html
<h1>Hello Bind Mount</h1>
```

### Bind Mount로 컨테이너 실행

`05-docker-volume` 디렉터리에서 명령어를 실행한다.

```bash
docker run -d \
  --name nginx-bind \
  -v "$(pwd)/html:/usr/share/nginx/html" \
  -p 8086:80 \
  nginx
```

PowerShell에서는 현재 경로를 `${PWD}`로 사용한다.

```powershell
docker run -d `
  --name nginx-bind `
  -v "${PWD}/html:/usr/share/nginx/html" `
  -p 8086:80 `
  nginx
```

`-v` 옵션의 앞부분이 **Volume 이름이 아니라 경로**이면 Bind Mount로 동작한다.

| `-v` 옵션 값 | 방식 |
|---|---|
| `my-volume:/usr/share/nginx/html` | Volume |
| `${PWD}/html:/usr/share/nginx/html` | Bind Mount |

브라우저에서 다음 주소로 접속한다.

[http://localhost:8086](http://localhost:8086)

`Hello Bind Mount`가 출력되면 성공이다.

### 호스트에서 파일 수정하기

VS Code에서 `html/index.html` 파일을 다음과 같이 수정한다.

```html
<h1>Hello Bind Mount - Updated</h1>
```

컨테이너를 재시작하지 않고 브라우저를 새로고침하면 수정된 내용이 바로 반영된다.

호스트의 파일을 그대로 연결하고 있기 때문에 개발 중인 파일을 바로 확인할 때 유용하다.

### 읽기 전용으로 연결하기

컨테이너가 호스트 파일을 수정하지 못하도록 하려면 `:ro`(read only) 옵션을 추가한다.

```powershell
docker run -d `
  --name nginx-bind-ro `
  -v "${PWD}/html:/usr/share/nginx/html:ro" `
  nginx
```

```bash
# 컨테이너 내부에서 파일 생성 시도
docker exec nginx-bind-ro sh -c "echo test > /usr/share/nginx/html/test.txt"
```

출력 결과:

```text
sh: 1: cannot create /usr/share/nginx/html/test.txt: Read-only file system
```

설정 파일처럼 컨테이너가 변경하면 안 되는 파일은 읽기 전용으로 연결하는 것이 안전하다.

```bash
docker rm -f nginx-bind-ro
```

---

## 7. MariaDB 데이터를 Volume에 저장하기

Volume이 가장 많이 사용되는 곳은 데이터베이스이다.

MariaDB 컨테이너는 데이터를 `/var/lib/mysql` 경로에 저장한다. 이 경로에 Volume을 연결하면 컨테이너를 삭제해도 데이터가 유지된다.

### MariaDB 컨테이너 실행

```bash
# Volume 생성
docker volume create mariadb-data

# MariaDB 컨테이너 실행
docker run -d \
  --name mariadb \
  -e MARIADB_ROOT_PASSWORD=root1234 \
  -e MARIADB_DATABASE=testdb \
  -v mariadb-data:/var/lib/mysql \
  mariadb:11
```

PowerShell에서는 다음과 같이 실행한다.

```powershell
docker run -d `
  --name mariadb `
  -e MARIADB_ROOT_PASSWORD=root1234 `
  -e MARIADB_DATABASE=testdb `
  -v mariadb-data:/var/lib/mysql `
  mariadb:11
```

| 옵션 | 설명 |
|---|---|
| `-e MARIADB_ROOT_PASSWORD` | root 계정 비밀번호 설정 |
| `-e MARIADB_DATABASE` | 컨테이너 생성 시 만들 데이터베이스 |
| `-v mariadb-data:/var/lib/mysql` | DB 데이터 저장 경로를 Volume에 연결 |

**주의:** `root1234`는 실습용 예시 비밀번호이다. 실제 비밀번호는 README나 Git 저장소에 기록하지 않고 `.env` 파일 등으로 분리하여 관리해야 한다.

MariaDB가 초기화될 때까지 잠시 기다린 후 로그를 확인한다.

```bash
docker logs mariadb
```

로그 마지막에 `ready for connections`가 출력되면 접속할 수 있다.

### 데이터 생성

```bash
docker exec -it mariadb mariadb -uroot -p
```

비밀번호(`root1234`)를 입력한 후 다음 SQL을 실행한다.

```sql
USE testdb;

CREATE TABLE member (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(50)
);

INSERT INTO member (name) VALUES ('docker'), ('volume');

SELECT * FROM member;
```

출력 결과:

```text
+----+--------+
| id | name   |
+----+--------+
|  1 | docker |
|  2 | volume |
+----+--------+
```

```sql
exit
```

### 컨테이너 삭제 후 재생성

```bash
# 컨테이너 삭제
docker rm -f mariadb

# 같은 Volume을 연결하여 다시 실행
docker run -d \
  --name mariadb \
  -e MARIADB_ROOT_PASSWORD=root1234 \
  -v mariadb-data:/var/lib/mysql \
  mariadb:11
```

### 데이터 유지 확인

```bash
docker exec -it mariadb mariadb -uroot -p -e "SELECT * FROM testdb.member;"
```

출력 결과:

```text
+----+--------+
| id | name   |
+----+--------+
|  1 | docker |
|  2 | volume |
+----+--------+
```

컨테이너를 삭제하고 새로 만들었지만 데이터가 그대로 남아 있다.

```text
  mariadb (삭제)        mariadb (새로 생성)
        |                      |
        +----------+-----------+
                   |
                   v
           mariadb-data (Volume)
           /var/lib/mysql 데이터 유지
```

**참고:** Volume에 이미 데이터가 있으면 MariaDB는 초기화 과정을 건너뛴다. 따라서 `MARIADB_DATABASE`, `MARIADB_ROOT_PASSWORD` 같은 초기 설정 값은 처음 실행할 때만 적용된다.

---

## 8. 실습 정리

이번 장에서 생성한 컨테이너와 Volume을 삭제한다.

### 컨테이너 삭제

```bash
docker rm -f nginx-volume nginx-bind mariadb
```

### Volume 확인

```bash
docker volume ls
```

### Volume 삭제

```bash
docker volume rm my-volume mariadb-data
```

사용 중인 컨테이너가 있으면 Volume이 삭제되지 않으므로 컨테이너를 먼저 삭제해야 한다.

Bind Mount로 연결한 `html` 디렉터리는 호스트 PC의 일반 디렉터리이므로 Docker 명령어로 삭제되지 않는다.

### 사용하지 않는 Volume 일괄 삭제

```bash
docker volume prune
```

**주의:** `docker volume prune`은 컨테이너에 연결되지 않은 Volume을 삭제한다. 보관 중인 DB 데이터가 함께 삭제될 수 있으므로 실행 전에 `docker volume ls`로 목록을 확인해야 한다.

---

## 9. 학습 정리 및 체크리스트

- 컨테이너를 삭제하면 내부 데이터가 사라지는 이유를 설명할 수 있다.
- Volume, Bind Mount, tmpfs Mount의 차이를 이해했다.
- `docker volume create`로 Volume을 생성할 수 있다.
- `-v` 옵션으로 Volume을 컨테이너에 연결할 수 있다.
- 컨테이너를 삭제해도 Volume 데이터가 유지되는 것을 확인했다.
- Bind Mount로 호스트 파일을 컨테이너와 공유할 수 있다.
- `:ro` 옵션으로 읽기 전용 연결을 할 수 있다.
- MariaDB 데이터를 Volume에 저장하여 유지할 수 있다.

### 핵심 명령어 정리

| 명령어 | 설명 |
|---|---|
| `docker volume ls` | Volume 목록 확인 |
| `docker volume create` | Volume 생성 |
| `docker volume inspect` | Volume 상세 정보 확인 |
| `docker volume rm` | Volume 삭제 |
| `docker volume prune` | 사용하지 않는 Volume 삭제 |
| `docker run -v [Volume]:[경로]` | Volume을 연결하여 컨테이너 실행 |
| `docker run -v [호스트 경로]:[경로]` | Bind Mount로 컨테이너 실행 |
| `docker run -v [대상]:[경로]:ro` | 읽기 전용으로 연결 |

---

## 10. 마무리

이번 장에서는 Docker Volume과 Bind Mount를 이용해 컨테이너 외부에 데이터를 저장하는 방법을 학습했다.

특히 데이터베이스처럼 유지해야 하는 데이터는 반드시 Volume에 저장해야 한다는 점이 중요하다.

지금까지는 Network, Volume, 환경 변수 등을 `docker run` 명령어에 하나씩 옵션으로 지정했다. 컨테이너가 많아질수록 명령어가 길어지고 관리가 어려워진다.

### 다음 학습에서 연결할 내용

다음 단계인 `06-docker-compose`에서는 다음 내용을 실습할 예정이다.

- Docker Compose의 개념과 필요성
- `docker-compose.yml` 파일 작성 방법
- 여러 컨테이너를 한 번에 실행하고 종료하는 방법
- Compose에서 Network와 Volume 설정하기
- `.env` 파일로 환경 변수 관리하기

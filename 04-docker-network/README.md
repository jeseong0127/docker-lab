# 04. Docker Network

## 1. 학습 목표

- Docker Network의 개념과 필요성을 이해한다.
- Docker의 기본 네트워크 종류를 이해한다.
- 컨테이너의 네트워크 연결 상태를 확인할 수 있다.
- 컨테이너끼리 통신하는 방법을 익힌다.
- 사용자 정의 네트워크를 생성하고 활용할 수 있다.
- 컨테이너 이름을 이용한 통신을 이해한다.
- Host Port와 Container Port의 차이를 이해한다.

---

## 2. Docker Network란?

Docker Network는 컨테이너 간 또는 컨테이너와 외부 네트워크 간 통신을 가능하게 하는 기능이다.

예를 들어 웹 애플리케이션을 Docker로 구성하면 다음과 같은 구조가 될 수 있다.

```text
                 Internet
                     |
                  Browser
                     |
                     v
              Nginx Container
                     |
          +----------+----------+
          |                     |
          v                     v
    Next.js Container    Spring Boot Container
                                |
                                v
                         MariaDB Container
```

각 컨테이너는 독립적으로 실행되지만 Docker Network를 이용하면 서로 통신할 수 있다.

### Docker Network가 필요한 이유

- 컨테이너 간 통신을 가능하게 한다.
- 컨테이너를 논리적으로 분리할 수 있다.
- 컨테이너 IP가 변경되어도 이름으로 통신할 수 있다.
- 외부 네트워크에 컨테이너를 연결할 수 있다.
- 서비스별 네트워크 접근을 제어할 수 있다.

---

## 3. Docker Network 종류

Docker에서 기본적으로 제공하는 주요 네트워크 드라이버는 다음과 같다.

| 종류 | 설명 | 주요 사용 목적 |
|---|---|---|
| bridge | 호스트 내부에서 컨테이너 간 통신 | 일반적인 컨테이너 실행 |
| host | 컨테이너가 호스트의 네트워크를 공유 | 호스트 네트워크 직접 사용 |
| none | 네트워크 연결을 비활성화 | 네트워크가 필요 없는 컨테이너 |
| overlay | 여러 Docker 호스트 간 컨테이너 통신 | Swarm 등 다중 호스트 환경 |

### 3-1. Bridge Network

Bridge는 Docker에서 일반적으로 사용하는 네트워크 방식이다.

컨테이너가 동일한 Bridge Network에 연결되면 서로 통신할 수 있다.

Docker가 기본적으로 제공하는 `bridge` 네트워크는 `docker run`에서 별도로 네트워크를 지정하지 않았을 때 사용된다.

```bash
# 기본 네트워크 목록 확인
docker network ls

# 기본 bridge 네트워크 상세 정보 확인
docker network inspect bridge
```

**기본 Bridge와 사용자 정의 Bridge의 차이**

| 구분 | 기본 Bridge | 사용자 정의 Bridge |
|---|---|---|
| 생성 | Docker가 기본 제공 | 사용자가 직접 생성 |
| 컨테이너 연결 | 기본적으로 연결 | 명시적으로 연결 |
| 컨테이너 이름 DNS | 기본 제공하지 않음 | 기본 제공 |
| 네트워크 관리 | 상대적으로 제한적 | 네트워크별 관리 가능 |

일반적인 애플리케이션 구성에서는 사용자 정의 Bridge 네트워크를 사용하는 것이 편리하다.

### 3-2. Host Network

Host는 컨테이너가 Docker 호스트의 네트워크 환경을 공유하는 방식이다.

```bash
docker run -d --name nginx-host --network host nginx
```

Host 네트워크에서는 별도의 컨테이너 IP와 포트 매핑을 사용하지 않는다.

**주의:** Docker Desktop의 Windows 환경에서는 Linux 호스트의 Host Network와 동작이 다를 수 있다. 따라서 Linux 환경과 구분해서 이해하는 것이 좋다.

### 3-3. None Network

None은 컨테이너의 네트워크 연결을 비활성화하는 방식이다.

```bash
docker run -d --name nginx-none --network none nginx
```

컨테이너는 실행되지만 외부 네트워크나 다른 컨테이너와 통신할 수 없다.

### 3-4. Overlay Network

Overlay는 여러 Docker 호스트에 걸쳐 있는 컨테이너끼리 통신할 수 있도록 지원하는 네트워크이다.

주로 Docker Swarm과 같은 다중 호스트 환경에서 사용한다.

일반적인 단일 Docker Desktop 실습에서는 우선 Bridge Network에 집중한다.

---

## 4. Docker Network 기본 명령어

| 명령어 | 설명 |
|---|---|
| `docker network ls` | 네트워크 목록 확인 |
| `docker network inspect` | 네트워크 상세 정보 확인 |
| `docker network create` | 네트워크 생성 |
| `docker network connect` | 컨테이너를 네트워크에 연결 |
| `docker network disconnect` | 컨테이너를 네트워크에서 분리 |
| `docker network rm` | 네트워크 삭제 |
| `docker network prune` | 사용하지 않는 네트워크 삭제 |

### 네트워크 목록 확인

```bash
docker network ls
```

출력 예시:

```text
NETWORK ID     NAME      DRIVER    SCOPE
xxxxxxx        bridge    bridge    local
xxxxxxx        host      host      local
xxxxxxx        none      null      local
```

### 네트워크 상세 정보 확인

```bash
docker network inspect bridge
```

네트워크에 연결된 컨테이너, IP 주소, 네트워크 설정 등을 확인할 수 있다.

---

## 5. 사용자 정의 Bridge Network 생성하기

이번에는 직접 네트워크를 생성하고 컨테이너를 연결한다.

### 네트워크 생성

```bash
# 사용자 정의 네트워크 생성
docker network create my-network

# 네트워크 목록 확인
docker network ls

# 생성한 네트워크 상세 정보 확인
docker network inspect my-network
```

`my-network`라는 사용자 정의 Bridge 네트워크가 생성된다.

### 컨테이너 실행 시 네트워크 지정

```bash
docker run -d \
  --name nginx-server \
  --network my-network \
  -p 8084:80 \
  nginx
```

PowerShell에서는 여러 줄 명령어를 작성할 때 백틱(`)을 사용한다.

```powershell
docker run -d `
  --name nginx-server `
  --network my-network `
  -p 8084:80 `
  nginx
```

### 네트워크 연결 확인

```bash
docker network inspect my-network
```

`Containers` 항목에서 `nginx-server`가 연결되어 있는지 확인할 수 있다.

---

## 6. 컨테이너 간 통신하기

Docker Network를 사용하는 중요한 이유 중 하나는 컨테이너끼리 통신할 수 있다는 점이다.

사용자 정의 Bridge Network에서는 Docker의 내장 DNS를 통해 컨테이너 이름으로 다른 컨테이너에 접근할 수 있다.

### 실습: Nginx 컨테이너와 클라이언트 컨테이너 통신

먼저 앞에서 생성한 `nginx-server`가 실행 중인지 확인한다.

```bash
docker ps
```

이제 동일한 네트워크에 BusyBox 컨테이너를 실행한다.

```bash
docker run -it --rm \
  --name client \
  --network my-network \
  busybox:1.36 /bin/sh
```

PowerShell에서는 다음과 같이 실행한다.

```powershell
docker run -it --rm `
  --name client `
  --network my-network `
  busybox:1.36 /bin/sh
```

BusyBox 컨테이너 내부에서 다음 명령어를 실행한다.

```bash
# Nginx 컨테이너에 HTTP 요청
wget -qO- http://nginx-server
```

Nginx 기본 환영 페이지의 HTML이 출력되면 통신에 성공한 것이다.

```bash
# 컨테이너 내부에서 나오기
exit
```

### 컨테이너 이름으로 통신할 수 있는 이유

동일한 사용자 정의 Bridge Network에 연결된 컨테이너는 Docker의 내장 DNS를 이용할 수 있다.

```text
       my-network (Bridge)
              |
       +------+------+
       |             |
       v             v
  nginx-server    client
       |             |
       +-------------+
          HTTP 통신
```

예를 들어 다음과 같이 접속할 수 있다.

```text
http://nginx-server
```

여기서 `nginx-server`는 컨테이너 이름이다.

컨테이너의 IP 주소를 직접 입력하지 않아도 되기 때문에 컨테이너가 재생성되어 IP가 변경되더라도 이름을 이용해 통신할 수 있다.

---

## 7. 컨테이너 IP 주소 확인하기

컨테이너는 Docker Network에 연결되면 해당 네트워크에서 IP 주소를 할당받는다.

### IP 주소 확인

```bash
docker inspect nginx-server
```

출력 결과의 `NetworkSettings` 항목에서 IP 주소를 확인할 수 있다.

특정 네트워크 정보만 확인하고 싶다면 다음 명령어를 사용한다.

```bash
docker inspect nginx-server --format '{{json .NetworkSettings.Networks}}'
```

### 네트워크 연결과 분리

이미 실행 중인 컨테이너도 네트워크에 연결하거나 분리할 수 있다.

```bash
# 네트워크 연결
docker network connect my-network nginx-server

# 네트워크 연결 해제
docker network disconnect my-network nginx-server
```

단, 위 명령어는 이미 `my-network`에 연결된 컨테이너를 대상으로 하면 중복 연결 오류가 발생할 수 있다.

---

## 8. Port Mapping 이해하기

컨테이너 내부에서 실행되는 서비스에 호스트 PC가 접근하려면 포트 매핑이 필요하다.

예를 들어 다음 명령어를 살펴보자.

```bash
docker run -d --name nginx-server -p 8084:80 nginx
```

| 구분 | 포트 | 설명 |
|---|---:|---|
| Host Port | 8084 | Windows PC에서 접근하는 포트 |
| Container Port | 80 | Nginx 컨테이너 내부에서 사용하는 포트 |

```text
Windows PC
    |
    | localhost:8084
    v
Docker Port Mapping
    |
    | Container Port: 80
    v
Nginx Container
```

브라우저에서 다음 주소로 접속할 수 있다.

[http://localhost:8084](http://localhost:8084)

### Port Mapping과 컨테이너 간 통신의 차이

**1. 호스트 PC에서 컨테이너에 접근하는 경우**

```text
localhost:8084
```

호스트 포트인 `8084`를 사용한다.

**2. 동일한 Docker Network에 연결된 컨테이너끼리 통신하는 경우**

```text
http://nginx-server:80
```

컨테이너 이름과 내부 포트인 `80`을 사용한다.

따라서 동일한 Docker Network에 연결된 컨테이너끼리 통신할 때는 일반적으로 호스트 포트 매핑이 필요하지 않다.

---

## 9. 실습 정리

이번 장에서 생성한 컨테이너와 네트워크를 삭제한다.

### 컨테이너 삭제

```bash
docker rm -f nginx-server
```

BusyBox 컨테이너는 `--rm` 옵션으로 실행했기 때문에 `exit`하면 자동으로 삭제된다.

### 네트워크 확인

```bash
docker network ls
```

### 사용자 정의 네트워크 삭제

```bash
docker network rm my-network
```

사용 중인 컨테이너가 네트워크에 연결되어 있으면 네트워크 삭제가 되지 않으므로 컨테이너를 먼저 삭제해야 한다.

---

## 10. 학습 정리 및 체크리스트

- Docker Network의 개념과 필요성을 설명할 수 있다.
- Bridge, Host, None, Overlay 네트워크의 차이를 이해했다.
- `docker network ls`로 네트워크 목록을 확인할 수 있다.
- `docker network create`로 사용자 정의 네트워크를 생성할 수 있다.
- 컨테이너를 특정 네트워크에 연결할 수 있다.
- 동일한 사용자 정의 Bridge Network에 연결된 컨테이너끼리 통신할 수 있다.
- 컨테이너 이름을 이용한 DNS 통신을 이해했다.
- Host Port와 Container Port의 차이를 이해했다.

### 핵심 명령어 정리

| 명령어 | 설명 |
|---|---|
| `docker network ls` | 네트워크 목록 확인 |
| `docker network inspect` | 네트워크 상세 정보 확인 |
| `docker network create` | 네트워크 생성 |
| `docker network connect` | 컨테이너 네트워크 연결 |
| `docker network disconnect` | 컨테이너 네트워크 분리 |
| `docker network rm` | 네트워크 삭제 |
| `docker inspect` | 컨테이너 네트워크 정보 확인 |
| `docker run --network` | 특정 네트워크에 연결하여 컨테이너 실행 |

---

## 11. 마무리

이번 장에서는 Docker Network를 이용해 컨테이너 간 통신을 구성하는 방법을 학습했다.

특히 사용자 정의 Bridge Network를 생성하고 컨테이너 이름으로 통신하는 방법이 중요하다.

다음 단계에서는 Docker Volume을 학습하고 컨테이너가 삭제되더라도 데이터를 유지하는 방법을 알아본다.

### 다음 학습에서 연결할 내용

다음 단계인 `05-docker-volume`에서는 다음 내용을 실습할 예정이다.

- 컨테이너 내부 데이터가 삭제되는 이유
- Volume과 Bind Mount의 차이
- Docker Volume 생성 및 연결
- MariaDB 데이터를 Volume에 저장하는 방법
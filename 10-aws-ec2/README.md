# 10. AWS EC2 Deployment

## 1. 학습 목표

- 직접 빌드한 이미지를 Docker Hub에 올리고 다른 서버에서 내려받을 수 있다.
- AWS EC2 인스턴스를 만들고 SSH로 접속할 수 있다.
- 보안 그룹으로 필요한 포트만 공개할 수 있다.
- EC2(Ubuntu)에 Docker와 Docker Compose를 설치할 수 있다.
- 09장의 구성을 EC2에서 Compose로 실행하고 인터넷에서 접속할 수 있다.
- 운영 환경에 필요한 Compose 설정(재시작 정책, 로그 크기 제한)을 이해한다.
- (선택) 도메인을 연결하고 Let's Encrypt로 HTTPS를 적용할 수 있다.

---

## 2. 전체 흐름

09장까지는 모든 컨테이너를 **내 PC**에서 실행했다. 이번에는 같은 구성을 **AWS의 Linux 서버(EC2)** 에서 실행하여 인터넷에 공개한다.

```text
 [내 PC]                       [Docker Hub]                 [AWS EC2]
 docker compose build    →     이미지 저장소           →     docker compose pull
 docker push                   docker-lab-app               docker compose up -d
                               docker-lab-web
                                                                  ↑
 [GitHub]                                                         |
 compose.yaml, nginx 설정  ─────────────── git clone ─────────────+

                                                        사용자 → http://[EC2 공인 IP]
```

| 구분 | 무엇을 | 어떻게 옮기나 |
|---|---|---|
| 애플리케이션 이미지 | Spring Boot, Next.js | PC에서 빌드 → **Docker Hub** → EC2에서 pull |
| 설정 파일 | `compose.yaml`, Nginx 설정 | **GitHub** → EC2에서 `git clone` |
| 비밀 정보 | DB 비밀번호 등 `.env` | EC2에서 **직접 작성** (Git에 올리지 않음) |

### 왜 EC2에서 빌드하지 않고 Docker Hub를 거치나

이번 실습에서 사용하는 작은 인스턴스(메모리 1GB)에서 Gradle과 Next.js를 빌드하면 **메모리가 부족해서 실패하거나 매우 느려진다.**

실제 서비스에서도 빌드는 PC나 CI 서버(GitHub Actions 등)에서 하고, 운영 서버는 **완성된 이미지를 내려받아 실행만** 하는 방식이 일반적이다.

```text
빌드 서버 (PC, CI)  : 소스 코드 → 이미지 빌드 → 레지스트리에 push
운영 서버 (EC2)     : 레지스트리에서 pull → 실행
```

---

## 3. 시작하기 전에: 비용 주의

AWS는 **사용한 만큼 요금이 청구**된다. 실습 전에 반드시 확인한다.

- 프리 티어(무료 사용량) 조건은 **AWS 계정을 만든 시기에 따라 다르다.** [AWS 프리 티어 페이지](https://aws.amazon.com/free/)와 결제 콘솔에서 내 계정의 조건을 확인한다.
- EC2 인스턴스뿐 아니라 **공인 IPv4 주소, EBS 디스크(스토리지)** 도 요금이 발생할 수 있다.
- 인스턴스를 **중지(Stop)** 해도 디스크(EBS) 요금은 계속 발생한다. 실습이 끝나면 **종료(Terminate)** 해야 한다. (14장)
- **결제 알림(Budget)** 을 설정해 두면 예상보다 요금이 많이 나올 때 이메일로 알려 준다.
  - AWS 콘솔 → Billing and Cost Management → Budgets → 예산 생성 (예: 월 $5)

**주의:** AWS 액세스 키, `.pem` 키 파일, `.env` 파일은 **절대 GitHub에 올리지 않는다.** 공개 저장소에 올라간 키는 몇 분 안에 자동 수집되어 악용될 수 있다. 저장소 루트의 `.gitignore`에 `*.pem`, `.env`를 추가해 두었다.

---

## 4. 디렉터리 구조

```text
10-aws-ec2
├── README.md
├── compose.yaml            # EC2에서 실행할 Compose 파일 (build 대신 image 사용)
├── .env.example            # EC2에서 .env로 복사하여 사용
├── .gitignore
├── nginx
│   ├── conf.d
│   │   └── default.conf    # HTTP 설정
│   └── https.conf.example  # HTTPS 설정 예시 (12장)
└── scripts
    ├── install-docker.sh   # Ubuntu에 Docker 설치
    └── setup-swap.sh       # Swap 메모리 2GB 설정
```

### 09장 compose.yaml과 달라진 점

| 항목 | 09장 (PC) | 10장 (EC2) | 이유 |
|---|---|---|---|
| 애플리케이션 이미지 | `build: ./web` | `image: [Docker Hub ID]/docker-lab-web:0.0.1` | EC2에서는 빌드하지 않고 내려받기만 함 |
| Nginx 포트 | `8092:80` | `80:80`, `443:443` | 웹 브라우저 기본 포트 사용 |
| 재시작 정책 | 없음 | `restart: unless-stopped` | 서버 재부팅, 오류 시 자동 재시작 |
| 로그 | 기본값 (크기 제한 없음) | 최대 10MB × 3개 | 디스크가 로그로 가득 차는 것을 방지 |
| HTTPS | 없음 | certbot 서비스 추가 | 인증서 발급·갱신 (12장) |

---

## 5. 이미지를 Docker Hub에 올리기 (내 PC)

### Docker Hub 계정과 저장소

1. [Docker Hub](https://hub.docker.com/)에 가입한다.
2. 이번 실습에서는 저장소를 따로 만들지 않아도 된다. 처음 push할 때 **공개(Public) 저장소**가 자동으로 만들어진다.

**참고:** 이미지에는 비밀번호가 들어 있지 않다. DB 접속 정보는 08장에서 만든 것처럼 **실행할 때 환경 변수로** 넣기 때문이다. 그래서 공개 저장소에 올려도 된다. 이미지에 비밀번호나 키를 넣으면 안 되는 이유이기도 하다.

### 로그인

```powershell
docker login
```

브라우저 인증 또는 Docker Hub ID와 비밀번호(또는 Access Token)를 입력한다. Docker Desktop에 이미 로그인되어 있다면 생략해도 된다.

### 이미지 빌드

09장 디렉터리에서 이미지를 빌드한다. (이미 빌드했다면 생략)

```powershell
cd C:\projects\docker-lab\09-nextjs
docker compose build
```

### 태그 붙이기

Docker Hub에 올리려면 이미지 이름이 **`[Docker Hub ID]/[이미지 이름]:[태그]`** 형식이어야 한다. 03장에서 배운 `docker tag`로 이름을 하나 더 붙인다.

`your-dockerhub-id`를 자신의 Docker Hub ID로 바꿔서 실행한다.

```powershell
$DOCKERHUB_ID = "your-dockerhub-id"

docker tag docker-lab-app:0.0.1 "$DOCKERHUB_ID/docker-lab-app:0.0.1"
docker tag docker-lab-web:0.0.1 "$DOCKERHUB_ID/docker-lab-web:0.0.1"
```

### push

```powershell
docker push "$DOCKERHUB_ID/docker-lab-app:0.0.1"
docker push "$DOCKERHUB_ID/docker-lab-web:0.0.1"
```

Docker Hub 웹 사이트의 **Repositories**에서 두 이미지가 올라간 것을 확인한다.

### CPU 아키텍처 주의

이미지는 빌드한 PC의 **CPU 종류(아키텍처)** 에 맞게 만들어진다.

| 빌드한 PC | 이미지 아키텍처 | 실행 가능한 EC2 |
|---|---|---|
| 일반 Windows PC (Intel, AMD) | `linux/amd64` | `t2`, `t3` 등 (x86) |
| Mac (M1~M4), ARM Windows | `linux/arm64` | `t4g` 등 (Graviton) |

이번 실습은 **일반 Windows PC + `t3.micro`(x86)** 조합을 기준으로 한다. 아키텍처가 맞지 않으면 EC2에서 컨테이너가 `exec format error`로 실행되지 않는다. 다른 조합이라면 빌드할 때 플랫폼을 지정한다.

```bash
docker buildx build --platform linux/amd64 -t your-dockerhub-id/docker-lab-app:0.0.1 --push ../08-spring-boot/app
```

---

## 6. EC2 인스턴스 만들기

[AWS 콘솔](https://console.aws.amazon.com/)에 로그인한 뒤 진행한다.

### 리전 선택

콘솔 오른쪽 위에서 리전을 **아시아 태평양(서울) `ap-northeast-2`** 로 선택한다. 사용자와 가까운 리전일수록 응답이 빠르다.

### 인스턴스 시작

EC2 → **인스턴스 시작(Launch instances)** 을 누르고 다음과 같이 설정한다.

| 항목 | 설정 값 | 설명 |
|---|---|---|
| 이름 | `docker-lab` | 구분하기 위한 이름 |
| AMI (OS) | **Ubuntu Server 24.04 LTS** (64비트 x86) | 서버 운영체제 |
| 인스턴스 유형 | **t3.micro** (또는 프리 티어 표시가 있는 유형) | vCPU 2개, 메모리 1GB |
| 키 페어 | 새 키 페어 생성 → 이름 `docker-lab-key`, 유형 RSA, 형식 **.pem** | SSH 접속용 키 |
| 네트워크 설정 | 아래 보안 그룹 참고 | 방화벽 |
| 스토리지 | **20GiB**, gp3 | 이미지와 DB 데이터 저장 공간 |

**키 페어 파일(`docker-lab-key.pem`)은 생성할 때 한 번만 다운로드된다.** 잃어버리면 다시 받을 수 없으므로 안전한 곳에 보관한다. 이 저장소 디렉터리 안이 아니라 `C:\Users\[사용자]\.ssh\` 같은 별도 위치에 두는 것을 권장한다.

### 보안 그룹 (방화벽)

보안 그룹은 EC2로 들어오는 요청 중 **어떤 포트를 누구에게 허용할지** 정하는 방화벽이다.

**보안 그룹 생성**을 선택하고 다음 규칙만 추가한다.

| 유형 | 포트 | 소스 | 용도 |
|---|---|---|---|
| SSH | 22 | **내 IP** | 서버 접속 (내 PC에서만 허용) |
| HTTP | 80 | 0.0.0.0/0 (모든 곳) | 웹 접속 |
| HTTPS | 443 | 0.0.0.0/0 (모든 곳) | HTTPS 웹 접속 (12장) |

```text
                 인터넷
                    |
     +--------------|------------------------------+
     |  보안 그룹     v                             |
     |   22  ← 내 IP만 허용                         |
     |   80  ← 모두 허용                            |
     |   443 ← 모두 허용                            |
     |   3000, 8080, 3306 → 규칙 없음 (차단)         |
     |                                             |
     |   EC2 ──→ Nginx(80/443) ──→ web, app, db     |
     +---------------------------------------------+
```

- **SSH(22)를 0.0.0.0/0으로 열지 않는다.** 전 세계에서 자동화된 접속 시도가 계속 들어온다.
- `3000`(Next.js), `8080`(Spring Boot), `3306`(MariaDB)은 **열지 않는다.** 07~09장에서 이 서비스들의 포트를 외부에 공개하지 않고 Nginx만 공개한 것과 같은 원리이다. Compose Network 안에서는 보안 그룹과 관계없이 서로 통신할 수 있다.

**참고:** 집이나 카페 등 접속 장소가 바뀌면 내 공인 IP가 바뀐다. 이때는 SSH 접속이 안 되므로 보안 그룹의 SSH 규칙을 다시 **내 IP**로 수정한다.

### 공인 IP 확인

인스턴스 상태가 **실행 중(Running)** 이 되면 인스턴스를 선택하고 **퍼블릭 IPv4 주소**를 확인한다. 이후 `[EC2 공인 IP]`로 표시한 부분에 이 주소를 사용한다.

**참고:** 인스턴스를 중지했다가 다시 시작하면 공인 IP가 바뀐다. 고정 IP가 필요하면 **탄력적 IP(Elastic IP)** 를 할당한다. 탄력적 IP도 요금이 발생할 수 있으므로 실습이 끝나면 반드시 해제한다.

---

## 7. SSH로 접속하기 (내 PC → EC2)

Windows 10 이상에는 SSH 클라이언트가 기본으로 설치되어 있다.

### 키 파일 권한 설정 (Windows)

SSH는 키 파일을 다른 사용자도 읽을 수 있으면 보안상 접속을 거부한다. PowerShell에서 키 파일 권한을 **현재 사용자만 읽기 가능**하도록 바꾼다.

```powershell
cd C:\Users\$env:USERNAME\.ssh
icacls .\docker-lab-key.pem /inheritance:r
icacls .\docker-lab-key.pem /grant:r "$($env:USERNAME):(R)"
```

### 접속

```powershell
ssh -i C:\Users\$env:USERNAME\.ssh\docker-lab-key.pem ubuntu@[EC2 공인 IP]
```

| 항목 | 설명 |
|---|---|
| `-i` | 사용할 키 파일 |
| `ubuntu` | Ubuntu AMI의 기본 사용자 이름 |

처음 접속하면 서버를 신뢰할지 묻는다. `yes`를 입력한다.

```text
Are you sure you want to continue connecting (yes/no/[fingerprint])? yes
```

다음과 같은 프롬프트가 나오면 접속에 성공한 것이다.

```text
ubuntu@ip-172-31-xx-xx:~$
```

**이제부터 나오는 명령어는 EC2(Linux)에서 실행한다.** PowerShell이 아니라 bash이므로 줄 바꿈은 `\`를 사용한다.

---

## 8. 서버 초기 설정 (EC2)

### 패키지 업데이트

```bash
sudo apt-get update
sudo apt-get upgrade -y
```

### 저장소 받기

GitHub의 실습 저장소를 받는다. 저장소가 공개되어 있으므로 로그인 없이 받을 수 있다.

```bash
cd ~
git clone https://github.com/jeseong0127/docker-lab.git
cd docker-lab/10-aws-ec2
```

### Swap 메모리 설정

`t3.micro`의 메모리는 1GB이다. MariaDB, Spring Boot, Next.js, Nginx를 함께 실행하면 메모리가 부족할 수 있다.

**Swap**은 디스크 일부를 메모리처럼 사용하는 기능이다. 실제 메모리보다 느리지만, 메모리가 부족할 때 프로그램이 강제 종료되는 것을 막아 준다.

```bash
bash scripts/setup-swap.sh
```

출력 예시:

```text
Swap 설정 완료
               total        used        free      shared  buff/cache   available
Mem:           911Mi       220Mi       350Mi       1.0Mi       340Mi       560Mi
Swap:          2.0Gi          0B       2.0Gi
```

`Swap: 2.0Gi`가 표시되면 성공이다. `/etc/fstab`에 등록했으므로 재부팅해도 유지된다.

### Docker 설치

Docker 공식 문서의 Ubuntu 설치 방법을 스크립트로 정리해 두었다.

```bash
bash scripts/install-docker.sh
```

스크립트는 다음 작업을 순서대로 실행한다.

| 순서 | 작업 |
|---|---|
| 1~3 | Docker 공식 저장소(apt) 등록 |
| 4 | Docker Engine, CLI, **Compose 플러그인** 설치 |
| 5 | 현재 사용자(`ubuntu`)를 `docker` 그룹에 추가 |

**그룹 설정은 다시 로그인해야 적용된다.** SSH 접속을 끊고 다시 접속한다.

```bash
exit
```

```powershell
ssh -i C:\Users\$env:USERNAME\.ssh\docker-lab-key.pem ubuntu@[EC2 공인 IP]
```

설치를 확인한다.

```bash
docker version
docker compose version
docker run --rm hello-world
```

`sudo` 없이 `Hello from Docker!`가 출력되면 성공이다.

**참고:** 스크립트 파일을 Windows에서 편집하면 줄바꿈이 CRLF로 바뀌어 Linux에서 `$'\r': command not found` 오류가 날 수 있다. 저장소 루트의 `.gitattributes`에 `*.sh text eol=lf`를 설정해 두어 Git으로 받으면 항상 LF로 저장된다.

---

## 9. 배포하기 (EC2)

```bash
cd ~/docker-lab/10-aws-ec2
```

### .env 작성

```bash
cp .env.example .env
nano .env
```

```text
DOCKERHUB_USERNAME=your-dockerhub-id
IMAGE_TAG=0.0.1

MARIADB_ROOT_PASSWORD=change-me
MARIADB_DATABASE=testdb
MARIADB_USER=app
MARIADB_PASSWORD=change-me
```

- `DOCKERHUB_USERNAME`: 5장에서 이미지를 올린 Docker Hub ID
- 비밀번호는 **실습 때 쓰던 `root1234` 같은 값을 쓰지 않는다.** 인터넷에 공개되는 서버이다.

임의의 강력한 비밀번호는 다음 명령어로 만들 수 있다.

```bash
openssl rand -base64 24
```

`nano` 편집기에서 `Ctrl + O` → `Enter`로 저장하고 `Ctrl + X`로 종료한다.

`.env` 파일은 다른 사용자가 읽지 못하도록 권한을 제한한다.

```bash
chmod 600 .env
```

### 설정 확인

```bash
docker compose config
```

`image:` 항목에 Docker Hub ID와 태그가 올바르게 들어갔는지 확인한다.

### 이미지 내려받기

```bash
docker compose pull
```

`nginx`, `mariadb`, `docker-lab-app`, `docker-lab-web` 이미지를 내려받는다. `certbot`은 `profiles`로 분리되어 있어서 이때는 받지 않는다. (12장)

### 실행

```bash
docker compose up -d
docker compose ps
```

출력 예시:

```text
NAME                 IMAGE                                   SERVICE   STATUS                    PORTS
10-aws-ec2-app-1     your-dockerhub-id/docker-lab-app:0.0.1  app       Up 30 seconds             8080/tcp
10-aws-ec2-db-1      mariadb:11                              db        Up 45 seconds (healthy)   3306/tcp
10-aws-ec2-proxy-1   nginx:1.27                              proxy     Up 29 seconds             0.0.0.0:80->80/tcp, 0.0.0.0:443->443/tcp
10-aws-ec2-web-1     your-dockerhub-id/docker-lab-web:0.0.1  web       Up 29 seconds             3000/tcp
```

Spring Boot는 작은 인스턴스에서 시작하는 데 시간이 더 걸린다. 로그로 확인한다.

```bash
docker compose logs -f app
```

`Started DockerLabApplication`이 나오면 `Ctrl + C`로 로그 보기를 종료한다.

### 접속 확인

**EC2 안에서 확인**

```bash
curl -s http://localhost/api/members
```

**내 PC 브라우저에서 확인**

```text
http://[EC2 공인 IP]
```

09장과 같은 화면이 보이고 회원을 추가할 수 있으면 **배포 성공**이다. 이제 인터넷이 연결된 어디에서나 이 주소로 접속할 수 있다.

---

## 10. 운영 환경 Compose 설정

### restart: unless-stopped

```yaml
    restart: unless-stopped
```

| 값 | 동작 |
|---|---|
| `no` | 자동으로 재시작하지 않음 (기본값) |
| `always` | 항상 재시작 (직접 stop해도 Docker 재시작 시 다시 실행) |
| `unless-stopped` | 직접 `stop`한 경우를 제외하고 항상 재시작 |
| `on-failure` | 오류로 종료되었을 때만 재시작 |

서버가 재부팅되거나 애플리케이션이 오류로 종료되어도 **자동으로 다시 실행**된다. Ubuntu에 설치한 Docker는 부팅할 때 자동으로 시작되므로 컨테이너도 함께 실행된다.

재부팅해서 확인해 볼 수 있다.

```bash
sudo reboot
```

1~2분 후 다시 SSH로 접속해서 확인한다.

```bash
cd ~/docker-lab/10-aws-ec2
docker compose ps
```

### 로그 크기 제한

```yaml
x-logging: &default-logging
  driver: json-file
  options:
    max-size: "10m"
    max-file: "3"

services:
  proxy:
    logging: *default-logging
```

Docker는 컨테이너 로그를 파일로 저장하는데, **기본 설정은 크기 제한이 없다.** 서버를 오래 운영하면 로그가 디스크를 가득 채워 서비스가 멈출 수 있다.

`max-size: "10m"`, `max-file: "3"`은 로그 파일 하나를 최대 10MB로 하고, 최대 3개까지만 유지한다는 뜻이다. (컨테이너당 최대 약 30MB)

### YAML Anchor와 확장 필드

같은 `logging` 설정을 서비스마다 반복하지 않기 위해 YAML 문법을 사용했다.

| 문법 | 의미 |
|---|---|
| `x-logging:` | `x-`로 시작하는 최상위 항목은 Compose가 무시함 (재사용할 설정 보관용) |
| `&default-logging` | 이 값에 `default-logging`이라는 이름(Anchor)을 붙임 |
| `*default-logging` | 이름 붙인 값을 그대로 가져와 사용 |

`docker compose config`를 실행하면 모든 서비스에 같은 `logging` 설정이 들어간 것을 확인할 수 있다.

---

## 11. 업데이트 배포하기

코드를 수정해서 새 버전을 배포하는 순서이다.

### 1. 내 PC: 새 버전 빌드 및 push

예를 들어 버전을 `0.0.2`로 올린다.

```powershell
cd C:\projects\docker-lab\09-nextjs
docker compose build

$DOCKERHUB_ID = "your-dockerhub-id"
docker tag docker-lab-app:0.0.1 "$DOCKERHUB_ID/docker-lab-app:0.0.2"
docker tag docker-lab-web:0.0.1 "$DOCKERHUB_ID/docker-lab-web:0.0.2"
docker push "$DOCKERHUB_ID/docker-lab-app:0.0.2"
docker push "$DOCKERHUB_ID/docker-lab-web:0.0.2"
```

### 2. EC2: 태그 변경 후 다시 실행

```bash
cd ~/docker-lab/10-aws-ec2
nano .env              # IMAGE_TAG=0.0.2 로 변경
docker compose pull
docker compose up -d
```

이미지가 바뀐 `app`, `web` 컨테이너만 새로 만들어진다. DB 데이터는 Volume에 있으므로 유지된다.

### 왜 latest 대신 버전 태그를 쓰나

| 태그 방식 | 장점 | 단점 |
|---|---|---|
| `latest` | 태그를 바꿀 필요 없음 | 지금 실행 중인 버전을 알기 어려움, 이전 버전으로 되돌리기 어려움 |
| `0.0.1`, `0.0.2` | 실행 중인 버전이 명확함 | 배포할 때마다 태그 변경 필요 |

새 버전에 문제가 생기면 `.env`의 `IMAGE_TAG`를 이전 버전으로 바꾸고 `docker compose up -d`를 실행하면 **바로 되돌릴(롤백) 수 있다.**

### 설정 파일이 바뀌었을 때

`compose.yaml`이나 Nginx 설정을 수정해서 GitHub에 올렸다면 EC2에서 내려받는다.

```bash
cd ~/docker-lab
git pull
cd 10-aws-ec2
docker compose up -d
docker compose exec proxy nginx -s reload
```

---

## 12. 도메인 연결과 HTTPS 적용 (선택)

HTTPS를 적용하려면 **도메인**이 필요하다. 인증서는 IP 주소가 아니라 도메인 이름에 대해 발급되기 때문이다. 도메인은 가비아, Cloudflare, AWS Route 53 등에서 구매할 수 있다. (유료)

여기서는 `example.com`을 예시로 설명한다. 실제 도메인으로 바꿔서 진행한다.

### 1. 도메인 연결 (DNS)

도메인을 구매한 곳의 DNS 관리 화면에서 **A 레코드**를 추가한다.

| 유형 | 이름 | 값 |
|---|---|---|
| A | `@` (또는 비워 둠) | `[EC2 공인 IP]` |

DNS가 반영되기까지 몇 분 정도 걸릴 수 있다. 내 PC에서 확인한다.

```powershell
nslookup example.com
```

EC2 공인 IP가 나오면 브라우저에서 `http://example.com`으로 접속해 본다.

**참고:** 인스턴스를 중지했다가 시작하면 공인 IP가 바뀌어 도메인 연결이 끊어진다. 도메인을 연결한다면 **탄력적 IP**를 사용하는 것이 좋다. (6장 참고)

### 2. Let's Encrypt와 certbot

**Let's Encrypt**는 무료로 HTTPS 인증서를 발급해 주는 기관이다. **certbot**은 인증서 발급·갱신을 자동으로 처리하는 프로그램이다.

인증서를 발급하기 전에 Let's Encrypt는 **이 도메인이 정말 내 서버인지** 확인한다.

```text
1. certbot이 /var/www/certbot/.well-known/acme-challenge/ 에 확인용 파일 생성
2. Let's Encrypt가 http://example.com/.well-known/acme-challenge/[파일] 요청
3. Nginx가 해당 파일을 응답 → 확인 완료 → 인증서 발급
```

이를 위해 `compose.yaml`과 Nginx 설정에 다음 내용을 미리 넣어 두었다.

```yaml
  proxy:
    volumes:
      - ./certbot/www:/var/www/certbot:ro       # 확인용 파일 (Nginx가 제공)
      - ./certbot/conf:/etc/letsencrypt:ro      # 발급된 인증서 (Nginx가 사용)

  certbot:
    image: certbot/certbot:v3.0.1
    profiles: ["certbot"]
    volumes:
      - ./certbot/www:/var/www/certbot          # 확인용 파일 (certbot이 생성)
      - ./certbot/conf:/etc/letsencrypt         # 발급된 인증서 (certbot이 저장)
```

```nginx
    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }
```

같은 호스트 디렉터리를 Nginx와 certbot 컨테이너가 함께 사용하는 구조이다.

`profiles: ["certbot"]`을 설정한 서비스는 `docker compose up`으로 **실행되지 않는다.** 인증서를 발급·갱신할 때만 `docker compose run`으로 한 번 실행하고 종료된다.

### 3. 인증서 발급

`example.com`과 이메일 주소를 실제 값으로 바꿔서 실행한다. 이메일은 인증서 만료 안내를 받는 데 사용된다.

```bash
cd ~/docker-lab/10-aws-ec2

docker compose run --rm certbot certonly \
  --webroot -w /var/www/certbot \
  -d example.com \
  -m your-email@example.com \
  --agree-tos --no-eff-email
```

출력 예시:

```text
Successfully received certificate.
Certificate is saved at: /etc/letsencrypt/live/example.com/fullchain.pem
Key is saved at:         /etc/letsencrypt/live/example.com/privkey.pem
This certificate expires on 2027-02-11.
```

### 4. Nginx를 HTTPS 설정으로 변경

준비해 둔 HTTPS 설정 예시를 복사하고 도메인을 바꾼다.

```bash
cp nginx/https.conf.example nginx/conf.d/default.conf
sed -i 's/example.com/[실제 도메인]/g' nginx/conf.d/default.conf

docker compose exec proxy nginx -t
docker compose exec proxy nginx -s reload
```

`https.conf.example`의 주요 내용:

```nginx
# HTTP(80) → HTTPS(443)로 이동
server {
    listen 80;
    server_name example.com;

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    location / {
        return 301 https://$host$request_uri;
    }
}

server {
    listen 443 ssl;
    http2 on;
    server_name example.com;

    ssl_certificate     /etc/letsencrypt/live/example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/example.com/privkey.pem;
    ssl_protocols       TLSv1.2 TLSv1.3;
    ...
}
```

| 설정 | 설명 |
|---|---|
| `return 301 https://...` | HTTP로 접속하면 HTTPS 주소로 이동 |
| `listen 443 ssl` | 443 포트에서 HTTPS로 요청 받기 |
| `ssl_certificate` | 인증서 파일 |
| `ssl_certificate_key` | 개인 키 파일 |
| `ssl_protocols` | 안전한 TLS 버전만 허용 |

브라우저에서 `https://example.com`으로 접속해서 주소창에 자물쇠 표시가 나오는지 확인한다.

### Spring Boot와 HTTPS

HTTPS 처리는 Nginx가 하고, Nginx → Spring Boot 구간은 Docker Network 안의 HTTP이다.

```text
사용자 ──HTTPS──→ Nginx ──HTTP──→ Spring Boot
                   X-Forwarded-Proto: https
```

08장에서 `server.forward-headers-strategy: framework`를 설정해 두었기 때문에 Spring Boot는 `X-Forwarded-Proto: https` 헤더를 보고 **HTTPS 요청으로 인식**한다. `/api/info`의 `scheme` 값이 `https`로 나오는지 확인해 본다.

```bash
curl -s https://example.com/api/info
```

### 5. 인증서 자동 갱신

Let's Encrypt 인증서는 **90일** 동안 유효하다. 만료 전에 갱신해야 한다.

먼저 갱신 테스트를 한다. (`--dry-run`은 실제로 갱신하지 않는다.)

```bash
docker compose run --rm certbot renew --dry-run
```

`crontab`으로 매일 갱신을 시도하도록 등록한다. certbot은 만료가 30일 이내로 남았을 때만 실제로 갱신한다.

```bash
crontab -e
```

다음 한 줄을 추가한다.

```text
0 3 * * * cd /home/ubuntu/docker-lab/10-aws-ec2 && docker compose run --rm certbot renew --quiet && docker compose exec -T proxy nginx -s reload
```

| 부분 | 의미 |
|---|---|
| `0 3 * * *` | 매일 03:00 (서버 시간, 기본 UTC) |
| `certbot renew --quiet` | 갱신이 필요한 인증서만 갱신 |
| `nginx -s reload` | 갱신된 인증서를 Nginx에 적용 |
| `exec -T` | 터미널 없이 실행 (cron에서 실행하기 위해 필요) |

---

## 13. 운영 확인 명령어 (EC2)

| 명령어 | 설명 |
|---|---|
| `docker compose ps` | 서비스 상태 확인 |
| `docker compose logs -f --tail 100 [서비스]` | 최근 로그 100줄부터 실시간 확인 |
| `docker stats` | 컨테이너별 CPU, 메모리 사용량 실시간 확인 |
| `free -h` | 서버 메모리, Swap 사용량 |
| `df -h` | 디스크 사용량 |
| `docker system df` | Docker가 사용하는 디스크 용량 |
| `docker image prune` | 사용하지 않는 이미지 삭제 (업데이트 후 이전 버전 정리) |

### DB 백업 (참고)

서버의 데이터는 EC2 디스크의 Volume에만 있다. 인스턴스를 종료하면 데이터도 함께 사라진다. 중요한 데이터는 백업한다.

```bash
docker compose exec -T db sh -c 'mariadb-dump -uroot -p"$MARIADB_ROOT_PASSWORD" --all-databases' > backup.sql
```

`backup.sql` 파일을 내 PC로 내려받으려면 내 PC의 PowerShell에서 `scp`를 사용한다.

```powershell
scp -i C:\Users\$env:USERNAME\.ssh\docker-lab-key.pem ubuntu@[EC2 공인 IP]:~/docker-lab/10-aws-ec2/backup.sql .
```

**주의:** 백업 파일에는 DB의 모든 데이터가 들어 있다. Git 저장소에 올리지 않는다.

---

## 14. 실습 정리 (비용 발생 방지)

실습이 끝나면 **반드시** 리소스를 정리한다. 남겨 두면 요금이 계속 청구된다.

### 1. 컨테이너 정리 (EC2)

```bash
cd ~/docker-lab/10-aws-ec2
docker compose down -v
exit
```

### 2. AWS 리소스 삭제 (콘솔)

| 순서 | 리소스 | 위치 | 작업 |
|---|---|---|---|
| 1 | EC2 인스턴스 | EC2 → 인스턴스 | 인스턴스 상태 → **종료(Terminate)** |
| 2 | 탄력적 IP (할당한 경우) | EC2 → 탄력적 IP | **연결 해제 후 릴리스** |
| 3 | 보안 그룹 | EC2 → 보안 그룹 | `docker-lab`용 보안 그룹 삭제 |
| 4 | 키 페어 | EC2 → 키 페어 | `docker-lab-key` 삭제 |

- **중지(Stop)와 종료(Terminate)는 다르다.** 중지는 디스크(EBS)가 남아 요금이 계속 발생한다. 종료해야 디스크까지 삭제된다.
- 인스턴스를 종료한 뒤 **EC2 → 볼륨** 메뉴에 남은 볼륨이 없는지 확인한다.
- 며칠 뒤 **Billing → Bills**에서 예상하지 못한 요금이 없는지 확인한다.

### 3. Docker Hub 이미지 (선택)

Docker Hub의 공개 이미지는 요금이 발생하지 않는다. 필요 없다면 Docker Hub → Repositories → Settings에서 삭제한다.

---

## 15. 자주 발생하는 문제

### SSH 접속이 안 될 때

| 오류 | 원인 | 해결 |
|---|---|---|
| `Connection timed out` | 보안 그룹 SSH 규칙의 IP가 현재 내 IP와 다름 | 보안 그룹 SSH 소스를 **내 IP**로 다시 설정 |
| `Permission denied (publickey)` | 사용자 이름이나 키 파일이 틀림 | 사용자 `ubuntu`, 인스턴스 생성 시 선택한 키 파일 확인 |
| `UNPROTECTED PRIVATE KEY FILE!` | 키 파일 권한이 너무 넓음 | 7장의 `icacls` 명령어 실행 |

### docker 명령어에서 permission denied

```text
permission denied while trying to connect to the Docker daemon socket
```

`docker` 그룹에 추가한 뒤 다시 로그인하지 않은 경우이다. SSH 접속을 끊고 다시 접속한다.

### 이미지를 내려받지 못할 때

```text
pull access denied for your-dockerhub-id/docker-lab-app
```

- `.env`의 `DOCKERHUB_USERNAME`이 실제 ID인지 확인한다.
- Docker Hub에 이미지와 태그(`IMAGE_TAG`)가 올라가 있는지 확인한다.
- 저장소를 비공개(Private)로 만들었다면 EC2에서도 `docker login`이 필요하다.

### exec format error

```text
exec /opt/java/openjdk/bin/java: exec format error
```

이미지의 CPU 아키텍처와 EC2의 아키텍처가 다른 경우이다. 5장의 `--platform linux/amd64`로 다시 빌드하여 push한다.

### 브라우저에서 접속이 안 될 때

- 보안 그룹에 HTTP(80) 규칙이 `0.0.0.0/0`으로 있는지 확인한다.
- 주소를 `https://`가 아니라 `http://`로 입력했는지 확인한다. (HTTPS 적용 전)
- EC2 안에서 `curl -s http://localhost`가 되는지 확인한다. EC2 안에서는 되는데 밖에서 안 된다면 보안 그룹 문제이다.

### 컨테이너가 갑자기 종료될 때 (메모리 부족)

```bash
docker compose ps -a
free -h
```

`STATUS`에 `Exited (137)`이 보이면 메모리 부족으로 강제 종료된 경우가 많다. 8장의 Swap 설정을 확인하거나, 메모리가 더 큰 인스턴스 유형을 사용한다.

### 인증서 발급이 실패할 때

- 도메인의 A 레코드가 EC2 공인 IP를 가리키는지 확인한다. (`nslookup`)
- 보안 그룹에 HTTP(80)가 열려 있는지 확인한다. Let's Encrypt는 80 포트로 도메인을 확인한다.
- `http://[도메인]/.well-known/acme-challenge/test`로 접속했을 때 Next.js 화면이 아니라 Nginx의 404가 나와야 정상이다.

---

## 16. 학습 정리 및 체크리스트

- 이미지에 Docker Hub 형식의 태그를 붙이고 push할 수 있다.
- 빌드 서버와 운영 서버를 분리하는 이유를 설명할 수 있다.
- CPU 아키텍처(amd64, arm64)가 맞아야 하는 이유를 이해했다.
- EC2 인스턴스를 만들고 키 페어로 SSH 접속할 수 있다.
- 보안 그룹에서 22, 80, 443 포트만 필요한 대상에게 공개할 수 있다.
- Ubuntu에 Docker와 Compose 플러그인을 설치할 수 있다.
- `restart`, `logging` 같은 운영 환경 Compose 설정을 이해했다.
- 버전 태그로 업데이트하고 롤백할 수 있다.
- (선택) Let's Encrypt로 HTTPS를 적용하고 자동 갱신을 설정할 수 있다.
- 실습 후 AWS 리소스를 정리하여 비용 발생을 막을 수 있다.

### 핵심 명령어 정리

| 위치 | 명령어 | 설명 |
|---|---|---|
| PC | `docker tag [이미지] [ID]/[이미지]:[태그]` | Docker Hub용 이름 붙이기 |
| PC | `docker push [ID]/[이미지]:[태그]` | Docker Hub에 올리기 |
| PC | `ssh -i [키 파일] ubuntu@[IP]` | EC2 접속 |
| EC2 | `docker compose pull` | 이미지 내려받기 |
| EC2 | `docker compose up -d` | 실행 (변경된 서비스만 다시 생성) |
| EC2 | `docker compose run --rm certbot ...` | 인증서 발급·갱신 |
| EC2 | `docker stats`, `free -h`, `df -h` | 자원 사용량 확인 |

---

## 17. 마무리

01장에서 Docker를 설치하는 것부터 시작해서, 이번 장에서 직접 만든 애플리케이션을 **인터넷에 배포**했다.

```text
01~03  Docker 설치, 기본 명령어, 이미지와 컨테이너
04~05  Network, Volume
06     Compose로 여러 컨테이너를 파일 하나로 관리
07     Nginx 리버스 프록시
08~09  Spring Boot, Next.js 이미지 만들기
10     AWS EC2에 배포
```

```text
                     인터넷
                        |
                  [보안 그룹: 22, 80, 443]
                        |
+-----------------------|-------------------------------+
| AWS EC2 (Ubuntu)      v                               |
|                  Nginx (HTTPS)                        |
|                  /           \                        |
|            Next.js        Spring Boot ── MariaDB     |
|                                            (Volume)  |
+-------------------------------------------------------+
```

### 더 학습해 볼 내용

- **GitHub Actions (CI/CD)**: GitHub에 push하면 자동으로 이미지를 빌드하고 Docker Hub에 올린 뒤 EC2에 배포
- **AWS ECR**: AWS의 이미지 저장소 (비공개 이미지를 EC2에서 IAM 권한으로 내려받기)
- **AWS RDS**: DB를 컨테이너 대신 AWS 관리형 데이터베이스로 분리하여 백업·복구 자동화
- **모니터링**: 서버와 컨테이너 상태를 그래프로 확인하고 문제가 생기면 알림 받기

# 03. Docker Image & Container

## 1. 학습 목표

- Docker Image와 Container의 차이를 이해한다.
- 하나의 이미지로 여러 컨테이너를 생성할 수 있다.
- 컨테이너 내부에서 파일을 생성하고 수정할 수 있다.
- Docker Image의 Layer 구조를 이해한다.
- Dockerfile을 작성하여 직접 이미지를 생성할 수 있다.
- 이미지 Tag를 이용하여 버전을 관리할 수 있다.

---

## 2. Docker Image란?

Docker Image는 컨테이너를 생성하기 위한 **읽기 전용 템플릿**이다.

애플리케이션 실행에 필요한 파일, 라이브러리, 실행 환경 등이 포함되어 있다.

### 주요 특징

- 읽기 전용으로 사용된다.
- 여러 컨테이너를 생성하는 데 재사용할 수 있다.
- 여러 개의 Layer로 구성된다.
- Docker Hub 등의 이미지 저장소에서 다운로드할 수 있다.

### 이미지 확인 및 다운로드

```bash
# 로컬 이미지 목록 확인
docker images

# Nginx 이미지 다운로드
docker pull nginx

# 이미지 상세 정보 확인
docker inspect nginx
```

### 이미지 목록 확인 결과

```text
REPOSITORY   TAG       IMAGE ID       CREATED       SIZE
nginx        latest    abc123456789   2 weeks ago   192MB
```

| 항목 | 설명 |
|---|---|
| REPOSITORY | 이미지 이름 |
| TAG | 이미지 버전 또는 태그 |
| IMAGE ID | 이미지 고유 식별자 |
| CREATED | 이미지 생성 시점 |
| SIZE | 이미지 크기 |

---

## 3. Docker Container란?

Docker Container는 Docker Image를 기반으로 생성되어 실제 실행되는 독립적인 실행 환경이다.

쉽게 비유하면 다음과 같다.

- Image: 프로그램을 실행하기 위한 설계도
- Container: 설계도를 기반으로 만들어진 실제 실행 환경

하나의 이미지로 여러 개의 컨테이너를 생성할 수 있다.

### 컨테이너 생성 및 실행

```bash
# Nginx 이미지로 첫 번째 컨테이너 실행
docker run -d --name nginx-1 -p 8081:80 nginx

# 동일한 이미지로 두 번째 컨테이너 실행
docker run -d --name nginx-2 -p 8082:80 nginx
```

### 브라우저 접속 확인

- http://localhost:8081
- http://localhost:8082

두 컨테이너는 동일한 Nginx 이미지를 사용하지만 서로 독립적으로 실행된다.

### 컨테이너 확인

```bash
# 실행 중인 컨테이너 확인
docker ps

# 전체 컨테이너 확인 (중지된 컨테이너 포함)
docker ps -a

# 컨테이너 상세 정보 확인
docker inspect nginx-1
```

---

## 4. Docker Image와 Container의 관계

컨테이너가 생성되면 이미지 위에 별도의 쓰기 가능 레이어(Writable Layer)가 추가된다.

| 구분 | Image | Container |
|---|---|---|
| 목적 | 실행 환경 제공 | 애플리케이션 실행 |
| 데이터 변경 | 읽기 전용 | 쓰기 가능 |
| 생성 방식 | Dockerfile 또는 이미지 빌드 | 이미지 기반 생성 |
| 개수 | 하나의 이미지로 여러 컨테이너 생성 가능 | 이미지로부터 생성 |
| 삭제 명령어 | `docker rmi` | `docker rm` |

**중요:** 컨테이너 내부에서 파일을 수정해도 원본 이미지는 변경되지 않는다.

### 실습: 컨테이너 내부 파일 변경하기

```bash
# nginx-1 컨테이너 내부 진입
docker exec -it nginx-1 /bin/sh

# 파일 생성
echo "Hello Docker" > /usr/share/nginx/html/test.txt

# 파일 확인
cat /usr/share/nginx/html/test.txt

# 컨테이너 내부에서 나오기
exit
```

### 변경 사항 확인

```bash
# nginx-1 컨테이너에서 확인
curl http://localhost:8081/test.txt
```

결과:

```text
Hello Docker
```

두 번째 컨테이너에서는 해당 파일이 존재하지 않는다.

```bash
docker exec nginx-2 ls /usr/share/nginx/html/
```

각 컨테이너는 독립적인 쓰기 가능 레이어를 가지고 있다는 사실을 확인할 수 있다.

---

## 5. Docker Image Layer

Docker 이미지는 하나의 파일로만 구성되는 것이 아니라 여러 개의 Layer가 쌓인 구조이다.

Dockerfile의 각 명령어는 이미지 빌드 과정에서 레이어를 생성하거나 기존 레이어를 활용한다.

### Dockerfile 예시

```dockerfile
FROM nginx:latest

RUN echo "Docker Image Test" > /usr/share/nginx/html/index.html

COPY ./default.conf /etc/nginx/conf.d/default.conf
```

| 명령어 | 설명 |
|---|---|
| FROM | 기반 이미지 지정 |
| RUN | 이미지 빌드 과정에서 명령어 실행 |
| COPY | 호스트 파일을 이미지 내부로 복사 |

### 이미지 레이어 확인

```bash
docker history nginx
```

각 레이어의 생성 명령어와 크기 등을 확인할 수 있다.

### Layer의 특징

- 이미지의 각 레이어는 읽기 전용이다.
- 변경되지 않은 레이어는 여러 이미지에서 재사용할 수 있다.
- Docker는 빌드 캐시를 활용하여 불필요한 재작업을 줄인다.
- 컨테이너 실행 시 이미지 위에 쓰기 가능 레이어가 추가된다.

---

## 6. Dockerfile로 직접 이미지 만들기

Dockerfile은 Docker 이미지를 생성하기 위한 명령어를 작성한 파일이다.

Docker Hub에서 이미지를 다운로드하는 것뿐만 아니라 직접 작성한 파일이나 애플리케이션을 포함한 이미지를 만들 수 있다.

### 디렉터리 구조

```text
03-docker-image-container/
├── README.md
└── nginx/
    ├── Dockerfile
    └── index.html
```

### Dockerfile 작성

`nginx/Dockerfile`

```dockerfile
FROM nginx:latest

COPY index.html /usr/share/nginx/html/index.html
```

### HTML 파일 작성

`nginx/index.html`

```html
<!DOCTYPE html>
<html>
<head>
    <title>My Docker Image</title>
</head>
<body>
    <h1>Hello Docker Image!</h1>
    <p>This is my first custom Docker image.</p>
</body>
</html>
```

### 이미지 빌드

PowerShell에서 `nginx` 디렉터리로 이동한 후 실행한다.

```powershell
docker build -t my-nginx:v1 .
```

| 옵션 | 설명 |
|---|---|
| `docker build` | Docker 이미지 빌드 |
| `-t` | 이미지 이름과 태그 지정 |
| `my-nginx` | 이미지 이름 |
| `v1` | 이미지 태그 |
| `.` | 현재 디렉터리를 빌드 컨텍스트로 지정 |

### 생성한 이미지 확인

```bash
docker images
```

### 생성한 이미지 실행

```bash
docker run -d --name my-custom-nginx -p 8083:80 my-nginx:v1
```

브라우저에서 다음 주소로 접속한다.

http://localhost:8083

직접 작성한 HTML 페이지가 출력되는지 확인한다.

---

## 7. Docker Image Tag

이미지 Tag는 이미지의 버전이나 구분을 위해 사용하는 이름이다.

예를 들어 다음 이미지는 같은 저장소의 서로 다른 태그를 가진 이미지이다.

```text
my-nginx:v1
my-nginx:v2
my-nginx:latest
```

### 이미지 버전 지정

```bash
docker build -t my-nginx:v2 .
```

### Tag의 특징

- 이미지의 버전을 구분할 수 있다.
- 하나의 이미지 저장소에 여러 버전을 관리할 수 있다.
- Tag를 지정하지 않으면 기본적으로 `latest`가 사용된다.
- `latest`는 항상 최신 버전을 의미하는 것이 아니라 단순히 `latest`라는 이름의 태그이다.

실제 배포 환경에서는 `v1`, `v2`처럼 명시적인 버전 태그를 사용하는 것이 좋다.

---

## 8. 실습 정리

이번 장에서 실행한 컨테이너와 이미지를 정리한다.

### 컨테이너 삭제

```bash
docker rm -f nginx-1 nginx-2 my-custom-nginx
```

### 이미지 확인

```bash
docker images
```

### 직접 생성한 이미지 삭제

```bash
docker rmi my-nginx:v1
```

`v2` 이미지도 생성했다면 필요에 따라 함께 삭제한다.

```bash
docker rmi my-nginx:v2
```

---

## 9. 학습 정리

- Docker Image와 Container의 차이를 설명할 수 있다.
- 하나의 이미지로 여러 컨테이너를 실행할 수 있다.
- 컨테이너 내부에서 파일을 생성하고 수정할 수 있다.
- 이미지 레이어와 컨테이너 쓰기 가능 레이어를 이해했다.
- `docker history` 명령어로 이미지 레이어를 확인했다.
- Dockerfile을 작성하고 직접 이미지를 빌드했다.
- 이미지 Tag를 지정하여 버전을 관리할 수 있다.

### 핵심 명령어 정리

| 명령어 | 설명 |
|---|---|
| `docker pull` | 이미지 다운로드 |
| `docker images` | 이미지 목록 확인 |
| `docker inspect` | 이미지 또는 컨테이너 상세 정보 확인 |
| `docker run` | 컨테이너 생성 및 실행 |
| `docker ps` | 실행 중인 컨테이너 확인 |
| `docker exec` | 실행 중인 컨테이너 내부 명령어 실행 |
| `docker history` | 이미지 레이어 이력 확인 |
| `docker build` | Dockerfile 기반 이미지 생성 |
| `docker rm` | 컨테이너 삭제 |
| `docker rmi` | 이미지 삭제 |

### 마무리

이번 장에서는 Docker Image와 Container의 차이를 이해하고, Dockerfile을 이용해 직접 이미지를 생성하는 방법을 학습했다.

기존에는 Docker Hub에서 이미지를 다운로드하여 사용했다면, 이제는 직접 작성한 파일과 애플리케이션을 포함한 이미지를 생성하고 실행할 수 있다.

이 개념을 바탕으로 다음 단계에서는 Docker Network를 학습하고 컨테이너 간 통신 방법을 알아본다.
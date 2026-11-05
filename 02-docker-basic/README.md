# 02. Docker Basic Commands

## 1. 학습 목표

- Docker 기본 명령어 이해
- Docker Image와 Container의 차이 이해
- 컨테이너 생성 및 실행
- 컨테이너 상태 확인 및 로그 조회
- 컨테이너 중지, 재시작 및 삭제 

## 2. Docker 기본 명령어

| 명령어 | 설명 |
|---|---|
| `docker --version` | Docker 버전 확인 |
| `docker version` | Docker Client 및 Server 정보 확인 |
| `docker images` | 로컬 이미지 목록 조회 |
| `docker pull` | Docker 이미지 다운로드 |
| `docker ps` | 실행 중인 컨테이너 조회 |
| `docker ps -a` | 전체 컨테이너 조회 |
| `docker run` | 컨테이너 생성 및 실행 |
| `docker start` | 중지된 컨테이너 시작 |
| `docker stop` | 컨테이너 중지 |
| `docker restart` | 컨테이너 재시작 |
| `docker logs` | 컨테이너 로그 조회 |
| `docker rm` | 컨테이너 삭제 |
| `docker rmi` | 이미지 삭제 |

## 3. Nginx 컨테이너 실행 실습

### 3-1. Nginx 이미지 다운로드

```powershell
docker pull nginx
```

Docker Hub에서 Nginx 이미지를 다운로드한다.

### 3-2. 이미지 목록 확인

```powershell
docker images
```

다운로드한 Nginx 이미지가 목록에 있는지 확인한다.

### 3-3. 컨테이너 생성 및 실행

```powershell
docker run -d --name my-nginx -p 8080:80 nginx
```

| 옵션 | 설명 |
|---|---|
| `-d` | 백그라운드 모드로 실행 |
| `--name` | 컨테이너 이름 지정 |
| `-p 8080:80` | 호스트 포트와 컨테이너 포트 연결 |
| `nginx` | 실행할 이미지 이름 |

호스트의 8080 포트로 접속하면 컨테이너의 80 포트로 요청이 전달된다.

### 3-4. 컨테이너 실행 상태 확인

```powershell
docker ps
```

실행 중인 컨테이너 목록에서 `my-nginx`를 확인한다.

전체 컨테이너 확인:

```powershell
docker ps -a
```

### 3-5. 웹 브라우저 접속

브라우저에서 다음 주소에 접속한다.

```text
http://localhost:8080
```

Nginx 기본 환영 페이지가 표시되는지 확인한다.

## 4. 컨테이너 관리 실습

### 4-1. 컨테이너 로그 확인

```powershell
docker logs my-nginx
```

실시간 로그 확인:

```powershell
docker logs -f my-nginx
```

### 4-2. 컨테이너 중지

```powershell
docker stop my-nginx
```

컨테이너 상태 확인:

```powershell
docker ps -a
```

상태가 `Exited`로 변경되었는지 확인한다.

### 4-3. 컨테이너 재시작

```powershell
docker start my-nginx
```

브라우저에서 다시 `http://localhost:8080`에 접속한다.

### 4-4. 컨테이너 삭제

```powershell
docker stop my-nginx
docker rm my-nginx
```

컨테이너가 삭제되었는지 확인한다.

```powershell
docker ps -a
```

### 4-5. 이미지 삭제

```powershell
docker rmi nginx
```

이미지를 사용하는 컨테이너가 남아 있으면 먼저 해당 컨테이너를 삭제해야 한다.

## 5. Image와 Container의 차이

| 구분 | Image | Container |
|---|---|---|
| 개념 | 컨테이너 실행을 위한 템플릿 | 이미지로 생성한 실행 인스턴스 |
| 특징 | 읽기 전용 | 실행 중 상태와 변경 가능한 파일 시스템을 가짐 |
| 명령어 | `docker images` | `docker ps` |
| 삭제 | `docker rmi` | `docker rm` |

하나의 이미지로 여러 개의 컨테이너를 생성할 수 있다.

## 6. 추가 실습

### 실습 1. 동일한 이미지로 여러 컨테이너 실행

```powershell
docker run -d --name nginx-1 -p 8081:80 nginx
docker run -d --name nginx-2 -p 8082:80 nginx
```

- 두 컨테이너가 동시에 실행되는지 확인
- `http://localhost:8081` 접속
- `http://localhost:8082` 접속
- `docker ps`로 실행 상태 확인

### 실습 2. 컨테이너 내부 접근

```powershell
docker exec -it nginx-1 /bin/sh
```

컨테이너 내부에서 다음 명령어 실행:

```sh
hostname
ls
exit
```

`docker exec`는 실행 중인 컨테이너 내부에서 명령어를 실행하는 명령어다.

### 실습 3. 실습 환경 정리

```powershell
docker rm -f nginx-1 nginx-2
```

컨테이너가 모두 삭제되었는지 확인한다.

```powershell
docker ps -a
```

실행 중인 컨테이너 강제 삭제 <br>
(실행 중인 컨테이너 ID로 삭제 명령어를 입력하면 삭제x )
```powershell
docker rm -f my-nginx
```

## 7. 학습 정리

- Docker Image는 컨테이너를 생성하기 위한 템플릿이다.
- Docker Container는 이미지를 기반으로 생성된 실행 인스턴스다.
- `docker run`은 컨테이너를 생성하고 실행한다.
- `docker stop`은 컨테이너를 중지하지만 삭제하지 않는다.
- `docker rm`은 컨테이너를 삭제한다.
- `docker exec`는 실행 중인 컨테이너 내부에서 명령어를 실행한다.
- `-p` 옵션으로 호스트와 컨테이너의 포트를 연결할 수 있다.

## 8. 참고 자료

- [Docker Documentation](https://docs.docker.com/)
- [Docker CLI Reference](https://docs.docker.com/reference/cli/docker/)
- [Docker Hub - Nginx](https://hub.docker.com/_/nginx)

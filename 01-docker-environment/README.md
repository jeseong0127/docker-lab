## Docker Desktop + WSL 2 설치
### 1. 학습 목표
- Windows 환경에서 Docker 실행 환경 구축
- WSL 2 기반 Docker Desktop 설정
- Docker 설치 및 정상 동작 확인
<br>

### 2. WSL 2 설치
Windows PowerShell을 관리자 권한으로 실행한다.
```
wsl --install
```

WSL 업데이트
```
wsl --update
```

설치 상태 확인
```
wsl --status
wsl -l -v
```
<br>

### 3. Docker Desktop 설치
- Docker Desktop 설치
- 설치 옵션에서 WSL 2 기반 엔진 사용
- Docker Desktop 실행
- Settings → General → Use the WSL 2 based engine 확인
<br>

### 4. Docker 버전 확인
```
docker --version
docker compose version
docker version
```
<br>

### 5. Docker 정상 동작 테스트
```
docker run hello-world
```

정상 실행 시 Docker에서 다음 메시지를 확인할 수 있다.
```
Hello from Docker!
This message shows that your installation appears to be working correctly.
```
<br>

### 6. 학습 내용
- Docker Desktop은 Windows에서 Docker를 관리하는 도구
- WSL 2는 Windows에서 Linux 환경을 실행하는 기술
- Docker Client는 Docker Daemon에 명령을 전달
- hello-world 이미지를 다운로드하고 컨테이너를 실행하는 과정 확인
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

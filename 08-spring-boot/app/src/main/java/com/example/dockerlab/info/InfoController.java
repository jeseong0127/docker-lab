package com.example.dockerlab.info;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.LinkedHashMap;
import java.util.Map;

@RestController
public class InfoController {

    /**
     * 요청을 처리한 컨테이너와 요청자 정보를 보여 준다.
     * Nginx 프록시 헤더(X-Forwarded-*)가 적용되는지 확인하는 용도.
     */
    @GetMapping("/api/info")
    public Map<String, Object> info(HttpServletRequest request) throws UnknownHostException {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("hostname", InetAddress.getLocalHost().getHostName());
        result.put("remoteAddr", request.getRemoteAddr());
        result.put("scheme", request.getScheme());
        result.put("requestUri", request.getRequestURI());
        return result;
    }
}

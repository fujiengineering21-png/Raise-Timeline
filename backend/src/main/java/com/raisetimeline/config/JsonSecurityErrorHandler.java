package com.raisetimeline.config;

import com.raisetimeline.common.ApiError;
import com.raisetimeline.common.ApiExceptionHandler;
import com.raisetimeline.common.ApiResponse;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;
import org.springframework.security.oauth2.server.resource.web.BearerTokenAuthenticationEntryPoint;
import org.springframework.security.oauth2.server.resource.web.access.BearerTokenAccessDeniedHandler;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * Spring Security が断ったとき（401・403）も、ほかの API と同じ共通の包みで返す。
 * WWW-Authenticate の見出しは、Spring Security の標準の作り方のまま付ける。
 */
@Component
public class JsonSecurityErrorHandler implements AuthenticationEntryPoint, AccessDeniedHandler {

    /** JWT が期限切れ・壊れている・書き換えられているとき。画面はログイン画面へ移り、この文を出す。 */
    static final ApiError TOKEN_INVALID =
            ApiError.of("TOKEN_INVALID", "ログインの期限が切れました。もう一度ログインしてください");

    private final AuthenticationEntryPoint bearerEntryPoint =
            new BearerTokenAuthenticationEntryPoint();

    private final AccessDeniedHandler bearerDeniedHandler = new BearerTokenAccessDeniedHandler();

    private final JsonMapper jsonMapper;

    public JsonSecurityErrorHandler(JsonMapper jsonMapper) {
        this.jsonMapper = jsonMapper;
    }

    @Override
    public void commence(
            HttpServletRequest request,
            HttpServletResponse response,
            AuthenticationException authException)
            throws IOException, ServletException {
        bearerEntryPoint.commence(request, response, authException);
        ApiError error =
                authException instanceof InvalidBearerTokenException
                        ? TOKEN_INVALID
                        : ApiExceptionHandler.errorFor(HttpStatus.UNAUTHORIZED);
        write(response, HttpStatus.UNAUTHORIZED, error);
    }

    @Override
    public void handle(
            HttpServletRequest request,
            HttpServletResponse response,
            AccessDeniedException accessDeniedException)
            throws IOException, ServletException {
        bearerDeniedHandler.handle(request, response, accessDeniedException);
        write(response, HttpStatus.FORBIDDEN, ApiExceptionHandler.errorFor(HttpStatus.FORBIDDEN));
    }

    private void write(HttpServletResponse response, HttpStatus status, ApiError error)
            throws IOException {
        response.setStatus(status.value());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding("UTF-8");
        jsonMapper.writeValue(response.getOutputStream(), ApiResponse.fail(error));
    }
}

package com.raisetimeline.auth;

import com.raisetimeline.common.ApiResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** 新規登録・ログイン・出し直し・ログアウト・本人の確認の API（機能定義書 01・docs/API設計.md）。 */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;

    private final RefreshCookies cookies;

    public AuthController(AuthService authService, RefreshCookies cookies) {
        this.authService = authService;
        this.cookies = cookies;
    }

    /** 新規登録（F-01）。登録できたら、そのままログインした状態にする（R-103）。 */
    @PostMapping("/signup")
    public ResponseEntity<ApiResponse<AuthResponse>> signup(
            @Valid @RequestBody SignupRequest request) {
        return respond(HttpStatus.CREATED, authService.signup(request));
    }

    /** ログイン（F-02）。 */
    @PostMapping("/login")
    public ResponseEntity<ApiResponse<AuthResponse>> login(
            @Valid @RequestBody LoginRequest request) {
        return respond(HttpStatus.OK, authService.login(request));
    }

    /** アクセストークンの出し直し（R-105）。Cookie の券を、新しい券に替える。 */
    @PostMapping("/refresh")
    public ResponseEntity<ApiResponse<AuthResponse>> refresh(
            @CookieValue(name = RefreshCookies.NAME, required = false) String refreshToken) {
        return respond(HttpStatus.OK, authService.refresh(refreshToken));
    }

    /** ログアウト（R-106）。券を止めて、Cookie を消す。何度呼んでも 204。 */
    @PostMapping("/logout")
    public ResponseEntity<Void> logout(
            @CookieValue(name = RefreshCookies.NAME, required = false) String refreshToken) {
        authService.logout(refreshToken);
        return ResponseEntity.noContent()
                .header(HttpHeaders.SET_COOKIE, cookies.clear().toString())
                .build();
    }

    /** アクセストークンの本人の情報。 */
    @GetMapping("/me")
    public ApiResponse<UserResponse> me(@AuthenticationPrincipal Jwt jwt) {
        return ApiResponse.ok(authService.me(Long.parseLong(jwt.getSubject())));
    }

    /** 券が使えないときは 401 と一緒に、使えない Cookie を消す。 */
    @ExceptionHandler(RefreshRejectedException.class)
    public ResponseEntity<ApiResponse<Void>> refreshRejected(RefreshRejectedException ex) {
        return ResponseEntity.status(ex.status())
                .header(HttpHeaders.SET_COOKIE, cookies.clear().toString())
                .body(ApiResponse.fail(ex.error()));
    }

    private ResponseEntity<ApiResponse<AuthResponse>> respond(
            HttpStatus status, AuthSession session) {
        return ResponseEntity.status(status)
                .header(HttpHeaders.SET_COOKIE, cookies.issue(session.refreshToken()).toString())
                .body(ApiResponse.ok(session.response()));
    }
}

package com.raisetimeline.auth;

import com.raisetimeline.auth.validation.MaxUtf8BytesValidator;
import com.raisetimeline.common.ApiError;
import com.raisetimeline.common.ApiException;
import com.raisetimeline.image.ImageUrls;
import com.raisetimeline.user.NewUser;
import com.raisetimeline.user.User;
import com.raisetimeline.user.UserMapper;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 新規登録・ログイン・出し直し・ログアウト（機能定義書 01）。
 * ログインできたら、アクセストークン（JWT）とリフレッシュトークンを1組で出す。
 */
@Service
public class AuthService {

    /** 続けて何回失敗したら止めるか（R-110）。 */
    static final int MAX_FAILURES = 5;

    /** 止める長さ（R-110）。 */
    static final Duration LOCK_DURATION = Duration.ofMinutes(15);

    /** BCrypt が扱える長さ。これより長いパスワードは、比べずに「違う」として扱う。 */
    static final int BCRYPT_MAX_BYTES = 72;

    static final String EMAIL_TAKEN = "このメールアドレスはすでに使われています";

    static final String HANDLE_TAKEN = "このユーザーIDはすでに使われています";

    private final UserMapper users;

    private final PasswordEncoder passwordEncoder;

    private final JwtService jwtService;

    private final RefreshTokenService refreshTokens;

    private final Clock clock;

    /** 画像のキーから URL を作る（アイコン）。計算だけで、S3 にもデータベースにも聞かない。 */
    private final ImageUrls imageUrls;

    /** メールアドレスがないときにも比べる、見本のハッシュ。かかる時間で「登録されているか」を見分けられないようにする。 */
    private final String dummyHash;

    public AuthService(
            UserMapper users,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            RefreshTokenService refreshTokens,
            Clock clock,
            ImageUrls imageUrls) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.refreshTokens = refreshTokens;
        this.clock = clock;
        this.imageUrls = imageUrls;
        this.dummyHash = passwordEncoder.encode("dummy-password-for-timing-1");
    }

    /** 登録して、そのままログインした状態にする（R-103）。 */
    @Transactional
    public AuthSession signup(SignupRequest request) {
        Map<String, String> taken = new LinkedHashMap<>();
        if (users.existsByEmail(request.email())) {
            taken.put("email", EMAIL_TAKEN);
        }
        if (users.existsByHandle(request.handle())) {
            taken.put("handle", HANDLE_TAKEN);
        }
        if (!taken.isEmpty()) {
            throw conflict(taken);
        }

        NewUser newUser =
                new NewUser(
                        request.handle(),
                        request.displayName(),
                        request.email(),
                        passwordEncoder.encode(request.password()));
        User user;
        try {
            user = users.insert(newUser);
        } catch (DuplicateKeyException ex) {
            // 先に調べたあと、同じ値の登録が同時に入ったとき。どちらの重複不可に当たったかで項目を決める
            String reason = String.valueOf(ex.getMessage());
            throw conflict(
                    reason.contains("uq_users_handle")
                            ? Map.of("handle", HANDLE_TAKEN)
                            : Map.of("email", EMAIL_TAKEN));
        }
        return startSession(user);
    }

    /**
     * メールアドレスとパスワードでログインする（R-104・R-110）。
     *
     * <p>{@code @Transactional} は付けない。付けると、数えたあとに 401 の例外を投げたとき、
     * 数えた分まで取り消されてしまう。数える SQL は1文で終わるので、1文ずつ確定させる。
     */
    public AuthSession login(LoginRequest request) {
        Instant now = clock.instant();
        Optional<User> found = users.findByEmail(request.email());
        if (found.isEmpty()) {
            matches(request.password(), dummyHash);
            throw invalidLogin();
        }
        User user = found.get();
        // 比べる前に、試す1回を先に数える。止めている間は数えられず、正しいパスワードでも 429 にする
        int reserved =
                users.reserveLoginAttempt(user.id(), now, now.plus(LOCK_DURATION), MAX_FAILURES);
        if (reserved == 0) {
            throw new ApiException(
                    HttpStatus.TOO_MANY_REQUESTS,
                    "TOO_MANY_FAILURES",
                    "ログインの失敗が続いたため、15分ほど待ってからもう一度お試しください");
        }
        if (!matches(request.password(), user.passwordHash())) {
            throw invalidLogin();
        }
        users.resetLoginFailures(user.id(), now);
        return startSession(user);
    }

    /**
     * リフレッシュトークンで、新しいアクセストークンと新しいリフレッシュトークンを出す（R-105）。
     * 券の人がもういなければ、券が使えないときと同じ 401 にする。
     */
    public AuthSession refresh(String rawRefreshToken) {
        RefreshTokenService.Rotation rotation = refreshTokens.rotate(rawRefreshToken);
        User user = users.findById(rotation.userId()).orElseThrow(RefreshRejectedException::new);
        return session(user, rotation.token());
    }

    /** ログアウト（R-106）。リフレッシュトークンを止める。券がなくても、そのまま終わる。 */
    public void logout(String rawRefreshToken) {
        refreshTokens.revoke(rawRefreshToken);
    }

    /** JWT の本人の情報。JWT は正しくても、その人がもういなければ 401 にする。 */
    @Transactional(readOnly = true)
    public UserResponse me(long userId) {
        return users.findById(userId)
                .map(user -> UserResponse.from(user, imageUrls))
                .orElseThrow(() ->
                        new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "ログインしてください"));
    }

    private boolean matches(String rawPassword, String hash) {
        if (!MaxUtf8BytesValidator.fits(rawPassword, BCRYPT_MAX_BYTES)) {
            return false;
        }
        return passwordEncoder.matches(rawPassword, hash);
    }

    private AuthSession startSession(User user) {
        return session(user, refreshTokens.issue(user.id()));
    }

    private AuthSession session(User user, IssuedRefreshToken refreshToken) {
        AuthToken token = jwtService.issue(user);
        AuthResponse response =
                new AuthResponse(
                        UserResponse.from(user, imageUrls), token.value(), token.expiresAt());
        return new AuthSession(response, refreshToken);
    }

    private static ApiException invalidLogin() {
        return new ApiException(
                HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", "メールアドレスかパスワードが違います");
    }

    private static ApiException conflict(Map<String, String> fields) {
        String first = fields.values().iterator().next();
        return new ApiException(HttpStatus.CONFLICT, new ApiError("ALREADY_TAKEN", first, fields));
    }
}

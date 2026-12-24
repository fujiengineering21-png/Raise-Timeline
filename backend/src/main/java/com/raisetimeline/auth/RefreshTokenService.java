package com.raisetimeline.auth;

import com.raisetimeline.common.ApiException;
import com.raisetimeline.config.AuthProperties;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * リフレッシュトークン（アクセストークンを出し直すための券）を出す・替える・止める（機能定義書 01 の R-105・R-106）。
 *
 * <ul>
 *   <li>券は 32 バイトの乱数。DB には SHA-256 の値だけを保存する
 *   <li>出し直すたびに古い券を使用済みにして、新しい券を出す（ローテーション）。期限も、そこから7日に数え直す
 *   <li>使用済みの券がもう一度使われたら、盗まれたとみなして、同じ家族の券を全部止める
 *   <li>ただし、使用済みになってから30秒以内なら、止めずに 409 だけ返す。
 *       2つのタブが同時に出し直したときに、ログアウトされないようにするため
 * </ul>
 */
@Service
public class RefreshTokenService {

    /** 使用済みの券がもう一度来ても、盗まれたとはみなさない長さ。 */
    static final Duration REUSE_GRACE = Duration.ofSeconds(30);

    /** 券の乱数の長さ（256ビット）。 */
    private static final int TOKEN_BYTES = 32;

    /** これより長い券は、調べるまでもなく使えないとする（Base64URL の32バイトは43字）。 */
    private static final int MAX_TOKEN_LENGTH = 128;

    private static final Logger log = LoggerFactory.getLogger(RefreshTokenService.class);

    private final RefreshTokenMapper tokens;

    private final Clock clock;

    private final Duration ttl;

    private final SecureRandom random = new SecureRandom();

    public RefreshTokenService(RefreshTokenMapper tokens, Clock clock, AuthProperties properties) {
        this.tokens = tokens;
        this.clock = clock;
        this.ttl = properties.refreshTokenTtl();
    }

    /** ログイン・登録のときに、新しい家族の最初の券を出す。 */
    public IssuedRefreshToken issue(long userId) {
        return issueInFamily(userId, UUID.randomUUID(), clock.instant());
    }

    /**
     * 券を新しい券に替える。
     *
     * <p>例外（401・409）を投げても、家族を止めた分は取り消さない（noRollbackFor）。
     * 取り消すと、盗まれた券で何度でも試せてしまう。
     *
     * @throws RefreshRejectedException 券がない・期限切れ・止めた・盗まれた疑い（401）
     * @throws ApiException 同時の出し直しに負けた（409 REFRESH_RACED）。画面は少し待ってやり直す
     */
    @Transactional(noRollbackFor = ApiException.class)
    public Rotation rotate(String rawToken) {
        RefreshToken current = findLocked(rawToken).orElseThrow(RefreshRejectedException::new);
        Instant now = clock.instant();
        if (current.revokedAt() != null || !current.expiresAt().isAfter(now)) {
            throw new RefreshRejectedException();
        }
        if (current.usedAt() != null) {
            if (!Duration.between(current.usedAt(), now).minus(REUSE_GRACE).isPositive()) {
                throw raced();
            }
            tokens.revokeFamily(current.familyId(), now);
            log.warn(
                    "使用済みのリフレッシュトークンが使われたため、家族を止めました user={} family={}",
                    current.userId(),
                    current.familyId());
            throw new RefreshRejectedException();
        }
        if (tokens.markUsed(current.id(), now) == 0) {
            // 読んだあとに、ほかの依頼が先に使用済みにした（同時の出し直し）
            throw raced();
        }
        return new Rotation(
                current.userId(), issueInFamily(current.userId(), current.familyId(), now));
    }

    /** ログアウト。券の家族を全部止める。券がない・知らない券でも、何もせずに終わる（何度押しても同じ）。 */
    @Transactional
    public void revoke(String rawToken) {
        findLocked(rawToken)
                .ifPresent(token -> tokens.revokeFamily(token.familyId(), clock.instant()));
    }

    /**
     * 券を探して、その家族のロックを取り、ロックのあとでもう一度読む。
     * ロックを待つ間に、ほかの依頼が使用済みにしたり止めたりしているかもしれないため。
     */
    private Optional<RefreshToken> findLocked(String rawToken) {
        Optional<RefreshToken> found = find(rawToken);
        if (found.isEmpty()) {
            return found;
        }
        tokens.lockFamily(found.get().familyId());
        return tokens.findByHash(hash(rawToken));
    }

    private IssuedRefreshToken issueInFamily(long userId, UUID familyId, Instant now) {
        byte[] bytes = new byte[TOKEN_BYTES];
        random.nextBytes(bytes);
        String value = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        Instant expiresAt = now.plus(ttl);
        tokens.insert(userId, familyId, hash(value), expiresAt);
        return new IssuedRefreshToken(value, expiresAt);
    }

    private Optional<RefreshToken> find(String rawToken) {
        if (rawToken == null || rawToken.isBlank() || rawToken.length() > MAX_TOKEN_LENGTH) {
            return Optional.empty();
        }
        return tokens.findByHash(hash(rawToken));
    }

    /** 券の SHA-256 を16進数（64字）で返す。 */
    static String hash(String rawToken) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of()
                    .formatHex(digest.digest(rawToken.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException ex) {
            // SHA-256 は、どの Java にも必ず入っている
            throw new IllegalStateException("SHA-256 が使えません", ex);
        }
    }

    private static ApiException raced() {
        return new ApiException(
                HttpStatus.CONFLICT, "REFRESH_RACED", "ほかの画面でログインを更新しました。もう一度お試しください");
    }

    /**
     * 替えた結果。
     *
     * @param userId だれの券か
     * @param token 新しい券
     */
    public record Rotation(long userId, IssuedRefreshToken token) {}
}

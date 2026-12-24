package com.raisetimeline.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.raisetimeline.auth.AuthService;
import com.raisetimeline.auth.IssuedRefreshToken;
import com.raisetimeline.auth.RefreshRejectedException;
import com.raisetimeline.auth.RefreshTokenService;
import com.raisetimeline.auth.SignupRequest;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** 出し直しとログアウトが同時に来ても、ログアウトのあとに使える券が残らないことを確かめる（R-106）。 */
class RefreshConcurrencyIntegrationTest extends DatabaseIntegrationTest {

    /** 出し直しが確定するまでの間に、ログアウトを割り込ませる時間（ミリ秒）。 */
    private static final long HOLD_MILLIS = 300;

    @Autowired private AuthService authService;

    @Autowired private RefreshTokenService refreshTokens;

    @Autowired private PlatformTransactionManager transactionManager;

    @Test
    @DisplayName("出し直しが確定する前にログアウトが来ても、足したばかりの新しい券まで止める")
    void logoutDuringRotationRevokesNewToken() throws Exception {
        String raw =
                authService
                        .signup(new SignupRequest("taro@example.com", "password1", "taro", "太郎"))
                        .refreshToken()
                        .value();
        TransactionTemplate transaction = new TransactionTemplate(transactionManager);
        CountDownLatch rotated = new CountDownLatch(1);

        IssuedRefreshToken next;
        try (ExecutorService pool = Executors.newFixedThreadPool(2)) {
            // 出し直し：新しい券を足したあと、確定（コミット）をわざと遅らせる
            Future<IssuedRefreshToken> rotation =
                    pool.submit(() ->
                            transaction.execute(status -> {
                                IssuedRefreshToken token = refreshTokens.rotate(raw).token();
                                rotated.countDown();
                                sleep();
                                return token;
                            }));
            // ログアウト：出し直しの途中で、同じ券の家族を止める
            Future<?> logout =
                    pool.submit(() -> {
                        assertThat(rotated.await(5, TimeUnit.SECONDS)).isTrue();
                        refreshTokens.revoke(raw);
                        return null;
                    });
            next = rotation.get();
            logout.get();
        }

        assertThat(
                        jdbc.queryForObject(
                                "SELECT count(*) FROM refresh_tokens WHERE revoked_at IS NULL",
                                Integer.class))
                .isZero();
        assertThatThrownBy(() -> refreshTokens.rotate(next.value()))
                .isInstanceOf(RefreshRejectedException.class);
    }

    private static void sleep() {
        try {
            Thread.sleep(HOLD_MILLIS);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(ex);
        }
    }
}

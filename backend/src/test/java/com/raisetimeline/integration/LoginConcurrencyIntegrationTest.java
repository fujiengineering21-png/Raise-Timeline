package com.raisetimeline.integration;

import static org.assertj.core.api.Assertions.assertThat;

import com.raisetimeline.auth.AuthService;
import com.raisetimeline.auth.LoginRequest;
import com.raisetimeline.auth.SignupRequest;
import com.raisetimeline.common.ApiException;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** 同じメールアドレスへ同時にたくさん送っても、パスワードを比べられるのは5回までであることを確かめる（R-110）。 */
class LoginConcurrencyIntegrationTest extends DatabaseIntegrationTest {

    private static final int ATTEMPTS = 20;

    @Autowired private AuthService authService;

    @Test
    @DisplayName("同時に20回違うパスワードを送ると、401 は5回だけで、残りは 429 になる")
    void parallelFailuresAreCappedAtFive() throws Exception {
        authService.signup(new SignupRequest("taro@example.com", "password1", "taro", "太郎"));

        CountDownLatch start = new CountDownLatch(1);
        List<Future<Integer>> results = new ArrayList<>();
        try (ExecutorService pool = Executors.newFixedThreadPool(8)) {
            for (int i = 0; i < ATTEMPTS; i++) {
                String password = "wrong" + i;
                results.add(
                        pool.submit(() -> {
                            start.await();
                            return statusOf(password);
                        }));
            }
            start.countDown();
        }

        List<Integer> statuses = new ArrayList<>();
        for (Future<Integer> result : results) {
            statuses.add(result.get());
        }
        assertThat(statuses).filteredOn(s -> s == 401).hasSize(5);
        assertThat(statuses).filteredOn(s -> s == 429).hasSize(ATTEMPTS - 5);
        assertThat(jdbc.queryForObject("SELECT failed_login_count FROM users", Integer.class))
                .isEqualTo(5);
        // 止めたあとは、正しいパスワードでも 429
        assertThat(statusOf("password1")).isEqualTo(429);
    }

    private int statusOf(String password) {
        try {
            authService.login(new LoginRequest("taro@example.com", password));
            return 200;
        } catch (ApiException ex) {
            return ex.status().value();
        }
    }
}

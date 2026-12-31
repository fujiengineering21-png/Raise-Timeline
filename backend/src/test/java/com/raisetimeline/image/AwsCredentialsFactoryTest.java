package com.raisetimeline.image;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.function.Supplier;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import software.amazon.awssdk.auth.credentials.AwsCredentialsProvider;
import software.amazon.awssdk.auth.credentials.DefaultCredentialsProvider;
import software.amazon.awssdk.auth.credentials.ProfileCredentialsProvider;
import software.amazon.awssdk.profiles.ProfileFile;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.utils.SdkAutoCloseable;

/**
 * アプリが使う AWS の鍵の選び方。手元の ~/.aws は読まず、テストの中で作った設定だけを使う。
 * どの部品も、鍵を使うまで AWS にはつながない。
 */
class AwsCredentialsFactoryTest {

    private static final String CONFIG =
            """
            [profile app]
            role_arn = arn:aws:iam::000000000000:role/test-role
            source_profile = base

            [profile base]
            region = ap-northeast-1

            [profile plain]
            region = ap-northeast-1
            """;

    private static final Supplier<ProfileFile> PROFILES =
            () ->
                    ProfileFile.builder()
                            .content(
                                    new ByteArrayInputStream(
                                            CONFIG.getBytes(StandardCharsets.UTF_8)))
                            .type(ProfileFile.Type.CONFIGURATION)
                            .build();

    private static AwsCredentialsProvider create(String profile) {
        return AwsCredentialsFactory.create(profile, Region.AP_NORTHEAST_1, PROFILES);
    }

    private static void close(AwsCredentialsProvider provider) {
        if (provider instanceof SdkAutoCloseable closeable) {
            closeable.close();
        }
    }

    @Test
    @DisplayName("プロファイルが空なら、AWS の初めの探し方を使う（EC2 ではインスタンスのロール）")
    void blankProfileUsesDefaultChain() {
        for (String profile : new String[] {null, "", "  "}) {
            AwsCredentialsProvider provider = create(profile);
            assertThat(provider).isInstanceOf(DefaultCredentialsProvider.class);
            close(provider);
        }
    }

    @Test
    @DisplayName("ロールを借りるプロファイルなら、早めに取り直すロールの鍵を使う")
    void roleProfileAssumesRoleWithEarlyRefresh() {
        AwsCredentialsProvider provider = create("app");
        assertThat(provider)
                .isInstanceOfSatisfying(
                        AssumedRoleCredentials.class,
                        role -> {
                            assertThat(role.roleArn())
                                    .isEqualTo("arn:aws:iam::000000000000:role/test-role");
                            // 署名付き URL（15分）より前に、鍵の期限が来ないようにする
                            assertThat(role.staleTime())
                                    .isGreaterThan(java.time.Duration.ofMinutes(15));
                            assertThat(role.prefetchTime()).isGreaterThan(role.staleTime());
                        });
        close(provider);
    }

    @Test
    @DisplayName("ロールのないプロファイルなら、そのプロファイルの鍵を使う")
    void plainProfileUsesProfileCredentials() {
        AwsCredentialsProvider provider = create("plain");
        assertThat(provider).isInstanceOf(ProfileCredentialsProvider.class);
        close(provider);
    }

    @Test
    @DisplayName("ないプロファイルなら、起動しないで、分かる文で止まる")
    void missingProfileFails() {
        assertThatThrownBy(() -> create("nothing"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("nothing")
                .hasMessageContaining("RAISE_AWS_PROFILE");
    }
}

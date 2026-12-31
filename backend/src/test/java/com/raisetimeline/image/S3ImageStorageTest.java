package com.raisetimeline.image;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.awscore.AwsRequestOverrideConfiguration;
import software.amazon.awssdk.core.exception.SdkClientException;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.utils.SdkAutoCloseable;

/**
 * S3 の置き場所。S3 の通信は偽物（Mockito）にして、本物の S3 にはつながない。
 * 署名付き URL は、つながずに計算だけで作れるので、本物の部品で作って形を確かめる。
 */
class S3ImageStorageTest {

    private static final String BUCKET = "example-bucket";

    private S3Client s3;

    private S3Presigner presigner;

    private SdkAutoCloseable credentials;

    private S3ImageStorage storage;

    @BeforeEach
    void setUp() {
        s3 = mock(S3Client.class);
        credentials = mock(SdkAutoCloseable.class);
        // テスト用の、形だけの鍵（どこにも送らない）
        presigner =
                S3Presigner.builder()
                        .region(Region.AP_NORTHEAST_1)
                        .credentialsProvider(
                                StaticCredentialsProvider.create(
                                        AwsBasicCredentials.create("test-key-id", "test-secret")))
                        .build();
        storage =
                new S3ImageStorage(
                        s3, presigner, BUCKET, Duration.ofMinutes(15), List.of(credentials));
    }

    @AfterEach
    void tearDown() {
        presigner.close();
    }

    @Test
    @DisplayName("画像は JPEG として、決めたバケットとキーに置く")
    void putsJpeg() throws IOException {
        byte[] jpeg = {(byte) 0xff, (byte) 0xd8, (byte) 0xff, 1};
        storage.put("posts/a.jpg", jpeg);

        ArgumentCaptor<PutObjectRequest> request = ArgumentCaptor.forClass(PutObjectRequest.class);
        ArgumentCaptor<RequestBody> body = ArgumentCaptor.forClass(RequestBody.class);
        verify(s3).putObject(request.capture(), body.capture());
        assertThat(request.getValue().bucket()).isEqualTo(BUCKET);
        assertThat(request.getValue().key()).isEqualTo("posts/a.jpg");
        assertThat(request.getValue().contentType()).isEqualTo("image/jpeg");
        try (InputStream in = body.getValue().contentStreamProvider().newStream()) {
            assertThat(in.readAllBytes()).isEqualTo(jpeg);
        }
    }

    @Test
    @DisplayName("S3 の失敗は、ImageStorageException にする")
    void wrapsS3Failures() {
        when(s3.putObject(any(PutObjectRequest.class), any(RequestBody.class)))
                .thenThrow(SdkClientException.create("つながらない"));
        when(s3.deleteObject(any(DeleteObjectRequest.class)))
                .thenThrow(SdkClientException.create("つながらない"));

        assertThatThrownBy(() -> storage.put("posts/a.jpg", new byte[] {1}))
                .isInstanceOf(ImageStorageException.class);
        assertThatThrownBy(() -> storage.delete("posts/a.jpg"))
                .isInstanceOf(ImageStorageException.class);
    }

    @Test
    @DisplayName("消すときも、決めたバケットとキーを使う")
    void deletesObject() {
        storage.delete("icons/b.jpg");

        ArgumentCaptor<DeleteObjectRequest> request =
                ArgumentCaptor.forClass(DeleteObjectRequest.class);
        verify(s3).deleteObject(request.capture());
        assertThat(request.getValue().bucket()).isEqualTo(BUCKET);
        assertThat(request.getValue().key()).isEqualTo("icons/b.jpg");
    }

    @Test
    @DisplayName("M2：置くときは、全体30秒・1回10秒で諦める（画面が待つ60秒より短い）")
    void putGivesUpBeforeTheScreen() {
        storage.put("posts/a.jpg", new byte[] {1});

        ArgumentCaptor<PutObjectRequest> request = ArgumentCaptor.forClass(PutObjectRequest.class);
        verify(s3).putObject(request.capture(), any(RequestBody.class));
        // 画面は、画像を送るとき60秒まで待つ（frontend/src/api/client.ts の UPLOAD_TIMEOUT_MS）。
        // 作り直しの順番待ち（10秒）と合わせても、サーバーが先に諦めて返事をする
        assertTimeouts(
                request.getValue().overrideConfiguration(),
                Duration.ofSeconds(30),
                Duration.ofSeconds(10));
    }

    @Test
    @DisplayName("M2：消すときは、全体5秒・1回2秒で諦める（画面が待つ15秒より短い）")
    void deleteGivesUpBeforeTheScreen() {
        storage.delete("posts/a.jpg");

        ArgumentCaptor<DeleteObjectRequest> request =
                ArgumentCaptor.forClass(DeleteObjectRequest.class);
        verify(s3).deleteObject(request.capture());
        // 画像を外す・投稿を消すとき、画面は15秒まで待つ（REQUEST_TIMEOUT_MS）
        assertTimeouts(
                request.getValue().overrideConfiguration(),
                Duration.ofSeconds(5),
                Duration.ofSeconds(2));
    }

    private static void assertTimeouts(
            java.util.Optional<AwsRequestOverrideConfiguration> override,
            Duration whole,
            Duration attempt) {
        assertThat(override).as("待ち時間の設定").isPresent();
        AwsRequestOverrideConfiguration config = override.orElseThrow();
        assertThat(config.apiCallTimeout()).contains(whole);
        assertThat(config.apiCallAttemptTimeout()).contains(attempt);
    }

    @Test
    @DisplayName("URL は https の署名付きで、15分（900秒）だけ使える")
    void presignsFifteenMinuteUrl() {
        URI url = URI.create(storage.url("posts/a.jpg"));

        assertThat(url.getScheme()).isEqualTo("https");
        assertThat(url.getHost()).startsWith(BUCKET + ".s3.");
        assertThat(url.getPath()).isEqualTo("/posts/a.jpg");
        assertThat(url.getQuery()).contains("X-Amz-Expires=900").contains("X-Amz-Signature=");
    }

    @Test
    @DisplayName("止めるときは、S3 の部品と鍵の部品を閉じる")
    void closesClients() {
        storage.close();

        verify(s3).close();
        verify(credentials).close();
    }

    @Test
    @DisplayName("バケットの名前がなければ、起動しないで、分かる文で止まる")
    void requiresBucket() {
        for (String bucket : new String[] {null, "", "  "}) {
            ImageProperties properties =
                    new ImageProperties(bucket, "", "ap-northeast-1", Duration.ofMinutes(15));
            assertThatThrownBy(() -> S3ImageStorage.create(properties))
                    .isInstanceOf(IllegalStateException.class)
                    .hasMessageContaining("RAISE_S3_BUCKET");
        }
    }

    @Test
    @DisplayName("地域がなければ、起動しないで、分かる文で止まる")
    void requiresRegion() {
        ImageProperties properties = new ImageProperties(BUCKET, "", " ", Duration.ofMinutes(15));
        assertThatThrownBy(() -> S3ImageStorage.create(properties))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("RAISE_AWS_REGION");
    }
}

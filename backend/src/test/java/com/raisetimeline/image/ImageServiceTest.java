package com.raisetimeline.image;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.raisetimeline.common.ApiException;
import java.io.IOException;
import java.io.InputStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.multipart.MultipartFile;

/** 画像を作り直して置く・消す・URL を作る、のまとめ役。 */
class ImageServiceTest {

    private FakeImageStorage storage;

    private ImageService service;

    @BeforeEach
    void setUp() {
        storage = new FakeImageStorage();
        service = new ImageService(new ImageProcessor(), storage);
    }

    private static MultipartFile file(byte[] data) {
        return new MockMultipartFile("image", "photo.png", "image/png", data);
    }

    @Test
    @DisplayName("作り直した JPEG を、種類ごとの場所に、毎回ちがう名前で置く")
    void savesJpegUnderKindFolder() {
        String post = service.save(file(TestImages.png(30, 20)), ImageKind.POST);
        String icon = service.save(file(TestImages.png(30, 20)), ImageKind.ICON);
        String again = service.save(file(TestImages.png(30, 20)), ImageKind.POST);

        assertThat(post).matches("posts/[0-9a-f-]{36}\\.jpg");
        assertThat(icon).matches("icons/[0-9a-f-]{36}\\.jpg");
        assertThat(again).isNotEqualTo(post);
        assertThat(storage.bytes(post))
                .hasValueSatisfying(bytes -> assertThat(bytes).startsWith(0xff, 0xd8));
    }

    @Test
    @DisplayName("S3 に置けなかったら 503。投稿やプロフィールは保存しない（呼ぶ側が止まる）")
    void storageFailureIs503() {
        storage.failPuts(true);
        assertThatThrownBy(() -> service.save(file(TestImages.png(10, 10)), ImageKind.POST))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        ex -> {
                            assertThat(ex.status()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
                            assertThat(ex.error().code()).isEqualTo("IMAGE_SAVE_FAILED");
                            assertThat(ex.error().message()).isEqualTo("画像を保存できませんでした。もう一度お試しください");
                        });
    }

    @Test
    @DisplayName("形が違う画像は、S3 に置く前に断る")
    void invalidImageIsNotStored() {
        assertThatThrownBy(() -> service.save(file(TestImages.gif(10, 10)), ImageKind.POST))
                .isInstanceOf(ApiException.class);
        assertThat(storage.keys()).isEmpty();
    }

    @Test
    @DisplayName("届いたファイルを読めなかったら 400")
    void unreadableUploadIs400() {
        MultipartFile broken =
                new MockMultipartFile("image", "a.png", "image/png", new byte[] {1}) {
                    @Override
                    public byte[] getBytes() throws IOException {
                        throw new IOException("途中で切れた");
                    }

                    @Override
                    public InputStream getInputStream() throws IOException {
                        throw new IOException("途中で切れた");
                    }
                };
        assertThatThrownBy(() -> service.save(broken, ImageKind.POST))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        ex -> assertThat(ex.status()).isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    @DisplayName("消すのに失敗しても、例外にしない（ログに残すだけ）")
    void deleteQuietlyNeverThrows() {
        service.deleteQuietly(null);
        assertThat(storage.deletedKeys()).isEmpty();

        storage.failDeletes(true);
        assertThatCode(() -> service.deleteQuietly("posts/a.jpg")).doesNotThrowAnyException();
        assertThat(storage.deletedKeys()).containsExactly("posts/a.jpg");
    }

    @Test
    @DisplayName("URL はキーから作る。キーがない・作れないときは null（画面は画像なしで出す）")
    void urlOfKey() {
        assertThat(service.urlOf(null)).isNull();
        assertThat(service.urlOf("icons/a.jpg")).isEqualTo(FakeImageStorage.urlOf("icons/a.jpg"));

        storage.failUrls(true);
        assertThat(service.urlOf("icons/a.jpg")).isNull();
    }
}

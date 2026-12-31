package com.raisetimeline.image;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.raisetimeline.common.ApiException;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.time.Duration;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpStatus;

/**
 * 画像の作り直しの守り（2026-12-31 の点検 H1・M1・L6）。
 *
 * <ul>
 *   <li>H1：WebP の中の絵の大きさも確かめる。動く WebP は断る
 *   <li>M1：作り直しは同時に2件まで
 *   <li>L6：失敗したら原因をログに残す。サーバーの不具合を「形式が違う」にしない
 * </ul>
 */
@ExtendWith(OutputCaptureExtension.class)
class ImageProcessorGuardTest {

    private static final String POST_INVALID = "画像は JPEG・PNG・WebP を選んでください";

    private static final String ICON_INVALID = "画像は JPEG・PNG・WebP、5MBまでです";

    private static final String TOO_BIG = "画像は縦横4096ピクセルまでです";

    private static final String SAVE_FAILED = "画像を保存できませんでした。もう一度お試しください";

    private final ImageProcessor processor = new ImageProcessor();

    @Test
    @DisplayName("H1：WebP の中の絵が4096を超えたら断る（外から見える大きさが小さくても）")
    void rejectsWebpWhoseInnerImageIsTooBig() {
        byte[] lossy = TestWebp.riff(TestWebp.vp8x(0, 16, 16), TestWebp.vp8(4097, 16));
        byte[] lossless = TestWebp.riff(TestWebp.vp8x(0, 64, 64), TestWebp.vp8l(4097, 64));

        assertRejected(lossy, ImageKind.POST, HttpStatus.BAD_REQUEST, "IMAGE_TOO_BIG", TOO_BIG);
        assertRejected(lossless, ImageKind.ICON, HttpStatus.BAD_REQUEST, "IMAGE_TOO_BIG", TOO_BIG);
    }

    @Test
    @DisplayName("H1：絵のかたまりが2つある WebP は、開く前に断る（2つ目で大きな絵を開かせない。再点検の高）")
    void rejectsWebpWithSecondImageBeforeOpening() {
        // 空きのない作り直しを使う。開く前に断れば 400、確かめを抜けて順番を待てば 503 になる
        ImageProcessor noSlot = new ImageProcessor(new Semaphore(0), Duration.ofMillis(50));
        byte[] data =
                TestWebp.riff(
                        TestWebp.vp8x(0, 64, 64), TestWebp.vp8l(64, 64), TestWebp.vp8(4097, 16));

        assertRejectedBy(
                noSlot,
                data,
                ImageKind.POST,
                HttpStatus.BAD_REQUEST,
                "INVALID_IMAGE",
                POST_INVALID);
    }

    @Test
    @DisplayName("H1：透明度（ALPH）が2つ以上ある WebP は、開く前に断る（1つごとに絵全体の大きさで解かれる。再点検の高）")
    void rejectsWebpWithManyAlphasBeforeOpening() {
        ImageProcessor noSlot = new ImageProcessor(new Semaphore(0), Duration.ofMillis(50));
        byte[] data =
                TestWebp.riff(
                        TestWebp.vp8x(0x10, 64, 64),
                        TestWebp.chunk("ALPH", new byte[4]),
                        TestWebp.chunk("ALPH", new byte[4]),
                        TestWebp.vp8(64, 64));

        assertRejectedBy(
                noSlot,
                data,
                ImageKind.ICON,
                HttpStatus.BAD_REQUEST,
                "INVALID_IMAGE",
                ICON_INVALID);
    }

    @Test
    @DisplayName("H1：外から見える大きさと、中の絵の大きさが違う WebP は断る")
    void rejectsWebpWhoseSizesDiffer() {
        byte[] data = TestWebp.riff(TestWebp.vp8x(0, 64, 64), TestWebp.vp8l(32, 32));

        assertRejected(data, ImageKind.POST, HttpStatus.BAD_REQUEST, "INVALID_IMAGE", POST_INVALID);
    }

    @Test
    @DisplayName("H1：動く WebP は断る。投稿とアイコンで文が違う")
    void rejectsAnimatedWebp() {
        byte[] animated =
                TestWebp.riff(
                        TestWebp.vp8x(TestWebp.ANIMATION_FLAG, 64, 64),
                        TestWebp.anim(),
                        TestWebp.anmf(TestWebp.vp8l(64, 64), 64, 64));

        assertRejected(
                animated, ImageKind.POST, HttpStatus.BAD_REQUEST, "INVALID_IMAGE", POST_INVALID);
        assertRejected(
                animated, ImageKind.ICON, HttpStatus.BAD_REQUEST, "INVALID_IMAGE", ICON_INVALID);
    }

    @Test
    @DisplayName("H1：拡張形式でも、大きさがそろった止まった WebP は通す。中の絵だけの WebP も今までどおり確かめる")
    void acceptsMatchingExtendedWebp() {
        byte[] extended = TestWebp.riff(TestWebp.vp8x(0, 64, 64), TestWebp.vp8l(64, 64));
        byte[] output = processor.process(extended, ImageKind.POST);
        assertThat(TestImages.read(output).getWidth()).isEqualTo(64);

        byte[] simple = TestWebp.riff(TestWebp.vp8l(4097, 16));
        assertRejected(simple, ImageKind.POST, HttpStatus.BAD_REQUEST, "IMAGE_TOO_BIG", TOO_BIG);
    }

    @Test
    @DisplayName("M1：作り直しは同時に2件まで。2件が作り直している間の3件目は、待っても空かなければ 503")
    void rejectsWhenTwoAreAlreadyProcessing() throws InterruptedException {
        Semaphore permits = new Semaphore(2, true);
        permits.acquire(2);
        ImageProcessor busy = new ImageProcessor(permits, Duration.ofMillis(200));

        assertThatThrownBy(() -> busy.process(TestImages.png(10, 10), ImageKind.POST))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        ex -> {
                            assertThat(ex.status()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
                            assertThat(ex.error().code()).isEqualTo("IMAGE_SAVE_FAILED");
                            assertThat(ex.error().message()).isEqualTo(SAVE_FAILED);
                        });
    }

    @Test
    @DisplayName("M1：空くのを待って、空いたら作り直す。終わったら、次のために空ける")
    void waitsForAFreeSlot() throws Exception {
        Semaphore permits = new Semaphore(2, true);
        permits.acquire(2);
        ImageProcessor busy = new ImageProcessor(permits, Duration.ofSeconds(5));

        CompletableFuture<byte[]> waiting =
                CompletableFuture.supplyAsync(
                        () -> busy.process(TestImages.png(10, 10), ImageKind.POST));
        TimeUnit.MILLISECONDS.sleep(100);
        assertThat(waiting).isNotDone();

        permits.release();
        assertThat(waiting.get(5, TimeUnit.SECONDS)).startsWith(0xff, 0xd8, 0xff);
        assertThat(permits.availablePermits()).isEqualTo(1);
    }

    @Test
    @DisplayName("M1：作り直しに失敗しても、次の画像のために空ける")
    void releasesTheSlotAfterFailure() {
        Semaphore permits = new Semaphore(2, true);
        ImageProcessor guarded = new ImageProcessor(permits, Duration.ofMillis(200));

        assertThatThrownBy(() -> guarded.process(TestImages.pngHeaderOnly(10, 10), ImageKind.POST))
                .isInstanceOf(ApiException.class);
        assertThat(permits.availablePermits()).isEqualTo(2);
    }

    @Test
    @DisplayName("L6：開けない画像は 400 で断り、原因をログに残す")
    void logsWhyTheImageCouldNotBeOpened(CapturedOutput output) {
        assertRejected(
                TestImages.pngHeaderOnly(10, 10),
                ImageKind.POST,
                HttpStatus.BAD_REQUEST,
                "INVALID_IMAGE",
                POST_INVALID);

        assertThat(output.getOut()).contains("画像を開けませんでした").contains("Exception");
        // 壊れた画像のたびに例外の全文を出すと、ログがふくらむ。全文は DEBUG だけにする（再点検の低）
        assertThat(output.getOut()).doesNotContain("\tat ");
    }

    @Test
    @DisplayName("M1：順番を待つ間に割り込まれたら 503 にし、ログに残す。割り込みの印は消さない（再点検の低）")
    void logsWhenInterruptedWhileWaiting(CapturedOutput output) {
        ImageProcessor noSlot = new ImageProcessor(new Semaphore(0), Duration.ofSeconds(5));
        Thread.currentThread().interrupt();
        try {
            assertRejectedBy(
                    noSlot,
                    TestImages.png(10, 10),
                    ImageKind.POST,
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "IMAGE_SAVE_FAILED",
                    SAVE_FAILED);
            assertThat(Thread.currentThread().isInterrupted()).isTrue();
        } finally {
            Thread.interrupted();
        }
        assertThat(output.getOut()).contains("画像の作り直しの順番を待つ間に、止められました");
    }

    @Test
    @DisplayName("L6：開けたあと、縮めるのに失敗したら、サーバーの不具合として扱う（「形式が違う」の 400 にしない）")
    void treatsResizeFailureAsServerError() {
        ImageProcessor broken =
                new ImageProcessor() {
                    @Override
                    BufferedImage fit(BufferedImage image, ImageKind kind) throws IOException {
                        throw new IOException("試しの故障");
                    }
                };

        assertThatThrownBy(() -> broken.process(TestImages.png(10, 10), ImageKind.POST))
                .isInstanceOf(IllegalStateException.class)
                .isNotInstanceOf(ApiException.class)
                .hasRootCauseMessage("試しの故障");
    }

    private void assertRejected(
            byte[] input, ImageKind kind, HttpStatus status, String code, String message) {
        assertRejectedBy(processor, input, kind, status, code, message);
    }

    private static void assertRejectedBy(
            ImageProcessor target,
            byte[] input,
            ImageKind kind,
            HttpStatus status,
            String code,
            String message) {
        assertThatThrownBy(() -> target.process(input, kind))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        ex -> {
                            assertThat(ex.status()).isEqualTo(status);
                            assertThat(ex.error().code()).isEqualTo(code);
                            assertThat(ex.error().message()).isEqualTo(message);
                        });
    }
}

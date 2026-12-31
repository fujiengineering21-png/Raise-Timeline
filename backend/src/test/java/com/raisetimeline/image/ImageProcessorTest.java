package com.raisetimeline.image;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.raisetimeline.common.ApiException;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.util.Arrays;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

/** 画像を確かめて、作り直す（03 の R-304・5章、06 の R-606、N-08）。 */
class ImageProcessorTest {

    private final ImageProcessor processor = new ImageProcessor();

    @Test
    @DisplayName("JPEG・PNG・WebP は、どれも JPEG に作り直す")
    void acceptsJpegPngWebp() {
        for (byte[] input :
                new byte[][] {
                    TestImages.jpeg(30, 20),
                    TestImages.png(30, 20),
                    TestImages.webpLossless(),
                    TestImages.webpLossy()
                }) {
            byte[] output = processor.process(input, ImageKind.POST);
            assertThat(output).startsWith(0xff, 0xd8, 0xff);
            assertThat(TestImages.read(output).getWidth()).isPositive();
        }
    }

    @Test
    @DisplayName("GIF は断る。投稿とアイコンで文が違う")
    void rejectsGif() {
        byte[] gif = TestImages.gif(10, 10);
        assertRejected(
                gif,
                ImageKind.POST,
                HttpStatus.BAD_REQUEST,
                "INVALID_IMAGE",
                "画像は JPEG・PNG・WebP を選んでください");
        assertRejected(
                gif,
                ImageKind.ICON,
                HttpStatus.BAD_REQUEST,
                "INVALID_IMAGE",
                "画像は JPEG・PNG・WebP、5MBまでです");
    }

    @Test
    @DisplayName("頭だけ JPEG の、壊れた画像は断る")
    void rejectsBrokenImage() {
        byte[] broken = {(byte) 0xff, (byte) 0xd8, (byte) 0xff, 1, 2, 3, 4, 5};
        assertRejected(
                broken,
                ImageKind.POST,
                HttpStatus.BAD_REQUEST,
                "INVALID_IMAGE",
                "画像は JPEG・PNG・WebP を選んでください");
        assertRejected(new byte[0], ImageKind.POST, HttpStatus.BAD_REQUEST, "INVALID_IMAGE", null);
    }

    @Test
    @DisplayName("5MB を超えたら、中を見ずに 413 で断る")
    void rejectsOverFiveMegabytes() {
        byte[] big = Arrays.copyOf(TestImages.jpeg(10, 10), ImageProcessor.MAX_BYTES + 1);
        assertRejected(
                big, ImageKind.POST, HttpStatus.CONTENT_TOO_LARGE, "IMAGE_TOO_LARGE", "画像は5MBまでです");
        assertRejected(
                big,
                ImageKind.ICON,
                HttpStatus.CONTENT_TOO_LARGE,
                "IMAGE_TOO_LARGE",
                "画像は JPEG・PNG・WebP、5MBまでです");
    }

    @Test
    @DisplayName("縦か横が4096ピクセルを超えたら断る。4096 ちょうどは通す")
    void rejectsOver4096Pixels() {
        String message = "画像は縦横4096ピクセルまでです";
        for (ImageKind kind : ImageKind.values()) {
            assertRejected(
                    TestImages.png(4097, 1),
                    kind,
                    HttpStatus.BAD_REQUEST,
                    "IMAGE_TOO_BIG",
                    message);
            assertRejected(
                    TestImages.png(1, 4097),
                    kind,
                    HttpStatus.BAD_REQUEST,
                    "IMAGE_TOO_BIG",
                    message);
        }
        assertThat(processor.process(TestImages.png(4096, 1), ImageKind.POST)).isNotEmpty();
    }

    @Test
    @DisplayName("縦横は頭だけで確かめる（大きすぎる画像を全部開かない）")
    void checksSizeFromHeader() {
        assertRejected(
                TestImages.pngHeaderOnly(30000, 30000),
                ImageKind.POST,
                HttpStatus.BAD_REQUEST,
                "IMAGE_TOO_BIG",
                "画像は縦横4096ピクセルまでです");
    }

    @Test
    @DisplayName("投稿の画像は、横1600ピクセルまでに縮める。小さい画像は大きくしない")
    void shrinksPostImage() {
        BufferedImage wide =
                TestImages.read(processor.process(TestImages.png(2000, 1000), ImageKind.POST));
        assertThat(wide.getWidth()).isEqualTo(1600);
        assertThat(wide.getHeight()).isEqualTo(800);

        BufferedImage small =
                TestImages.read(processor.process(TestImages.png(300, 200), ImageKind.POST));
        assertThat(small.getWidth()).isEqualTo(300);
        assertThat(small.getHeight()).isEqualTo(200);
    }

    @Test
    @DisplayName("アイコンは、真ん中を正方形に切り取って400ピクセルにする")
    void cropsIconToCenterSquare() {
        BufferedImage icon =
                TestImages.read(processor.process(TestImages.threeBands(600, 300), ImageKind.ICON));
        assertThat(icon.getWidth()).isEqualTo(400);
        assertThat(icon.getHeight()).isEqualTo(400);
        // 左右の赤と青は切り落とされ、端まで緑になる
        assertThat(isGreen(icon.getRGB(2, 200))).isTrue();
        assertThat(isGreen(icon.getRGB(397, 200))).isTrue();
    }

    @Test
    @DisplayName("EXIF の向きを直し、位置情報などの EXIF は全部消す")
    void appliesOrientationAndRemovesExif() {
        byte[] input = TestImages.jpegWithOrientation(200, 100, 6);
        assertThat(TestImages.contains(input, TestImages.SECRET_IN_EXIF)).isTrue();

        byte[] output = processor.process(input, ImageKind.POST);
        BufferedImage image = TestImages.read(output);
        assertThat(image.getWidth()).isEqualTo(100);
        assertThat(image.getHeight()).isEqualTo(200);
        assertThat(TestImages.contains(output, "Exif")).isFalse();
        assertThat(TestImages.contains(output, TestImages.SECRET_IN_EXIF)).isFalse();
    }

    @Test
    @DisplayName("透明な所は、白にする（JPEG は透明を持てないため）")
    void fillsTransparencyWithWhite() {
        BufferedImage image =
                TestImages.read(
                        processor.process(TestImages.transparentPng(20, 20), ImageKind.POST));
        Color color = new Color(image.getRGB(10, 10));
        assertThat(color.getRed()).isGreaterThan(240);
        assertThat(color.getGreen()).isGreaterThan(240);
        assertThat(color.getBlue()).isGreaterThan(240);
    }

    private void assertRejected(
            byte[] input, ImageKind kind, HttpStatus status, String code, String message) {
        assertThatThrownBy(() -> processor.process(input, kind))
                .isInstanceOfSatisfying(
                        ApiException.class,
                        ex -> {
                            assertThat(ex.status()).isEqualTo(status);
                            assertThat(ex.error().code()).isEqualTo(code);
                            if (message != null) {
                                assertThat(ex.error().message()).isEqualTo(message);
                            }
                        });
    }

    private static boolean isGreen(int rgb) {
        Color color = new Color(rgb);
        return color.getGreen() > 200 && color.getRed() < 60 && color.getBlue() < 60;
    }
}

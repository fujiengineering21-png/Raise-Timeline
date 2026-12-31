package com.raisetimeline.image;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Arrays;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** WebP の中を読む部品（2026-12-31 の点検 H1）。壊れた形でも、例外を出さずに「使えない」と返す。 */
class WebpHeaderTest {

    @Test
    @DisplayName("中の絵だけの WebP は、その大きさを外の大きさとしても返す")
    void readsSimpleWebp() {
        WebpHeader.Info lossless = WebpHeader.read(TestImages.webpLossless()).orElseThrow();
        WebpHeader.Info lossy = WebpHeader.read(TestImages.webpLossy()).orElseThrow();

        assertThat(lossless.image()).isEqualTo(new WebpHeader.Size(1, 1));
        assertThat(lossless.matches()).isTrue();
        assertThat(lossy.image()).isEqualTo(new WebpHeader.Size(1, 1));
    }

    @Test
    @DisplayName("拡張形式は、外の大きさと中の大きさの両方を返す。透明度などのかたまりは飛ばす")
    void readsExtendedWebp() {
        byte[] data =
                TestWebp.riff(
                        TestWebp.vp8x(0x10, 64, 64),
                        TestWebp.chunk("ICCP", new byte[3]),
                        TestWebp.chunk("ALPH", new byte[4]),
                        TestWebp.vp8(4097, 16));

        WebpHeader.Info info = WebpHeader.read(data).orElseThrow();

        assertThat(info.canvas()).isEqualTo(new WebpHeader.Size(64, 64));
        assertThat(info.image()).isEqualTo(new WebpHeader.Size(4097, 16));
        assertThat(info.matches()).isFalse();
    }

    @Test
    @DisplayName("動く WebP は、印か、動く画像のかたまりがあれば使えない")
    void rejectsAnimation() {
        byte[] flagged =
                TestWebp.riff(
                        TestWebp.vp8x(TestWebp.ANIMATION_FLAG, 64, 64), TestWebp.vp8l(64, 64));
        byte[] framesOnly =
                TestWebp.riff(
                        TestWebp.vp8x(0, 64, 64),
                        TestWebp.anim(),
                        TestWebp.anmf(TestWebp.vp8l(64, 64), 64, 64));

        assertThat(WebpHeader.read(flagged)).isEmpty();
        assertThat(WebpHeader.read(framesOnly)).isEmpty();
    }

    @Test
    @DisplayName("絵のかたまりが2つあれば使えない。読む部品は2つ目も開くため（再点検の高）")
    void rejectsSecondImage() {
        byte[] losslessThenLossy =
                TestWebp.riff(
                        TestWebp.vp8x(0, 64, 64), TestWebp.vp8l(64, 64), TestWebp.vp8(4097, 16));
        byte[] lossyThenLossless =
                TestWebp.riff(
                        TestWebp.vp8x(0, 64, 64), TestWebp.vp8(64, 64), TestWebp.vp8l(4097, 64));
        byte[] simpleThenLossy = TestWebp.riff(TestWebp.vp8l(64, 64), TestWebp.vp8(4097, 16));
        byte[] alphaAfterImage =
                TestWebp.riff(
                        TestWebp.vp8x(0x10, 64, 64),
                        TestWebp.vp8(64, 64),
                        TestWebp.chunk("ALPH", new byte[4]));

        for (byte[] data :
                new byte[][] {
                    losslessThenLossy, lossyThenLossless, simpleThenLossy, alphaAfterImage
                }) {
            assertThat(WebpHeader.read(data)).isEmpty();
        }
    }

    @Test
    @DisplayName("透明度（ALPH）は、非可逆の絵の前に1つだけ。2つ以上あると、1つごとに絵全体の大きさで解かれるため（再点検の高）")
    void rejectsExtraAlpha() {
        byte[] twoAlphas =
                TestWebp.riff(
                        TestWebp.vp8x(0x10, 64, 64),
                        TestWebp.chunk("ALPH", new byte[4]),
                        TestWebp.chunk("ALPH", new byte[4]),
                        TestWebp.vp8(64, 64));
        byte[] alphaWithLossless =
                TestWebp.riff(
                        TestWebp.vp8x(0x10, 64, 64),
                        TestWebp.chunk("ALPH", new byte[4]),
                        TestWebp.vp8l(64, 64));

        assertThat(WebpHeader.read(twoAlphas)).isEmpty();
        assertThat(WebpHeader.read(alphaWithLossless)).isEmpty();
    }

    @Test
    @DisplayName("絵のあとの、大きさに関係ないかたまり（EXIF・XMP）は飛ばす")
    void skipsMetadataAfterImage() {
        byte[] data =
                TestWebp.riff(
                        TestWebp.vp8x(0, 64, 64),
                        TestWebp.vp8l(64, 64),
                        TestWebp.chunk("EXIF", new byte[3]),
                        TestWebp.chunk("XMP ", new byte[2]));

        WebpHeader.Info info = WebpHeader.read(data).orElseThrow();

        assertThat(info.image()).isEqualTo(new WebpHeader.Size(64, 64));
        assertThat(info.matches()).isTrue();
    }

    @Test
    @DisplayName("かたまりが途中で切れている・中の絵がない・頭の形が違うときは、使えない")
    void rejectsBrokenWebp() {
        byte[] whole = TestWebp.riff(TestWebp.vp8l(64, 64));
        byte[] cut = Arrays.copyOf(whole, whole.length - 20);
        byte[] noImage =
                TestWebp.riff(TestWebp.vp8x(0, 64, 64), TestWebp.chunk("EXIF", new byte[2]));
        byte[] lateExtended =
                TestWebp.riff(TestWebp.chunk("ICCP", new byte[2]), TestWebp.vp8x(0, 64, 64));
        byte[] shortHeader = TestWebp.riff(TestWebp.chunk("VP8X", new byte[4]));

        byte[] notKeyFrame = TestWebp.riff(TestWebp.vp8(64, 64));
        notKeyFrame[20] |= 0x01;
        byte[] badLosslessMark = TestWebp.riff(TestWebp.vp8l(64, 64));
        badLosslessMark[20] = 0x2e;
        byte[] badVersion = TestWebp.riff(TestWebp.vp8l(64, 64));
        badVersion[24] |= (byte) 0x20;

        for (byte[] data :
                new byte[][] {
                    cut,
                    noImage,
                    lateExtended,
                    shortHeader,
                    notKeyFrame,
                    badLosslessMark,
                    badVersion
                }) {
            assertThat(WebpHeader.read(data)).isEmpty();
        }
    }
}

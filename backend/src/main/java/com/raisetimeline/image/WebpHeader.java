package com.raisetimeline.image;

import java.nio.charset.StandardCharsets;
import java.util.Optional;

/**
 * WebP の中を読み、絵の本当の大きさを返す（2026-12-31 の点検 H1。03 の5章、06 の5章）。
 *
 * <p>WebP は「かたまり（チャンク）」でできている。拡張形式（VP8X）では、外から見える大きさ（キャンバス）と、
 * 中の絵のデータ（VP8・VP8L）の大きさを、別々に書ける。読む部品は、中の絵のかたまりを全部読み、非可逆の絵（VP8）は
 * かたまりに書いた大きさでメモリを取る。外の大きさや最初の絵だけを確かめると、小さく見せた大きな絵（開くと何GBも
 * 使う画像）を通してしまう。そこで、終わりまでかたまりを読み、中の大きさを自分で確かめる。
 *
 * <ul>
 *   <li>中の絵が見つからない・かたまりが途中で切れている：形が正しくない
 *   <li>中の絵が2つある：形が正しくない（止まった WebP の絵は1つだけ。再点検の高）
 *   <li>透明度（ALPH）が2つ以上・絵のあと・可逆の絵（VP8L）と一緒：形が正しくない（仕様では、非可逆の絵の前に
 *       1つだけ。読む部品は ALPH のたびに絵全体の大きさで解くので、たくさん並べると重くなる。再点検の高）
 *   <li>拡張形式で、外の大きさと中の大きさが違う：形が正しくない
 *   <li>動く WebP（アニメーション）：使えない
 * </ul>
 */
final class WebpHeader {

    /** 拡張形式の印のうち「動く画像」（WebP の仕様） */
    private static final int ANIMATION_FLAG = 0x02;

    private static final int RIFF_HEADER = 12;

    private static final int CHUNK_HEADER = 8;

    private WebpHeader() {}

    /** 絵の大きさ（ピクセル） */
    record Size(int width, int height) {}

    /**
     * 読んだ大きさ。
     *
     * @param image 中の絵の大きさ（読む部品は、この大きさで絵を作る）
     * @param canvas 外から見える大きさ。拡張形式でなければ image と同じ
     */
    record Info(Size image, Size canvas) {

        /** 外と中の大きさが同じか */
        boolean matches() {
            return image.equals(canvas);
        }
    }

    /**
     * 中の絵と外の大きさを読む。使えない WebP（形が正しくない・動く）なら空。
     *
     * @param data 先頭が RIFF・WEBP だと確かめたデータ
     */
    static Optional<Info> read(byte[] data) {
        int offset = RIFF_HEADER;
        Optional<Size> canvas = Optional.empty();
        Optional<Size> image = Optional.empty();
        boolean alpha = false;
        while (offset + CHUNK_HEADER <= data.length) {
            String name = new String(data, offset, 4, StandardCharsets.US_ASCII);
            long length = uint32(data, offset + 4);
            int payload = offset + CHUNK_HEADER;
            if (length > data.length - payload) {
                return Optional.empty();
            }
            int size = (int) length;
            switch (name) {
                case "VP8X" -> {
                    if (offset != RIFF_HEADER || size < 10 || isAnimated(data[payload])) {
                        return Optional.empty();
                    }
                    canvas =
                            Optional.of(
                                    new Size(
                                            1 + uint24(data, payload + 4),
                                            1 + uint24(data, payload + 7)));
                }
                case "ANIM", "ANMF" -> {
                    return Optional.empty();
                }
                case "VP8 ", "VP8L" -> {
                    // 2つ目の絵も読む部品が開くので、絵は1つだけにする
                    boolean isLossless = "VP8L".equals(name);
                    if (image.isPresent() || isLossless && alpha) {
                        return Optional.empty();
                    }
                    image = isLossless ? lossless(data, payload, size) : lossy(data, payload, size);
                    if (image.isEmpty()) {
                        return Optional.empty();
                    }
                }
                case "ALPH" -> {
                    // 透明度は、非可逆の絵の前に1つだけ置ける（WebP の仕様）
                    if (image.isPresent() || alpha) {
                        return Optional.empty();
                    }
                    alpha = true;
                }
                default -> {
                    // ICCP・EXIF・XMP など、絵の大きさに関係ないかたまりは飛ばす
                }
            }
            offset = payload + size + (size & 1);
        }
        return withCanvas(canvas, image);
    }

    private static boolean isAnimated(byte flags) {
        return (flags & ANIMATION_FLAG) != 0;
    }

    /** 中の絵の大きさに、外の大きさを添える（拡張形式でなければ、中と同じ）。 */
    private static Optional<Info> withCanvas(Optional<Size> canvas, Optional<Size> image) {
        return image.map(size -> new Info(size, canvas.orElse(size)));
    }

    /** 非可逆の絵（VP8）の頭。鍵の絵の印と、14ビットずつの横と縦。 */
    private static Optional<Size> lossy(byte[] data, int at, int size) {
        if (size < 10
                || (data[at] & 0x01) != 0
                || (data[at + 3] & 0xff) != 0x9d
                || data[at + 4] != 0x01
                || data[at + 5] != 0x2a) {
            return Optional.empty();
        }
        int width = uint16(data, at + 6) & 0x3fff;
        int height = uint16(data, at + 8) & 0x3fff;
        return width == 0 || height == 0 ? Optional.empty() : Optional.of(new Size(width, height));
    }

    /** 可逆の絵（VP8L）の頭。印 0x2f のあとに、14ビットずつの横と縦（どちらも1を引いた数）と、版。 */
    private static Optional<Size> lossless(byte[] data, int at, int size) {
        if (size < 5 || (data[at] & 0xff) != 0x2f) {
            return Optional.empty();
        }
        long bits = uint32(data, at + 1);
        if (((bits >>> 29) & 0x7) != 0) {
            return Optional.empty();
        }
        return Optional.of(new Size(1 + (int) (bits & 0x3fff), 1 + (int) ((bits >>> 14) & 0x3fff)));
    }

    private static int uint16(byte[] data, int at) {
        return (data[at] & 0xff) | (data[at + 1] & 0xff) << 8;
    }

    private static int uint24(byte[] data, int at) {
        return uint16(data, at) | (data[at + 2] & 0xff) << 16;
    }

    private static long uint32(byte[] data, int at) {
        return (uint24(data, at) | (long) (data[at + 3] & 0xff) << 24);
    }
}

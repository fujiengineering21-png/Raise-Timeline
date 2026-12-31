package com.raisetimeline.image;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;

/**
 * テストで使う WebP を、その場で組み立てる（2026-12-31 の点検 H1）。
 *
 * <p>WebP は、いくつかの「かたまり（チャンク）」でできている。拡張形式（VP8X）では、外から見える大きさ（キャンバス）と、
 * 中の絵のデータ（VP8・VP8L）の大きさを、別々に書ける。この2つが違う画像や、動く画像を作って確かめる。
 *
 * <p>絵は小さくする（上限の4096を少しだけ超える 4097×16 など）。開いても数MBで済む。
 */
final class TestWebp {

    /** 拡張形式の印のうち「動く画像」 */
    static final int ANIMATION_FLAG = 0x02;

    private TestWebp() {}

    /** かたまりを並べて、WebP のファイルにする。 */
    static byte[] riff(byte[]... chunks) {
        int size = 4;
        for (byte[] chunk : chunks) {
            size += chunk.length;
        }
        ByteBuffer out = ByteBuffer.allocate(8 + size).order(ByteOrder.LITTLE_ENDIAN);
        out.put(ascii("RIFF")).putInt(size).put(ascii("WEBP"));
        for (byte[] chunk : chunks) {
            out.put(chunk);
        }
        return out.array();
    }

    /** かたまり1つ（名前・長さ・中身。中身が奇数なら0を1つ足す）。 */
    static byte[] chunk(String fourCc, byte[] payload) {
        ByteBuffer out =
                ByteBuffer.allocate(8 + payload.length + (payload.length & 1))
                        .order(ByteOrder.LITTLE_ENDIAN);
        out.put(ascii(fourCc)).putInt(payload.length).put(payload);
        return out.array();
    }

    /** 拡張形式の頭（VP8X）。外から見える大きさ（キャンバス）を書く。 */
    static byte[] vp8x(int flags, int canvasWidth, int canvasHeight) {
        byte[] payload = new byte[10];
        payload[0] = (byte) flags;
        put24(payload, 4, canvasWidth - 1);
        put24(payload, 7, canvasHeight - 1);
        return chunk("VP8X", payload);
    }

    /**
     * 1色だけの、可逆圧縮の絵（VP8L）。色の符号が1つだけなので、絵の大きさによらず、データは数十バイトで済む。
     * 中身は WebP の仕様のとおり（変換なし・色の控えなし・符号は「1つだけの記号」の簡単な形）。
     */
    static byte[] vp8l(int width, int height) {
        Bits bits = new Bits();
        bits.put(0x2f, 8); // VP8L の印
        bits.put(width - 1, 14);
        bits.put(height - 1, 14);
        bits.put(0, 1); // 透明を使わない
        bits.put(0, 3); // 版は 0
        bits.put(0, 1); // 変換なし
        bits.put(0, 1); // 色の控えなし
        bits.put(0, 1); // 場所ごとの符号なし
        for (int i = 0; i < 3; i++) { // 緑・赤・青は、記号 0 だけ
            simpleCode(bits, 0);
        }
        simpleCode(bits, 255); // 透明度は 255 だけ
        simpleCode(bits, 0); // 距離は 0 だけ
        return chunk("VP8L", bits.done());
    }

    /**
     * 非可逆圧縮の絵（VP8）の頭と、0 だけの中身。読む部品は、中身が0でも、頭に書いた大きさで絵を作る。
     * 中身は 8KB だけにする（4097×16 なら、開いても数MB）。
     */
    static byte[] vp8(int width, int height) {
        byte[] payload = new byte[8 * 1024];
        int tag = (1 << 4) | (1000 << 5); // 鍵となる絵・表示する・最初の区切りの長さ
        payload[0] = (byte) tag;
        payload[1] = (byte) (tag >> 8);
        payload[2] = (byte) (tag >> 16);
        payload[3] = (byte) 0x9d;
        payload[4] = 0x01;
        payload[5] = 0x2a;
        payload[6] = (byte) width;
        payload[7] = (byte) (width >> 8);
        payload[8] = (byte) height;
        payload[9] = (byte) (height >> 8);
        return chunk("VP8 ", payload);
    }

    /** 動く画像の、くり返しの決まり（ANIM）。 */
    static byte[] anim() {
        return chunk("ANIM", new byte[6]);
    }

    /** 動く画像の1コマ（ANMF）。中に絵のかたまりを入れる。 */
    static byte[] anmf(byte[] frame, int width, int height) {
        ByteBuffer payload = ByteBuffer.allocate(16 + frame.length).order(ByteOrder.LITTLE_ENDIAN);
        payload.put(new byte[6]); // 置く場所（左上）
        byte[] size = new byte[6];
        put24(size, 0, width - 1);
        put24(size, 3, height - 1);
        payload.put(size);
        payload.put(new byte[] {100, 0, 0, 0}); // 表示する時間と、重ね方
        payload.put(frame);
        return chunk("ANMF", payload.array());
    }

    private static void simpleCode(Bits bits, int symbol) {
        bits.put(1, 1); // 簡単な形
        bits.put(0, 1); // 記号は1つ
        boolean wide = symbol > 1;
        bits.put(wide ? 1 : 0, 1);
        bits.put(symbol, wide ? 8 : 1);
    }

    private static void put24(byte[] target, int offset, int value) {
        target[offset] = (byte) value;
        target[offset + 1] = (byte) (value >> 8);
        target[offset + 2] = (byte) (value >> 16);
    }

    private static byte[] ascii(String text) {
        return text.getBytes(StandardCharsets.US_ASCII);
    }

    /** 小さい桁から順に、ビットを書き込む（VP8L の決まり）。 */
    private static final class Bits {

        private final ByteArrayOutputStream out = new ByteArrayOutputStream();

        private long pending;

        private int count;

        void put(long value, int width) {
            pending |= value << count;
            count += width;
            while (count >= 8) {
                out.write((int) (pending & 0xff));
                pending >>>= 8;
                count -= 8;
            }
        }

        /** 残りを書き出す。読む部品は先読みするので、うしろに0を足しておく。 */
        byte[] done() {
            if (count > 0) {
                out.write((int) (pending & 0xff));
            }
            out.writeBytes(new byte[16]);
            return out.toByteArray();
        }
    }
}

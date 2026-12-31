package com.raisetimeline.image;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.zip.CRC32;
import javax.imageio.ImageIO;

/**
 * テストで使う画像を、その場で作る（ファイルは置かない）。
 *
 * <p>WebP は Java では書き出せないので、よく知られた 1×1 の WebP（Modernizr の判定用）を使う。
 */
public final class TestImages {

    private static final String WEBP_LOSSLESS = "UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==";

    private static final String WEBP_LOSSY =
            "UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA";

    /** EXIF に入れておく、位置情報の代わりの文字。作り直したあとに残っていないことを確かめる。 */
    public static final String SECRET_IN_EXIF = "RAISE-GPS-35.6812-139.7671";

    private TestImages() {}

    /** 1×1 の WebP（可逆圧縮）。 */
    public static byte[] webpLossless() {
        return Base64.getDecoder().decode(WEBP_LOSSLESS);
    }

    /** 1×1 の WebP（非可逆圧縮）。 */
    public static byte[] webpLossy() {
        return Base64.getDecoder().decode(WEBP_LOSSY);
    }

    public static BufferedImage solid(int width, int height, Color color) {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = image.createGraphics();
        g.setColor(color);
        g.fillRect(0, 0, width, height);
        g.dispose();
        return image;
    }

    public static byte[] png(int width, int height) {
        return write(solid(width, height, Color.ORANGE), "png");
    }

    public static byte[] jpeg(int width, int height) {
        return write(solid(width, height, Color.ORANGE), "jpeg");
    }

    public static byte[] gif(int width, int height) {
        return write(solid(width, height, Color.ORANGE), "gif");
    }

    /** 左の4分の1が赤、真ん中の半分が緑、右の4分の1が青の PNG。 */
    public static byte[] threeBands(int width, int height) {
        BufferedImage image = solid(width, height, Color.GREEN);
        Graphics2D g = image.createGraphics();
        g.setColor(Color.RED);
        g.fillRect(0, 0, width / 4, height);
        g.setColor(Color.BLUE);
        g.fillRect(width - width / 4, 0, width / 4, height);
        g.dispose();
        return write(image, "png");
    }

    /** 全部が透明の PNG。 */
    public static byte[] transparentPng(int width, int height) {
        return write(new BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB), "png");
    }

    /**
     * 頭（IHDR）だけの PNG。縦横は大きいが、絵の中身はない。
     * 全部を開かずに、頭の縦横だけで断れるかを確かめるのに使う。
     */
    public static byte[] pngHeaderOnly(int width, int height) {
        ByteBuffer ihdr = ByteBuffer.allocate(13);
        ihdr.putInt(width).putInt(height).put((byte) 8).put((byte) 2);
        ihdr.put((byte) 0).put((byte) 0).put((byte) 0);
        byte[] type = "IHDR".getBytes(StandardCharsets.US_ASCII);
        CRC32 crc = new CRC32();
        crc.update(type);
        crc.update(ihdr.array());
        ByteBuffer png = ByteBuffer.allocate(8 + 4 + 4 + 13 + 4);
        png.put(new byte[] {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'});
        png.putInt(13).put(type).put(ihdr.array()).putInt((int) crc.getValue());
        return png.array();
    }

    /**
     * 向き（EXIF の Orientation）の入った JPEG。6 は「右へ90度まわして見る」。
     * EXIF には位置情報の代わりの文字（{@link #SECRET_IN_EXIF}）も入れる。
     */
    public static byte[] jpegWithOrientation(int width, int height, int orientation) {
        byte[] jpeg = jpeg(width, height);
        // JFIF の APP0 は SOI のすぐ後ろにないと読めないので、APP1（EXIF）は APP0 の後ろに入れる
        int app0Length = ((jpeg[4] & 0xff) << 8) | (jpeg[5] & 0xff);
        int insertAt = 4 + app0Length;
        byte[] app1 = exifSegment(orientation);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.write(jpeg, 0, insertAt);
        out.write(app1, 0, app1.length);
        out.write(jpeg, insertAt, jpeg.length - insertAt);
        return out.toByteArray();
    }

    private static byte[] exifSegment(int orientation) {
        byte[] secret = SECRET_IN_EXIF.getBytes(StandardCharsets.US_ASCII);
        // TIFF の頭（大きい桁が先）＋ IFD0（項目1つ：Orientation）＋ 次の IFD なし ＋ 位置情報の代わりの文字
        ByteBuffer tiff = ByteBuffer.allocate(8 + 2 + 12 + 4 + secret.length);
        tiff.put(new byte[] {'M', 'M', 0, 0x2a}).putInt(8);
        tiff.putShort((short) 1);
        tiff.putShort((short) 0x0112).putShort((short) 3).putInt(1);
        tiff.putShort((short) orientation).putShort((short) 0);
        tiff.putInt(0);
        tiff.put(secret);
        byte[] header = "Exif\0\0".getBytes(StandardCharsets.US_ASCII);
        int length = 2 + header.length + tiff.capacity();
        ByteBuffer segment = ByteBuffer.allocate(2 + length);
        segment.put((byte) 0xff).put((byte) 0xe1).putShort((short) length);
        segment.put(header).put(tiff.array());
        return segment.array();
    }

    public static BufferedImage read(byte[] data) {
        try {
            BufferedImage image = ImageIO.read(new ByteArrayInputStream(data));
            if (image == null) {
                throw new IllegalStateException("画像として読めません");
            }
            return image;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    public static boolean contains(byte[] data, String text) {
        byte[] needle = text.getBytes(StandardCharsets.US_ASCII);
        outer:
        for (int i = 0; i + needle.length <= data.length; i++) {
            for (int j = 0; j < needle.length; j++) {
                if (data[i + j] != needle[j]) {
                    continue outer;
                }
            }
            return true;
        }
        return false;
    }

    private static byte[] write(BufferedImage image, String format) {
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            if (!ImageIO.write(image, format, out)) {
                throw new IllegalStateException(format + " を書き出せません");
            }
            return out.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}

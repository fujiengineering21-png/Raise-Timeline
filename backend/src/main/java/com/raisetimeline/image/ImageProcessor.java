package com.raisetimeline.image;

import com.raisetimeline.common.ApiException;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.Iterator;
import java.util.Optional;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.ImageOutputStream;
import javax.imageio.stream.MemoryCacheImageInputStream;
import javax.imageio.stream.MemoryCacheImageOutputStream;
import net.coobird.thumbnailator.Thumbnails;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * 届いた画像を確かめて、作り直す（03 の R-304・5章、06 の R-606、非機能要件 N-08・N-19）。
 *
 * <ol>
 *   <li>5MB を超えたら、中を見ずに断る（413）
 *   <li>形式は、ファイルの中身の先頭で確かめる（拡張子や Content-Type は信じない）
 *   <li>縦横は、画像の頭だけを読んで確かめる。4096 を超えたら、全部を開かずに断る
 *   <li>EXIF の向きを直す（スマホの写真が横倒しにならないように）
 *   <li>投稿は横1600ピクセルまでに縮める。アイコンは真ん中を正方形に切って400ピクセルにする
 *   <li>JPEG（品質0.85）で作り直す。位置情報などの EXIF は、作り直すと全部消える。透明な所は白にする
 * </ol>
 */
@Component
public class ImageProcessor {

    /** 届く画像の大きさの上限（5MB。03・06 の5章）。画面の上限と同じ。 */
    public static final int MAX_BYTES = 5 * 1024 * 1024;

    /** 縦横の上限（2026-12-30 に決めた。投稿とアイコンの両方）。 */
    public static final int MAX_SIDE = 4096;

    static final int POST_MAX_WIDTH = 1600;

    static final int ICON_SIDE = 400;

    static final String TOO_BIG_MESSAGE = "画像は縦横4096ピクセルまでです";

    private static final float JPEG_QUALITY = 0.85f;

    private static final byte[] PNG_SIGNATURE = {
        (byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'
    };

    static {
        // 一時ファイルを作らず、メモリの中だけで読み書きする（画像は5MBまでなので足りる）
        ImageIO.setUseCache(false);
        // WebP を読む部品（TwelveMonkeys）を、確実に見つけさせる
        ImageIO.scanForPlugins();
    }

    /** 画像を確かめて、JPEG に作り直す。断るときは、種類ごとの文の ApiException を投げる。 */
    public byte[] process(byte[] data, ImageKind kind) {
        if (data.length > MAX_BYTES) {
            throw new ApiException(
                    HttpStatus.CONTENT_TOO_LARGE, "IMAGE_TOO_LARGE", kind.tooLargeMessage());
        }
        String format = formatOf(data).orElseThrow(() -> invalid(kind));
        checkSize(data, format, kind);
        BufferedImage fitted;
        try {
            BufferedImage oriented = decode(data);
            fitted = kind == ImageKind.ICON ? centerSquare(oriented) : fitWidth(oriented);
        } catch (IOException | RuntimeException e) {
            throw invalid(kind);
        }
        return toJpeg(onWhite(fitted));
    }

    /** ファイルの先頭の印で、形式を見分ける。JPEG・PNG・WebP 以外は空。 */
    static Optional<String> formatOf(byte[] data) {
        if (startsWith(data, 0, (byte) 0xff, (byte) 0xd8, (byte) 0xff)) {
            return Optional.of("jpeg");
        }
        if (startsWith(data, 0, PNG_SIGNATURE)) {
            return Optional.of("png");
        }
        if (startsWith(data, 0, (byte) 'R', (byte) 'I', (byte) 'F', (byte) 'F')
                && startsWith(data, 8, (byte) 'W', (byte) 'E', (byte) 'B', (byte) 'P')) {
            return Optional.of("webp");
        }
        return Optional.empty();
    }

    private static boolean startsWith(byte[] data, int offset, byte... prefix) {
        if (data.length < offset + prefix.length) {
            return false;
        }
        for (int i = 0; i < prefix.length; i++) {
            if (data[offset + i] != prefix[i]) {
                return false;
            }
        }
        return true;
    }

    /** 画像の頭だけを読んで、縦横を確かめる。絵の中身はまだ開かない。 */
    private static void checkSize(byte[] data, String format, ImageKind kind) {
        Iterator<ImageReader> readers = ImageIO.getImageReadersByFormatName(format);
        if (!readers.hasNext()) {
            throw invalid(kind);
        }
        ImageReader reader = readers.next();
        int width;
        int height;
        try (ImageInputStream in =
                new MemoryCacheImageInputStream(new ByteArrayInputStream(data))) {
            reader.setInput(in, true, true);
            width = reader.getWidth(0);
            height = reader.getHeight(0);
        } catch (IOException | RuntimeException e) {
            throw invalid(kind);
        } finally {
            reader.dispose();
        }
        if (width > MAX_SIDE || height > MAX_SIDE) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "IMAGE_TOO_BIG", TOO_BIG_MESSAGE);
        }
    }

    /** 絵を開き、EXIF の向きのとおりにまわす。 */
    private static BufferedImage decode(byte[] data) throws IOException {
        return Thumbnails.of(new ByteArrayInputStream(data))
                .scale(1.0)
                .useExifOrientation(true)
                .asBufferedImage();
    }

    /** 投稿の画像。横が1600を超えるときだけ、縦横の比を変えずに縮める。 */
    private static BufferedImage fitWidth(BufferedImage image) throws IOException {
        if (image.getWidth() <= POST_MAX_WIDTH) {
            return image;
        }
        return Thumbnails.of(image).width(POST_MAX_WIDTH).asBufferedImage();
    }

    /** アイコン。真ん中を正方形に切り取り、400ピクセル四方にする。 */
    private static BufferedImage centerSquare(BufferedImage image) throws IOException {
        int side = Math.min(image.getWidth(), image.getHeight());
        BufferedImage square =
                image.getSubimage(
                        (image.getWidth() - side) / 2, (image.getHeight() - side) / 2, side, side);
        return Thumbnails.of(square).forceSize(ICON_SIDE, ICON_SIDE).asBufferedImage();
    }

    /** 白い下地に描く。JPEG は透明を持てないので、透明な所は白になる。 */
    private static BufferedImage onWhite(BufferedImage image) {
        BufferedImage rgb =
                new BufferedImage(image.getWidth(), image.getHeight(), BufferedImage.TYPE_INT_RGB);
        Graphics2D g = rgb.createGraphics();
        try {
            g.setColor(Color.WHITE);
            g.fillRect(0, 0, rgb.getWidth(), rgb.getHeight());
            g.drawImage(image, 0, 0, null);
        } finally {
            g.dispose();
        }
        return rgb;
    }

    /** JPEG に書き出す。もとの画像の EXIF（位置情報など）は渡さないので、何も残らない。 */
    private static byte[] toJpeg(BufferedImage rgb) {
        ImageWriter writer = ImageIO.getImageWritersByFormatName("jpeg").next();
        ImageWriteParam param = writer.getDefaultWriteParam();
        param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
        param.setCompressionQuality(JPEG_QUALITY);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (ImageOutputStream stream = new MemoryCacheImageOutputStream(out)) {
            writer.setOutput(stream);
            writer.write(null, new IIOImage(rgb, null, null), param);
        } catch (IOException e) {
            throw new UncheckedIOException("JPEG を書き出せませんでした", e);
        } finally {
            writer.dispose();
        }
        return out.toByteArray();
    }

    private static ApiException invalid(ImageKind kind) {
        return new ApiException(HttpStatus.BAD_REQUEST, "INVALID_IMAGE", kind.invalidMessage());
    }
}

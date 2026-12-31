package com.raisetimeline.image;

import com.raisetimeline.common.ApiException;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Duration;
import java.util.Iterator;
import java.util.Optional;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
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
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * 届いた画像を確かめて、作り直す（03 の R-304・5章、06 の R-606、非機能要件 N-08・N-19）。
 *
 * <ol>
 *   <li>5MB を超えたら、中を見ずに断る（413）
 *   <li>形式は、ファイルの中身の先頭で確かめる（拡張子や Content-Type は信じない）
 *   <li>縦横は、画像の頭だけを読んで確かめる。4096 を超えたら、全部を開かずに断る。WebP は、外から見える
 *       大きさに加えて、中の絵の大きさも確かめる。動く WebP は断る（{@link WebpHeader}。2026-12-31 の点検 H1）
 *   <li>重い作り直し（開く・縮める・書き出す）は、サーバー1台につき同時に2件まで。空かなければ10秒待ち、それでも空かなければ
 *       503 で断る（大きな画像が重なって、メモリが足りなくなるのを防ぐ。点検 M1）
 *   <li>EXIF の向きを直す（スマホの写真が横倒しにならないように）
 *   <li>投稿は横1600ピクセルまでに縮める。アイコンは真ん中を正方形に切って400ピクセルにする
 *   <li>JPEG（品質0.85）で作り直す。位置情報などの EXIF は、作り直すと全部消える。透明な所は白にする
 * </ol>
 *
 * <p>開けない画像は、原因をログに残して 400 にする。開けたあとの失敗（縮める・書き出す）はサーバーの不具合なので、
 * 400 にせず、共通の所で 500 にしてログに残す（点検 L6）。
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

    /** 同時に作り直せる数（点検 M1） */
    static final int MAX_CONCURRENT = 2;

    /**
     * 順番を待つ時間。S3 に置く時間（{@link S3ImageStorage} の30秒）と合わせても、画面が待つ60秒より短くする
     * （点検 M2。画像を送る時間は入れていない）
     */
    static final Duration MAX_WAIT = Duration.ofSeconds(10);

    private static final Logger log = LoggerFactory.getLogger(ImageProcessor.class);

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

    private final Semaphore permits;

    private final Duration wait;

    public ImageProcessor() {
        this(new Semaphore(MAX_CONCURRENT, true), MAX_WAIT);
    }

    /** テストで、順番の札と待つ時間を替えるための入口。 */
    ImageProcessor(Semaphore permits, Duration wait) {
        this.permits = permits;
        this.wait = wait;
    }

    /** 画像を確かめて、JPEG に作り直す。断るときは、種類ごとの文の ApiException を投げる。 */
    public byte[] process(byte[] data, ImageKind kind) {
        if (data.length > MAX_BYTES) {
            throw new ApiException(
                    HttpStatus.CONTENT_TOO_LARGE, "IMAGE_TOO_LARGE", kind.tooLargeMessage());
        }
        String format = formatOf(data).orElseThrow(() -> invalid(kind));
        checkSize(data, format, kind);
        acquire();
        try {
            BufferedImage oriented = open(data, format, kind);
            return toJpeg(onWhite(resize(oriented, kind)));
        } finally {
            permits.release();
        }
    }

    /** 作り直しの順番を待つ。待っても空かなければ 503（画面は「画像を保存できませんでした」と出す）。 */
    private void acquire() {
        try {
            if (permits.tryAcquire(wait.toMillis(), TimeUnit.MILLISECONDS)) {
                return;
            }
            log.warn("画像の作り直しが混んでいて、{} 秒待っても順番が来ませんでした", wait.toSeconds());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            log.warn("画像の作り直しの順番を待つ間に、止められました");
        }
        throw new ApiException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "IMAGE_SAVE_FAILED",
                ImageService.SAVE_FAILED_MESSAGE);
    }

    /** 絵を開く。開けないのは、届いた画像の問題（壊れている・読めない形）なので 400。原因はログに残す。 */
    private static BufferedImage open(byte[] data, String format, ImageKind kind) {
        try {
            return decode(data);
        } catch (IOException | RuntimeException e) {
            logRejected("画像を開けませんでした", format, data, e);
            throw invalid(kind);
        }
    }

    /**
     * 届いた画像を断った訳を残す。WARN には例外の種類と文だけを出し、全文（スタック）は DEBUG にする。
     * 壊れた画像をたくさん送られても、ログがふくらまないように（再点検の低）。
     */
    private static void logRejected(String what, String format, byte[] data, Exception e) {
        log.warn("{}（形式 {}、{} バイト）：{}", what, format, data.length, e.toString());
        log.debug("{}：全文", what, e);
    }

    /** 大きさを整える。開けた絵で失敗するのはサーバーの不具合なので、400 にしない（共通の所で 500 にする）。 */
    private BufferedImage resize(BufferedImage image, ImageKind kind) {
        try {
            return fit(image, kind);
        } catch (IOException e) {
            throw new IllegalStateException("画像の大きさを整えられませんでした", e);
        }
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

    /** 画像の頭だけを読んで、縦横を確かめる。絵の中身はまだ開かない。WebP は中の絵の大きさも確かめる。 */
    private static void checkSize(byte[] data, String format, ImageKind kind) {
        if ("webp".equals(format)) {
            checkWebp(data, kind);
        }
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
            logRejected("画像の縦横を読めませんでした", format, data, e);
            throw invalid(kind);
        } finally {
            reader.dispose();
        }
        checkSides(width, height);
    }

    /**
     * WebP の中の絵の大きさを確かめる（点検 H1）。動く・形が正しくない WebP は形式の誤り、中の絵が4096を超えたら
     * 大きすぎ、外から見える大きさと中の絵の大きさが違えば形式の誤りにする。
     */
    private static void checkWebp(byte[] data, ImageKind kind) {
        WebpHeader.Info info =
                WebpHeader.read(data)
                        .orElseThrow(() -> {
                            log.warn("使えない WebP です（動く画像か、形が正しくない。{} バイト）", data.length);
                            return invalid(kind);
                        });
        checkSides(info.image().width(), info.image().height());
        if (!info.matches()) {
            log.warn("WebP の外の大きさ {} と、中の絵の大きさ {} が違います", info.canvas(), info.image());
            throw invalid(kind);
        }
    }

    private static void checkSides(int width, int height) {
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

    /** 種類ごとの大きさにする（投稿は横1600まで、アイコンは400の正方形）。 */
    BufferedImage fit(BufferedImage image, ImageKind kind) throws IOException {
        return kind == ImageKind.ICON ? centerSquare(image) : fitWidth(image);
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

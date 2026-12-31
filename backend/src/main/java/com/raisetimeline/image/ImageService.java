package com.raisetimeline.image;

import com.raisetimeline.common.ApiException;
import java.io.IOException;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

/**
 * 画像を作り直して置く・消す・URL を作る（投稿の画像とアイコンで共通）。
 *
 * <p>置くのに失敗したら 503 にする。呼ぶ側は、そのまま止まるので、投稿やプロフィールは保存されない（03・06 の6章）。
 * 消すのに失敗しても、例外にしない。画面の操作は終わっているので、ログに残すだけにする。
 */
@Service
public class ImageService implements ImageUrls {

    static final String SAVE_FAILED_MESSAGE = "画像を保存できませんでした。もう一度お試しください";

    static final String BOTH_CHANGES_MESSAGE = "画像を付けるのと外すのは、一緒にできません";

    private static final Logger log = LoggerFactory.getLogger(ImageService.class);

    private final ImageProcessor processor;

    private final ImageStorage storage;

    public ImageService(ImageProcessor processor, ImageStorage storage) {
        this.processor = processor;
        this.storage = storage;
    }

    /** 画像が届いたか。空のファイルは、届かなかったのと同じにする。 */
    public static boolean isPresent(MultipartFile file) {
        return file != null && !file.isEmpty();
    }

    /**
     * 画像を付ける（差し替える）頼みか。付けるのと外すのを同時に頼まれたら、400 で断る。
     *
     * @param remove 外す頼み（removeImage・removeIcon）
     */
    public static boolean isReplacing(MultipartFile file, boolean remove) {
        boolean replace = isPresent(file);
        if (replace && remove) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_BODY", BOTH_CHANGES_MESSAGE);
        }
        return replace;
    }

    /** 画像を確かめて作り直し、S3 に置いて、キーを返す。 */
    public String save(MultipartFile file, ImageKind kind) {
        byte[] jpeg = processor.process(read(file), kind);
        String key = kind.newKey();
        try {
            storage.put(key, jpeg);
        } catch (RuntimeException e) {
            log.warn("画像を置けませんでした（キー {}）", key, e);
            throw new ApiException(
                    HttpStatus.SERVICE_UNAVAILABLE, "IMAGE_SAVE_FAILED", SAVE_FAILED_MESSAGE);
        }
        return key;
    }

    /** 画像を消す。キーが null なら何もしない。失敗しても例外にしない。 */
    public void deleteQuietly(String key) {
        if (key == null) {
            return;
        }
        try {
            storage.delete(key);
        } catch (RuntimeException e) {
            log.warn("画像を消せませんでした。S3 に残っています（キー {}）", key, e);
        }
    }

    /**
     * データベースの操作（work）が失敗したら、先に S3 に置いた画像を消してから、失敗を伝える。
     * 置いた画像がなければ（uploadedKey が null）、消さずに伝える。
     */
    public <T> T removingOnFailure(String uploadedKey, Supplier<T> work) {
        try {
            return work.get();
        } catch (RuntimeException e) {
            deleteQuietly(uploadedKey);
            throw e;
        }
    }

    /**
     * キーから URL を作る。作れないとき（鍵を取り直せないなど）は null にして、ログに残す。
     * 1枚の画像のために、タイムライン全体を失敗にしないため。
     */
    @Override
    public String urlOf(String key) {
        if (key == null) {
            return null;
        }
        try {
            return storage.url(key);
        } catch (RuntimeException e) {
            log.warn("画像の URL を作れませんでした（キー {}）", key, e);
            return null;
        }
    }

    private static byte[] read(MultipartFile file) {
        try {
            return file.getBytes();
        } catch (IOException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_BODY", "送られた内容の形が正しくありません");
        }
    }
}

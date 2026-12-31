package com.raisetimeline.image;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * テスト用の、画像の置き場所の偽物。S3 にはつながず、メモリに置くだけ（自動テストは本物の S3 を使わない）。
 *
 * <p>URL は本物と同じく、キーから計算で作る。失敗のときの動きも試せるように、置く・消すを失敗させられる。
 */
public final class FakeImageStorage implements ImageStorage {

    public static final String URL_PREFIX = "https://images.test/";

    private final Map<String, byte[]> objects = new ConcurrentHashMap<>();

    private final List<String> deleted = new CopyOnWriteArrayList<>();

    private volatile boolean failPuts;

    private volatile boolean failDeletes;

    private volatile boolean failUrls;

    /** キーから作る URL（本物の署名付き URL の代わり）。 */
    public static String urlOf(String key) {
        return URL_PREFIX + key + "?X-Amz-Expires=900";
    }

    @Override
    public void put(String key, byte[] jpeg) {
        if (failPuts) {
            throw new ImageStorageException("テストで置くのを失敗させた", null);
        }
        objects.put(key, jpeg.clone());
    }

    @Override
    public void delete(String key) {
        deleted.add(key);
        if (failDeletes) {
            throw new ImageStorageException("テストで消すのを失敗させた", null);
        }
        objects.remove(key);
    }

    @Override
    public String url(String key) {
        if (failUrls) {
            throw new ImageStorageException("テストで URL を作るのを失敗させた", null);
        }
        return urlOf(key);
    }

    /** 今置いてある画像のキー。 */
    public Set<String> keys() {
        return Set.copyOf(objects.keySet());
    }

    public Optional<byte[]> bytes(String key) {
        return Optional.ofNullable(objects.get(key)).map(byte[]::clone);
    }

    /** 消そうとしたキー（失敗したものも入る）。 */
    public List<String> deletedKeys() {
        return List.copyOf(deleted);
    }

    public void failPuts(boolean fail) {
        failPuts = fail;
    }

    public void failDeletes(boolean fail) {
        failDeletes = fail;
    }

    public void failUrls(boolean fail) {
        failUrls = fail;
    }

    /** テストごとに、空で失敗しない状態に戻す。 */
    public void reset() {
        objects.clear();
        deleted.clear();
        failPuts = false;
        failDeletes = false;
        failUrls = false;
    }
}

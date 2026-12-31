package com.raisetimeline.image;

/**
 * 画像の置き場所（本番と開発は S3。自動テストは偽物）。
 *
 * <p>キーは {@link ImageKind} が作る。失敗したら {@link ImageStorageException} を投げる。
 */
public interface ImageStorage {

    /** JPEG の画像を、キーの場所に置く。 */
    void put(String key, byte[] jpeg);

    /** キーの画像を消す。もうなくても、失敗にしない。 */
    void delete(String key);

    /**
     * 画像を読むための、期限付きの URL（署名付き URL）。
     *
     * <p>S3 にもデータベースにも聞かず、計算だけで作る（一覧の件数だけ通信しない。N+1 を起こさない）。
     */
    String url(String key);
}

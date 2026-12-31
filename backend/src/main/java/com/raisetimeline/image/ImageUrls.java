package com.raisetimeline.image;

/** 画像のキーから、画面に返す URL を作る（投稿の画像・アイコン）。 */
@FunctionalInterface
public interface ImageUrls {

    /** キーが null なら null（画像なし。アイコンなら、画面は人型のアイコンを出す）。 */
    String urlOf(String key);
}

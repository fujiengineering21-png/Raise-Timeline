package com.raisetimeline.image;

import java.util.UUID;

/**
 * 画像の種類（投稿の画像とアイコン）。置く場所と、断るときの文が違う（03・06 の6章）。
 *
 * <p>S3 のキーは {@code posts/<UUID>.jpg} か {@code icons/<UUID>.jpg}。アプリのロールは、この2つの場所の中だけを扱える。
 */
public enum ImageKind {
    /** 投稿の画像（03 の R-304）。横は1600ピクセルまでに縮める（大きくはしない）。 */
    POST("posts/", Messages.POST_INVALID, Messages.POST_TOO_LARGE),

    /** アイコン（06 の R-606）。真ん中を正方形に切り取って、400ピクセル四方にする。 */
    ICON("icons/", Messages.ICON_INVALID, Messages.ICON_INVALID);

    private final String folder;

    private final String invalidMessage;

    private final String tooLargeMessage;

    ImageKind(String folder, String invalidMessage, String tooLargeMessage) {
        this.folder = folder;
        this.invalidMessage = invalidMessage;
        this.tooLargeMessage = tooLargeMessage;
    }

    /** 新しい画像のキー。毎回ちがう名前にする（同じ名前に上書きしない）。 */
    String newKey() {
        return folder + UUID.randomUUID() + ".jpg";
    }

    /** 形式が違う・読めないときの文（400）。 */
    public String invalidMessage() {
        return invalidMessage;
    }

    /** 5MB を超えたときの文（413）。 */
    public String tooLargeMessage() {
        return tooLargeMessage;
    }

    /** 文（03 の6章、06 の6章。アイコンは形式と大きさで同じ文。2026-12-30 に決めた）。 */
    private static final class Messages {

        static final String POST_INVALID = "画像は JPEG・PNG・WebP を選んでください";

        static final String POST_TOO_LARGE = "画像は5MBまでです";

        static final String ICON_INVALID = "画像は JPEG・PNG・WebP、5MBまでです";
    }
}

package com.raisetimeline.image;

/** 画像の置き場所（S3）の失敗。つながらない・断られたなど。 */
public class ImageStorageException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public ImageStorageException(String message, Throwable cause) {
        super(message, cause);
    }
}

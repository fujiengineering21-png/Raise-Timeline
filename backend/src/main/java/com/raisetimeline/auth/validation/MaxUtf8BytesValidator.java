package com.raisetimeline.auth.validation;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import java.nio.charset.StandardCharsets;

/** {@link MaxUtf8Bytes} の中身。 */
public class MaxUtf8BytesValidator implements ConstraintValidator<MaxUtf8Bytes, String> {

    private int max;

    @Override
    public void initialize(MaxUtf8Bytes annotation) {
        max = annotation.value();
    }

    @Override
    public boolean isValid(String value, ConstraintValidatorContext context) {
        return value == null || fits(value, max);
    }

    /** UTF-8 にしたとき、max バイトに収まるか。ログインでも同じ数え方を使う。 */
    public static boolean fits(String value, int max) {
        return value.getBytes(StandardCharsets.UTF_8).length <= max;
    }
}

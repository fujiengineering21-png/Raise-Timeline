package com.raisetimeline.auth.validation;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import java.util.Set;

/** {@link HasVisibleChar} の中身。 */
public class HasVisibleCharValidator implements ConstraintValidator<HasVisibleChar, String> {

    /**
     * 文字の種類は「文字」だが、何も見えない字（ハングルの埋め字・点字の空白など）。
     * 見えない名前を作る悪用でよく使われるので、空白と同じに扱う。
     */
    private static final Set<Integer> BLANK_LOOKING =
            Set.of(0x115F, 0x1160, 0x3164, 0xFFA0, 0x2800);

    @Override
    public boolean isValid(String value, ConstraintValidatorContext context) {
        return value == null || value.isEmpty() || value.codePoints().anyMatch(this::isVisible);
    }

    private boolean isVisible(int codePoint) {
        if (Character.isWhitespace(codePoint) || Character.isSpaceChar(codePoint)) {
            return false;
        }
        int type = Character.getType(codePoint);
        // FORMAT は、ゼロ幅の空白（U+200B）・ゼロ幅の結合子（U+200D）・BOM（U+FEFF）など
        if (type == Character.FORMAT || type == Character.CONTROL) {
            return false;
        }
        return !BLANK_LOOKING.contains(codePoint);
    }
}

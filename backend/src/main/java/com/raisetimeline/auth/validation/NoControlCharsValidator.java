package com.raisetimeline.auth.validation;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

/**
 * {@link NoControlChars} の中身。Unicode の「制御文字」（Cc）が1つでもあれば断る。
 * allowLineBreaks のときは、改行（LF）とタブだけを通す。CR は、本文を整えるときに LF へ直してある。
 */
public class NoControlCharsValidator implements ConstraintValidator<NoControlChars, String> {

    private boolean allowLineBreaks;

    @Override
    public void initialize(NoControlChars annotation) {
        allowLineBreaks = annotation.allowLineBreaks();
    }

    @Override
    public boolean isValid(String value, ConstraintValidatorContext context) {
        return value == null || value.codePoints().noneMatch(this::isForbidden);
    }

    private boolean isForbidden(int codePoint) {
        if (allowLineBreaks && (codePoint == '\n' || codePoint == '\t')) {
            return false;
        }
        return Character.isISOControl(codePoint);
    }
}

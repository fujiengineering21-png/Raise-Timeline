package com.raisetimeline.auth.validation;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

/** {@link NoControlChars} の中身。Unicode の「制御文字」（Cc）が1つでもあれば断る。 */
public class NoControlCharsValidator implements ConstraintValidator<NoControlChars, String> {

    @Override
    public boolean isValid(String value, ConstraintValidatorContext context) {
        return value == null || value.codePoints().noneMatch(Character::isISOControl);
    }
}

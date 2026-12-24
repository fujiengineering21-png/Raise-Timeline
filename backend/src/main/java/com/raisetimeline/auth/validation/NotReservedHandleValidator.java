package com.raisetimeline.auth.validation;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import java.util.Set;

/** {@link NotReservedHandle} の中身。 */
public class NotReservedHandleValidator implements ConstraintValidator<NotReservedHandle, String> {

    /** 画面の住所（/login・/users/… など）と API の住所の言葉。機能定義書 01 の5章の例と同じ。 */
    static final Set<String> RESERVED =
            Set.of("login", "signup", "search", "settings", "api", "admin", "posts", "users");

    @Override
    public boolean isValid(String value, ConstraintValidatorContext context) {
        return value == null || !RESERVED.contains(value);
    }
}

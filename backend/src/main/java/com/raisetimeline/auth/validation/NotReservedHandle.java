package com.raisetimeline.auth.validation;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/** 画面や API の住所と同じ言葉を、ユーザーIDに使わせない（機能定義書 01 の5章）。null は通す。 */
@Target({ElementType.FIELD, ElementType.RECORD_COMPONENT, ElementType.PARAMETER})
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = NotReservedHandleValidator.class)
public @interface NotReservedHandle {

    String message() default "このユーザーIDは使えません";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};
}

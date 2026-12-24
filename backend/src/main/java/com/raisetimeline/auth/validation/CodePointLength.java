package com.raisetimeline.auth.validation;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * 文字数を、見た目の1字（コードポイント）で数えて確かめる。絵文字も1字と数える。
 * データベースの varchar(50) も同じ数え方なので、画面・サーバー・データベースの字数がそろう。
 * null と空は通す（必須かどうかは @NotBlank などで別に確かめ、理由が重ならないようにする）。
 */
@Target({ElementType.FIELD, ElementType.RECORD_COMPONENT, ElementType.PARAMETER})
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = CodePointLengthValidator.class)
public @interface CodePointLength {

    int min() default 0;

    int max() default Integer.MAX_VALUE;

    String message();

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};
}

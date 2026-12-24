package com.raisetimeline.auth.validation;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * 見える文字が1つ以上あるかを確かめる。空白（NBSP・全角の空白など）や、
 * ゼロ幅の空白のような「見えない文字」だけでできた値を断る。null と空は通す（必須は @NotBlank で見る）。
 */
@Target({ElementType.FIELD, ElementType.RECORD_COMPONENT, ElementType.PARAMETER})
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = HasVisibleCharValidator.class)
public @interface HasVisibleChar {

    String message();

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};
}

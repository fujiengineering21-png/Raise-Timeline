package com.raisetimeline.auth.validation;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * 制御文字（NUL・改行・タブなど、見えない操作用の文字）を断る。null と空は通す。
 * NUL はデータベース（PostgreSQL）が受け取れず 500 になるので、ここで 400 にする。
 *
 * <p>投稿の本文のように改行を使う欄では、{@link #allowLineBreaks()} を true にして、改行とタブだけを通す。
 */
@Target({ElementType.FIELD, ElementType.RECORD_COMPONENT, ElementType.PARAMETER})
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = NoControlCharsValidator.class)
public @interface NoControlChars {

    String message();

    /** 改行（LF）とタブを通すか。初めは通さない。 */
    boolean allowLineBreaks() default false;

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};
}

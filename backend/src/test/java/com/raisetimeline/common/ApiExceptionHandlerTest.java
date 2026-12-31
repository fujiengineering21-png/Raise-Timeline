package com.raisetimeline.common;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;

/** 共通のエラー処理が、どの失敗も共通の包みと日本語の文で返すことを確かめる。 */
class ApiExceptionHandlerTest {

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        mockMvc =
                MockMvcBuilders.standaloneSetup(new SampleController())
                        .setControllerAdvice(new ApiExceptionHandler())
                        .build();
    }

    @Test
    @DisplayName("予想していた失敗は決めた番号と中身で返す")
    void apiExceptionKeepsStatusAndBody() throws Exception {
        mockMvc.perform(get("/conflict"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.data").doesNotExist())
                .andExpect(jsonPath("$.error.code").value("EMAIL_TAKEN"))
                .andExpect(jsonPath("$.error.fields.email").value("使われています"));
    }

    @Test
    @DisplayName("入力チェックの失敗は項目ごとの理由を返す")
    void validationErrorReturnsFieldReasons() throws Exception {
        mockMvc.perform(
                        post("/validate")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"name\":\"\",\"code\":\"toolong\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.error.fields.name").value("名前を入れてください"))
                .andExpect(jsonPath("$.error.fields.code").value("3字までにしてください"))
                .andExpect(jsonPath("$.error.message").isNotEmpty());
    }

    @Test
    @DisplayName("壊れたJSONは形が正しくないと返す")
    void brokenJsonReturnsInvalidBody() throws Exception {
        mockMvc.perform(post("/validate").contentType(MediaType.APPLICATION_JSON).content("{"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("INVALID_BODY"));
    }

    @Test
    @DisplayName("予想外のエラーは中身を見せずに500で返す")
    void unexpectedErrorHidesDetails() throws Exception {
        mockMvc.perform(get("/boom"))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.error.code").value("INTERNAL_ERROR"))
                .andExpect(jsonPath("$.error.message").value("サーバーでエラーが起きました"));
    }

    @Test
    @DisplayName("使えないメソッドは405とAllowだけを返す")
    void wrongMethodReturns405WithAllow() throws Exception {
        mockMvc.perform(post("/boom"))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(header().string("Allow", "GET"))
                .andExpect(jsonPath("$.error.code").value("METHOD_NOT_ALLOWED"));
    }

    @Test
    @DisplayName("画像が5MBを超えたら413。投稿とアイコンで文が違う")
    void tooLargeUploadReturns413() throws Exception {
        mockMvc.perform(post("/api/posts"))
                .andExpect(status().is(413))
                .andExpect(jsonPath("$.error.code").value("IMAGE_TOO_LARGE"))
                .andExpect(jsonPath("$.error.message").value("画像は5MBまでです"));
        mockMvc.perform(put("/api/users/me"))
                .andExpect(status().is(413))
                .andExpect(jsonPath("$.error.code").value("IMAGE_TOO_LARGE"))
                .andExpect(jsonPath("$.error.message").value("画像は JPEG・PNG・WebP、5MBまでです"));
    }

    @Test
    @DisplayName("壊れた multipart は、形が正しくないと返す（500 にしない）")
    void brokenMultipartReturnsInvalidBody() throws Exception {
        mockMvc.perform(post("/broken-upload"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("INVALID_BODY"))
                .andExpect(jsonPath("$.error.message").value("送られた内容の形が正しくありません"));
    }

    @Test
    @DisplayName("番号ごとの決まった文を返す")
    void errorForReturnsFixedMessages() {
        assertThat(ApiExceptionHandler.errorFor(HttpStatus.UNAUTHORIZED).code())
                .isEqualTo("UNAUTHORIZED");
        assertThat(ApiExceptionHandler.errorFor(HttpStatus.FORBIDDEN).code())
                .isEqualTo("FORBIDDEN");
        assertThat(ApiExceptionHandler.errorFor(HttpStatus.NOT_FOUND).code())
                .isEqualTo("NOT_FOUND");
        assertThat(ApiExceptionHandler.errorFor(HttpStatus.UNSUPPORTED_MEDIA_TYPE).code())
                .isEqualTo("BAD_REQUEST");
        assertThat(ApiExceptionHandler.errorFor(HttpStatus.SERVICE_UNAVAILABLE).code())
                .isEqualTo("INTERNAL_ERROR");
    }

    @Test
    @DisplayName("項目の理由がなければ空にする")
    void nullFieldsBecomeEmpty() {
        assertThat(new ApiError("X", "文", null).fields()).isEmpty();
    }

    /** テストのためだけの入口。 */
    @RestController
    static class SampleController {

        @GetMapping("/conflict")
        void conflict() {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    new ApiError("EMAIL_TAKEN", "使われています", Map.of("email", "使われています")));
        }

        @PostMapping("/validate")
        void validate(@Valid @RequestBody SampleRequest request) {
            // チェックを通ったら何もしない
        }

        @GetMapping("/boom")
        void boom() {
            throw new IllegalStateException("内部の情報");
        }

        /** 本物では、受け取る途中で Spring が投げる（5MB を超えた画像）。 */
        @PostMapping("/api/posts")
        void tooLargePost() {
            throw new MaxUploadSizeExceededException(5L * 1024 * 1024);
        }

        @PutMapping("/api/users/me")
        void tooLargeIcon() {
            throw new MaxUploadSizeExceededException(5L * 1024 * 1024);
        }

        @PostMapping("/broken-upload")
        void brokenUpload() {
            throw new MultipartException("壊れた multipart");
        }
    }

    record SampleRequest(
            @NotBlank(message = "名前を入れてください") String name,
            @Size(max = 3, message = "3字までにしてください") String code) {}
}

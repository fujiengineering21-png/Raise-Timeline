package com.raisetimeline.common;

import com.raisetimeline.image.ImageKind;
import java.util.LinkedHashMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.ServletWebRequest;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/**
 * エラーを、共通の包み（success=false）と日本語のメッセージに変える（N-17）。
 * 画面には SQL やプログラムの内部情報を出さず、予想外のエラーの詳しい内容はログにだけ残す。
 *
 * <p>Spring の標準の例外（ない URL・使えないメソッド・読み取れない中身など）は、親クラスの
 * {@link ResponseEntityExceptionHandler} が受け持つので、返す中身だけをここで差し替える（TaskBoard と同じ作り）。
 */
@RestControllerAdvice
public class ApiExceptionHandler extends ResponseEntityExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

    /** 予想していた失敗（重複・ログインの失敗など）。決めた番号と中身のまま返す。 */
    @ExceptionHandler(ApiException.class)
    public ResponseEntity<ApiResponse<Void>> handleApiException(ApiException ex) {
        return ResponseEntity.status(ex.status()).body(ApiResponse.fail(ex.error()));
    }

    /** 予想外のエラー。500 にして、詳しい内容はログにだけ残す。 */
    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiResponse<Void>> handleUnexpected(Exception ex) {
        log.error("予想外のエラーが起きました", ex);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(ApiResponse.fail(errorFor(HttpStatus.INTERNAL_SERVER_ERROR)));
    }

    /**
     * 届いた中身のチェックに通らなかったとき。項目ごとに最初の1つの理由を fields に入れ、
     * message には最初の項目の理由を入れる（画面がまとめて1つだけ出したいとき用）。
     */
    @Override
    protected ResponseEntity<Object> handleMethodArgumentNotValid(
            MethodArgumentNotValidException ex,
            HttpHeaders headers,
            HttpStatusCode status,
            WebRequest request) {
        Map<String, String> fields = new LinkedHashMap<>();
        for (FieldError fieldError : ex.getBindingResult().getFieldErrors()) {
            fields.putIfAbsent(fieldError.getField(), fieldError.getDefaultMessage());
        }
        String message =
                fields.isEmpty()
                        ? ex.getBindingResult().getAllErrors().getFirst().getDefaultMessage()
                        : fields.values().iterator().next();
        ApiError error = new ApiError("VALIDATION_ERROR", message, fields);
        return respond(ex, error, headers, status, request);
    }

    /** 中身が空・壊れた JSON など、読み取れないとき。 */
    @Override
    protected ResponseEntity<Object> handleHttpMessageNotReadable(
            HttpMessageNotReadableException ex,
            HttpHeaders headers,
            HttpStatusCode status,
            WebRequest request) {
        ApiError error = ApiError.of("INVALID_BODY", "送られた内容の形が正しくありません");
        return respond(ex, error, headers, status, request);
    }

    /**
     * 画像が5MBを超えて、受け取る途中で断ったとき（413）。プロフィールの保存なら、アイコンの文にする
     * （03・06 の6章）。上限は application.properties の spring.servlet.multipart.*。
     */
    @Override
    protected ResponseEntity<Object> handleMaxUploadSizeExceededException(
            MaxUploadSizeExceededException ex,
            HttpHeaders headers,
            HttpStatusCode status,
            WebRequest request) {
        ImageKind kind = isProfileUpdate(request) ? ImageKind.ICON : ImageKind.POST;
        ApiError error = ApiError.of("IMAGE_TOO_LARGE", kind.tooLargeMessage());
        return respond(ex, error, headers, status, request);
    }

    /** multipart（画像を送る形）が壊れているとき。送った側の誤りなので 400 にする（500 にしない）。 */
    @ExceptionHandler(MultipartException.class)
    public ResponseEntity<ApiResponse<Void>> handleBrokenMultipart(MultipartException ex) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ApiResponse.fail(ApiError.of("INVALID_BODY", "送られた内容の形が正しくありません")));
    }

    private static boolean isProfileUpdate(WebRequest request) {
        return request instanceof ServletWebRequest web
                && "/api/users/me".equals(web.getRequest().getRequestURI());
    }

    /**
     * 上に書いたもの以外の Spring の標準の例外は、すべてここを通る。ない URL（404）や使えないメソッド（405）は、
     * Spring が決めた番号のまま返す。Spring が用意する本文は使わず、共通の包みにする。
     */
    @Override
    protected ResponseEntity<Object> handleExceptionInternal(
            Exception ex,
            Object body,
            HttpHeaders headers,
            HttpStatusCode status,
            WebRequest request) {
        if (status.is5xxServerError()) {
            log.error("サーバー側でエラーが起きました", ex);
        }
        return respond(ex, errorFor(status), headers, status, request);
    }

    private ResponseEntity<Object> respond(
            Exception ex,
            ApiError error,
            HttpHeaders headers,
            HttpStatusCode status,
            WebRequest request) {
        return super.handleExceptionInternal(
                ex, ApiResponse.fail(error), allowHeaderOnly(headers), status, request);
    }

    /** 番号ごとの決まった文。Spring Security の 401・403 も、この文を使う。 */
    public static ApiError errorFor(HttpStatusCode status) {
        return switch (status.value()) {
            case 401 -> ApiError.of("UNAUTHORIZED", "ログインしてください");
            case 403 -> ApiError.of("FORBIDDEN", "この操作はできません");
            case 404 -> ApiError.of("NOT_FOUND", "指定された URL は見つかりません");
            case 405 -> ApiError.of("METHOD_NOT_ALLOWED", "この URL では使えない操作です");
            default ->
                    status.is4xxClientError()
                            ? ApiError.of("BAD_REQUEST", "リクエストの形が正しくありません")
                            : ApiError.of("INTERNAL_ERROR", "サーバーでエラーが起きました");
        };
    }

    /** Spring が用意したヘッダーのうち、使えるメソッドを知らせる Allow だけを通す（405 のとき）。 */
    private static HttpHeaders allowHeaderOnly(HttpHeaders source) {
        HttpHeaders headers = new HttpHeaders();
        if (!source.getAllow().isEmpty()) {
            headers.setAllow(source.getAllow());
        }
        return headers;
    }
}

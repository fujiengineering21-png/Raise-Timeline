package com.raisetimeline.post;

import com.raisetimeline.common.ApiException;
import com.raisetimeline.common.ApiResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * タイムラインと投稿の API（機能定義書 02・03・docs/API設計.md）。どれもログインが要る。
 * だれの操作かは、アクセストークン（JWT）の subject（ユーザーの ID）で知る。
 */
@RestController
@RequestMapping("/api")
public class PostController {

    private final PostService postService;

    public PostController(PostService postService) {
        this.postService = postService;
    }

    /** タイムラインの20件（F-05・F-06・F-08）。tab は all か following、cursor は1以上（02 の5章）。 */
    @GetMapping("/timeline")
    public ApiResponse<TimelinePage> timeline(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(name = "tab", required = false) String tab,
            @RequestParam(name = "cursor", required = false) String cursor) {
        Long position = cursor == null ? null : number(cursor, 1, "続きの位置が正しくありません");
        return ApiResponse.ok(postService.timeline(userId(jwt), TimelineTab.parse(tab), position));
    }

    /** 新しい投稿があるか（お知らせ用）。since は0以上（投稿が1件もない画面は 0 を送る）。 */
    @GetMapping("/timeline/has-new")
    public ApiResponse<HasNewResponse> hasNew(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(name = "tab", required = false) String tab,
            @RequestParam(name = "since", required = false) String since) {
        TimelineTab parsedTab = TimelineTab.parse(tab);
        long position = number(since, 0, "比べる投稿の位置が正しくありません");
        return ApiResponse.ok(postService.hasNew(userId(jwt), parsedTab, position));
    }

    /** 投稿する（F-09）。 */
    @PostMapping("/posts")
    public ResponseEntity<ApiResponse<PostResponse>> create(
            @AuthenticationPrincipal Jwt jwt, @Valid @RequestBody PostRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.ok(postService.create(userId(jwt), request)));
    }

    /** 自分の投稿を直す（F-10）。 */
    @PutMapping("/posts/{id}")
    public ApiResponse<PostResponse> update(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable("id") long id,
            @Valid @RequestBody PostRequest request) {
        return ApiResponse.ok(postService.update(userId(jwt), id, request));
    }

    /** 自分の投稿を消す（F-11）。 */
    @DeleteMapping("/posts/{id}")
    public ResponseEntity<Void> delete(
            @AuthenticationPrincipal Jwt jwt, @PathVariable("id") long id) {
        postService.delete(userId(jwt), id);
        return ResponseEntity.noContent().build();
    }

    private static long userId(Jwt jwt) {
        return Long.parseLong(jwt.getSubject());
    }

    /** 数字だけの文字を、min 以上の整数として読む。読めなければ 400。 */
    private static long number(String value, long min, String message) {
        long parsed;
        try {
            parsed = value == null ? Long.MIN_VALUE : Long.parseLong(value);
        } catch (NumberFormatException ex) {
            throw badRequest(message);
        }
        if (parsed < min) {
            throw badRequest(message);
        }
        return parsed;
    }

    private static ApiException badRequest(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "BAD_REQUEST", message);
    }
}

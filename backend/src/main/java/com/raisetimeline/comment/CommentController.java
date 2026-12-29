package com.raisetimeline.comment;

import com.raisetimeline.common.ApiResponse;
import com.raisetimeline.common.QueryParams;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** コメントの API（機能定義書 05・docs/API設計.md）。どれもログインが要る。 */
@RestController
@RequestMapping("/api")
public class CommentController {

    private final CommentService commentService;

    public CommentController(CommentService commentService) {
        this.commentService = commentService;
    }

    /** 投稿のコメントを、古い順に20件（F-17）。cursor は1以上。 */
    @GetMapping("/posts/{postId}/comments")
    public ApiResponse<CommentPage> list(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable("postId") long postId,
            @RequestParam(name = "cursor", required = false) String cursor) {
        Long position = QueryParams.optionalCursor(cursor);
        return ApiResponse.ok(commentService.list(QueryParams.userId(jwt), postId, position));
    }

    /** コメントを書く（F-16）。 */
    @PostMapping("/posts/{postId}/comments")
    public ResponseEntity<ApiResponse<CommentCreated>> create(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable("postId") long postId,
            @Valid @RequestBody CommentRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(
                        ApiResponse.ok(
                                commentService.create(QueryParams.userId(jwt), postId, request)));
    }

    /** 自分のコメントを消す（F-18）。減ったあとの数を返す。 */
    @DeleteMapping("/comments/{id}")
    public ApiResponse<CommentDeleted> delete(
            @AuthenticationPrincipal Jwt jwt, @PathVariable("id") long id) {
        return ApiResponse.ok(commentService.delete(QueryParams.userId(jwt), id));
    }
}

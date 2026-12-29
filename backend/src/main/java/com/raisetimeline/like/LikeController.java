package com.raisetimeline.like;

import com.raisetimeline.common.ApiResponse;
import com.raisetimeline.common.QueryParams;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** いいねの API（機能定義書 04・docs/API設計.md）。ログインが要る。 */
@RestController
@RequestMapping("/api/posts/{postId}/like")
public class LikeController {

    private final LikeService likeService;

    public LikeController(LikeService likeService) {
        this.likeService = likeService;
    }

    /** いいねする（F-13）。もう押してあっても 200。 */
    @PostMapping
    public ApiResponse<LikeResponse> like(
            @AuthenticationPrincipal Jwt jwt, @PathVariable("postId") long postId) {
        return ApiResponse.ok(likeService.like(QueryParams.userId(jwt), postId));
    }

    /** いいねを取り消す（F-14）。まだ押していなくても 200。 */
    @DeleteMapping
    public ApiResponse<LikeResponse> unlike(
            @AuthenticationPrincipal Jwt jwt, @PathVariable("postId") long postId) {
        return ApiResponse.ok(likeService.unlike(QueryParams.userId(jwt), postId));
    }
}

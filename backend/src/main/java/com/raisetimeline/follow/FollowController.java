package com.raisetimeline.follow;

import com.raisetimeline.common.ApiResponse;
import com.raisetimeline.common.QueryParams;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** フォローの API（機能定義書 07・docs/API設計.md）。どれもログインが要る。 */
@RestController
@RequestMapping("/api/users/{handle}")
public class FollowController {

    private final FollowService followService;

    public FollowController(FollowService followService) {
        this.followService = followService;
    }

    /** フォローする（F-24）。もうフォロー中でも 200。 */
    @PostMapping("/follow")
    public ApiResponse<FollowResponse> follow(
            @AuthenticationPrincipal Jwt jwt, @PathVariable("handle") String handle) {
        return ApiResponse.ok(followService.follow(QueryParams.userId(jwt), handle));
    }

    /** フォローをやめる（F-25）。まだフォローしていなくても 200。 */
    @DeleteMapping("/follow")
    public ApiResponse<FollowResponse> unfollow(
            @AuthenticationPrincipal Jwt jwt, @PathVariable("handle") String handle) {
        return ApiResponse.ok(followService.unfollow(QueryParams.userId(jwt), handle));
    }

    /** その人がフォロー中の人（F-27）。cursor は1以上。 */
    @GetMapping("/following")
    public ApiResponse<FollowPage> following(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable("handle") String handle,
            @RequestParam(name = "cursor", required = false) String cursor) {
        return list(jwt, handle, false, cursor);
    }

    /** その人のフォロワー（F-27）。cursor は1以上。 */
    @GetMapping("/followers")
    public ApiResponse<FollowPage> followers(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable("handle") String handle,
            @RequestParam(name = "cursor", required = false) String cursor) {
        return list(jwt, handle, true, cursor);
    }

    private ApiResponse<FollowPage> list(Jwt jwt, String handle, boolean followers, String cursor) {
        Long position = QueryParams.optionalCursor(cursor);
        return ApiResponse.ok(
                followService.list(QueryParams.userId(jwt), handle, followers, position));
    }
}

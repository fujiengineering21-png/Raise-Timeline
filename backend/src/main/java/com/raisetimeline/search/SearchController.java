package com.raisetimeline.search;

import com.raisetimeline.common.ApiResponse;
import com.raisetimeline.common.QueryParams;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * ユーザー検索の API（機能定義書 08・docs/API設計.md）。ログインが要る。
 *
 * <p>住所は /api/users/search にしない。ユーザーID「search」の人のプロフィール（/api/users/{handle}）と
 * ぶつかるため。
 */
@RestController
@RequestMapping("/api/search")
public class SearchController {

    private final SearchService searchService;

    public SearchController(SearchService searchService) {
        this.searchService = searchService;
    }

    /** ユーザーを探す（F-28）。offset は0以上（何件目から。R-807）。 */
    @GetMapping("/users")
    public ApiResponse<SearchPage> users(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(name = "q", required = false) String q,
            @RequestParam(name = "offset", required = false) String offset) {
        long position =
                offset == null ? 0 : QueryParams.number(offset, 0, QueryParams.CURSOR_MESSAGE);
        return ApiResponse.ok(searchService.search(QueryParams.userId(jwt), q, position));
    }
}

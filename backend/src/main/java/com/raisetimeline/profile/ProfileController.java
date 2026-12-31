package com.raisetimeline.profile;

import com.raisetimeline.auth.UserResponse;
import com.raisetimeline.common.ApiResponse;
import com.raisetimeline.common.QueryParams;
import com.raisetimeline.post.TimelinePage;
import jakarta.validation.Valid;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/**
 * プロフィールの API（機能定義書 06・docs/API設計.md）。どれもログインが要る。
 *
 * <p>直す API は {@code /api/users/me} だけ。住所で他の人を指せないので、他の人のプロフィールは直せない。
 */
@RestController
@RequestMapping("/api/users")
public class ProfileController {

    private final ProfileService profileService;

    public ProfileController(ProfileService profileService) {
        this.profileService = profileService;
    }

    /** プロフィールを見る（F-20）。 */
    @GetMapping("/{handle}")
    public ApiResponse<ProfileResponse> get(
            @AuthenticationPrincipal Jwt jwt, @PathVariable("handle") String handle) {
        return ApiResponse.ok(profileService.get(QueryParams.userId(jwt), handle));
    }

    /** その人の投稿の一覧（F-22）。cursor は1以上。 */
    @GetMapping("/{handle}/posts")
    public ApiResponse<TimelinePage> posts(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable("handle") String handle,
            @RequestParam(name = "cursor", required = false) String cursor) {
        Long position = QueryParams.optionalCursor(cursor);
        return ApiResponse.ok(profileService.posts(QueryParams.userId(jwt), handle, position));
    }

    /** 自分のプロフィールを直す（F-21）。JSON の形。アイコンには触れない。 */
    @PutMapping("/me")
    public ApiResponse<UserResponse> update(
            @AuthenticationPrincipal Jwt jwt, @Valid @RequestBody ProfileRequest request) {
        return ApiResponse.ok(profileService.update(QueryParams.userId(jwt), request, null, false));
    }

    /**
     * 自分のプロフィールを直す（F-21・R-604・R-606）。画像を送る形。
     * icon があれば差し替え、removeIcon=true なら外す。どちらもなければ、アイコンはそのまま。
     * 表示名と自己紹介の確かめが先なので、正しくなければアイコンは置かない。
     */
    @PutMapping(path = "/me", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResponse<UserResponse> updateWithIcon(
            @AuthenticationPrincipal Jwt jwt,
            @Valid @ModelAttribute ProfileRequest request,
            @RequestPart(name = "icon", required = false) MultipartFile icon,
            @RequestParam(name = "removeIcon", defaultValue = "false") boolean removeIcon) {
        return ApiResponse.ok(
                profileService.update(QueryParams.userId(jwt), request, icon, removeIcon));
    }
}

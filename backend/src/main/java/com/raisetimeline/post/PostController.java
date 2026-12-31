package com.raisetimeline.post;

import com.raisetimeline.common.ApiResponse;
import com.raisetimeline.common.QueryParams;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/**
 * タイムラインと投稿の API（機能定義書 02・03・docs/API設計.md）。どれもログインが要る。
 * だれの操作かは、アクセストークン（JWT）の subject（ユーザーの ID）で知る。
 *
 * <p>投稿と編集は、2つの形で受け取る。画面は画像を送るので multipart/form-data（項目 body・image・removeImage）。
 * 画像のない JSON（{"body": …}）も、前と同じに受け取る。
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
        Long position = QueryParams.optionalCursor(cursor);
        return ApiResponse.ok(postService.timeline(userId(jwt), TimelineTab.parse(tab), position));
    }

    /** 新しい投稿があるか（お知らせ用）。since は0以上（投稿が1件もない画面は 0 を送る）。 */
    @GetMapping("/timeline/has-new")
    public ApiResponse<HasNewResponse> hasNew(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(name = "tab", required = false) String tab,
            @RequestParam(name = "since", required = false) String since) {
        TimelineTab parsedTab = TimelineTab.parse(tab);
        long position = QueryParams.number(since, 0, "比べる投稿の位置が正しくありません");
        return ApiResponse.ok(postService.hasNew(userId(jwt), parsedTab, position));
    }

    /** 投稿1件（F-12・S-04）。 */
    @GetMapping("/posts/{id}")
    public ApiResponse<PostResponse> get(
            @AuthenticationPrincipal Jwt jwt, @PathVariable("id") long id) {
        return ApiResponse.ok(postService.get(userId(jwt), id));
    }

    /** 投稿する（F-09）。JSON の形（画像なし）。 */
    @PostMapping("/posts")
    public ResponseEntity<ApiResponse<PostResponse>> create(
            @AuthenticationPrincipal Jwt jwt, @Valid @RequestBody PostRequest request) {
        return created(postService.create(userId(jwt), request, null));
    }

    /** 投稿する（F-09・R-304）。画像を送る形。本文の確かめが先なので、本文が正しくなければ画像は置かない。 */
    @PostMapping(path = "/posts", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ApiResponse<PostResponse>> createWithImage(
            @AuthenticationPrincipal Jwt jwt,
            @Valid @ModelAttribute PostRequest request,
            @RequestPart(name = "image", required = false) MultipartFile image) {
        return created(postService.create(userId(jwt), request, image));
    }

    /** 自分の投稿を直す（F-10）。JSON の形。画像には触れない。 */
    @PutMapping("/posts/{id}")
    public ApiResponse<PostResponse> update(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable("id") long id,
            @Valid @RequestBody PostRequest request) {
        return ApiResponse.ok(postService.update(userId(jwt), id, request, null, false));
    }

    /**
     * 自分の投稿を直す（F-10・R-307）。画像を送る形。
     * image があれば差し替え、removeImage=true なら外す。どちらもなければ、画像はそのまま。
     */
    @PutMapping(path = "/posts/{id}", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResponse<PostResponse> updateWithImage(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable("id") long id,
            @Valid @ModelAttribute PostRequest request,
            @RequestPart(name = "image", required = false) MultipartFile image,
            @RequestParam(name = "removeImage", defaultValue = "false") boolean removeImage) {
        return ApiResponse.ok(postService.update(userId(jwt), id, request, image, removeImage));
    }

    /** 自分の投稿を消す（F-11）。 */
    @DeleteMapping("/posts/{id}")
    public ResponseEntity<Void> delete(
            @AuthenticationPrincipal Jwt jwt, @PathVariable("id") long id) {
        postService.delete(userId(jwt), id);
        return ResponseEntity.noContent().build();
    }

    private static ResponseEntity<ApiResponse<PostResponse>> created(PostResponse post) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok(post));
    }

    private static long userId(Jwt jwt) {
        return QueryParams.userId(jwt);
    }
}

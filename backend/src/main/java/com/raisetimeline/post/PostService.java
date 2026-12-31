package com.raisetimeline.post;

import com.raisetimeline.common.ApiException;
import com.raisetimeline.image.ImageKind;
import com.raisetimeline.image.ImageService;
import java.time.Clock;
import java.util.List;
import java.util.function.Supplier;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;

/**
 * タイムラインと投稿（機能定義書 02・03）。
 *
 * <p>編集と削除は、ここで必ず本人の投稿かを確かめる（N-18・AC-310）。画面でボタンを隠すだけでは守れないため。
 *
 * <p>画像を付ける操作の順番（03 の6章「半分だけ保存しない」）：
 *
 * <ol>
 *   <li>本人の投稿かを確かめる（他の人の投稿・ない投稿なら、画像を置かずに止まる）
 *   <li>画像を作り直して S3 に置く。失敗したら 503 で止まり、データベースは変えない
 *   <li>データベースを変える。失敗したら、置いた画像を消す
 *   <li>データベースが終わってから、古い画像を消す（失敗してもログだけ。投稿は直っている）
 * </ol>
 *
 * <p>S3 に置いている間は、データベースの取引を始めない（つなぎを長く握らないため）。
 */
@Service
public class PostService {

    /** 1回に読む件数（R-204）。画面からは変えられない。 */
    static final int PAGE_SIZE = 20;

    static final String NOT_FOUND_MESSAGE = "この投稿は見つかりません。削除された可能性があります";

    private final PostMapper postMapper;

    private final ImageService images;

    private final TransactionTemplate transaction;

    private final Clock clock;

    public PostService(
            PostMapper postMapper,
            ImageService images,
            TransactionTemplate transaction,
            Clock clock) {
        this.postMapper = postMapper;
        this.images = images;
        this.transaction = transaction;
        this.clock = clock;
    }

    /** タイムラインの20件（R-204・R-205）。続きがあれば、最後の投稿の ID を nextCursor にする。 */
    @Transactional(readOnly = true)
    public TimelinePage timeline(long viewerId, TimelineTab tab, Long cursor) {
        return page(
                postMapper.findTimeline(
                        viewerId, tab == TimelineTab.FOLLOWING, null, cursor, PAGE_SIZE + 1),
                viewerId);
    }

    /** ある人の投稿を新しい順に20件（R-602）。人がいるかは、呼ぶ側で先に確かめる。 */
    @Transactional(readOnly = true)
    public TimelinePage byAuthor(long viewerId, long authorId, Long cursor) {
        return page(
                postMapper.findTimeline(viewerId, false, authorId, cursor, PAGE_SIZE + 1),
                viewerId);
    }

    /**
     * 1つ多く読んだ行から、20件と続きの位置を作る。行の形を変えるだけで、データベースも S3 も読まない
     * （画像の URL は計算で作る）。
     */
    private TimelinePage page(List<PostRow> rows, long viewerId) {
        boolean hasMore = rows.size() > PAGE_SIZE;
        List<PostRow> page = hasMore ? rows.subList(0, PAGE_SIZE) : rows;
        Long nextCursor = hasMore ? page.getLast().id() : null;
        return new TimelinePage(
                page.stream().map(row -> PostResponse.from(row, viewerId, images)).toList(),
                nextCursor);
    }

    /**
     * since より新しい、ほかの人の投稿があるか（新しい投稿のお知らせ）。
     * 自分の投稿は数えない。投稿したら、もう画面のいちばん上に出ているため（R-306）。
     * 投稿がまだ1件もない画面は since=0 で聞くので、最初の投稿でも true になる。
     */
    @Transactional(readOnly = true)
    public HasNewResponse hasNew(long viewerId, TimelineTab tab, long since) {
        return new HasNewResponse(
                postMapper.existsNewer(since, viewerId, tab == TimelineTab.FOLLOWING));
    }

    /** 投稿1件（F-12・S-04）。ない投稿は 404。 */
    @Transactional(readOnly = true)
    public PostResponse get(long viewerId, long postId) {
        return load(postId, viewerId);
    }

    /** 投稿する（F-09・R-304）。画像は1枚まで。なければ null。 */
    public PostResponse create(long userId, PostRequest request, MultipartFile image) {
        String key = ImageService.isPresent(image) ? images.save(image, ImageKind.POST) : null;
        return removingOnFailure(
                key,
                () ->
                        transaction.execute(status ->
                                load(postMapper.insert(userId, request.body(), key), userId)));
    }

    /**
     * 自分の投稿を直す（F-10・R-307・R-308）。投稿した時間と並び順は変えない。
     *
     * @param image 差し替える画像。なければ null
     * @param removeImage true なら画像を外す。image と一緒には使えない
     */
    public PostResponse update(
            long userId,
            long postId,
            PostRequest request,
            MultipartFile image,
            boolean removeImage) {
        boolean replace = ImageService.isPresent(image);
        if (replace && removeImage) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_BODY", "画像を付けるのと外すのは、一緒にできません");
        }
        ensureOwner(userId, postId);
        boolean changeImage = replace || removeImage;
        String newKey = replace ? images.save(image, ImageKind.POST) : null;
        Edited edited =
                removingOnFailure(
                        newKey,
                        () ->
                                transaction.execute(status ->
                                        applyEdit(
                                                userId,
                                                postId,
                                                request.body(),
                                                changeImage,
                                                newKey)));
        images.deleteQuietly(edited.oldImageKey());
        return edited.post();
    }

    /**
     * 編集をデータベースに入れる（取引の中で呼ぶ）。画像を変えるときは、行を押さえて古い画像のキーを読む。
     * 本人の投稿が、確かめたあとに消えていたら 404。
     */
    private Edited applyEdit(
            long userId, long postId, String body, boolean changeImage, String newKey) {
        String oldKey =
                changeImage
                        ? postMapper
                                .lockImage(postId, userId)
                                .orElseThrow(PostService::notFound)
                                .imageKey()
                        : null;
        if (postMapper.update(postId, userId, body, changeImage, newKey, clock.instant()) == 0) {
            throw notFound();
        }
        return new Edited(load(postId, userId), oldKey);
    }

    /** 自分の投稿を消す（F-11・R-309・R-310）。画像も S3 から消す。 */
    public void delete(long userId, long postId) {
        ensureOwner(userId, postId);
        PostImage deleted =
                transaction.execute(status ->
                        postMapper.delete(postId, userId).orElseThrow(PostService::notFound));
        if (deleted != null) {
            images.deleteQuietly(deleted.imageKey());
        }
    }

    /** データベースの操作が失敗したら、先に S3 に置いた画像を消してから、失敗を伝える。 */
    private <T> T removingOnFailure(String uploadedKey, Supplier<T> work) {
        try {
            return work.get();
        } catch (RuntimeException e) {
            images.deleteQuietly(uploadedKey);
            throw e;
        }
    }

    /** 編集したあとの投稿と、消す古い画像のキー（なければ null）。 */
    private record Edited(PostResponse post, String oldImageKey) {}

    /** ない投稿は 404、他の人の投稿は 403（03 の6章）。 */
    private void ensureOwner(long userId, long postId) {
        long ownerId = postMapper.findOwnerId(postId).orElseThrow(PostService::notFound);
        if (ownerId != userId) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "この操作はできません");
        }
    }

    private PostResponse load(long postId, long viewerId) {
        return postMapper
                .findById(postId, viewerId)
                .map(row -> PostResponse.from(row, viewerId, images))
                .orElseThrow(PostService::notFound);
    }

    private static ApiException notFound() {
        return new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", NOT_FOUND_MESSAGE);
    }
}

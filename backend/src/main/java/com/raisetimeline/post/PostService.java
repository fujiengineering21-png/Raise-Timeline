package com.raisetimeline.post;

import com.raisetimeline.common.ApiException;
import java.time.Clock;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * タイムラインと投稿（機能定義書 02・03）。
 *
 * <p>編集と削除は、ここで必ず本人の投稿かを確かめる（N-18・AC-310）。画面でボタンを隠すだけでは守れないため。
 */
@Service
public class PostService {

    /** 1回に読む件数（R-204）。画面からは変えられない。 */
    static final int PAGE_SIZE = 20;

    static final String NOT_FOUND_MESSAGE = "この投稿は見つかりません。削除された可能性があります";

    private final PostMapper postMapper;

    private final Clock clock;

    public PostService(PostMapper postMapper, Clock clock) {
        this.postMapper = postMapper;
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

    /** 1つ多く読んだ行から、20件と続きの位置を作る。行の形を変えるだけで、データベースは読まない。 */
    private static TimelinePage page(List<PostRow> rows, long viewerId) {
        boolean hasMore = rows.size() > PAGE_SIZE;
        List<PostRow> page = hasMore ? rows.subList(0, PAGE_SIZE) : rows;
        Long nextCursor = hasMore ? page.getLast().id() : null;
        return new TimelinePage(
                page.stream().map(row -> PostResponse.from(row, viewerId)).toList(), nextCursor);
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

    /** 投稿する（F-09）。 */
    @Transactional
    public PostResponse create(long userId, PostRequest request) {
        long id = postMapper.insert(userId, request.body());
        return load(id, userId);
    }

    /** 自分の投稿を直す（F-10・R-307・R-308）。投稿した時間と並び順は変えない。 */
    @Transactional
    public PostResponse update(long userId, long postId, PostRequest request) {
        ensureOwner(userId, postId);
        if (postMapper.updateBody(postId, userId, request.body(), clock.instant()) == 0) {
            throw notFound();
        }
        return load(postId, userId);
    }

    /** 自分の投稿を消す（F-11・R-309・R-310）。 */
    @Transactional
    public void delete(long userId, long postId) {
        ensureOwner(userId, postId);
        if (postMapper.delete(postId, userId) == 0) {
            throw notFound();
        }
    }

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
                .map(row -> PostResponse.from(row, viewerId))
                .orElseThrow(PostService::notFound);
    }

    private static ApiException notFound() {
        return new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", NOT_FOUND_MESSAGE);
    }
}

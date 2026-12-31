package com.raisetimeline.comment;

import com.raisetimeline.common.ApiException;
import com.raisetimeline.image.ImageUrls;
import com.raisetimeline.post.PostMapper;
import java.util.List;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * コメント（機能定義書 05）。
 *
 * <p>削除は、ここで必ず本人のコメントかを確かめる（R-507・AC-507）。画面でボタンを隠すだけでは守れないため。
 * どの操作も、件数によらず決まった回数の SQL で終わる（N+1 問題を起こさない。DB設計 4.5）。
 */
@Service
public class CommentService {

    /** 1回に読む件数（R-504）。 */
    static final int PAGE_SIZE = 20;

    static final String POST_NOT_FOUND = "この投稿は見つかりません。削除された可能性があります";

    private final CommentMapper commentMapper;

    private final PostMapper postMapper;

    /** 画像のキーから URL を作る（アイコン）。計算だけで、S3 にもデータベースにも聞かない。 */
    private final ImageUrls imageUrls;

    public CommentService(CommentMapper commentMapper, PostMapper postMapper, ImageUrls imageUrls) {
        this.commentMapper = commentMapper;
        this.postMapper = postMapper;
        this.imageUrls = imageUrls;
    }

    /** 投稿のコメントを、古い順に20件（F-17）。投稿がなければ 404。 */
    @Transactional(readOnly = true)
    public CommentPage list(long viewerId, long postId, Long cursor) {
        if (postMapper.findOwnerId(postId).isEmpty()) {
            throw postNotFound();
        }
        List<CommentRow> rows = commentMapper.findByPost(postId, cursor, PAGE_SIZE + 1);
        boolean hasMore = rows.size() > PAGE_SIZE;
        List<CommentRow> page = hasMore ? rows.subList(0, PAGE_SIZE) : rows;
        Long nextCursor = hasMore ? page.getLast().id() : null;
        // 読んだ結果の形を変えるだけ。この中でデータベースは読まない
        return new CommentPage(
                page.stream().map(row -> CommentResponse.from(row, viewerId, imageUrls)).toList(),
                nextCursor);
    }

    /** コメントを書く（F-16）。数も1増やす（R-506）。 */
    @Transactional
    public CommentCreated create(long userId, long postId, CommentRequest request) {
        CommentRow row;
        try {
            row = commentMapper.insert(postId, userId, request.body());
        } catch (DataIntegrityViolationException ex) {
            // 投稿がない（外部キーに当たった）
            throw postNotFound();
        }
        int count = commentMapper.incrementCount(postId).orElseThrow(CommentService::postNotFound);
        return new CommentCreated(CommentResponse.from(row, userId, imageUrls), count);
    }

    /** 自分のコメントを消す（F-18）。ないものは 404、他の人のものは 403（05 の6章）。 */
    @Transactional
    public CommentDeleted delete(long userId, long commentId) {
        long ownerId =
                commentMapper.findOwnerId(commentId).orElseThrow(CommentService::commentNotFound);
        if (ownerId != userId) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "この操作はできません");
        }
        // 読んだあとに消された（同時の削除・投稿ごとの削除）ときは、消せずに空になる
        int count =
                commentMapper
                        .deleteAndCount(commentId, userId)
                        .orElseThrow(CommentService::commentNotFound);
        return new CommentDeleted(count);
    }

    private static ApiException postNotFound() {
        return new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", POST_NOT_FOUND);
    }

    private static ApiException commentNotFound() {
        return new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "このコメントは見つかりません");
    }
}

package com.raisetimeline.like;

import com.raisetimeline.common.ApiException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * いいねする・取り消す（機能定義書 04）。
 *
 * <p>もう押してある・まだ押していないときも、エラーにせず、今の数を返す（04 の5章）。
 * 足す・消すのと、数を変えるのは、同じトランザクションで行う（DB設計 1.3）。
 */
@Service
public class LikeService {

    /** 投稿がないとき（04 の6章）。 */
    static final String POST_GONE = "この投稿は削除されました";

    private final LikeMapper likeMapper;

    public LikeService(LikeMapper likeMapper) {
        this.likeMapper = likeMapper;
    }

    /** いいねする（F-13）。 */
    @Transactional
    public LikeResponse like(long userId, long postId) {
        int inserted;
        try {
            inserted = likeMapper.insert(userId, postId);
        } catch (DataIntegrityViolationException ex) {
            // 投稿がない（外部キーに当たった）
            throw postGone();
        }
        return new LikeResponse(true, countAfter(postId, inserted, 1));
    }

    /** いいねを取り消す（F-14）。 */
    @Transactional
    public LikeResponse unlike(long userId, long postId) {
        int deleted = likeMapper.delete(userId, postId);
        return new LikeResponse(false, countAfter(postId, deleted, -1));
    }

    /** 行が変わったときだけ数を変え、変わらなかったときは今の数を読む。投稿がなければ 404。 */
    private int countAfter(long postId, int changedRows, int delta) {
        return (changedRows == 1
                        ? likeMapper.addToCount(postId, delta)
                        : likeMapper.findCount(postId))
                .orElseThrow(LikeService::postGone);
    }

    private static ApiException postGone() {
        return new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", POST_GONE);
    }
}

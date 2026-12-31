package com.raisetimeline.follow;

import com.raisetimeline.common.ApiException;
import com.raisetimeline.image.ImageUrls;
import com.raisetimeline.user.UserLookup;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * フォローする・やめる・一覧（機能定義書 07）。
 *
 * <p>もうフォロー中・まだフォローしていないときも、エラーにせず、今の状態を返す（07 の5章）。
 * どの操作も、件数によらず決まった回数の SQL で終わる（N+1 問題を起こさない。DB設計 4.7）。
 */
@Service
public class FollowService {

    /** 1回に読む人数（R-709）。 */
    static final int PAGE_SIZE = 20;

    static final String SELF = "自分をフォローすることはできません";

    private final FollowMapper followMapper;

    private final UserLookup userLookup;

    /** 画像のキーから URL を作る（アイコン）。計算だけで、S3 にもデータベースにも聞かない。 */
    private final ImageUrls imageUrls;

    public FollowService(FollowMapper followMapper, UserLookup userLookup, ImageUrls imageUrls) {
        this.followMapper = followMapper;
        this.userLookup = userLookup;
        this.imageUrls = imageUrls;
    }

    /** フォローする（F-24）。SQL は3回（相手を探す・足す・数える）。 */
    @Transactional
    public FollowResponse follow(long userId, String handle) {
        long targetId = target(userId, handle);
        followMapper.insert(userId, targetId);
        return new FollowResponse(true, followMapper.countFollowers(targetId));
    }

    /** フォローをやめる（F-25）。SQL は3回（相手を探す・消す・数える）。 */
    @Transactional
    public FollowResponse unfollow(long userId, String handle) {
        long targetId = target(userId, handle);
        followMapper.delete(userId, targetId);
        return new FollowResponse(false, followMapper.countFollowers(targetId));
    }

    /**
     * フォロー中かフォロワーの一覧（F-27）。SQL は2回（人がいるか＋一覧）。
     *
     * @param followers false ならフォロー中、true ならフォロワー
     */
    @Transactional(readOnly = true)
    public FollowPage list(long viewerId, String handle, boolean followers, Long cursor) {
        long userId = userLookup.idOf(handle);
        List<FollowRow> rows =
                followMapper.findList(userId, followers, viewerId, cursor, PAGE_SIZE + 1);
        boolean hasMore = rows.size() > PAGE_SIZE;
        List<FollowRow> page = hasMore ? rows.subList(0, PAGE_SIZE) : rows;
        Long nextCursor = hasMore ? page.getLast().followId() : null;
        // 読んだ結果の形を変えるだけ。この中でデータベースは読まない
        return new FollowPage(
                page.stream()
                        .map(row -> FollowUserResponse.from(row, viewerId, imageUrls))
                        .toList(),
                nextCursor);
    }

    /** 相手の ID。いなければ 404、自分なら 400（07 の5章・AC-706）。 */
    private long target(long userId, String handle) {
        long targetId = userLookup.idOf(handle);
        if (targetId == userId) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "BAD_REQUEST", SELF);
        }
        return targetId;
    }
}

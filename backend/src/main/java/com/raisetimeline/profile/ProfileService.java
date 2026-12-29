package com.raisetimeline.profile;

import com.raisetimeline.auth.UserResponse;
import com.raisetimeline.post.PostService;
import com.raisetimeline.post.TimelinePage;
import com.raisetimeline.user.UserLookup;
import com.raisetimeline.user.UserMapper;
import java.time.Clock;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * プロフィール（機能定義書 06）。
 *
 * <p>どの操作も、件数によらず決まった回数の SQL で終わる（N+1 問題を起こさない。DB設計 4.8）。
 */
@Service
public class ProfileService {

    private final ProfileMapper profileMapper;

    private final UserMapper userMapper;

    private final UserLookup userLookup;

    private final PostService postService;

    private final Clock clock;

    public ProfileService(
            ProfileMapper profileMapper,
            UserMapper userMapper,
            UserLookup userLookup,
            PostService postService,
            Clock clock) {
        this.profileMapper = profileMapper;
        this.userMapper = userMapper;
        this.userLookup = userLookup;
        this.postService = postService;
        this.clock = clock;
    }

    /** プロフィールを見る（F-20）。SQL は1回。いなければ 404。 */
    @Transactional(readOnly = true)
    public ProfileResponse get(long viewerId, String handle) {
        return profileMapper
                .findByHandle(handle, viewerId)
                .map(row -> ProfileResponse.from(row, viewerId))
                .orElseThrow(UserLookup::notFound);
    }

    /** その人の投稿を新しい順に20件（F-22・R-602）。SQL は2回（人がいるか＋一覧）。 */
    @Transactional(readOnly = true)
    public TimelinePage posts(long viewerId, String handle, Long cursor) {
        return postService.byAuthor(viewerId, userLookup.idOf(handle), cursor);
    }

    /**
     * 自分の表示名と自己紹介を直す（F-21）。直すのはログインした本人の行だけ。
     *
     * <p>投稿とコメントの名前は、読むたびに users を JOIN するので、過去の分も新しい名前になる（R-607・AC-605）。
     */
    @Transactional
    public UserResponse update(long userId, ProfileRequest request) {
        return userMapper
                .updateProfile(userId, request.displayName(), request.bio(), clock.instant())
                .map(UserResponse::from)
                .orElseThrow(UserLookup::notFound);
    }
}

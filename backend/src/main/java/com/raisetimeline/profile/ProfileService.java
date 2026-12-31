package com.raisetimeline.profile;

import com.raisetimeline.auth.UserResponse;
import com.raisetimeline.image.ImageKind;
import com.raisetimeline.image.ImageService;
import com.raisetimeline.post.PostService;
import com.raisetimeline.post.TimelinePage;
import com.raisetimeline.user.User;
import com.raisetimeline.user.UserLookup;
import com.raisetimeline.user.UserMapper;
import java.time.Clock;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;

/**
 * プロフィール（機能定義書 06）。
 *
 * <p>どの操作も、件数によらず決まった回数の SQL で終わる（N+1 問題を起こさない。DB設計 4.8）。
 * アイコンの URL は、キーから計算で作る（S3 にもデータベースにも聞かない）。
 *
 * <p>アイコンを変える順番は、投稿の画像と同じ（{@link PostService}。06 の6章「半分だけ保存しない」）：
 *
 * <ol>
 *   <li>アイコンを作り直して S3 に置く。失敗したら 503 で止まり、表示名も自己紹介も保存しない
 *   <li>データベースを変える。失敗したら、置いたアイコンを消す
 *   <li>データベースが終わってから、古いアイコンを消す（失敗してもログだけ。プロフィールは直っている）
 * </ol>
 */
@Service
public class ProfileService {

    private final ProfileMapper profileMapper;

    private final UserMapper userMapper;

    private final UserLookup userLookup;

    private final PostService postService;

    private final ImageService images;

    private final TransactionTemplate transaction;

    private final Clock clock;

    public ProfileService(
            ProfileMapper profileMapper,
            UserMapper userMapper,
            UserLookup userLookup,
            PostService postService,
            ImageService images,
            TransactionTemplate transaction,
            Clock clock) {
        this.profileMapper = profileMapper;
        this.userMapper = userMapper;
        this.userLookup = userLookup;
        this.postService = postService;
        this.images = images;
        this.transaction = transaction;
        this.clock = clock;
    }

    /** プロフィールを見る（F-20）。SQL は1回。いなければ 404。 */
    @Transactional(readOnly = true)
    public ProfileResponse get(long viewerId, String handle) {
        return profileMapper
                .findByHandle(handle, viewerId)
                .map(row -> ProfileResponse.from(row, viewerId, images))
                .orElseThrow(UserLookup::notFound);
    }

    /** その人の投稿を新しい順に20件（F-22・R-602）。SQL は2回（人がいるか＋一覧）。 */
    @Transactional(readOnly = true)
    public TimelinePage posts(long viewerId, String handle, Long cursor) {
        return postService.byAuthor(viewerId, userLookup.idOf(handle), cursor);
    }

    /**
     * 自分の表示名・自己紹介・アイコンを直す（F-21・R-604・R-606）。直すのはログインした本人の行だけ。
     *
     * <p>投稿とコメントの名前とアイコンは、読むたびに users を JOIN するので、過去の分も新しくなる（R-607・AC-605）。
     * SQL は、アイコンに触れなければ1回、変える・外すなら2回（古いキーを読んで押さえる＋直す）。
     *
     * @param icon 新しいアイコン。なければ null
     * @param removeIcon true ならアイコンを外す（人型のアイコンに戻る。R-606）。icon と一緒には使えない
     */
    public UserResponse update(
            long userId, ProfileRequest request, MultipartFile icon, boolean removeIcon) {
        boolean replace = ImageService.isReplacing(icon, removeIcon);
        boolean changeIcon = replace || removeIcon;
        String newKey = replace ? images.save(icon, ImageKind.ICON) : null;
        Saved saved =
                images.removingOnFailure(
                        newKey,
                        () ->
                                transaction.execute(
                                        status -> apply(userId, request, changeIcon, newKey)));
        images.deleteQuietly(saved.oldIconKey());
        return saved.user();
    }

    /** 直す中身をデータベースに入れる（取引の中で呼ぶ）。本人がもういなければ 404。 */
    private Saved apply(long userId, ProfileRequest request, boolean changeIcon, String newKey) {
        String oldKey =
                changeIcon
                        ? userMapper.lockIcon(userId).orElseThrow(UserLookup::notFound).iconKey()
                        : null;
        User user =
                userMapper
                        .updateProfile(
                                userId,
                                request.displayName(),
                                request.bio(),
                                changeIcon,
                                newKey,
                                clock.instant())
                        .orElseThrow(UserLookup::notFound);
        return new Saved(UserResponse.from(user, images), oldKey);
    }

    /** 直したあとの本人と、消す古いアイコンのキー（なければ null）。 */
    private record Saved(UserResponse user, String oldIconKey) {}
}

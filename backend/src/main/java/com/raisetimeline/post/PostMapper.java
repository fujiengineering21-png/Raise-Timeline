package com.raisetimeline.post;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** posts の表の読み書き。SQL は resources/mapper/PostMapper.xml に書く。 */
@Mapper
public interface PostMapper {

    /**
     * 投稿を新しい順に読む（R-201・R-202・R-205・R-602）。likedByMe も同じ SQL で読む（DB設計 4.3）。
     *
     * @param following true なら、viewerId の人と、その人がフォローしている人の投稿だけ（「フォロー中」）
     * @param authorId null でなければ、この人の投稿だけ（プロフィールの投稿の一覧）
     * @param cursor この ID より古いものを読む。null なら最新から
     * @param limit 読む件数。続きがあるかを知るため、画面に出す数より1つ多く読む
     */
    List<PostRow> findTimeline(
            @Param("viewerId") long viewerId,
            @Param("following") boolean following,
            @Param("authorId") Long authorId,
            @Param("cursor") Long cursor,
            @Param("limit") int limit);

    /**
     * since より新しい、viewerId 以外の人の投稿があるか。数えずに、1件見つかったら止める。
     *
     * @param following true なら、viewerId の人がフォローしている人の投稿だけを見る（「フォロー中」）
     */
    boolean existsNewer(
            @Param("since") long since,
            @Param("viewerId") long viewerId,
            @Param("following") boolean following);

    /** 投稿を足して、できた ID を返す。画像がなければ imageKey は null。 */
    long insert(
            @Param("userId") long userId,
            @Param("body") String body,
            @Param("imageKey") String imageKey);

    /** 投稿1件。likedByMe は viewerId の人がいいねしたか。 */
    Optional<PostRow> findById(@Param("id") long id, @Param("viewerId") long viewerId);

    /** 投稿を書いた人の ID。投稿がなければ空。 */
    Optional<Long> findOwnerId(@Param("id") long id);

    /**
     * 本人の投稿の行を、取引が終わるまで押さえて（FOR UPDATE）、今の画像のキーを読む。
     * 同時に編集されても、消す古い画像を取り違えないため。本人の投稿がなければ空。
     */
    Optional<PostImage> lockImage(@Param("id") long id, @Param("userId") long userId);

    /**
     * 本人の投稿の本文を直し、編集した時刻を入れる。直した行の数（0 か 1）を返す。
     *
     * @param changeImage true のときだけ、画像のキーを imageKey にする（null なら画像なし）。
     *     false なら画像の列には触れない
     */
    int update(
            @Param("id") long id,
            @Param("userId") long userId,
            @Param("body") String body,
            @Param("changeImage") boolean changeImage,
            @Param("imageKey") String imageKey,
            @Param("now") Instant now);

    /** 本人の投稿を消して、消した行の画像のキーを返す。本人の投稿がなければ空。 */
    Optional<PostImage> delete(@Param("id") long id, @Param("userId") long userId);
}

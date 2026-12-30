package com.raisetimeline.follow;

import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** follows の表の読み書き。SQL は resources/mapper/FollowMapper.xml に書く。 */
@Mapper
public interface FollowMapper {

    /** フォローを足す。もうフォロー中なら何もしない。足した行の数（0 か 1）を返す。 */
    int insert(@Param("followerId") long followerId, @Param("followeeId") long followeeId);

    /** フォローを消す。消した行の数（0 か 1）を返す。 */
    int delete(@Param("followerId") long followerId, @Param("followeeId") long followeeId);

    /** その人のフォロワーの数。 */
    long countFollowers(@Param("userId") long userId);

    /**
     * フォローの一覧を、新しくフォローした順に読む（R-709）。
     *
     * @param followers false なら、その人がフォロー中の人。true なら、その人のフォロワー
     * @param cursor この follows の ID より古いものを読む。null なら最新から
     * @param limit 読む件数。続きがあるかを知るため、画面に出す数より1つ多く読む
     */
    List<FollowRow> findList(
            @Param("userId") long userId,
            @Param("followers") boolean followers,
            @Param("viewerId") long viewerId,
            @Param("cursor") Long cursor,
            @Param("limit") int limit);
}

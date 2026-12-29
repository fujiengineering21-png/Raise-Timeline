package com.raisetimeline.like;

import java.util.Optional;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** likes の表と、posts の like_count の読み書き。SQL は resources/mapper/LikeMapper.xml に書く。 */
@Mapper
public interface LikeMapper {

    /** いいねを足す。もう押してあれば何もしない。足した行の数（0 か 1）を返す。 */
    int insert(@Param("userId") long userId, @Param("postId") long postId);

    /** いいねを消す。消した行の数（0 か 1）を返す。 */
    int delete(@Param("userId") long userId, @Param("postId") long postId);

    /** いいねの数を delta だけ変えて、変えたあとの数を返す。投稿がなければ空。 */
    Optional<Integer> addToCount(@Param("postId") long postId, @Param("delta") int delta);

    /** 今のいいねの数。投稿がなければ空。 */
    Optional<Integer> findCount(@Param("postId") long postId);
}

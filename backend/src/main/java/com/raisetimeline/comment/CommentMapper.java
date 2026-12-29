package com.raisetimeline.comment;

import java.util.List;
import java.util.Optional;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** comments の表と、posts の comment_count の読み書き。SQL は resources/mapper/CommentMapper.xml に書く。 */
@Mapper
public interface CommentMapper {

    /**
     * 投稿のコメントを古い順に読む（R-504）。書いた人も同じ SQL で読む（DB設計 4.5）。
     *
     * @param cursor この ID より新しいものを読む。null なら最初から
     * @param limit 読む件数。続きがあるかを知るため、画面に出す数より1つ多く読む
     */
    List<CommentRow> findByPost(
            @Param("postId") long postId, @Param("cursor") Long cursor, @Param("limit") int limit);

    /** コメントを足して、書いた人と一緒に返す（足すのと読むのを1回の SQL で行う）。投稿がなければ外部キーに当たる。 */
    CommentRow insert(
            @Param("postId") long postId, @Param("userId") long userId, @Param("body") String body);

    /** コメントの数を1増やして、増やしたあとの数を返す。投稿がなければ空。 */
    Optional<Integer> incrementCount(@Param("postId") long postId);

    /** コメントを書いた人の ID。コメントがなければ空。 */
    Optional<Long> findOwnerId(@Param("id") long id);

    /** 本人のコメントを消し、数を1減らして、減ったあとの数を返す。消せなければ空。 */
    Optional<Integer> deleteAndCount(@Param("id") long id, @Param("userId") long userId);
}

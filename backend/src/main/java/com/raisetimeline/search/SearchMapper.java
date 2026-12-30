package com.raisetimeline.search;

import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** ユーザー検索の SQL。中身は resources/mapper/SearchMapper.xml に書く。 */
@Mapper
public interface SearchMapper {

    /**
     * ユーザーIDか表示名に言葉がふくまれる人を、R-805 の順に読む。
     *
     * @param word 整えて小文字にした言葉（ぴったり同じかを比べる）
     * @param contains 部分一致の形（{@code %言葉%}。% と _ と \ は逃がしてある）
     * @param prefix 前方一致の形（{@code 言葉%}。同じく逃がしてある）
     * @param offset 何件目から読むか（0 から数える）
     * @param limit 読む件数。続きがあるかを知るため、画面に出す数より1つ多く読む
     */
    List<SearchRow> search(
            @Param("viewerId") long viewerId,
            @Param("word") String word,
            @Param("contains") String contains,
            @Param("prefix") String prefix,
            @Param("offset") int offset,
            @Param("limit") int limit);
}

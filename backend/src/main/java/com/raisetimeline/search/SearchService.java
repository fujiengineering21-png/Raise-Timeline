package com.raisetimeline.search;

import com.raisetimeline.follow.FollowUserResponse;
import com.raisetimeline.follow.FollowUserResponse.FollowUser;
import com.raisetimeline.image.ImageUrls;
import java.util.List;
import java.util.Optional;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * ユーザー検索（機能定義書 08）。
 *
 * <p>20人分の行と「フォローしているか」を、SQL 1回で読む（N+1 問題を起こさない。DB設計 4.9）。
 */
@Service
public class SearchService {

    /** 1回に読む人数（R-807）。 */
    static final int PAGE_SIZE = 20;

    /**
     * 続きの位置の上限（08 の5章。重くなるのを防ぐ）。この位置より先は読まない。
     * 1000 のときは1001〜1020件目を読むので、出るのは最大1020件。
     */
    static final int MAX_OFFSET = 1000;

    private final SearchMapper searchMapper;

    /** 画像のキーから URL を作る（アイコン）。計算だけで、S3 にもデータベースにも聞かない。 */
    private final ImageUrls imageUrls;

    public SearchService(SearchMapper searchMapper, ImageUrls imageUrls) {
        this.searchMapper = searchMapper;
        this.imageUrls = imageUrls;
    }

    /**
     * ユーザーIDか表示名に言葉がふくまれる人を、20人ずつ読む（F-28）。
     *
     * @param offset 何件目から読むか（0 から数える。呼ぶ側で 0 以上を確かめてある）
     */
    @Transactional(readOnly = true)
    public SearchPage search(long viewerId, String q, long offset) {
        Optional<String> word = SearchWord.searchable(q);
        if (word.isEmpty() || offset > MAX_OFFSET) {
            return SearchPage.empty();
        }
        String escaped = SearchWord.escapeLike(word.get());
        int start = (int) offset;
        List<SearchRow> rows =
                searchMapper.search(
                        viewerId,
                        word.get(),
                        "%" + escaped + "%",
                        escaped + "%",
                        start,
                        PAGE_SIZE + 1);
        boolean hasMore = rows.size() > PAGE_SIZE;
        List<SearchRow> page = hasMore ? rows.subList(0, PAGE_SIZE) : rows;
        int next = start + PAGE_SIZE;
        // 読んだ結果の形を変えるだけ。この中でデータベースは読まない
        return new SearchPage(
                page.stream().map(row -> toResponse(row, viewerId)).toList(),
                hasMore && next <= MAX_OFFSET ? next : null);
    }

    /** 行の形はフォローの一覧と同じ（R-806）。アイコンの URL は、画像の回まで null。 */
    private FollowUserResponse toResponse(SearchRow row, long viewerId) {
        return new FollowUserResponse(
                new FollowUser(
                        row.id(),
                        row.handle(),
                        row.displayName(),
                        row.bio(),
                        imageUrls.urlOf(row.iconKey())),
                row.id() == viewerId,
                row.followingByMe());
    }
}

package com.raisetimeline.auth;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** refresh_tokens の表の読み書き。SQL は resources/mapper/RefreshTokenMapper.xml に書く。 */
@Mapper
public interface RefreshTokenMapper {

    /** 新しい券を1行足す。 */
    void insert(
            @Param("userId") long userId,
            @Param("familyId") UUID familyId,
            @Param("tokenHash") String tokenHash,
            @Param("expiresAt") Instant expiresAt);

    Optional<RefreshToken> findByHash(@Param("tokenHash") String tokenHash);

    /**
     * 同じ家族の券への操作を、トランザクションが終わるまで1つずつにする。
     *
     * <p>出し直し（新しい券を足す）とログアウト（家族を止める）が同時に来ても、
     * 後から来た方は先の方が確定するのを待つので、足したばかりの券も止められる。
     *
     * @return いつも 1（ロックを取れるまで待つ）
     */
    int lockFamily(@Param("familyId") UUID familyId);

    /**
     * 券を「使用済み」にする。まだ使っていない・止めていない・期限内の行だけを変える。
     *
     * <p>同じ券で同時に2回出し直しが来ても、行ロックで1つずつ進むので、1になるのは片方だけ。
     *
     * @return 使用済みにできたら 1、もう使われていた・止められていた・期限切れなら 0
     */
    int markUsed(@Param("id") long id, @Param("now") Instant now);

    /** 家族の券を全部止める（ログアウト・盗まれた疑い）。止めた行の数を返す。 */
    int revokeFamily(@Param("familyId") UUID familyId, @Param("now") Instant now);
}

package com.raisetimeline.user;

import java.time.Instant;
import java.util.Optional;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** users の表の読み書き。SQL は resources/mapper/UserMapper.xml に書く（値は必ず #{} で入れる）。 */
@Mapper
public interface UserMapper {

    /** 1人登録して、できた行を返す。重複不可に当たったら DuplicateKeyException になる。 */
    User insert(NewUser user);

    Optional<User> findByEmail(@Param("email") String email);

    Optional<User> findById(@Param("id") long id);

    boolean existsByEmail(@Param("email") String email);

    boolean existsByHandle(@Param("handle") String handle);

    /** ユーザーIDから、表の ID を読む。いなければ空。 */
    Optional<Long> findIdByHandle(@Param("handle") String handle);

    /**
     * 本人のアイコンのキーを読み、行を押さえる（SELECT … FOR UPDATE）。いなければ空。
     *
     * <p>アイコンを変える・外すときだけ使う。同時に2回変えても、消す古いアイコンを取り違えないため。
     */
    Optional<UserIcon> lockIcon(@Param("id") long id);

    /**
     * 本人の表示名と自己紹介を直して、直したあとの行を返す（F-21）。いなければ空。
     *
     * <p>changeIcon が true のときだけ、アイコンを iconKey にする（null なら外す。R-606）。
     * ユーザーID・メールアドレス・パスワードは直さない（R-605）。
     */
    Optional<User> updateProfile(
            @Param("id") long id,
            @Param("displayName") String displayName,
            @Param("bio") String bio,
            @Param("changeIcon") boolean changeIcon,
            @Param("iconKey") String iconKey,
            @Param("now") Instant now);

    /**
     * パスワードを比べる前に、ログインを1回試すぶんを先に数える（R-110）。
     *
     * <p>止めている間は何も変えずに 0 を返す。止めていなければ回数を1足して 1 を返し、
     * 足した回数が maxFailures に届いたら lockUntil まで止める。前の止める時刻を過ぎていたら、1回目から数え直す。
     *
     * <p>判定と数えるのを1つの SQL で行うので、同じメールアドレスへ同時にたくさん送られても、
     * 比べられるのは止めるまでの maxFailures 回だけになる。
     *
     * @return 数えられたら 1、止めているので試せないなら 0
     */
    int reserveLoginAttempt(
            @Param("id") long id,
            @Param("now") Instant now,
            @Param("lockUntil") Instant lockUntil,
            @Param("maxFailures") int maxFailures);

    /** ログインに成功したので、先に数えた回数と止める時刻を消す。 */
    void resetLoginFailures(@Param("id") long id, @Param("now") Instant now);
}

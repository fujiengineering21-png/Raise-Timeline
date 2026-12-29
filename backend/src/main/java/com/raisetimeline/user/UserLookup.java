package com.raisetimeline.user;

import com.raisetimeline.common.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/** 住所のユーザーID（@taro の taro）から、表の ID を探す。プロフィールとフォローで使う。 */
@Component
public class UserLookup {

    /** いないユーザーのとき（06・07 の6章）。 */
    public static final String NOT_FOUND = "このユーザーは見つかりません";

    private final UserMapper userMapper;

    public UserLookup(UserMapper userMapper) {
        this.userMapper = userMapper;
    }

    /** その人の表の ID。いなければ 404。 */
    public long idOf(String handle) {
        return userMapper.findIdByHandle(handle).orElseThrow(UserLookup::notFound);
    }

    public static ApiException notFound() {
        return new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", NOT_FOUND);
    }
}

package com.raisetimeline.profile;

import java.util.Optional;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** プロフィールを読む SQL。SQL は resources/mapper/ProfileMapper.xml に書く。 */
@Mapper
public interface ProfileMapper {

    /** その人のプロフィールと数。followingByMe は viewerId の人がフォローしているか。いなければ空。 */
    Optional<ProfileRow> findByHandle(
            @Param("handle") String handle, @Param("viewerId") long viewerId);
}

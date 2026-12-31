package com.raisetimeline.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.raisetimeline.image.FakeImageStorage;
import com.raisetimeline.image.TestImages;
import java.awt.image.BufferedImage;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.ResultActions;

/**
 * アイコン画像（機能定義書 06 の R-604・R-606・R-607、AC-604・605・608）。
 * 画像の置き場所は偽物（FakeImageStorage）。本物の S3 にはつながない。
 */
class ProfileIconIntegrationTest extends ApiIntegrationTest {

    private static final String ICON_MESSAGE = "画像は JPEG・PNG・WebP、5MBまでです";

    private static MockMultipartFile icon(byte[] data) {
        return file("icon", data, "icon.png", "image/png");
    }

    private static MockMultipartFile pngIcon() {
        return icon(TestImages.png(300, 200));
    }

    /** プロフィールを、画像を送る形で直す。extra は removeIcon などの足す項目。 */
    private ResultActions saveProfile(
            String token, String displayName, MockMultipartFile icon, Map<String, String> extra)
            throws Exception {
        Map<String, String> fields = new HashMap<>(extra);
        fields.put("displayName", displayName);
        fields.put("bio", "よろしく");
        return upload(HttpMethod.PUT, "/api/users/me", token, fields, icon);
    }

    private ResultActions saveProfile(String token, String displayName, MockMultipartFile icon)
            throws Exception {
        return saveProfile(token, displayName, icon, Map.of());
    }

    private String iconKey(String handle) {
        return jdbc.queryForObject(
                "SELECT icon_key FROM users WHERE handle = ?", String.class, handle);
    }

    private String displayName(String handle) {
        return jdbc.queryForObject(
                "SELECT display_name FROM users WHERE handle = ?", String.class, handle);
    }

    @Test
    @DisplayName("表示名・自己紹介と一緒にアイコンを変えられる。真ん中を正方形にして 400px の JPEG で置く（AC-604）")
    void changesIcon() throws Exception {
        String taro = signup("taro");

        ResultActions result =
                saveProfile(taro, "太郎", pngIcon())
                        .andExpect(status().isOk())
                        .andExpect(jsonPath("$.data.displayName").value("太郎"))
                        .andExpect(jsonPath("$.data.bio").value("よろしく"));

        String key = iconKey("taro");
        assertThat(key).matches("icons/[0-9a-f-]{36}\\.jpg");
        assertThat((String) read(result, "$.data.iconUrl")).isEqualTo(FakeImageStorage.urlOf(key));
        assertThat(images().bytes(key))
                .hasValueSatisfying(bytes -> {
                    BufferedImage saved = TestImages.read(bytes);
                    assertThat(saved.getWidth()).isEqualTo(400);
                    assertThat(saved.getHeight()).isEqualTo(400);
                });
    }

    @Test
    @DisplayName("アイコンを変えると、過去の投稿・コメント・プロフィール・一覧・検索・自分の情報も新しくなる（AC-605）")
    void newIconAppearsEverywhere() throws Exception {
        String taro = signup("taro");
        String hanako = signup("hanako");
        long postId = insertPost(userId("taro"));
        insertComments(postId, userId("taro"), 1);
        call(HttpMethod.POST, "/api/users/taro/follow", hanako).andExpect(status().isOk());

        saveProfile(taro, "太郎", pngIcon()).andExpect(status().isOk());
        String url = FakeImageStorage.urlOf(iconKey("taro"));

        call(HttpMethod.GET, "/api/timeline?tab=all", hanako)
                .andExpect(jsonPath("$.data.items[0].author.iconUrl").value(url))
                .andExpect(jsonPath("$.data.items[0].author.displayName").value("太郎"));
        call(HttpMethod.GET, "/api/posts/" + postId + "/comments", hanako)
                .andExpect(jsonPath("$.data.items[0].author.iconUrl").value(url));
        call(HttpMethod.GET, "/api/users/taro", hanako)
                .andExpect(jsonPath("$.data.user.iconUrl").value(url));
        call(HttpMethod.GET, "/api/users/hanako/following", hanako)
                .andExpect(jsonPath("$.data.items[0].user.iconUrl").value(url));
        searchUsers(hanako, "taro", null)
                .andExpect(jsonPath("$.data.items[0].user.iconUrl").value(url));
        call(HttpMethod.GET, "/api/auth/me", taro).andExpect(jsonPath("$.data.iconUrl").value(url));
    }

    @Test
    @DisplayName("アイコンを変えると、古いアイコンを S3 から消す")
    void replacesIcon() throws Exception {
        String taro = signup("taro");
        saveProfile(taro, "太郎", pngIcon()).andExpect(status().isOk());
        String oldKey = iconKey("taro");

        saveProfile(taro, "太郎", icon(TestImages.jpeg(500, 500))).andExpect(status().isOk());

        String newKey = iconKey("taro");
        assertThat(newKey).isNotEqualTo(oldKey);
        assertThat(images().keys()).containsExactly(newKey);
        assertThat(images().deletedKeys()).containsExactly(oldKey);
    }

    @Test
    @DisplayName("アイコンを外すと、人型のアイコンに戻る（URL なし）。S3 からも消す（AC-608）")
    void removesIcon() throws Exception {
        String taro = signup("taro");
        saveProfile(taro, "太郎", pngIcon()).andExpect(status().isOk());
        String oldKey = iconKey("taro");

        saveProfile(taro, "太郎", null, Map.of("removeIcon", "true"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.iconUrl").doesNotExist());

        assertThat(iconKey("taro")).isNull();
        assertThat(images().keys()).isEmpty();
        assertThat(images().deletedKeys()).containsExactly(oldKey);
    }

    @Test
    @DisplayName("アイコンに触れなければ、アイコンはそのまま（multipart でも JSON でも）")
    void keepsIconWhenNotChanged() throws Exception {
        String taro = signup("taro");
        saveProfile(taro, "太郎", pngIcon()).andExpect(status().isOk());
        String key = iconKey("taro");

        saveProfile(taro, "名前だけ", null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.iconUrl").value(FakeImageStorage.urlOf(key)));
        call(HttpMethod.PUT, "/api/users/me", taro, "{\"displayName\":\"JSON\",\"bio\":\"\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.iconUrl").value(FakeImageStorage.urlOf(key)));

        assertThat(iconKey("taro")).isEqualTo(key);
        assertThat(images().deletedKeys()).isEmpty();
    }

    @Test
    @DisplayName("形式が違う・大きすぎるアイコンは断り、ほかの項目も保存しない（06 の6章）")
    void rejectsInvalidIcon() throws Exception {
        String taro = signup("taro");

        saveProfile(taro, "保存されない", file("icon", TestImages.gif(10, 10), "a.png", "image/png"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("INVALID_IMAGE"))
                .andExpect(jsonPath("$.error.message").value(ICON_MESSAGE));
        byte[] tooLarge = new byte[5 * 1024 * 1024 + 1];
        System.arraycopy(TestImages.png(1, 1), 0, tooLarge, 0, 8);
        saveProfile(taro, "保存されない", icon(tooLarge))
                .andExpect(status().is(413))
                .andExpect(jsonPath("$.error.code").value("IMAGE_TOO_LARGE"))
                .andExpect(jsonPath("$.error.message").value(ICON_MESSAGE));
        saveProfile(taro, "保存されない", icon(TestImages.png(4097, 1)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("IMAGE_TOO_BIG"))
                .andExpect(jsonPath("$.error.message").value("画像は縦横4096ピクセルまでです"));

        assertThat(displayName("taro")).isEqualTo("taroさん");
        assertThat(iconKey("taro")).isNull();
        assertThat(images().keys()).isEmpty();
    }

    @Test
    @DisplayName("表示名が正しくなければ、アイコンも置かない")
    void invalidNameUploadsNothing() throws Exception {
        String taro = signup("taro");

        saveProfile(taro, "", pngIcon())
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.displayName").value("表示名は1〜50字で入力してください"));

        assertThat(images().keys()).isEmpty();
        assertThat(iconKey("taro")).isNull();
    }

    @Test
    @DisplayName("S3 に置けなかったら、表示名も自己紹介も保存しない（503）")
    void storageFailureSavesNothing() throws Exception {
        String taro = signup("taro");
        images().failPuts(true);

        saveProfile(taro, "保存されない", pngIcon())
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error.code").value("IMAGE_SAVE_FAILED"))
                .andExpect(jsonPath("$.error.message").value("画像を保存できませんでした。もう一度お試しください"));

        assertThat(displayName("taro")).isEqualTo("taroさん");
        assertThat(iconKey("taro")).isNull();
    }

    @Test
    @DisplayName("データベースに保存できなかったら、置いたアイコンを消す")
    void databaseFailureRemovesUploadedIcon() throws Exception {
        String taro = signup("taro");
        // 券は正しいが、その人がもういない
        jdbc.update("DELETE FROM users WHERE handle = 'taro'");

        saveProfile(taro, "太郎", pngIcon()).andExpect(status().isNotFound());

        assertThat(images().keys()).isEmpty();
        assertThat(images().deletedKeys()).hasSize(1);
    }

    @Test
    @DisplayName("アイコンを付けるのと外すのを同時に頼まれたら、断る")
    void rejectsIconAndRemoveTogether() throws Exception {
        String taro = signup("taro");

        saveProfile(taro, "両方", pngIcon(), Map.of("removeIcon", "true"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("INVALID_BODY"));

        assertThat(images().keys()).isEmpty();
        assertThat(displayName("taro")).isEqualTo("taroさん");
    }

    @Test
    @DisplayName("古いアイコンを S3 で消せなくても、保存は終わる（ログに残す）")
    void savesEvenIfOldIconCannotBeDeleted() throws Exception {
        String taro = signup("taro");
        saveProfile(taro, "太郎", pngIcon()).andExpect(status().isOk());
        images().failDeletes(true);

        saveProfile(taro, "太郎", null, Map.of("removeIcon", "true")).andExpect(status().isOk());

        assertThat(iconKey("taro")).isNull();
    }
}

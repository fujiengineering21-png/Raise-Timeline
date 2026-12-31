package com.raisetimeline.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.raisetimeline.image.FakeImageStorage;
import com.raisetimeline.image.TestImages;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.ResultActions;

/**
 * 投稿の画像（機能定義書 03 の R-304・R-307・R-310、AC-302・304・306・310・311）。
 * 画像の置き場所は偽物（FakeImageStorage）。本物の S3 にはつながない。
 */
class PostImageIntegrationTest extends ApiIntegrationTest {

    private static final String POST_INVALID = "画像は JPEG・PNG・WebP を選んでください";

    private static MockMultipartFile png() {
        return file("image", TestImages.png(40, 30), "photo.png", "image/png");
    }

    private ResultActions createWithImage(String token, String body, MockMultipartFile image)
            throws Exception {
        return upload(HttpMethod.POST, "/api/posts", token, Map.of("body", body), image);
    }

    private String imageKey(long postId) {
        return jdbc.queryForObject(
                "SELECT image_key FROM posts WHERE id = ?", String.class, postId);
    }

    /** 画像つきで投稿して、投稿の ID を返す。 */
    private long postWithImage(String token) throws Exception {
        Number id =
                read(
                        createWithImage(token, "画像つき", png()).andExpect(status().isCreated()),
                        "$.data.id");
        return id.longValue();
    }

    @Test
    @DisplayName("本文と画像1枚で投稿できる。画像は JPEG に作り直して置き、URL を返す（AC-302）")
    void createsPostWithImage() throws Exception {
        String taro = signup("taro");

        ResultActions result =
                createWithImage(taro, "画像つきの投稿", png())
                        .andExpect(status().isCreated())
                        .andExpect(jsonPath("$.data.body").value("画像つきの投稿"));

        long id = ((Number) read(result, "$.data.id")).longValue();
        String key = imageKey(id);
        assertThat(key).matches("posts/[0-9a-f-]{36}\\.jpg");
        assertThat((String) read(result, "$.data.imageUrl")).isEqualTo(FakeImageStorage.urlOf(key));
        assertThat(images().bytes(key))
                .hasValueSatisfying(bytes -> assertThat(bytes).startsWith(0xff, 0xd8, 0xff));
    }

    @Test
    @DisplayName("画像を付けずに、同じ形で送っても投稿できる")
    void createsPostWithoutImageInMultipart() throws Exception {
        String taro = signup("taro");

        createWithImage(taro, "文字だけ", null)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.imageUrl").doesNotExist());
        assertThat(images().keys()).isEmpty();
    }

    @Test
    @DisplayName("画像だけ・空白だけの投稿はできない。画像も置かない（AC-304）")
    void rejectsImageOnlyPost() throws Exception {
        String taro = signup("taro");

        for (String body : new String[] {"", "   "}) {
            createWithImage(taro, body, png())
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error.fields.body").value("本文は1〜280字で入力してください"));
        }
        assertThat(count("SELECT COUNT(*) FROM posts")).isZero();
        assertThat(images().keys()).isEmpty();
    }

    @Test
    @DisplayName("GIF は付けられない。名前や種類が PNG でも、中身で確かめる（AC-306）")
    void rejectsGifByContent() throws Exception {
        String taro = signup("taro");

        createWithImage(
                        taro,
                        "GIF",
                        file("image", TestImages.gif(10, 10), "photo.png", "image/png"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("INVALID_IMAGE"))
                .andExpect(jsonPath("$.error.message").value(POST_INVALID));
        assertThat(count("SELECT COUNT(*) FROM posts")).isZero();
        assertThat(images().keys()).isEmpty();

        // 名前と種類が GIF でも、中身が PNG なら受け取る
        createWithImage(
                        taro,
                        "PNG",
                        file("image", TestImages.png(10, 10), "photo.gif", "image/gif"))
                .andExpect(status().isCreated());
    }

    @Test
    @DisplayName("縦か横が4096ピクセルを超える画像は付けられない")
    void rejectsTooBigImage() throws Exception {
        String taro = signup("taro");

        createWithImage(taro, "大きい", file("image", TestImages.png(4097, 1), "big.png", "image/png"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("IMAGE_TOO_BIG"))
                .andExpect(jsonPath("$.error.message").value("画像は縦横4096ピクセルまでです"));
        assertThat(count("SELECT COUNT(*) FROM posts")).isZero();
    }

    @Test
    @DisplayName("S3 に置けなかったら、投稿そのものを保存しない（503）")
    void storageFailureSavesNothing() throws Exception {
        String taro = signup("taro");
        images().failPuts(true);

        createWithImage(taro, "保存されない", png())
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.error.code").value("IMAGE_SAVE_FAILED"))
                .andExpect(jsonPath("$.error.message").value("画像を保存できませんでした。もう一度お試しください"));
        assertThat(count("SELECT COUNT(*) FROM posts")).isZero();
    }

    @Test
    @DisplayName("データベースに保存できなかったら、置いた画像を消す")
    void databaseFailureRemovesUploadedImage() throws Exception {
        String taro = signup("taro");
        // 券は正しいが、その人がもういない（投稿の行を足すと、外部キーで失敗する）
        jdbc.update("DELETE FROM users WHERE handle = 'taro'");

        createWithImage(taro, "保存されない", png()).andExpect(status().isInternalServerError());

        assertThat(images().keys()).isEmpty();
        assertThat(images().deletedKeys()).hasSize(1);
    }

    @Test
    @DisplayName("編集で画像を差し替えると、古い画像を S3 から消す（R-307）")
    void replacesImage() throws Exception {
        String taro = signup("taro");
        long id = postWithImage(taro);
        String oldKey = imageKey(id);

        ResultActions result =
                upload(HttpMethod.PUT, "/api/posts/" + id, taro, Map.of("body", "差し替えた"), png())
                        .andExpect(status().isOk())
                        .andExpect(jsonPath("$.data.editedAt").isNotEmpty());

        String newKey = imageKey(id);
        assertThat(newKey).isNotEqualTo(oldKey);
        assertThat((String) read(result, "$.data.imageUrl"))
                .isEqualTo(FakeImageStorage.urlOf(newKey));
        assertThat(images().keys()).containsExactly(newKey);
        assertThat(images().deletedKeys()).containsExactly(oldKey);
    }

    @Test
    @DisplayName("編集で画像を外すと、画像なしになり、S3 からも消す（R-307）")
    void removesImage() throws Exception {
        String taro = signup("taro");
        long id = postWithImage(taro);
        String oldKey = imageKey(id);

        upload(
                        HttpMethod.PUT,
                        "/api/posts/" + id,
                        taro,
                        Map.of("body", "外した", "removeImage", "true"),
                        null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.imageUrl").doesNotExist());

        assertThat(imageKey(id)).isNull();
        assertThat(images().keys()).isEmpty();
        assertThat(images().deletedKeys()).containsExactly(oldKey);
    }

    @Test
    @DisplayName("編集で画像に触れなければ、画像はそのまま（multipart でも JSON でも）")
    void keepsImageWhenNotChanged() throws Exception {
        String taro = signup("taro");
        long id = postWithImage(taro);
        String key = imageKey(id);

        upload(HttpMethod.PUT, "/api/posts/" + id, taro, Map.of("body", "本文だけ"), null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.imageUrl").value(FakeImageStorage.urlOf(key)));
        call(HttpMethod.PUT, "/api/posts/" + id, taro, "{\"body\":\"JSON で本文だけ\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.imageUrl").value(FakeImageStorage.urlOf(key)));

        assertThat(imageKey(id)).isEqualTo(key);
        assertThat(images().deletedKeys()).isEmpty();
    }

    @Test
    @DisplayName("画像を付けるのと外すのを同時に頼まれたら、断る")
    void rejectsImageAndRemoveTogether() throws Exception {
        String taro = signup("taro");
        long id = postWithImage(taro);
        String key = imageKey(id);

        upload(
                        HttpMethod.PUT,
                        "/api/posts/" + id,
                        taro,
                        Map.of("body", "両方", "removeImage", "true"),
                        png())
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("INVALID_BODY"));
        assertThat(imageKey(id)).isEqualTo(key);
        assertThat(images().keys()).containsExactly(key);
    }

    @Test
    @DisplayName("他の人の投稿・ない投稿は、画像つきでも直せない。画像も置かない（AC-310）")
    void cannotEditOthersPostWithImage() throws Exception {
        String taro = signup("taro");
        String hanako = signup("hanako");
        long id = postWithImage(taro);
        String key = imageKey(id);

        upload(HttpMethod.PUT, "/api/posts/" + id, hanako, Map.of("body", "乗っ取り"), png())
                .andExpect(status().isForbidden());
        upload(
                        HttpMethod.PUT,
                        "/api/posts/" + id,
                        hanako,
                        Map.of("body", "外す", "removeImage", "true"),
                        null)
                .andExpect(status().isForbidden());
        upload(HttpMethod.PUT, "/api/posts/999999", taro, Map.of("body", "ない"), png())
                .andExpect(status().isNotFound());

        assertThat(imageKey(id)).isEqualTo(key);
        assertThat(images().keys()).containsExactly(key);
        assertThat(images().deletedKeys()).isEmpty();
    }

    @Test
    @DisplayName("投稿を消すと、画像も S3 から消える（R-310・AC-311）")
    void deletingPostRemovesImage() throws Exception {
        String taro = signup("taro");
        long id = postWithImage(taro);
        String key = imageKey(id);

        call(HttpMethod.DELETE, "/api/posts/" + id, taro).andExpect(status().isNoContent());

        assertThat(count("SELECT COUNT(*) FROM posts")).isZero();
        assertThat(images().keys()).isEmpty();
        assertThat(images().deletedKeys()).containsExactly(key);
    }

    @Test
    @DisplayName("S3 で消すのに失敗しても、投稿の削除は終わる（画像はログに残す）")
    void deleteSucceedsEvenIfStorageFails() throws Exception {
        String taro = signup("taro");
        long id = postWithImage(taro);
        images().failDeletes(true);

        call(HttpMethod.DELETE, "/api/posts/" + id, taro).andExpect(status().isNoContent());
        assertThat(count("SELECT COUNT(*) FROM posts")).isZero();
    }

    @Test
    @DisplayName("タイムラインと詳細でも、画像と書いた人のアイコンの URL を返す")
    void timelineReturnsImageAndIconUrls() throws Exception {
        String taro = signup("taro");
        long id = postWithImage(taro);
        String key = imageKey(id);
        jdbc.update("UPDATE users SET icon_key = 'icons/taro.jpg' WHERE handle = 'taro'");

        call(HttpMethod.GET, "/api/timeline?tab=all", taro)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[0].imageUrl").value(FakeImageStorage.urlOf(key)))
                .andExpect(
                        jsonPath("$.data.items[0].author.iconUrl")
                                .value(FakeImageStorage.urlOf("icons/taro.jpg")));
        call(HttpMethod.GET, "/api/posts/" + id, taro)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.imageUrl").value(FakeImageStorage.urlOf(key)));
    }
}

package com.raisetimeline.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import jakarta.validation.ValidatorFactory;
import java.time.Duration;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** 新規登録の入力チェック（機能定義書 01 の5章）を、境界の値で確かめる。 */
class SignupRequestValidationTest {

    private static ValidatorFactory factory;

    private static Validator validator;

    @BeforeAll
    static void setUp() {
        factory = Validation.buildDefaultValidatorFactory();
        validator = factory.getValidator();
    }

    @AfterAll
    static void tearDown() {
        factory.close();
    }

    private static SignupRequest valid() {
        return new SignupRequest("taro@example.com", "password1", "taro", "太郎");
    }

    private static Set<String> badFields(SignupRequest request) {
        return validator.validate(request).stream()
                .map(v -> v.getPropertyPath().toString())
                .collect(Collectors.toSet());
    }

    private static Set<String> messages(SignupRequest request) {
        return validator.validate(request).stream()
                .map(ConstraintViolation::getMessage)
                .collect(Collectors.toSet());
    }

    @Test
    @DisplayName("正しい値なら、どの項目も通る")
    void validRequestPasses() {
        assertThat(badFields(valid())).isEmpty();
    }

    @Test
    @DisplayName("メールアドレスは前後の空白を取り、小文字にそろえる")
    void emailIsTrimmedAndLowercased() {
        SignupRequest request = new SignupRequest("  Taro@Example.COM ", "password1", "taro", "太郎");
        assertThat(request.email()).isEqualTo("taro@example.com");
        assertThat(badFields(request)).isEmpty();
    }

    @Test
    @DisplayName("メールアドレスの前後の NBSP・全角の空白・BOM なども取る（画面と同じ決まり）")
    void emailInvisibleEdgesAreTrimmed() {
        for (String email :
                new String[] {
                    "taro@example.com\u00A0",
                    "\u3000taro@example.com",
                    "\uFEFFtaro@example.com\u0085"
                }) {
            SignupRequest request = new SignupRequest(email, "password1", "taro", "太郎");
            assertThat(request.email()).isEqualTo("taro@example.com");
            assertThat(badFields(request)).isEmpty();
        }
    }

    @Test
    @DisplayName("メールアドレスの途中に NBSP やゼロ幅の空白があれば、形が正しくない")
    void emailInnerInvisibleCharsFail() {
        assertThat(messages(withEmail("taro\u00A0@example.com")))
                .containsExactly("メールアドレスの形が正しくありません");
        assertThat(messages(withEmail("ta\u200Bro@example.com")))
                .containsExactly("メールアドレスの形が正しくありません");
        assertThat(messages(withEmail("\u200Btaro@example.com")))
                .containsExactly("メールアドレスの形が正しくありません");
    }

    @Test
    @DisplayName("表示名の前後の NBSP も取る")
    void displayNameNbspIsTrimmed() {
        SignupRequest request = new SignupRequest("a@b.c", "password1", "taro", "\u00A0太郎\u00A0");
        assertThat(request.displayName()).isEqualTo("太郎");
    }

    @Test
    @DisplayName("表示名は前後の空白を取る。全角の空白も取る")
    void displayNameIsTrimmed() {
        SignupRequest request = new SignupRequest("a@b.c", "password1", "taro", "　太郎 ");
        assertThat(request.displayName()).isEqualTo("太郎");
    }

    @Test
    @DisplayName("パスワードの前後の空白は取らない")
    void passwordIsNotTrimmed() {
        SignupRequest request = new SignupRequest("a@b.c", " password1 ", "taro", "太郎");
        assertThat(request.password()).isEqualTo(" password1 ");
    }

    @Test
    @DisplayName("どれも空なら、4つの項目すべてに理由が付く")
    void allEmptyFailsEveryField() {
        assertThat(badFields(new SignupRequest("", "", "", "")))
                .containsExactlyInAnyOrder("email", "password", "handle", "displayName");
        assertThat(badFields(new SignupRequest(null, null, null, null)))
                .containsExactlyInAnyOrder("email", "password", "handle", "displayName");
    }

    @Test
    @DisplayName("空のときは「入れてください」の文だけを出す")
    void emptyShowsOnlyRequiredMessage() {
        assertThat(messages(new SignupRequest("", "", "", "")))
                .containsExactlyInAnyOrder(
                        "メールアドレスを入れてください", "パスワードを入れてください", "ユーザーIDを入れてください", "表示名を入れてください");
    }

    @ParameterizedTest
    @ValueSource(strings = {"taro", "taro@", "@example.com", "taro@example", "ta ro@example.com"})
    @DisplayName("メールアドレスの形でなければ断る")
    void invalidEmailFails(String email) {
        assertThat(badFields(new SignupRequest(email, "password1", "taro", "太郎")))
                .containsExactly("email");
    }

    @Test
    @DisplayName("点の入ったメールアドレスは通し、点が続くドメインは断る")
    void dottedEmails() {
        assertThat(badFields(withEmail("taro.yamada@mail.example.co.jp"))).isEmpty();
        assertThat(badFields(withEmail("taro@example..com"))).containsExactly("email");
        assertThat(badFields(withEmail("taro@.example.com"))).containsExactly("email");
    }

    @Test
    @DisplayName("とても長いメールアドレスでも、チェックがすぐ終わる（後戻りで固まらない）")
    void longEmailIsCheckedQuickly() {
        String attack = "a@" + ".".repeat(200_000) + "@";
        assertTimeoutPreemptively(
                Duration.ofSeconds(2),
                () -> assertThat(badFields(withEmail(attack))).containsExactly("email"));
    }

    @Test
    @DisplayName("メールアドレスは254字まで")
    void emailUpTo254() {
        String local = "a".repeat(64);
        String ok = local + "@" + "b".repeat(254 - 64 - 1 - 4) + ".com";
        assertThat(ok).hasSize(254);
        assertThat(badFields(new SignupRequest(ok, "password1", "taro", "太郎"))).isEmpty();
        assertThat(badFields(new SignupRequest("a" + ok, "password1", "taro", "太郎")))
                .containsExactly("email");
    }

    @Test
    @DisplayName("パスワードは8〜64字（7字と65字は断る）")
    void passwordLengthBoundaries() {
        assertThat(badFields(withPassword("abcdef1"))).containsExactly("password");
        assertThat(badFields(withPassword("abcdefg1"))).isEmpty();
        assertThat(badFields(withPassword("a".repeat(63) + "1"))).isEmpty();
        assertThat(badFields(withPassword("a".repeat(64) + "1"))).containsExactly("password");
    }

    @Test
    @DisplayName("パスワードは英字と数字を両方ふくむ")
    void passwordNeedsLetterAndDigit() {
        assertThat(messages(withPassword("abcdefgh"))).containsExactly("パスワードには英字と数字を両方入れてください");
        assertThat(badFields(withPassword("12345678"))).containsExactly("password");
        assertThat(badFields(withPassword("パスワードabc1"))).isEmpty();
    }

    @Test
    @DisplayName("BCrypt が扱えない長さ（72バイトより多い）のパスワードは断る")
    void passwordOver72BytesFails() {
        // 日本語は1字3バイト。「あ」22字＋a1 は68バイト、24字＋a1 は74バイト
        assertThat(badFields(withPassword("あ".repeat(22) + "a1"))).isEmpty();
        assertThat(badFields(withPassword("あ".repeat(24) + "a1"))).containsExactly("password");
    }

    @Test
    @DisplayName("ユーザーIDは3〜15字の小文字の英字・数字・_")
    void handleRules() {
        assertThat(badFields(withHandle("ab"))).containsExactly("handle");
        assertThat(badFields(withHandle("abc"))).isEmpty();
        assertThat(badFields(withHandle("a_1".repeat(5)))).isEmpty();
        assertThat(badFields(withHandle("a".repeat(16)))).containsExactly("handle");
        assertThat(badFields(withHandle("Taro"))).containsExactly("handle");
        assertThat(badFields(withHandle("taro-1"))).containsExactly("handle");
        assertThat(badFields(withHandle("たろう"))).containsExactly("handle");
    }

    @ParameterizedTest
    @ValueSource(
            strings = {"login", "signup", "search", "settings", "api", "admin", "posts", "users"})
    @DisplayName("画面の住所と同じ言葉は、ユーザーIDに使えない")
    void reservedHandleFails(String handle) {
        assertThat(messages(withHandle(handle))).containsExactly("このユーザーIDは使えません");
    }

    @Test
    @DisplayName("表示名は1〜50字。絵文字も1字と数える")
    void displayNameLength() {
        assertThat(badFields(withName("あ".repeat(50)))).isEmpty();
        assertThat(badFields(withName("あ".repeat(51)))).containsExactly("displayName");
        assertThat(badFields(withName("😀".repeat(50)))).isEmpty();
        assertThat(badFields(withName("😀".repeat(51)))).containsExactly("displayName");
    }

    @Test
    @DisplayName("表示名が空白だけなら断る")
    void blankDisplayNameFails() {
        assertThat(messages(withName("　 　"))).containsExactly("表示名を入れてください");
    }

    @Test
    @DisplayName("M2：メールアドレスと表示名に制御文字（NUL・改行）が入っていたら断る")
    void controlCharactersFail() {
        assertThat(messages(withEmail("ta\u0000ro@example.com"))).contains("メールアドレスに使えない文字が入っています");
        assertThat(messages(withName("太\u0000郎"))).containsExactly("表示名に使えない文字が入っています");
        assertThat(messages(withName("太\n郎"))).containsExactly("表示名に使えない文字が入っています");
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "\u00A0", // NBSP（改行しない空白）
                "\u200B", // ゼロ幅の空白
                "\u200B\u200D\uFEFF", // ゼロ幅の空白・結合子・BOM
                "\u3164", // ハングルの埋め字
                "\u2800", // 点字の空白
                "\u00A0\u3000\u200B" // いろいろな空白の組み合わせ
            })
    @DisplayName("見えない文字だけの表示名は「入れてください」で断る")
    void invisibleDisplayNameFails(String name) {
        assertThat(messages(withName(name))).containsExactly("表示名を入れてください");
    }

    @Test
    @DisplayName("絵文字の組み合わせ（ゼロ幅の結合子を使う）や、見える字のある名前は通す")
    void visibleNamesPass() {
        assertThat(badFields(withName("👨\u200D👩\u200D👧"))).isEmpty();
        assertThat(badFields(withName("太\u00A0郎"))).isEmpty();
        assertThat(badFields(withName("\u200B太郎"))).isEmpty();
    }

    private static SignupRequest withEmail(String email) {
        return new SignupRequest(email, "password1", "taro", "太郎");
    }

    private static SignupRequest withPassword(String password) {
        return new SignupRequest("taro@example.com", password, "taro", "太郎");
    }

    private static SignupRequest withHandle(String handle) {
        return new SignupRequest("taro@example.com", "password1", handle, "太郎");
    }

    private static SignupRequest withName(String name) {
        return new SignupRequest("taro@example.com", "password1", "taro", name);
    }
}

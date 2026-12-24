package com.raisetimeline.config;

import com.nimbusds.jose.jwk.source.ImmutableSecret;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtIssuerValidator;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;

/**
 * JWT を作る道具と、確かめる道具。署名は HS256（1つの秘密の鍵で作り、同じ鍵で確かめる）。
 * 鍵は .env の RAISE_JWT_SECRET から読む。なければ起動しない。
 */
@Configuration
public class JwtConfig {

    /** JWT を作ったのがこのサーバーだと示す名前。確かめるときもこの名前かを見る。 */
    public static final String ISSUER = "raise-timeline";

    /** HS256 の鍵に要る長さ（256ビット＝32バイト）。 */
    static final int MIN_SECRET_BYTES = 32;

    @Bean
    public SecretKey jwtSecretKey(@Value("${RAISE_JWT_SECRET}") String secret) {
        return secretKey(secret);
    }

    @Bean
    public JwtEncoder jwtEncoder(SecretKey jwtSecretKey) {
        return encoder(jwtSecretKey);
    }

    @Bean
    public JwtDecoder jwtDecoder(SecretKey jwtSecretKey, Clock clock) {
        return decoder(jwtSecretKey, clock);
    }

    /** 文字の鍵を、HS256 の鍵にする。短い鍵と、見本のままの鍵は受け付けない。 */
    public static SecretKey secretKey(String secret) {
        if (secret == null || secret.contains("change_me")) {
            throw new IllegalStateException(
                    "RAISE_JWT_SECRET が見本のままです。.env に乱数を書いてください（例：openssl rand -hex 32）");
        }
        byte[] bytes = secret.getBytes(StandardCharsets.UTF_8);
        if (bytes.length < MIN_SECRET_BYTES) {
            throw new IllegalStateException("RAISE_JWT_SECRET は32文字以上にしてください");
        }
        return new SecretKeySpec(bytes, "HmacSHA256");
    }

    public static JwtEncoder encoder(SecretKey key) {
        return new NimbusJwtEncoder(new ImmutableSecret<>(key));
    }

    /**
     * 署名・期限・作った人（issuer）を確かめる道具。期限は、時計のずれを考えずにぴったりで切る
     * （サーバーは自分で作った JWT だけを確かめるので、ずれを見込む必要がない）。
     */
    public static JwtDecoder decoder(SecretKey key, Clock clock) {
        NimbusJwtDecoder decoder =
                NimbusJwtDecoder.withSecretKey(key).macAlgorithm(MacAlgorithm.HS256).build();
        JwtTimestampValidator timestamp = new JwtTimestampValidator(Duration.ZERO);
        timestamp.setClock(clock);
        decoder.setJwtValidator(
                new DelegatingOAuth2TokenValidator<>(timestamp, new JwtIssuerValidator(ISSUER)));
        return decoder;
    }
}

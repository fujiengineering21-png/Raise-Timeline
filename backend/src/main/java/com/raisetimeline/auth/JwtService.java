package com.raisetimeline.auth;

import com.raisetimeline.config.AuthProperties;
import com.raisetimeline.config.JwtConfig;
import com.raisetimeline.user.User;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.stereotype.Service;

/**
 * アクセストークン（JWT）を作る。期限は短く（初めは15分）、切れたら画面がリフレッシュトークンで
 * 出し直す（要件定義書 Q5）。期限は raise.auth.access-token-ttl で変えられる。
 */
@Service
public class JwtService {

    private final JwtEncoder encoder;

    private final Clock clock;

    private final Duration ttl;

    public JwtService(JwtEncoder encoder, Clock clock, AuthProperties properties) {
        this.encoder = encoder;
        this.clock = clock;
        this.ttl = properties.accessTokenTtl();
    }

    /** その人の JWT を作る。sub（だれか）にはユーザーの番号だけを入れ、メールアドレスは入れない。 */
    public AuthToken issue(User user) {
        Instant now = clock.instant();
        Instant expiresAt = now.plus(ttl);
        JwtClaimsSet claims =
                JwtClaimsSet.builder()
                        .issuer(JwtConfig.ISSUER)
                        .subject(Long.toString(user.id()))
                        .issuedAt(now)
                        .expiresAt(expiresAt)
                        .build();
        JwsHeader header = JwsHeader.with(MacAlgorithm.HS256).build();
        String token = encoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
        return new AuthToken(token, expiresAt);
    }
}

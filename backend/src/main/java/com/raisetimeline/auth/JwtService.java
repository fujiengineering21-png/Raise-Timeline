package com.raisetimeline.auth;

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

/** ログインの証明書（JWT）を作る。期限は1時間の1種類だけで、リフレッシュトークンは作らない（要件定義書 Q5）。 */
@Service
public class JwtService {

    /** JWT の期限。 */
    public static final Duration TOKEN_TTL = Duration.ofHours(1);

    private final JwtEncoder encoder;

    private final Clock clock;

    public JwtService(JwtEncoder encoder, Clock clock) {
        this.encoder = encoder;
        this.clock = clock;
    }

    /** その人の JWT を作る。sub（だれか）にはユーザーの番号だけを入れ、メールアドレスは入れない。 */
    public AuthToken issue(User user) {
        Instant now = clock.instant();
        Instant expiresAt = now.plus(TOKEN_TTL);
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

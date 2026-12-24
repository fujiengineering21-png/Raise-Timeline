package com.raisetimeline.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.server.resource.web.BearerTokenResolver;
import org.springframework.security.oauth2.server.resource.web.DefaultBearerTokenResolver;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.OrRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;

/**
 * だれが、どの API を使えるか（Spring Security 7）。
 *
 * <ul>
 *   <li>ログインの状態はサーバーに残さない（セッションを作らない）。毎回 JWT で本人を確かめる
 *   <li>JWT は {@code Authorization: Bearer} の見出しで届く。Cookie を使わないので、
 *       ほかのサイトから勝手に送られる心配（CSRF）がなく、CSRF 対策は切る（非機能要件 N-14）
 *   <li>ログインなしで使えるのは、新規登録とログインだけ
 *   <li>新規登録とログインでは、届いた JWT を読まない。期限切れの JWT が付いたままでも、
 *       ログインし直せるようにするため
 * </ul>
 */
@Configuration
public class SecurityConfig {

    /** ログインなしで使える API。 */
    static final RequestMatcher PUBLIC_ENDPOINTS =
            new OrRequestMatcher(
                    PathPatternRequestMatcher.withDefaults()
                            .matcher(HttpMethod.POST, "/api/auth/signup"),
                    PathPatternRequestMatcher.withDefaults()
                            .matcher(HttpMethod.POST, "/api/auth/login"));

    @Bean
    public SecurityFilterChain securityFilterChain(
            HttpSecurity http, JsonSecurityErrorHandler errorHandler) throws Exception {
        http.csrf(AbstractHttpConfigurer::disable)
                .sessionManagement(
                        session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .formLogin(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .requestCache(AbstractHttpConfigurer::disable)
                .authorizeHttpRequests(auth ->
                        auth.requestMatchers(PUBLIC_ENDPOINTS)
                                .permitAll()
                                .anyRequest()
                                .authenticated())
                .oauth2ResourceServer(oauth ->
                        oauth.bearerTokenResolver(bearerTokenResolver())
                                .jwt(Customizer.withDefaults())
                                .authenticationEntryPoint(errorHandler)
                                .accessDeniedHandler(errorHandler))
                .exceptionHandling(handling ->
                        handling.authenticationEntryPoint(errorHandler)
                                .accessDeniedHandler(errorHandler));
        return http.build();
    }

    /**
     * 届いた依頼から JWT を取り出す。ログインなしで使える API では取り出さない（null を返す）。
     * 取り出すと、期限切れの JWT が付いていたときに、ログインまで 401 になってしまう。
     */
    static BearerTokenResolver bearerTokenResolver() {
        BearerTokenResolver standard = new DefaultBearerTokenResolver();
        return request -> PUBLIC_ENDPOINTS.matches(request) ? null : standard.resolve(request);
    }

    /** パスワードは BCrypt で変えて保存する（R-109・N-12）。 */
    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }
}

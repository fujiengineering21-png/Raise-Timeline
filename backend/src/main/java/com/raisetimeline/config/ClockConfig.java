package com.raisetimeline.config;

import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** 今の時刻をくれる時計。テストでは決まった時刻の時計に差し替える。データベースと同じく UTC で扱う。 */
@Configuration
public class ClockConfig {

    @Bean
    public Clock clock() {
        return Clock.systemUTC();
    }
}

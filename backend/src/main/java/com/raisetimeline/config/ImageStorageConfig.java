package com.raisetimeline.config;

import com.raisetimeline.image.ImageProperties;
import com.raisetimeline.image.ImageStorage;
import com.raisetimeline.image.S3ImageStorage;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * 画像の置き場所（S3）。バケットの名前がなければ、ここで止まって起動しない。
 *
 * <p>自動テストでは、この部品を偽物に差し替える（S3 にはつながない。DatabaseIntegrationTest）。
 */
@Configuration(proxyBeanMethods = false)
public class ImageStorageConfig {

    @Bean
    public ImageStorage imageStorage(ImageProperties properties) {
        return S3ImageStorage.create(properties);
    }
}

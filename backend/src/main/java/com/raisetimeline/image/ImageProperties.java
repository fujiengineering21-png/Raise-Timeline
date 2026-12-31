package com.raisetimeline.image;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * 画像の置き場所の設定（application.properties の raise.images.*。値は .env から読む）。
 *
 * @param bucket S3 のバケットの名前（RAISE_S3_BUCKET）。ないと起動しない
 * @param awsProfile ~/.aws/config のプロファイルの名前（RAISE_AWS_PROFILE）。手元のパソコン用。
 *     空なら、AWS の初めの探し方で鍵を探す（本番の EC2 では、インスタンスのロール）
 * @param region S3 の地域（RAISE_AWS_REGION）。初めは東京
 * @param urlTtl 署名付き URL の期限。初めは15分
 */
@ConfigurationProperties("raise.images")
public record ImageProperties(
        String bucket,
        String awsProfile,
        @DefaultValue("ap-northeast-1") String region,
        @DefaultValue("15m") Duration urlTtl) {}

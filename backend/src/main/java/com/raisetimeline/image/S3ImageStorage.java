package com.raisetimeline.image;

import java.time.Duration;
import java.util.List;
import software.amazon.awssdk.auth.credentials.AwsCredentialsProvider;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.profiles.ProfileFile;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.utils.SdkAutoCloseable;

/**
 * S3 に画像を置く（インフラ構成図 3.4）。バケットは外から直接見えないので、画面には署名付き URL を返す。
 *
 * <p>鍵はコードにも設定にも書かない。{@link AwsCredentialsFactory} が、手元ではプロファイルのロール、
 * EC2 ではインスタンスのロールから、一時的な鍵をもらう。
 */
public final class S3ImageStorage implements ImageStorage, AutoCloseable {

    private static final String JPEG = "image/jpeg";

    private final S3Client s3;

    private final S3Presigner presigner;

    private final String bucket;

    private final Duration urlTtl;

    private final List<SdkAutoCloseable> resources;

    S3ImageStorage(
            S3Client s3,
            S3Presigner presigner,
            String bucket,
            Duration urlTtl,
            List<? extends SdkAutoCloseable> resources) {
        this.s3 = s3;
        this.presigner = presigner;
        this.bucket = bucket;
        this.urlTtl = urlTtl;
        this.resources = List.copyOf(resources);
    }

    /**
     * 設定から作る。バケットの名前か地域がなければ、起動しないで、分かる文で止まる。
     * ここでは AWS につながない（鍵は、初めて置く・URL を作るときにもらう）。
     */
    public static S3ImageStorage create(ImageProperties properties) {
        String bucket =
                required(
                        properties.bucket(),
                        "RAISE_S3_BUCKET（画像を置く S3 のバケットの名前）が設定されていません。"
                                + "リポジトリ直下の .env に足してください（見本は .env.example）");
        Region region =
                Region.of(
                        required(
                                properties.region(),
                                "RAISE_AWS_REGION（S3 の地域。例：ap-northeast-1）が設定されていません"));
        AwsCredentialsProvider credentials =
                AwsCredentialsFactory.create(
                        properties.awsProfile(), region, ProfileFile::defaultProfileFile);
        S3Client s3 = S3Client.builder().region(region).credentialsProvider(credentials).build();
        S3Presigner presigner =
                S3Presigner.builder().region(region).credentialsProvider(credentials).build();
        List<SdkAutoCloseable> resources =
                credentials instanceof SdkAutoCloseable closeable ? List.of(closeable) : List.of();
        return new S3ImageStorage(s3, presigner, bucket, properties.urlTtl(), resources);
    }

    private static String required(String value, String message) {
        if (value == null || value.isBlank()) {
            throw new IllegalStateException(message);
        }
        return value.strip();
    }

    @Override
    public void put(String key, byte[] jpeg) {
        PutObjectRequest request =
                PutObjectRequest.builder().bucket(bucket).key(key).contentType(JPEG).build();
        try {
            s3.putObject(request, RequestBody.fromBytes(jpeg));
        } catch (SdkException e) {
            throw new ImageStorageException("S3 に画像を置けませんでした", e);
        }
    }

    @Override
    public void delete(String key) {
        try {
            s3.deleteObject(DeleteObjectRequest.builder().bucket(bucket).key(key).build());
        } catch (SdkException e) {
            throw new ImageStorageException("S3 の画像を消せませんでした", e);
        }
    }

    @Override
    public String url(String key) {
        try {
            return presigner
                    .presignGetObject(request ->
                            request.signatureDuration(urlTtl)
                                    .getObjectRequest(get -> get.bucket(bucket).key(key)))
                    .url()
                    .toString();
        } catch (SdkException e) {
            throw new ImageStorageException("画像の URL を作れませんでした", e);
        }
    }

    /** アプリを止めるときに、S3 の部品と鍵の部品を閉じる（Spring が呼ぶ）。 */
    @Override
    public void close() {
        s3.close();
        presigner.close();
        resources.forEach(SdkAutoCloseable::close);
    }
}

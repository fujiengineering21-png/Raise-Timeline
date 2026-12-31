package com.raisetimeline.image;

import java.time.Duration;
import java.util.List;
import software.amazon.awssdk.auth.credentials.AwsCredentialsProvider;
import software.amazon.awssdk.awscore.AwsRequestOverrideConfiguration;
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
 *
 * <p>AWS SDK は、何もしないと待ち時間に上限がない。S3 が遅いと、画面があきらめたあとにサーバーが保存を終えて、
 * 押し直したときに投稿が2つできてしまう。そこで、S3 を待つ時間を、画面が待つ時間より短くする
 * （2026-12-31 の点検 M2。画面の待ち時間は frontend/src/api/client.ts）。ただし、画面の待ち時間には画像を送る時間も
 * 入るので、回線が遅いと画面が先にあきらめることはある（二重の投稿は #12 の Q47）。
 *
 * <ul>
 *   <li>置く：全体30秒・1回10秒。画像を送るときの画面は60秒待つ（作り直しの順番待ち10秒と合わせても短い）
 *   <li>消す：全体5秒・1回2秒。画像を外す・投稿を消すときの画面は15秒待つ
 * </ul>
 */
public final class S3ImageStorage implements ImageStorage, AutoCloseable {

    private static final String JPEG = "image/jpeg";

    /** 置くときの待ち時間（全体・1回） */
    static final AwsRequestOverrideConfiguration PUT_TIMEOUTS =
            AwsRequestOverrideConfiguration.builder()
                    .apiCallTimeout(Duration.ofSeconds(30))
                    .apiCallAttemptTimeout(Duration.ofSeconds(10))
                    .build();

    /** 消すときの待ち時間（全体・1回） */
    static final AwsRequestOverrideConfiguration DELETE_TIMEOUTS =
            AwsRequestOverrideConfiguration.builder()
                    .apiCallTimeout(Duration.ofSeconds(5))
                    .apiCallAttemptTimeout(Duration.ofSeconds(2))
                    .build();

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
                PutObjectRequest.builder()
                        .bucket(bucket)
                        .key(key)
                        .contentType(JPEG)
                        .overrideConfiguration(PUT_TIMEOUTS)
                        .build();
        try {
            s3.putObject(request, RequestBody.fromBytes(jpeg));
        } catch (SdkException e) {
            throw new ImageStorageException("S3 に画像を置けませんでした", e);
        }
    }

    @Override
    public void delete(String key) {
        try {
            s3.deleteObject(
                    DeleteObjectRequest.builder()
                            .bucket(bucket)
                            .key(key)
                            .overrideConfiguration(DELETE_TIMEOUTS)
                            .build());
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

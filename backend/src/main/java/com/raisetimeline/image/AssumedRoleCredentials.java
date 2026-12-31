package com.raisetimeline.image;

import java.time.Duration;
import software.amazon.awssdk.auth.credentials.AwsCredentials;
import software.amazon.awssdk.auth.credentials.AwsCredentialsProvider;
import software.amazon.awssdk.auth.credentials.ProfileCredentialsProvider;
import software.amazon.awssdk.profiles.ProfileFile;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.sts.StsClient;
import software.amazon.awssdk.services.sts.auth.StsAssumeRoleCredentialsProvider;
import software.amazon.awssdk.utils.SdkAutoCloseable;

/**
 * ロールを借りた、一時的な鍵（1時間）。手元のパソコンで使う（インフラ構成図の「開発中の S3」）。
 *
 * <p>SDK の初めの決まりでは、鍵の残りが1分になるまで取り直さない。その鍵で署名すると、
 * 署名付き URL が15分より早く切れてしまう。そこで、残りが16分を切ったら必ず取り直し（staleTime）、
 * 20分を切ったら前もって取り直す（prefetchTime）。どの URL も、作ってから15分は使える。
 */
final class AssumedRoleCredentials implements AwsCredentialsProvider, SdkAutoCloseable {

    static final Duration SESSION = Duration.ofHours(1);

    static final Duration STALE_TIME = Duration.ofMinutes(16);

    static final Duration PREFETCH_TIME = Duration.ofMinutes(20);

    private static final String SESSION_NAME = "raise-timeline-app";

    private final String roleArn;

    private final ProfileCredentialsProvider source;

    private final StsClient sts;

    private final StsAssumeRoleCredentialsProvider provider;

    private AssumedRoleCredentials(
            String roleArn,
            ProfileCredentialsProvider source,
            StsClient sts,
            StsAssumeRoleCredentialsProvider provider) {
        this.roleArn = roleArn;
        this.source = source;
        this.sts = sts;
        this.provider = provider;
    }

    /** ここではまだ AWS につながない。初めて鍵が要るときに、STS へ借りに行く。 */
    static AssumedRoleCredentials create(
            String roleArn, String sourceProfile, ProfileFile file, Region region) {
        ProfileCredentialsProvider source =
                ProfileCredentialsProvider.builder()
                        .profileFile(file)
                        .profileName(sourceProfile)
                        .build();
        StsClient sts = StsClient.builder().region(region).credentialsProvider(source).build();
        StsAssumeRoleCredentialsProvider provider =
                StsAssumeRoleCredentialsProvider.builder()
                        .stsClient(sts)
                        .refreshRequest(request ->
                                request.roleArn(roleArn)
                                        .roleSessionName(SESSION_NAME)
                                        .durationSeconds((int) SESSION.toSeconds()))
                        .staleTime(STALE_TIME)
                        .prefetchTime(PREFETCH_TIME)
                        .build();
        return new AssumedRoleCredentials(roleArn, source, sts, provider);
    }

    @Override
    public AwsCredentials resolveCredentials() {
        return provider.resolveCredentials();
    }

    String roleArn() {
        return roleArn;
    }

    Duration staleTime() {
        return STALE_TIME;
    }

    Duration prefetchTime() {
        return PREFETCH_TIME;
    }

    @Override
    public void close() {
        provider.close();
        sts.close();
        source.close();
    }
}

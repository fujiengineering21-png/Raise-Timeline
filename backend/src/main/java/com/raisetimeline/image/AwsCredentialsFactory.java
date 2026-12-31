package com.raisetimeline.image;

import java.util.Optional;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import software.amazon.awssdk.auth.credentials.AwsCredentialsProvider;
import software.amazon.awssdk.auth.credentials.DefaultCredentialsProvider;
import software.amazon.awssdk.auth.credentials.ProfileCredentialsProvider;
import software.amazon.awssdk.profiles.Profile;
import software.amazon.awssdk.profiles.ProfileFile;
import software.amazon.awssdk.profiles.ProfileProperty;
import software.amazon.awssdk.regions.Region;

/**
 * アプリが使う AWS の鍵を選ぶ。鍵そのものは、コードにも設定にも書かない。
 *
 * <ul>
 *   <li>RAISE_AWS_PROFILE が空：AWS の初めの探し方（本番の EC2 では、インスタンスのロール）
 *   <li>ロールを借りるプロファイル（role_arn と source_profile）：source_profile の鍵でロールを借りる。
 *       署名付き URL（15分）より先に鍵の期限が来ないように、早めに取り直す（{@link AssumedRoleCredentials}）
 *   <li>ほかのプロファイル：そのプロファイルの鍵
 * </ul>
 */
final class AwsCredentialsFactory {

    private static final Logger log = LoggerFactory.getLogger(AwsCredentialsFactory.class);

    private AwsCredentialsFactory() {}

    static AwsCredentialsProvider create(
            String profileName, Region region, Supplier<ProfileFile> profiles) {
        if (profileName == null || profileName.isBlank()) {
            log.info("RAISE_AWS_PROFILE が空なので、AWS の初めの探し方で鍵を探します（EC2 ではインスタンスのロール）");
            return DefaultCredentialsProvider.builder().build();
        }
        String name = profileName.strip();
        ProfileFile file = profiles.get();
        Profile profile =
                file.profile(name)
                        .orElseThrow(() ->
                                new IllegalStateException(
                                        "RAISE_AWS_PROFILE のプロファイル「"
                                                + name
                                                + "」が ~/.aws/config にありません"));
        Optional<String> roleArn = profile.property(ProfileProperty.ROLE_ARN);
        if (roleArn.isEmpty()) {
            return ProfileCredentialsProvider.builder().profileFile(file).profileName(name).build();
        }
        String source =
                profile.property(ProfileProperty.SOURCE_PROFILE)
                        .orElseThrow(() ->
                                new IllegalStateException(
                                        "RAISE_AWS_PROFILE のプロファイル「"
                                                + name
                                                + "」に source_profile がありません"));
        return AssumedRoleCredentials.create(roleArn.get(), source, file, region);
    }
}

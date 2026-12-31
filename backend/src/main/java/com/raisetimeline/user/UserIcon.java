package com.raisetimeline.user;

/**
 * 利用者のアイコンのキー（アイコンを変える・外すときに、古いキーを読む）。
 *
 * @param iconKey S3 の中のアイコンの名前。アイコンがなければ null
 */
public record UserIcon(long id, String iconKey) {}

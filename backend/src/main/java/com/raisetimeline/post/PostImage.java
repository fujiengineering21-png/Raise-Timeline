package com.raisetimeline.post;

/**
 * 投稿の行と、その画像のキー。画像を差し替える・外す・投稿を消すときに、古い画像を S3 から消すのに使う。
 *
 * @param imageKey 画像のキー。画像がなければ null
 */
public record PostImage(long id, String imageKey) {}

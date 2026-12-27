package com.raisetimeline.post;

/** 新しい投稿のお知らせ用。数は返さず、あるかないかだけを返す。 */
public record HasNewResponse(boolean hasNew) {}

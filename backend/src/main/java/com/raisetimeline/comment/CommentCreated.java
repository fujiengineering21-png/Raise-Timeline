package com.raisetimeline.comment;

/**
 * コメントを書いたときの返事。
 *
 * @param comment 書いたコメント（一覧のいちばん下に足す。R-506）
 * @param commentCount 増えたあとのコメントの数（画面の数を直す）
 */
public record CommentCreated(CommentResponse comment, int commentCount) {}

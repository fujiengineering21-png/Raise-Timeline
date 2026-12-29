package com.raisetimeline.comment;

/**
 * コメントを消したときの返事。
 *
 * @param commentCount 減ったあとのコメントの数（画面の数を直す。R-508）
 */
public record CommentDeleted(int commentCount) {}

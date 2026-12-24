package com.raisetimeline.user;

/** 新しく登録するユーザー。メールアドレスは小文字にそろえ、パスワードは BCrypt で変えてから渡す。 */
public record NewUser(String handle, String displayName, String email, String passwordHash) {}

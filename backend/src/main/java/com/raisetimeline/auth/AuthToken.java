package com.raisetimeline.auth;

import java.time.Instant;

/** 作った JWT と、その期限。 */
public record AuthToken(String value, Instant expiresAt) {}

package com.raisetimeline.integration;

import java.util.concurrent.atomic.AtomicInteger;
import org.apache.ibatis.executor.Executor;
import org.apache.ibatis.mapping.MappedStatement;
import org.apache.ibatis.plugin.Interceptor;
import org.apache.ibatis.plugin.Intercepts;
import org.apache.ibatis.plugin.Invocation;
import org.apache.ibatis.plugin.Signature;
import org.apache.ibatis.session.ResultHandler;
import org.apache.ibatis.session.RowBounds;
import org.springframework.stereotype.Component;

/**
 * テストだけで使う、MyBatis が SQL を動かした回数を数える部品（N+1 問題の見張り）。
 *
 * <p>MyBatis の部品（Mapper）を1回呼ぶたびに1つ数える。テストの準備で JdbcTemplate から送る SQL は数えない。
 * 件数を変えても回数が同じなら、1件ずつデータベースへ取りに行っていない（DB設計 4.3〜4.6）。
 *
 * <p>MyBatis の Spring Boot の部品は、Interceptor の Bean を見つけると自動で組み込む。
 */
@Component
@Intercepts({
    @Signature(
            type = Executor.class,
            method = "query",
            args = {MappedStatement.class, Object.class, RowBounds.class, ResultHandler.class}),
    @Signature(
            type = Executor.class,
            method = "update",
            args = {MappedStatement.class, Object.class})
})
public class SqlCounter implements Interceptor {

    private final AtomicInteger count = new AtomicInteger();

    @Override
    public Object intercept(Invocation invocation) throws Throwable {
        count.incrementAndGet();
        return invocation.proceed();
    }

    /** 数え始める（0 に戻す）。 */
    public void reset() {
        count.set(0);
    }

    /** reset() からあとに動かした SQL の回数。 */
    public int count() {
        return count.get();
    }
}

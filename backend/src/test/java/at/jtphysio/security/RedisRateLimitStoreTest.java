package at.jtphysio.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;

@ExtendWith(MockitoExtension.class)
class RedisRateLimitStoreTest {

    @Mock
    private StringRedisTemplate redis;

    @Mock
    private ValueOperations<String, String> ops;

    private RedisRateLimitStore store;

    @BeforeEach
    void setUp() {
        when(redis.opsForValue()).thenReturn(ops);
        store = new RedisRateLimitStore(redis);
    }

    @Test
    void firstHitInWindowIsAllowedAndSetsExpiry() {
        when(ops.increment(anyString())).thenReturn(1L);

        RateLimitStore.AttemptResult result = store.tryConsume("user:x|login", 2, 1);

        assertThat(result.allowed()).isTrue();
        assertThat(result.remainingTokens()).isEqualTo(1L);
        verify(redis).expire(eq("ratelimit:{user:x|login}"), eq(60L), eq(TimeUnit.SECONDS));
    }

    @Test
    void hitsBeyondCapacityAreDeniedWithRetryHint() {
        when(ops.increment(anyString())).thenReturn(3L);
        when(redis.getExpire(anyString(), eq(TimeUnit.SECONDS))).thenReturn(42L);

        RateLimitStore.AttemptResult result = store.tryConsume("user:x|login", 2, 1);

        assertThat(result.allowed()).isFalse();
        assertThat(result.nanosToWaitForRefill()).isEqualTo(TimeUnit.SECONDS.toNanos(42));
        assertThat(result.remainingTokens()).isZero();
    }

    @Test
    void unreachableRedisFailsOpenInsteadOfBreakingRequests() {
        when(ops.increment(anyString())).thenReturn(null);

        RateLimitStore.AttemptResult result = store.tryConsume("user:x|login", 2, 1);

        assertThat(result.allowed()).isTrue();
    }
}

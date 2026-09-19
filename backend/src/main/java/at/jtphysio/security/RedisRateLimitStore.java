package at.jtphysio.security;

import java.time.Duration;
import java.util.concurrent.TimeUnit;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import at.jtphysio.security.RateLimitStore.AttemptResult;

/**
 * Verteilte Raten-Budgets auf Redis-Basis (Fixed Window, 1 Minute).
 *
 * <p>Aktiv bei {@code app.ratelimit.store=redis} (ENV {@code RATELIMIT_STORE});
 * Redis via {@code spring.data.redis.host/port} (Compose: Service {@code redis}).
 * Alle Backend-Instanzen teilen sich dieselben Zähler — Limits gelten
 * clusterweit. Fixed Window statt Token-Bucket: einfacher und atomar
 * (INCR + EXPIRE), dafür an Fenstergrenzen bis zu 2x Kapazität möglich.</p>
 */
@Component
@ConditionalOnProperty(name = "app.ratelimit.store", havingValue = "redis")
public class RedisRateLimitStore implements RateLimitStore {

    static final Duration WINDOW = Duration.ofMinutes(1);

    private final StringRedisTemplate redis;

    public RedisRateLimitStore(StringRedisTemplate redis) {
        this.redis = redis;
    }

    @Override
    public AttemptResult tryConsume(String key, int capacity, long refillPerMinute) {
        // refillPerMinute skaliert die Kapazität pro Fenster (Default 1/min = capacity).
        long windowCapacity = Math.max(1, capacity * Math.max(1, refillPerMinute));
        String redisKey = "ratelimit:{" + key + "}";
        Long count = redis.opsForValue().increment(redisKey);
        if (count == null) {
            // Redis nicht erreichbar: Fail-open statt Totalausfall (Fehler
            // werden über Health-Checks/Alerts sichtbar, nicht über 500er).
            return AttemptResult.allowed(windowCapacity);
        }
        if (count == 1) {
            redis.expire(redisKey, WINDOW.toSeconds(), TimeUnit.SECONDS);
        }
        if (count <= windowCapacity) {
            return AttemptResult.allowed(windowCapacity - count);
        }
        Long ttlSeconds = redis.getExpire(redisKey, TimeUnit.SECONDS);
        long nanosToWait = TimeUnit.SECONDS.toNanos(ttlSeconds != null && ttlSeconds > 0 ? ttlSeconds : 60);
        return AttemptResult.denied(nanosToWait);
    }
}

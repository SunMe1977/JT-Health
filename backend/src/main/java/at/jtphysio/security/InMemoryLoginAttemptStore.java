package at.jtphysio.security;

import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import io.github.bucket4j.Refill;

/**
 * Single-Instanz-Implementierung auf Bucket4j-Basis (Heap).
 * Ungenutzte Buckets werden bei Erreichen von 10.000 Eintraegen geraeumt
 * (idle &gt; 2 Minuten), damit der Speicher nicht unbegrenzt waechst.
 */
@Component
public class InMemoryLoginAttemptStore implements LoginAttemptStore {

    private static final long REFILL_WINDOW_MINUTES = 1;
    private static final int EVICT_THRESHOLD = 10_000;

    private final int capacity;
    private final long refillPerMinute;

    private final Map<String, Entry> buckets = new ConcurrentHashMap<>();

    public InMemoryLoginAttemptStore(@Value("${app.ratelimit.login.capacity}") int capacity,
                                     @Value("${app.ratelimit.login.refill-per-minute}") long refillPerMinute) {
        this.capacity = capacity;
        this.refillPerMinute = Math.max(1, refillPerMinute);
    }

    @Override
    public AttemptResult tryConsume(String key) {
        Bucket bucket = bucketFor(key);
        var probe = bucket.tryConsumeAndReturnRemaining(1);
        if (probe.isConsumed()) {
            return AttemptResult.allowed(probe.getRemainingTokens());
        }
        return AttemptResult.denied(probe.getNanosToWaitForRefill());
    }

    private Bucket bucketFor(String key) {
        long now = System.nanoTime();
        Entry existing = buckets.get(key);
        if (existing != null) {
            existing.lastTouchedNanos = now;
            if (buckets.size() > EVICT_THRESHOLD) {
                evictExpired(now);
            }
            return existing.bucket;
        }
        Bucket bucket = Bucket.builder()
            .addLimit(Bandwidth.classic(capacity,
                Refill.greedy(refillPerMinute, Duration.ofMinutes(REFILL_WINDOW_MINUTES))))
            .build();
        buckets.put(key, new Entry(bucket, now));
        return bucket;
    }

    private void evictExpired(long now) {
        long idleThreshold = Duration.ofMinutes(2 * REFILL_WINDOW_MINUTES).toNanos();
        buckets.entrySet().removeIf(e -> (now - e.getValue().lastTouchedNanos) > idleThreshold);
    }

    private static final class Entry {
        private final Bucket bucket;
        private volatile long lastTouchedNanos;

        private Entry(Bucket bucket, long lastTouchedNanos) {
            this.bucket = bucket;
            this.lastTouchedNanos = lastTouchedNanos;
        }
    }
}

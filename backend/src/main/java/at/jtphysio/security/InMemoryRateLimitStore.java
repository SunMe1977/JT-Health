package at.jtphysio.security;

import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import at.jtphysio.security.RateLimitStore.AttemptResult;
import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import io.github.bucket4j.Refill;

/**
 * Heap-basierte Token-Buckets (Bucket4j). Gilt nur pro Instanz — fuer
 * Multi-Replica-Deployments {@code app.ratelimit.store=redis} setzen.
 * Ungenutzte Buckets werden bei Erreichen von 10.000 Eintraegen geraeumt
 * (idle &gt; 2 Minuten), damit der Speicher nicht unbegrenzt waechst.
 */
@Component
@ConditionalOnProperty(name = "app.ratelimit.store", havingValue = "memory", matchIfMissing = true)
public class InMemoryRateLimitStore implements RateLimitStore {

    private static final int EVICT_THRESHOLD = 10_000;

    private final Map<String, Entry> buckets = new ConcurrentHashMap<>();

    @Override
    public AttemptResult tryConsume(String key, int capacity, long refillPerMinute) {
        Bucket bucket = bucketFor(key, capacity, Math.max(1, refillPerMinute));
        var probe = bucket.tryConsumeAndReturnRemaining(1);
        if (probe.isConsumed()) {
            return AttemptResult.allowed(probe.getRemainingTokens());
        }
        return AttemptResult.denied(probe.getNanosToWaitForRefill());
    }

    private Bucket bucketFor(String key, int capacity, long refillPerMinute) {
        String namespaced = capacity + "/" + refillPerMinute + "|" + key;
        long now = System.nanoTime();
        Entry existing = buckets.get(namespaced);
        if (existing != null) {
            existing.lastTouchedNanos = now;
            if (buckets.size() > EVICT_THRESHOLD) {
                evictExpired(now);
            }
            return existing.bucket;
        }
        Bucket bucket = Bucket.builder()
            .addLimit(Bandwidth.classic(capacity, Refill.greedy(refillPerMinute, Duration.ofMinutes(1))))
            .build();
        buckets.put(namespaced, new Entry(bucket, now));
        return bucket;
    }

    private void evictExpired(long now) {
        long idleThreshold = Duration.ofMinutes(2).toNanos();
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

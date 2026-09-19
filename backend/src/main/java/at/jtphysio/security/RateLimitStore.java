package at.jtphysio.security;

/**
 * Speicher-Strategie fuer Raten-Budgets (Login- und KI-Kosten-Limits).
 *
 * <ul>
 *   <li>Default ({@code app.ratelimit.store=memory}): {@link InMemoryRateLimitStore}
 *       — Heap-basiert, gilt nur pro Instanz (Single-Replica).</li>
 *   <li>Multi-Instanz ({@code app.ratelimit.store=redis} + Redis): {@link RedisRateLimitStore}
 *       — Budgets werden geteilt, Limits gelten clusterweit.</li>
 * </ul>
 */
public interface RateLimitStore {

    AttemptResult tryConsume(String key, int capacity, long refillPerMinute);

    record AttemptResult(boolean allowed, long remainingTokens, long nanosToWaitForRefill) {
        static AttemptResult allowed(long remainingTokens) {
            return new AttemptResult(true, remainingTokens, 0);
        }

        static AttemptResult denied(long nanosToWaitForRefill) {
            return new AttemptResult(false, 0, nanosToWaitForRefill);
        }
    }
}

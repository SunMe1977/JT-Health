package at.jtphysio.security;

/**
 * Speicher-Strategie fuer Login-Versuchs-Budgets.
 *
 * <p>Die Default-Implementierung ({@link InMemoryLoginAttemptStore}) haelt die
 * Budgets im Heap und gilt daher nur pro Instanz. Fuer ein Deployment mit
 * mehreren Backend-Instanzen eine verteilte Implementierung (z.B. Redis)
 * als {@code @Primary}-Bean registrieren — der Filter bleibt unveraendert.
 */
public interface LoginAttemptStore {

    AttemptResult tryConsume(String key);

    record AttemptResult(boolean allowed, long remainingTokens, long nanosToWaitForRefill) {
        static AttemptResult allowed(long remainingTokens) {
            return new AttemptResult(true, remainingTokens, 0);
        }

        static AttemptResult denied(long nanosToWaitForRefill) {
            return new AttemptResult(false, 0, nanosToWaitForRefill);
        }
    }
}

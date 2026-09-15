package at.jtphysio.security;

import java.io.IOException;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import io.github.bucket4j.ConsumptionProbe;
import io.github.bucket4j.Refill;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

@Component
public class LoginRateLimitFilter extends OncePerRequestFilter {

    private static final long REFILL_WINDOW_MINUTES = 1;

    private final boolean enabled;
    private final int capacity;
    private final long refillPerMinute;

    private final Map<String, Entry> buckets = new ConcurrentHashMap<>();

    public LoginRateLimitFilter(@Value("${app.ratelimit.login.enabled}") boolean enabled,
                                @Value("${app.ratelimit.login.capacity}") int capacity,
                                @Value("${app.ratelimit.login.refill-per-minute}") long refillPerMinute) {
        this.enabled = enabled;
        this.capacity = capacity;
        this.refillPerMinute = Math.max(1, refillPerMinute);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        if (!enabled
                || !request.getMethod().equalsIgnoreCase("POST")
                || !isLoginEndpoint(request.getRequestURI())) {
            filterChain.doFilter(request, response);
            return;
        }

        String clientIp = clientIp(request);
        Bucket bucket = bucketFor(clientIp);

        ConsumptionProbe probe = bucket.tryConsumeAndReturnRemaining(1);
        if (probe.isConsumed()) {
            response.setHeader("X-RateLimit-Remaining", String.valueOf(probe.getRemainingTokens()));
            filterChain.doFilter(request, response);
            return;
        }

        long retrySeconds = Math.max(1,
            Duration.ofNanos(probe.getNanosToWaitForRefill()).toSeconds());
        response.setStatus(429);
        response.setContentType("application/json");
        response.setCharacterEncoding("UTF-8");
        response.setHeader("Retry-After", String.valueOf(retrySeconds));
        response.setHeader("X-RateLimit-Remaining", "0");
        response.getWriter().write("""
            {"status":429,"error":"RATE_LIMITED","message":"Zu viele Anmeldeversuche. Bitte warte eine Minute und versuche es erneut."}""");
    }

    private Bucket bucketFor(String clientIp) {
        long now = System.nanoTime();
        Entry existing = buckets.get(clientIp);
        if (existing != null) {
            existing.lastTouchedNanos = now;
            if (buckets.size() > 10_000) {
                evictExpired(now);
            }
            return existing.bucket;
        }
        Bucket bucket = Bucket.builder()
            .addLimit(Bandwidth.classic(capacity,
                Refill.greedy(refillPerMinute, Duration.ofMinutes(REFILL_WINDOW_MINUTES))))
            .build();
        buckets.put(clientIp, new Entry(bucket, now));
        return bucket;
    }

    private void evictExpired(long now) {
        long idleThreshold = Duration.ofMinutes(2 * REFILL_WINDOW_MINUTES).toNanos();
        buckets.entrySet().removeIf(e -> (now - e.getValue().lastTouchedNanos) > idleThreshold);
    }

    private boolean isLoginEndpoint(String uri) {
        return uri != null && uri.startsWith("/api/auth/login");
    }

    private String clientIp(HttpServletRequest request) {
        // Bewusst nur RemoteAddr: X-Forwarded-For / CF-Connecting-IP sind vom
        // Client faelschbar und wuerden eine Umgehung des Login-Limits erlauben.
        // Hinter einem vertrauenswuerdigen Proxy muss das Limit dort bzw. via
        // ForwardedHeaderFilter mit gesetzter Trusted-Proxy-Liste erfolgen.
        return request.getRemoteAddr();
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

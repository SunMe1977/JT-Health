package at.jtphysio.security;

import java.io.IOException;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import io.github.bucket4j.Refill;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Kosten-/Missbrauchsschutz für teure Endpunkte (KI-Generierung, CSV-Import,
 * Evaluationsläufe). Ergänzt den Login-Schutz ({@link AuthRateLimitFilter}):
 * Pro Benutzer (sonst pro IP) und Endpunkt gibt es einen Bucket; bei
 * Überschreitung antwortet die API mit 429 + Retry-After statt teure
 * Provider-Aufrufe zu starten.
 *
 * <p>Konfiguration: {@code app.ratelimit.ai.*} (ENV:
 * {@code AI_RATELIMIT_ENABLED/CAPACITY/REFILL_PER_MINUTE}). In E2E/CI per
 * Test-Properties übersteuerbar.</p>
 */
@Component
public class AiCostRateLimitFilter extends OncePerRequestFilter {

    private static final List<String> PROTECTED_PREFIXES = List.of(
        "/api/patients/import/csv",
        "/api/admin/evaluations/run",
        "/api/admin/evaluations/run-async"
    );

    private static final List<String> PROTECTED_SUFFIXES = List.of(
        "/documents/generate",
        "/communications/generate"
    );

    private final boolean enabled;
    private final int capacity;
    private final long refillPerMinute;

    private final Map<String, Bucket> buckets = new ConcurrentHashMap<>();

    public AiCostRateLimitFilter(@Value("${app.ratelimit.ai.enabled:true}") boolean enabled,
                                 @Value("${app.ratelimit.ai.capacity:30}") int capacity,
                                 @Value("${app.ratelimit.ai.refill-per-minute:30}") long refillPerMinute) {
        this.enabled = enabled;
        this.capacity = capacity;
        this.refillPerMinute = Math.max(1, refillPerMinute);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String endpoint = protectedEndpoint(request.getMethod(), request.getRequestURI());
        if (!enabled || endpoint == null) {
            filterChain.doFilter(request, response);
            return;
        }

        Bucket bucket = buckets.computeIfAbsent(principal(request) + "|" + endpoint, key -> Bucket.builder()
            .addLimit(Bandwidth.classic(capacity,
                Refill.greedy(refillPerMinute, Duration.ofMinutes(1))))
            .build());

        var probe = bucket.tryConsumeAndReturnRemaining(1);
        if (probe.isConsumed()) {
            response.setHeader("X-RateLimit-Remaining", String.valueOf(probe.getRemainingTokens()));
            filterChain.doFilter(request, response);
            return;
        }

        long retrySeconds = Math.max(1, Duration.ofNanos(probe.getNanosToWaitForRefill()).toSeconds());
        response.setStatus(429);
        response.setContentType("application/json");
        response.setCharacterEncoding("UTF-8");
        response.setHeader("Retry-After", String.valueOf(retrySeconds));
        response.setHeader("X-RateLimit-Remaining", "0");
        response.getWriter().write("""
            {"status":429,"error":"RATE_LIMITED","message":"Zu viele KI-Anfragen. Bitte kurz warten und erneut versuchen."}""");
    }

    private String protectedEndpoint(String method, String uri) {
        if (!"POST".equalsIgnoreCase(method) || uri == null) {
            return null;
        }
        // Versionierte Aliase (/api/v1/...) laufen auf dieselben Handler.
        String canonical = uri.startsWith("/api/v1/") ? "/api/" + uri.substring("/api/v1/".length()) : uri;
        for (String prefix : PROTECTED_PREFIXES) {
            if (canonical.startsWith(prefix)) {
                return prefix;
            }
        }
        for (String suffix : PROTECTED_SUFFIXES) {
            if (canonical.contains("/api/patients/") && canonical.endsWith(suffix)) {
                return suffix;
            }
        }
        return null;
    }

    private String principal(HttpServletRequest request) {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication != null && authentication.isAuthenticated()
            && !"anonymousUser".equals(authentication.getPrincipal())) {
            return "user:" + authentication.getName();
        }
        return "ip:" + request.getRemoteAddr();
    }
}

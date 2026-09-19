package at.jtphysio.security;

import java.io.IOException;
import java.time.Duration;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import at.jtphysio.security.RateLimitStore.AttemptResult;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

@Component
public class AuthRateLimitFilter extends OncePerRequestFilter {

    private final boolean enabled;
    private final int capacity;
    private final long refillPerMinute;
    private final RateLimitStore store;

    public AuthRateLimitFilter(@Value("${app.ratelimit.login.enabled}") boolean enabled,
                               @Value("${app.ratelimit.login.capacity}") int capacity,
                               @Value("${app.ratelimit.login.refill-per-minute}") long refillPerMinute,
                               RateLimitStore store) {
        this.enabled = enabled;
        this.capacity = capacity;
        this.refillPerMinute = refillPerMinute;
        this.store = store;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String endpoint = protectedEndpoint(request.getMethod(), request.getRequestURI());
        if (!enabled || endpoint == null) {
            filterChain.doFilter(request, response);
            return;
        }

        // Eigener Bucket je Endpunkt: Login-Bursts duerfen Refresh nicht
        // blockieren und umgekehrt. Kapazitaet/Refill aus app.ratelimit.login.*.
        AttemptResult result = store.tryConsume(clientIp(request) + "|" + endpoint, capacity, refillPerMinute);

        if (result.allowed()) {
            response.setHeader("X-RateLimit-Remaining", String.valueOf(result.remainingTokens()));
            filterChain.doFilter(request, response);
            return;
        }

        long retrySeconds = Math.max(1,
            Duration.ofNanos(result.nanosToWaitForRefill()).toSeconds());
        response.setStatus(429);
        response.setContentType("application/json");
        response.setCharacterEncoding("UTF-8");
        response.setHeader("Retry-After", String.valueOf(retrySeconds));
        response.setHeader("X-RateLimit-Remaining", "0");
        response.getWriter().write("""
            {"status":429,"error":"RATE_LIMITED","message":"Zu viele Versuche. Bitte warte eine Minute und versuche es erneut."}""");
    }

    /**
     * Missbrauchsrelevante Auth-Endpunkte: Login (Credential-Stuffing),
     * Refresh (Token-Raten) und Passwortwechsel (Raten des aktuellen
     * Passworts). Admin-Passwort-Reset bleibt bewusst aussen vor
     * (ADMIN-only, kein anonymer Angriffspfad).
     */
    private String protectedEndpoint(String method, String uri) {
        if (!"POST".equalsIgnoreCase(method) || uri == null) {
            return null;
        }
        if (uri.startsWith("/api/auth/login")) {
            return "login";
        }
        if (uri.startsWith("/api/auth/refresh")) {
            return "refresh";
        }
        if (uri.startsWith("/api/auth/password")) {
            return "password";
        }
        return null;
    }

    private String clientIp(HttpServletRequest request) {
        // Bewusst nur RemoteAddr: X-Forwarded-For / CF-Connecting-IP sind vom
        // Client faelschbar und wuerden eine Umgehung des Login-Limits erlauben.
        // Hinter einem vertrauenswuerdigen Proxy muss das Limit dort bzw. via
        // ForwardedHeaderFilter mit gesetzter Trusted-Proxy-Liste erfolgen.
        return request.getRemoteAddr();
    }
}

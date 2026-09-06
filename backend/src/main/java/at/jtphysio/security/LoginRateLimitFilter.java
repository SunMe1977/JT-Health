package at.jtphysio.security;

import java.io.IOException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.Map;

import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Leichtgewichtiges Login-Rate-Limit ohne externe Dependency.
 * Erlaubt max. N Login-Versuche pro Client-IP innerhalb eines Zeitfensters.
 * Best Practice: schuetzt den /api/auth/login-Endpunkt vor Brute-Force.
 *
 * Ab dem Limit antwortet der Filter mit HTTP 429, bevor der Request das
 * Passwort-Verifikations-Overhead (bcrypt) erreicht.
 */
@Component
public class LoginRateLimitFilter extends OncePerRequestFilter {

    static final int MAX_ATTEMPTS = 5;                 // max 5 Versuche
    static final long WINDOW_MS = 60_000L;             // pro Minute

    private final Map<String, AttemptWindow> attempts = new ConcurrentHashMap<>();

    record AttemptWindow(long startMillis, int count) {
        AttemptWindow withIncrement() { return new AttemptWindow(startMillis, count + 1); }
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        // Nur den Login-Endpunkt überwachen
        if (!request.getMethod().equalsIgnoreCase("POST")
                || !isLoginEndpoint(request.getRequestURI())) {
            filterChain.doFilter(request, response);
            return;
        }

        String clientIp = clientIp(request);
        long now = System.currentTimeMillis();

        AttemptWindow merged = attempts.compute(clientIp, (key, window) -> {
            if (window == null || (now - window.startMillis) > WINDOW_MS) {
                return new AttemptWindow(now, 1);
            }
            return window.withIncrement();
        });

        if (merged.count > MAX_ATTEMPTS) {
            response.setStatus(429);
            response.setContentType("application/json");
            response.getWriter().write(
                "{\"message\":\"Zu viele Anmeldeversuche. Bitte warte eine Minute und versuche es erneut.\"}");
            return;
        }

        filterChain.doFilter(request, response);
    }

    private boolean isLoginEndpoint(String uri) {
        return uri != null && uri.startsWith("/api/auth/login");
    }

    /** Quelle des echten Client (beruecksichtigt Reverse-Proxies/Cloudflare). */
    private String clientIp(HttpServletRequest request) {
        String xff = request.getHeader("X-Forwarded-For");
        if (xff != null && !xff.isBlank()) {
            // Erste IP im Header ist der Client
            return xff.split(",")[0].trim();
        }
        String cf = request.getHeader("CF-Connecting-IP");
        if (cf != null && !cf.isBlank()) {
            return cf.trim();
        }
        return request.getRemoteAddr();
    }

    /** Nur für Tests/Debug nützlich — In-Memory-Zaehler aufraeumen koennen. */
    void evictExpired() {
        long cutoff = System.currentTimeMillis() - WINDOW_MS;
        attempts.entrySet().removeIf(e -> (cutoff - e.getValue().startMillis()) > 0);
    }
}

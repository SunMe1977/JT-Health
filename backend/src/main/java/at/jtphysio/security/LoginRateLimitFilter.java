package at.jtphysio.security;

import java.io.IOException;
import java.time.Duration;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import at.jtphysio.security.LoginAttemptStore.AttemptResult;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

@Component
public class LoginRateLimitFilter extends OncePerRequestFilter {

    private final boolean enabled;
    private final LoginAttemptStore store;

    public LoginRateLimitFilter(@Value("${app.ratelimit.login.enabled}") boolean enabled,
                                LoginAttemptStore store) {
        this.enabled = enabled;
        this.store = store;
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
        AttemptResult result = store.tryConsume(clientIp);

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
            {"status":429,"error":"RATE_LIMITED","message":"Zu viele Anmeldeversuche. Bitte warte eine Minute und versuche es erneut."}""");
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
}

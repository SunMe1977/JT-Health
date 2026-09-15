package at.jtphysio.security;

import java.io.IOException;
import java.net.URI;
import java.util.Arrays;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Defense-in-depth CSRF protection for cookie-based authentication.
 *
 * <p>Auth uses HttpOnly cookies with {@code SameSite=Strict}. Browsers already
 * suppress cross-site cookie sends in that mode, but the protection silently
 * disappears if an operator ever configures {@code SameSite=Lax/None} (e.g. for
 * a cross-site frontend). This filter therefore additionally validates the
 * {@code Origin} (preferred) or {@code Referer} header on state-changing
 * requests ({@code POST/PUT/PATCH/DELETE}) against the configured CORS origins
 * plus the request's own host. Same-origin frontend traffic (fetch with
 * {@code credentials: same-origin}, proxied via nginx {@code /api}) always
 * sends a matching Origin/Referer or none for non-browser clients, and is
 * unaffected.</p>
 */
@Component
public class OriginValidationFilter extends OncePerRequestFilter {

    private final Set<String> allowedOriginHosts;

    public OriginValidationFilter(@Value("${app.cors.allowed-origins}") String allowedOrigins) {
        this.allowedOriginHosts = Arrays.stream(allowedOrigins.split(","))
            .map(String::trim)
            .filter(s -> !s.isEmpty())
            .map(OriginValidationFilter::hostOf)
            .filter(h -> h != null)
            .collect(Collectors.toSet());
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String method = request.getMethod();
        boolean stateChanging = "POST".equalsIgnoreCase(method) || "PUT".equalsIgnoreCase(method)
            || "PATCH".equalsIgnoreCase(method) || "DELETE".equalsIgnoreCase(method);
        if (stateChanging) {
            String origin = request.getHeader("Origin");
            String referer = request.getHeader("Referer");
            String candidate = origin != null && !origin.isBlank() ? origin
                : (referer != null && !referer.isBlank() ? referer : null);
            if (candidate != null && !isAllowed(candidate, request)) {
                response.setStatus(403);
                response.setContentType("application/json");
                response.setCharacterEncoding("UTF-8");
                response.getWriter().write(
                    "{\"message\":\"Anfrage wurde aus Sicherheitsgruenden abgelehnt (Origin-Pruefung)\"}");
                return;
            }
        }
        filterChain.doFilter(request, response);
    }

    private boolean isAllowed(String candidate, HttpServletRequest request) {
        String host = hostOf(candidate);
        if (host == null) {
            return false;
        }
        if (host.equalsIgnoreCase(request.getServerName())) {
            return true;
        }
        return allowedOriginHosts.contains(host.toLowerCase());
    }

    private static String hostOf(String uri) {
        try {
            String host = URI.create(uri.trim()).getHost();
            return host == null ? null : host.toLowerCase();
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}

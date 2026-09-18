package at.jtphysio.common.api;

import java.io.IOException;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * API-Versionierung ohne Controller-Duplikate.
 *
 * <ul>
 *   <li>{@code /api/v1/...} wird intern auf {@code /api/...} weitergeleitet
 *       (gleiche Handler, gleiche Security-Kette, keine Code-Dopplung).</li>
 *   <li>Jede {@code /api/...}-Antwort erhält {@code X-API-Version: v1}, damit
 *       Clients die aktive Version maschinell prüfen können.</li>
 * </ul>
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class ApiVersionFilter extends OncePerRequestFilter {

    public static final String VERSION = "v1";
    public static final String VERSION_HEADER = "X-API-Version";

    private static final String VERSIONED_PREFIX = "/api/v1/";
    private static final String CANONICAL_PREFIX = "/api/";

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String uri = request.getRequestURI();
        if (uri != null && uri.startsWith(VERSIONED_PREFIX)) {
            // Header sofort setzen: Forward-Dispatches durchlaufen die
            // Filterkette je nach Container/Provider nicht erneut.
            response.setHeader(VERSION_HEADER, VERSION);
            request.getRequestDispatcher(CANONICAL_PREFIX + uri.substring(VERSIONED_PREFIX.length()))
                .forward(request, response);
            return;
        }
        if (uri != null && (uri.equals("/api/version") || uri.startsWith(CANONICAL_PREFIX))) {
            response.setHeader(VERSION_HEADER, VERSION);
        }
        filterChain.doFilter(request, response);
    }
}

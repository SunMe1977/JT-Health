package at.jtphysio.security;

import java.io.IOException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/** Tomcat starts before ApplicationRunners; do not accept pilot API traffic until all guards passed. */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class PilotStartupFilter extends OncePerRequestFilter {
    private final boolean pilot;
    private volatile boolean ready;
    public PilotStartupFilter(@Value("${app.pilot.enabled:false}") boolean pilot) { this.pilot = pilot; }
    @EventListener(ApplicationReadyEvent.class)
    public void ready() { ready = true; }
    @Override protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
            FilterChain chain) throws ServletException, IOException {
        if (pilot && !ready && request.getRequestURI().startsWith("/api/")) {
            response.setStatus(503);
            response.setContentType("application/json");
            response.getWriter().write("{\"message\":\"Pilot wird gestartet\"}");
            return;
        }
        chain.doFilter(request, response);
    }
}

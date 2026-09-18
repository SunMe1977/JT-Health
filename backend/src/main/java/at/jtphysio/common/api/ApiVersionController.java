package at.jtphysio.common.api;

import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * API-Versionsinfo (stabile v1).
 *
 * <p>Pfadstrategie: Unversionierte Pfade ({@code /api/...}) bleiben die
 * kanonischen Routen. Versionierte Pfade ({@code /api/v1/...}) werden vom
 * {@link ApiVersionFilter} transparent auf {@code /api/...} weitergeleitet,
 * damit Clients früh auf stabile URLs umstellen können. Jede API-Antwort
 * trägt zusätzlich den Header {@code X-API-Version: v1}.</p>
 */
@RestController
@RequestMapping("/api/version")
public class ApiVersionController {

    @GetMapping
    public Map<String, Object> version() {
        return Map.of(
            "version", ApiVersionFilter.VERSION,
            "apiBase", "/api",
            "versionedBase", "/api/v1",
            "status", "stable",
            "note", "Versionierte Pfade (/api/v1/...) werden auf /api/... weitergeleitet; "
                + "Antworten tragen X-API-Version: v1."
        );
    }
}

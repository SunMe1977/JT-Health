package at.jtphysio.audit.application;

import java.util.List;

/**
 * Seitenausschnitt des Audit-Logs. Die Listen-Variante
 * ({@code GET /api/audit} ohne {@code page}/{@code size}/{@code q}) bleibt aus
 * Kompatibilitaet erhalten; neue Clients nutzen die paginierte Variante, damit
 * grosse Bestaende nicht komplett in den Heap geladen werden.
 */
public record AuditPage(List<AuditEntry> content, int page, int size,
                        long totalElements, int totalPages) {
}

package at.jtphysio.admin.api;

import java.util.Optional;

/**
 * Oeffentliche Prompt-Ablage fuer andere Module (Architektur: Zugriff auf
 * Admin-Daten nur ueber admin.api). Alle Zugriffe sind strikt nach
 * Organisation getrennt - fremde Versionen sind unsichtbar (leeres Optional).
 */
public interface PromptCatalog {

    Optional<PromptInfo> findActive(Long organisationId);

    Optional<PromptInfo> findById(Long organisationId, Long id);
}

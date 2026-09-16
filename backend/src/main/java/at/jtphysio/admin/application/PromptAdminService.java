package at.jtphysio.admin.application;

import org.springframework.cache.annotation.CacheEvict;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.admin.domain.PromptVersion;
import at.jtphysio.admin.domain.PromptVersionRepository;
import at.jtphysio.common.events.AuditActions;
import at.jtphysio.common.events.AuditEvent;

/**
 * Verwaltung von Prompt-Versionen (nur ADMIN).
 * Versionsnummern sind unveraenderbar (Identitaet); Name, Inhalt und
 * Aktiv-Flag sind editierbar. Jede Aenderung leert den Prompt-Cache und
 * wird im Audit-Log nachgewiesen.
 */
@Service
public class PromptAdminService {

    private final PromptVersionRepository promptVersionRepository;
    private final ApplicationEventPublisher eventPublisher;

    public PromptAdminService(PromptVersionRepository promptVersionRepository,
                              ApplicationEventPublisher eventPublisher) {
        this.promptVersionRepository = promptVersionRepository;
        this.eventPublisher = eventPublisher;
    }

    @Transactional
    @CacheEvict(cacheNames = "prompts", allEntries = true)
    public PromptVersion create(Long organisationId, String actor, String name, String content) {
        if (name == null || name.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Name darf nicht leer sein");
        }
        if (name.trim().length() > 200) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Name zu lang (max. 200 Zeichen)");
        }
        if (content == null || content.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Inhalt darf nicht leer sein");
        }
        int version = promptVersionRepository.findTopByNameOrderByVersionDesc(name.trim())
            .map(PromptVersion::getVersion).orElse(0) + 1;
        PromptVersion saved = promptVersionRepository.save(
            PromptVersion.create(name.trim(), version, content.trim()));
        eventPublisher.publishEvent(new AuditEvent(organisationId, actor, AuditActions.PROMPT_CREATED,
            "PROMPT", saved.getId(), null, null, saved.label(),
            "Prompt-Version angelegt: " + saved.label()));
        return saved;
    }

    @Transactional
    @CacheEvict(cacheNames = "prompts", allEntries = true)
    public PromptVersion update(Long organisationId, String actor, Long promptVersionId,
                                String name, String content, Boolean active) {
        PromptVersion version = promptVersionRepository.findById(promptVersionId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                "Prompt-Version nicht gefunden"));
        if (name == null || name.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Name darf nicht leer sein");
        }
        if (name.trim().length() > 200) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Name zu lang (max. 200 Zeichen)");
        }
        if (content == null || content.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Inhalt darf nicht leer sein");
        }
        version.setName(name.trim());
        version.setContent(content.trim());
        int deactivated = 0;
        if (active != null) {
            if (!active && version.isActive()
                && promptVersionRepository.countByActiveTrueAndIdNot(version.getId()) == 0) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Die letzte aktive Prompt-Version kann nicht deaktiviert werden"
                        + " - zuerst eine andere Version aktivieren");
            }
            version.setActive(active);
            if (active) {
                // Exklusive Aktivierung: Es gibt immer genau eine aktive Version,
                // passend zu PromptCatalogService.findActive().
                deactivated = promptVersionRepository.deactivateAllExcept(version.getId());
            }
        }
        PromptVersion saved = promptVersionRepository.save(version);
        eventPublisher.publishEvent(new AuditEvent(organisationId, actor, AuditActions.PROMPT_UPDATED,
            "PROMPT", saved.getId(), null, null, saved.label(),
            "Prompt-Version aktualisiert: " + saved.label()
                + (deactivated > 0 ? " (exklusiv aktiviert, " + deactivated + " weitere deaktiviert)" : "")));
        return saved;
    }
}

package at.jtphysio.admin.application;

import org.springframework.cache.annotation.CacheEvict;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.admin.domain.PromptVersion;
import at.jtphysio.admin.domain.PromptVersionRepository;
import at.jtphysio.common.events.AuditActions;
import at.jtphysio.common.events.AuditEvent;

/**
 * Verwaltung von Prompt-Versionen (nur ADMIN), strikt je Organisation: Alle
 * Zugriffe laufen ueber die Organisation aus dem Security-Kontext; fremde
 * oder unbekannte IDs liefern bewusst 404 (kein Existenz-Leak).
 *
 * <p>Prompt-Versionen sind inhaltlich unveraenderbar, sobald sie verwendet
 * wurden: Der Inhalt einer Version, auf die Dokumente verweisen, wird nie
 * ueberschrieben, weil Dokumente sonst auf eine Versionsnummer mit
 * veraendertem Inhalt zeigen wuerden. Stattdessen legt jede Inhaltsaenderung
 * an einer verwendeten Version eine neue Version an (Copy-on-Write); die alte
 * Version bleibt mit ihrem Inhalt erhalten. Ungenutzte Entwuerfe duerfen
 * direkt korrigiert werden. Reine Namens- und Aktivierungsaenderungen (auch
 * die Rueckkehr zu einer aelteren Version) wirken immer direkt auf der
 * gewaehlten Version - die Aktivierung bleibt je Organisation exklusiv. Jede
 * Aenderung leert den Prompt-Cache und wird im Audit-Log nachgewiesen.
 */
@Service
public class PromptAdminService {

    private final PromptVersionRepository promptVersionRepository;
    private final PromptVersionInserter promptVersionInserter;
    private final ApplicationEventPublisher eventPublisher;

    public PromptAdminService(PromptVersionRepository promptVersionRepository,
                              PromptVersionInserter promptVersionInserter,
                              ApplicationEventPublisher eventPublisher) {
        this.promptVersionRepository = promptVersionRepository;
        this.promptVersionInserter = promptVersionInserter;
        this.eventPublisher = eventPublisher;
    }

    @Transactional
    @CacheEvict(cacheNames = "prompts", allEntries = true)
    public PromptVersion create(Long organisationId, String actor, String name, String content) {
        String cleanName = requireName(name);
        String cleanContent = requireContent(content);
        PromptVersion saved = insertNextVersion(organisationId, cleanName, cleanContent);
        eventPublisher.publishEvent(new AuditEvent(organisationId, actor, AuditActions.PROMPT_CREATED,
            "PROMPT", saved.getId(), null, null, saved.label(),
            "Prompt-Version angelegt: " + saved.label()));
        return saved;
    }

    /**
     * Aktualisiert eine Prompt-Version der eigenen Organisation. Bei
     * geaendertem Inhalt einer bereits verwendeten Version wird stattdessen
     * eine neue Version angelegt und zurueckgegeben (erkennbar an anderer ID
     * und hoeherer Versionsnummer).
     */
    @Transactional
    @CacheEvict(cacheNames = "prompts", allEntries = true)
    public PromptVersion update(Long organisationId, String actor, Long promptVersionId,
                                String name, String content, Boolean active) {
        PromptVersion version = requireOwnVersion(organisationId, promptVersionId);
        String cleanName = requireName(name);
        String cleanContent = requireContent(content);
        if (!version.getContent().equals(cleanContent)) {
            if (version.isImmutable()) {
                return forkUsedVersion(organisationId, actor, version, cleanName, cleanContent, active);
            }
            version.setContent(cleanContent);
        }
        version.setName(cleanName);
        int deactivated = applyActiveFlag(organisationId, version, active);
        PromptVersion saved = promptVersionRepository.save(version);
        eventPublisher.publishEvent(new AuditEvent(organisationId, actor, AuditActions.PROMPT_UPDATED,
            "PROMPT", saved.getId(), null, null, saved.label(),
            "Prompt-Version aktualisiert: " + saved.label()
                + (deactivated > 0 ? " (exklusiv aktiviert, " + deactivated + " weitere deaktiviert)" : "")));
        return saved;
    }

    /**
     * Legt fuer eine verwendete Version eine neue Version mit dem geaenderten
     * Inhalt an. Die alte Version bleibt unveraendert erhalten.
     * Aktivierungswunsch gilt der neuen Version; der Vorgaenger bleibt aktiv,
     * wenn sonst keine aktive Version uebrig waere.
     */
    private PromptVersion forkUsedVersion(Long organisationId, String actor, PromptVersion used,
                                          String name, String content, Boolean active) {
        PromptVersion fork = insertNextVersion(organisationId, name, content);
        String detail;
        if (Boolean.TRUE.equals(active)) {
            fork.setActive(true);
            int deactivated = promptVersionRepository.deactivateAllExcept(organisationId, fork.getId());
            promptVersionRepository.save(fork);
            detail = "Neue Prompt-Version aus " + used.label() + " erstellt (Inhalt geaendert)"
                + ": " + fork.label() + " (exklusiv aktiviert, " + deactivated + " weitere deaktiviert)";
        } else {
            if (active == null && used.isActive()) {
                detail = "Neue Prompt-Version aus " + used.label() + " erstellt (Inhalt geaendert)"
                    + ": " + fork.label() + " (inaktiv, Vorgaenger bleibt aktiv)";
            } else {
                detail = "Neue Prompt-Version aus " + used.label() + " erstellt (Inhalt geaendert)"
                    + ": " + fork.label();
            }
        }
        eventPublisher.publishEvent(new AuditEvent(organisationId, actor, AuditActions.PROMPT_CREATED,
            "PROMPT", fork.getId(), null, null, fork.label(), detail));
        return fork;
    }

    /**
     * Legt die naechste Version zum Namen innerhalb der Organisation an. Jeder
     * Versuch laeuft in eigener Transaktion (PromptVersionInserter): Gewinnt
     * parallel ein anderer Versuch dieselbe Versionsnummer, rollt nur dieser
     * Versuch zurueck und wird mit frisch gelesener Nummer wiederholt. So
     * erhalten parallele Aenderungen je eine eigene, lueckenlose
     * Versionsnummer, statt dass eine still ueberschreibt oder verloren geht.
     */
    private PromptVersion insertNextVersion(Long organisationId, String name, String content) {
        for (int attempt = 1; attempt <= 5; attempt++) {
            try {
                return promptVersionInserter.insertNext(organisationId, name, content);
            } catch (DataIntegrityViolationException e) {
                if (attempt == 5) {
                    throw new ResponseStatusException(HttpStatus.CONFLICT,
                        "Parallel wurde eine neue Prompt-Version angelegt - bitte erneut versuchen");
                }
                waitBeforeRetry(attempt);
            }
        }
        throw new IllegalStateException("Unerreichbar");
    }

    private PromptVersion requireOwnVersion(Long organisationId, Long promptVersionId) {
        return promptVersionRepository.findByIdAndOrganisationId(promptVersionId, organisationId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                "Prompt-Version nicht gefunden"));
    }

    private void waitBeforeRetry(int attempt) {
        try {
            Thread.sleep(20L * attempt);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Parallel wurde eine neue Prompt-Version angelegt - bitte erneut versuchen");
        }
    }

    private int applyActiveFlag(Long organisationId, PromptVersion version, Boolean active) {
        int deactivated = 0;
        if (active != null) {
            if (!active && version.isActive()
                && promptVersionRepository.countByOrganisationIdAndActiveTrueAndIdNot(
                    organisationId, version.getId()) == 0) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Die letzte aktive Prompt-Version kann nicht deaktiviert werden"
                        + " - zuerst eine andere Version aktivieren");
            }
            version.setActive(active);
            if (active) {
                // Exklusive Aktivierung je Organisation: Es gibt immer genau eine
                // aktive Version, passend zu PromptCatalogService.findActive().
                deactivated = promptVersionRepository.deactivateAllExcept(organisationId, version.getId());
            }
        }
        return deactivated;
    }

    private String requireName(String name) {
        if (name == null || name.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Name darf nicht leer sein");
        }
        if (name.trim().length() > 200) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Name zu lang (max. 200 Zeichen)");
        }
        return name.trim();
    }

    private String requireContent(String content) {
        if (content == null || content.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Inhalt darf nicht leer sein");
        }
        return content.trim();
    }
}

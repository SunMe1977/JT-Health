package at.jtphysio.admin.domain;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import jakarta.persistence.LockModeType;

/**
 * Prompt-Versionen sind strikt nach Organisation getrennt: Alle Lese- und
 * Schreibzugriffe laufen ueber die Organisation aus dem Security-Kontext.
 * Fremde IDs liefern bewusst 404 (kein Existenz-Leak, siehe Services).
 */
public interface PromptVersionRepository extends JpaRepository<PromptVersion, Long> {

    List<PromptVersion> findByOrganisationIdOrderByIdAsc(Long organisationId);

    Optional<PromptVersion> findByIdAndOrganisationId(Long id, Long organisationId);

    Optional<PromptVersion> findTopByOrganisationIdAndActiveTrueOrderByIdDesc(Long organisationId);

    Optional<PromptVersion> findTopByOrganisationIdOrderByIdDesc(Long organisationId);

    /**
     * Wie {@link #findTopByOrganisationIdAndNameOrderByVersionDesc(Long, String)}, aber mit
     * pessimistischer Schreibsperre auf der hoechsten Version: Parallele
     * Neuanlagen zum selben Namen werden serialisiert, sodass jede
     * Transaktion eine eigene, lueckenlose Versionsnummer erhaelt.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<PromptVersion> findFirstByOrganisationIdAndNameOrderByVersionDesc(
        Long organisationId, String name);

    Optional<PromptVersion> findTopByOrganisationIdAndNameOrderByVersionDesc(
        Long organisationId, String name);

    long countByOrganisationIdAndActiveTrueAndIdNot(Long organisationId, Long id);

    long countByOrganisationId(Long organisationId);

    /**
     * Markiert eine Version als unveraenderbar (wird von einem Dokument
     * verwendet). Einmal gesetzt, wird das Flag nie zurueckgesetzt.
     */
    @Modifying
    @Query("update PromptVersion p set p.immutable = true where p.id = :id")
    int markImmutable(@Param("id") Long id);

    /**
     * Adoptiert verwaiste Versionen (Frischinstallation, V22-Uebergang) fuer
     * eine provisionierte Organisation.
     */
    @Modifying
    @Query("update PromptVersion p set p.organisation.id = :orgId where p.organisation is null")
    int adoptOrphaned(@Param("orgId") Long orgId);

    /**
     * Exklusive Aktivierung je Organisation: deaktiviert alle anderen aktiven
     * Versionen derselben Organisation. Gibt die Anzahl der deaktivierten
     * Versionen zurueck. Leert den Persistence-Context, damit danach gelesene
     * Versionen den aktuellen Stand zeigen (Bulk-Update umgeht gemanagte
     * Entities).
     */
    @Modifying(clearAutomatically = true)
    @Query("update PromptVersion p set p.active = false"
        + " where p.organisation.id = :orgId and p.id <> :id and p.active = true")
    int deactivateAllExcept(@Param("orgId") Long orgId, @Param("id") Long id);
}

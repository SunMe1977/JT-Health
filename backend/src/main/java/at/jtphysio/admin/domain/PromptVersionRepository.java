package at.jtphysio.admin.domain;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import jakarta.persistence.LockModeType;

public interface PromptVersionRepository extends JpaRepository<PromptVersion, Long> {

    Optional<PromptVersion> findTopByActiveTrueOrderByIdDesc();

    Optional<PromptVersion> findTopByNameOrderByVersionDesc(String name);

    /**
     * Wie {@link #findTopByNameOrderByVersionDesc(String)}, aber mit
     * pessimistischer Schreibsperre auf der hoechsten Version: Parallele
     * Neuanlagen zum selben Namen werden serialisiert, sodass jede
     * Transaktion eine eigene, lueckenlose Versionsnummer erhaelt.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<PromptVersion> findFirstByNameOrderByVersionDesc(String name);

    /**
     * Markiert eine Version als unveraenderbar (wird von einem Dokument
     * verwendet). Einmal gesetzt, wird das Flag nie zurueckgesetzt.
     */
    @Modifying
    @Query("update PromptVersion p set p.immutable = true where p.id = :id")
    int markImmutable(@Param("id") Long id);

    /**
     * Exklusive Aktivierung: deaktiviert alle anderen aktiven Versionen.
     * Gibt die Anzahl der deaktivierten Versionen zurueck. Leert den
     * Persistence-Context, damit danach gelesene Versionen den aktuellen
     * Stand zeigen (Bulk-Update umgeht gemanagte Entities).
     */
    @Modifying(clearAutomatically = true)
    @Query("update PromptVersion p set p.active = false where p.id <> :id and p.active = true")
    int deactivateAllExcept(@Param("id") Long id);

    long countByActiveTrueAndIdNot(Long id);
}

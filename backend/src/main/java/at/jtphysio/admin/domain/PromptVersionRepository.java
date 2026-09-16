package at.jtphysio.admin.domain;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PromptVersionRepository extends JpaRepository<PromptVersion, Long> {

    Optional<PromptVersion> findTopByActiveTrueOrderByIdDesc();

    Optional<PromptVersion> findTopByNameOrderByVersionDesc(String name);

    /**
     * Exklusive Aktivierung: deaktiviert alle anderen aktiven Versionen.
     * Gibt die Anzahl der deaktivierten Versionen zurueck.
     */
    @Modifying
    @Query("update PromptVersion p set p.active = false where p.id <> :id and p.active = true")
    int deactivateAllExcept(@Param("id") Long id);

    long countByActiveTrueAndIdNot(Long id);
}

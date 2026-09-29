package at.jtphysio.admin.domain;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/**
 * Testfaelle sind strikt nach Organisation getrennt (Eindeutigkeit von
 * testKey gilt je Organisation).
 */
public interface PromptTestCaseRepository extends JpaRepository<PromptTestCase, Long> {

    List<PromptTestCase> findByOrganisationIdOrderById(Long organisationId);

    Optional<PromptTestCase> findByIdAndOrganisationId(Long id, Long organisationId);

    long countByOrganisationId(Long organisationId);

    /**
     * Adoptiert verwaiste Testfaelle (Frischinstallation, V22-Uebergang) fuer
     * eine provisionierte Organisation.
     */
    @Modifying
    @Query("update PromptTestCase t set t.organisation.id = :orgId where t.organisation is null")
    int adoptOrphaned(@Param("orgId") Long orgId);
}

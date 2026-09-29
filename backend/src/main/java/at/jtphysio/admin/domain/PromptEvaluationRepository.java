package at.jtphysio.admin.domain;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

/**
 * Evaluationen sind strikt nach Organisation getrennt - auch clearHistory
 * loescht nur Eintraege der eigenen Organisation.
 */
public interface PromptEvaluationRepository extends JpaRepository<PromptEvaluation, Long> {

    List<PromptEvaluation> findByOrganisationIdOrderByCreatedAtDesc(Long organisationId);

    List<PromptEvaluation> findByOrganisationIdAndPromptVersionIdOrderByCreatedAtDesc(
        Long organisationId, Long promptVersionId);

    List<PromptEvaluation> findByOrganisationIdAndPromptVersionIdAndRegressionStatusOrderByCreatedAtDesc(
        Long organisationId, Long promptVersionId, String regressionStatus);

    Optional<PromptEvaluation> findByIdAndOrganisationId(Long id, Long organisationId);

    long countByOrganisationId(Long organisationId);

    long deleteByOrganisationId(Long organisationId);
}

package at.jtphysio.admin.domain;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface PromptEvaluationRepository extends JpaRepository<PromptEvaluation, Long> {

    List<PromptEvaluation> findAllByOrderByCreatedAtDesc();

    List<PromptEvaluation> findByPromptVersionIdOrderByCreatedAtDesc(Long promptVersionId);

    List<PromptEvaluation> findByPromptVersionIdAndRegressionStatusOrderByCreatedAtDesc(
        Long promptVersionId, String regressionStatus);
}

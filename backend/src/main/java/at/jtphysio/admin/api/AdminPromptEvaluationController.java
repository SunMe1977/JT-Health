package at.jtphysio.admin.api;

import java.time.LocalDateTime;
import java.util.List;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import at.jtphysio.admin.application.PromptEvaluationService;
import at.jtphysio.admin.domain.PromptEvaluation;
import at.jtphysio.security.SecurityService;

@RestController
@RequestMapping("/api/admin/prompts")
@PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).AI_EVALUATION_RUN)")
public class AdminPromptEvaluationController {

    private final PromptEvaluationService evaluationService;
    private final SecurityService securityService;

    public AdminPromptEvaluationController(PromptEvaluationService evaluationService,
                                           SecurityService securityService) {
        this.evaluationService = evaluationService;
        this.securityService = securityService;
    }

    @GetMapping("/{promptVersionId}/evaluations")
    public List<Entry> list(@PathVariable Long promptVersionId) {
        return evaluationService.listForVersion(securityService.organisationId(), promptVersionId)
            .stream().map(this::toEntry).toList();
    }

    @PostMapping("/{promptVersionId}/evaluations")
    public Entry createManual(@PathVariable Long promptVersionId, @RequestBody ManualRequest request) {
        return toEntry(evaluationService.createManual(securityService.organisationId(), promptVersionId,
            request.testCaseId(), request.manualScore(), securityService.username(),
            request.reviewerNote()));
    }

    private Entry toEntry(PromptEvaluation evaluation) {
        return new Entry(evaluation.getId(), evaluation.getPromptVersionId(), evaluation.getTestCaseId(),
            evaluation.getModel(), evaluation.getGeneratedOutput(), evaluation.getExpectedOutput(),
            evaluation.getRegressionStatus(),
            at.jtphysio.admin.application.PromptEvaluationService.missingMarkers(
                evaluation.getExpectedOutput(), evaluation.getGeneratedOutput()),
            evaluation.getManualScore(), evaluation.getReviewer(), evaluation.getNote(),
            evaluation.getCreatedAt());
    }

    public record ManualRequest(Long testCaseId, Integer manualScore, String reviewerNote) {
    }

    public record Entry(Long id, Long promptVersionId, Long testCaseId, String model, String generatedOutput,
                        String expectedOutput,
                        String regressionStatus, java.util.List<String> missingMarkers,
                        Integer manualScore, String reviewer, String note,
                        LocalDateTime createdAt) {
    }
}

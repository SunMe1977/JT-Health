package at.jtphysio.admin.domain;

import java.time.LocalDateTime;

import at.jtphysio.organisation.Organisation;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

@Entity
@Table(name = "prompt_evaluation")
public class PromptEvaluation {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "prompt_version_id", nullable = false)
    private Long promptVersionId;

    @Column(name = "test_case_id", nullable = false)
    private Long testCaseId;

    @Column(length = 100)
    private String model;

    @Column(name = "generated_output", columnDefinition = "TEXT")
    private String generatedOutput;

    @Column(name = "expected_output", columnDefinition = "TEXT")
    private String expectedOutput;

    @Column(name = "regression_status", length = 20)
    private String regressionStatus;

    @Column(name = "manual_score")
    private Integer manualScore;

    @Column(length = 100)
    private String reviewer;

    @Column(length = 2000)
    private String note;

    @Column(name = "missing_inputs", columnDefinition = "TEXT")
    private String missingInputs;

    @Column(name = "unsubstantiated_claims", columnDefinition = "TEXT")
    private String unsubstantiatedClaims;

    @Column(name = "structure_issues", columnDefinition = "TEXT")
    private String structureIssues;

    @Column(name = "evaluation_details", columnDefinition = "TEXT")
    private String evaluationDetails;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    /**
     * Mandantenzugehoerigkeit (V22). Evaluationen sind strikt pro Organisation
     * getrennt - auch clearHistory loescht nur eigene Eintraege.
     */
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "organisation_id", nullable = false)
    private Organisation organisation;

    protected PromptEvaluation() {
    }

    public PromptEvaluation(Long promptVersionId, Long testCaseId, String model, String generatedOutput,
                            String regressionStatus, String reviewer) {
        this.promptVersionId = promptVersionId;
        this.testCaseId = testCaseId;
        this.model = model;
        this.generatedOutput = generatedOutput;
        this.regressionStatus = regressionStatus;
        this.reviewer = reviewer;
    }

    public Long getId() {
        return id;
    }

    public Long getPromptVersionId() {
        return promptVersionId;
    }

    public Organisation getOrganisation() {
        return organisation;
    }

    public void setOrganisation(Organisation organisation) {
        this.organisation = organisation;
    }

    public Long getTestCaseId() {
        return testCaseId;
    }

    public String getModel() {
        return model;
    }

    public String getGeneratedOutput() {
        return generatedOutput;
    }

    public String getExpectedOutput() {
        return expectedOutput;
    }

    public String getRegressionStatus() {
        return regressionStatus;
    }

    public Integer getManualScore() {
        return manualScore;
    }

    public String getReviewer() {
        return reviewer;
    }

    public String getNote() {
        return note;
    }

    public String getMissingInputs() {
        return missingInputs;
    }

    public void setMissingInputs(String missingInputs) {
        this.missingInputs = missingInputs;
    }

    public String getUnsubstantiatedClaims() {
        return unsubstantiatedClaims;
    }

    public void setUnsubstantiatedClaims(String unsubstantiatedClaims) {
        this.unsubstantiatedClaims = unsubstantiatedClaims;
    }

    public String getStructureIssues() {
        return structureIssues;
    }

    public void setStructureIssues(String structureIssues) {
        this.structureIssues = structureIssues;
    }

    public String getEvaluationDetails() {
        return evaluationDetails;
    }

    public void setEvaluationDetails(String evaluationDetails) {
        this.evaluationDetails = evaluationDetails;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }

    public void setGeneratedOutput(String generatedOutput) {
        this.generatedOutput = generatedOutput;
    }

    public void setExpectedOutput(String expectedOutput) {
        this.expectedOutput = expectedOutput;
    }

    public void setRegressionStatus(String regressionStatus) {
        this.regressionStatus = regressionStatus;
    }

    public void setManualScore(Integer manualScore) {
        this.manualScore = manualScore;
    }

    public void setReviewer(String reviewer) {
        this.reviewer = reviewer;
    }

    public void setNote(String note) {
        this.note = note;
    }
}

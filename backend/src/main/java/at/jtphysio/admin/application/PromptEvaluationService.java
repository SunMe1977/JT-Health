package at.jtphysio.admin.application;

import java.util.ArrayList;
import java.util.List;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.admin.domain.PromptEvaluation;
import at.jtphysio.admin.domain.PromptEvaluationRepository;
import at.jtphysio.admin.domain.PromptTestCase;
import at.jtphysio.admin.domain.PromptTestCaseRepository;
import at.jtphysio.admin.domain.PromptVersion;
import at.jtphysio.admin.domain.PromptVersionRepository;
import at.jtphysio.ai.AiClientFactory;
import at.jtphysio.ai.AiRequest;
import at.jtphysio.ai.AiResult;
import at.jtphysio.ai.DocumentAiClient;
import at.jtphysio.common.events.AuditActions;
import at.jtphysio.common.events.AuditEvent;
import at.jtphysio.organisation.Organisation;
import at.jtphysio.organisation.OrganisationRepository;

@Service
public class PromptEvaluationService {

    private static final String[] DEFAULT_SECTIONS = {"Befund", "Behandlung", "Empfehlung"};

    private final PromptEvaluationRepository evaluationRepository;
    private final PromptTestCaseRepository testCaseRepository;
    private final PromptVersionRepository promptVersionRepository;
    private final AiClientFactory aiClientFactory;
    private final OrganisationRepository organisationRepository;
    private final ApplicationEventPublisher eventPublisher;

    public PromptEvaluationService(PromptEvaluationRepository evaluationRepository,
                                   PromptTestCaseRepository testCaseRepository,
                                   PromptVersionRepository promptVersionRepository,
                                   AiClientFactory aiClientFactory,
                                   OrganisationRepository organisationRepository,
                                   ApplicationEventPublisher eventPublisher) {
        this.evaluationRepository = evaluationRepository;
        this.testCaseRepository = testCaseRepository;
        this.promptVersionRepository = promptVersionRepository;
        this.aiClientFactory = aiClientFactory;
        this.organisationRepository = organisationRepository;
        this.eventPublisher = eventPublisher;
    }

    @Transactional(readOnly = true)
    public List<PromptTestCase> testCases() {
        return testCaseRepository.findAllByOrderById();
    }

    /**
     * Passt die erwarteten Struktur-Marker eines Testfalls an, z. B. nach Modellwechsel
     * mit neuer (gewollter) Output-Struktur. Leerer Wert = Standard-Marker.
     * Danach bestehen folgende Regressionslaeufe mit der angepassten Struktur.
     */
    @Transactional
    public PromptTestCase updateTestCaseExpected(Long testCaseId, String expectedOutput) {
        PromptTestCase testCase = testCaseRepository.findById(testCaseId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Testfall nicht gefunden"));
        testCase.setExpectedOutput(expectedOutput == null || expectedOutput.isBlank() ? null : expectedOutput.trim());
        return testCaseRepository.save(testCase);
    }

    @Transactional(readOnly = true)
    public List<PromptEvaluation> listAll() {
        return evaluationRepository.findAllByOrderByCreatedAtDesc();
    }

    @Transactional(readOnly = true)
    public List<PromptEvaluation> listForVersion(Long promptVersionId) {
        return evaluationRepository.findByPromptVersionIdOrderByCreatedAtDesc(promptVersionId);
    }

    @Transactional
    public List<PromptEvaluation> run(Long organisationId, Long promptVersionId, String reviewer) {
        return run(organisationId, promptVersionId, reviewer, null);
    }

    @Transactional
    public List<PromptEvaluation> run(Long organisationId, Long promptVersionId, String reviewer, String model) {
        PromptVersion version = promptVersionRepository.findById(promptVersionId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Prompt-Version nicht gefunden"));
        return evaluate(version, organisationId, reviewer, model);
    }

    @Transactional
    public List<PromptEvaluation> runCurrent(Long organisationId, String reviewer) {
        PromptVersion active = promptVersionRepository.findTopByActiveTrueOrderByIdDesc()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                "Keine aktive Prompt-Version vorhanden"));
        return evaluate(active, organisationId, reviewer, null);
    }

    private List<PromptEvaluation> evaluate(PromptVersion version, Long organisationId, String reviewer,
                                            String model) {
        DocumentAiClient client = selectClient(organisationId);
        String patientRef = "Testperson (synthetischer Evaluierungsfall)";
        List<PromptEvaluation> batch = new ArrayList<>();

        for (PromptTestCase testCase : testCaseRepository.findAllByOrderById()) {
            AiRequest request = new AiRequest(
                patientRef, testCase.getInputNotes(), version.getContent());
            AiResult result = null;
            RuntimeException failure = null;
            boolean retried = false;
            for (int attempt = 0; attempt < 2 && result == null; attempt++) {
                if (attempt > 0) {
                    retried = true;
                    try {
                        Thread.sleep(2000);
                    } catch (InterruptedException interrupted) {
                        Thread.currentThread().interrupt();
                        break;
                    }
                }
                try {
                    result = client.generate(request, model);
                } catch (RuntimeException e) {
                    failure = e;
                    if (isClientError(e)) {
                        break;
                    }
                }
            }
            if (result == null) {
                // Ein fehlgeschlagener Einzelfall (z. B. Provider-Timeout,
                // Rate-Limit) darf den Gesamtlauf nicht abbrechen: als ERROR
                // speichern und mit dem naechsten Testfall fortfahren.
                RuntimeException cause =
                    failure != null ? failure : new RuntimeException("KI-Aufruf fehlgeschlagen");
                PromptEvaluation failed = new PromptEvaluation(version.getId(), testCase.getId(),
                    null, null, "ERROR", reviewer);
                failed.setExpectedOutput(testCase.getExpectedOutput());
                failed.setNote(providerFailureNote(cause, retried));
                batch.add(evaluationRepository.save(failed));
                continue;
            }
            String output = result.content();
            String status = regressionStatus(testCase.getExpectedOutput(), output);
            PromptEvaluation evaluation = new PromptEvaluation(version.getId(), testCase.getId(),
                result.model(), output, status, reviewer);
            evaluation.setExpectedOutput(testCase.getExpectedOutput());
            if ("FAIL".equals(status)) {
                carryForwardAcceptance(evaluation);
            }
            batch.add(evaluationRepository.save(evaluation));
        }
        return batch;
    }

    @Transactional
    public PromptEvaluation createManual(Long promptVersionId, Long testCaseId, Integer manualScore,
                                         String reviewer, String note) {
        if (!promptVersionRepository.existsById(promptVersionId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Prompt-Version nicht gefunden");
        }
        if (!testCaseRepository.existsById(testCaseId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Testfall nicht gefunden");
        }
        if (manualScore == null || manualScore < 1 || manualScore > 5) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Score muss zwischen 1 und 5 liegen");
        }
        PromptEvaluation evaluation = evaluationRepository.save(
            new PromptEvaluation(promptVersionId, testCaseId, null, null, "MANUAL", reviewer));
        evaluation.setManualScore(manualScore);
        evaluation.setNote(note);
        return evaluationRepository.save(evaluation);
    }

    @Transactional
    public PromptEvaluation score(Long evaluationId, Integer manualScore, String reviewer, String note) {
        PromptEvaluation evaluation = evaluationRepository.findById(evaluationId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Evaluation nicht gefunden"));
        evaluation.setManualScore(manualScore);
        evaluation.setReviewer(reviewer);
        evaluation.setNote(note);
        return evaluationRepository.save(evaluation);
    }

    /**
     * Uebernimmt eine fehlgeschlagene Regression als gueltig, z. B. nach Modellwechsel
     * mit neuer (gewollter) Output-Struktur. Reviewer + Notiz dokumentieren die Freigabe.
     */
    @Transactional
    public PromptEvaluation accept(Long evaluationId, String reviewer, String note) {
        PromptEvaluation evaluation = evaluationRepository.findById(evaluationId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Evaluation nicht gefunden"));
        if (!"FAIL".equals(evaluation.getRegressionStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Nur fehlgeschlagene Regressionen koennen als gueltig uebernommen werden");
        }
        evaluation.setRegressionStatus("ACCEPTED");
        evaluation.setReviewer(reviewer);
        evaluation.setNote(note);
        return evaluationRepository.save(evaluation);
    }

    /**
     * Laesst die KI einen verbesserten Prompt-Text vorschlagen. Grundlage sind
     * die zuletzt fehlgeschlagenen Regressionen (fehlende Struktur-Marker).
     * Es werden KEINE Patientendaten uebertragen, nur Prompt-Text und Marker.
     * Der Vorschlag wird NICHT gespeichert (Human-in-the-loop: Admin prueft
     * und uebernimmt gezielt). Auswahl des Providers inkl. Consent-Fallback
     * wie bei der Evaluierung.
     */
    @Transactional
    public OptimizeSuggestion optimize(Long organisationId, String actor, Long promptVersionId,
                                       String model) {
        PromptVersion version = promptVersionRepository.findById(promptVersionId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                "Prompt-Version nicht gefunden"));
        List<String> failures = listForVersion(promptVersionId).stream()
            .filter(e -> "FAIL".equals(e.getRegressionStatus()))
            .limit(5)
            .map(e -> "Testfall " + e.getTestCaseId() + ": fehlt "
                + String.join(", ", missingMarkers(e.getExpectedOutput(), e.getGeneratedOutput())))
            .toList();
        String context = failures.isEmpty()
            ? "Bisher keine fehlgeschlagenen Regressionen fuer diese Version."
            : "Zuletzt fehlgeschlagen:\n- " + String.join("\n- ", failures);
        String instruction = """
            Du bist Prompt-Engineer fuer medizinische Dokumentation. \
            Verbessere den folgenden System-Prompt so, dass KI-Entwuerfe die \
            geforderten Struktur-Abschnitte zuverlaessig enthalten. \
            Gib AUSSCHLIESSLICH den verbesserten Prompt-Text zurueck, ohne \
            Erklaerungen, ohne Codebloecke, ohne Anfuehrungszeichen aussen herum.\
            """;
        DocumentAiClient client = selectClient(organisationId);
        AiResult result;
        try {
            AiRequest request = new AiRequest("Prompt-Optimierung (keine Patientendaten)",
                "Aktueller Prompt:\n---\n" + version.getContent() + "\n---\n" + context,
                instruction);
            result = client.generate(request, model);
        } catch (RuntimeException e) {
            if (e instanceof ResponseStatusException rse) {
                throw rse;
            }
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                "KI-Anbieter bei Optimierung nicht verfuegbar");
        }
        eventPublisher.publishEvent(new AuditEvent(organisationId, actor, AuditActions.PROMPT_OPTIMIZED,
            "PROMPT", version.getId(), null, result.model(), version.label(),
            "KI-Optimierungsvorschlag erzeugt (" + result.model() + ", "
                + failures.size() + " beruecksichtigte Fehler)"));
        return new OptimizeSuggestion(result.content() == null ? "" : result.content().trim(),
            result.model(), failures.size());
    }

    public record OptimizeSuggestion(String suggestion, String model, int failuresConsidered) {
    }

    /**
     * Ad-hoc-Test mit freien Eingabe-Notizen (kein Testfall noetig).
     * Speichert nichts, prueft gegen die Standard-Marker. Consent-Fallback
     * wie bei der Evaluierung.
     */
    public AdHocResult adHoc(Long organisationId, Long promptVersionId, String inputNotes,
                             String model) {
        PromptVersion version = promptVersionRepository.findById(promptVersionId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                "Prompt-Version nicht gefunden"));
        if (inputNotes == null || inputNotes.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Eingabe darf nicht leer sein");
        }
        DocumentAiClient client = selectClient(organisationId);
        AiResult result;
        try {
            AiRequest request = new AiRequest("Ad-hoc-Test (synthetische Eingabe, kein Patient)",
                inputNotes.trim(), version.getContent());
            result = client.generate(request, model);
        } catch (RuntimeException e) {
            if (e instanceof ResponseStatusException rse) {
                throw rse;
            }
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                "KI-Anbieter bei Ad-hoc-Test nicht verfuegbar");
        }
        return new AdHocResult(result.content(), result.model(),
            missingMarkers(null, result.content()));
    }

    public record AdHocResult(String output, String model, java.util.List<String> missingMarkers) {
    }

    /**
     * Loescht die gesamte Evaluierungs-Historie (globale Test-Artefakte,
     * keine Patientendaten). Wird auditiert.
     */
    @Transactional
    public long clearHistory(Long organisationId, String actor) {
        long count = evaluationRepository.count();
        evaluationRepository.deleteAllInBatch();
        eventPublisher.publishEvent(new AuditEvent(organisationId, actor,
            AuditActions.EVALUATION_HISTORY_CLEARED, "EVALUATION", null, null, null, null,
            "Evaluierungs-Historie geloescht (" + count + " Eintraege)"));
        return count;
    }

    private DocumentAiClient selectClient(Long organisationId) {
        Organisation organisation = organisationRepository.findById(organisationId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Organisation nicht gefunden"));
        DocumentAiClient current = aiClientFactory.current();
        boolean external = !"mock".equals(current.name());
        if (external && !organisation.isExternalAiConsent()) {
            return aiClientFactory.byName("mock");
        }
        return current;
    }

    private String providerFailureNote(RuntimeException e, boolean retried) {
        String detail = e instanceof ResponseStatusException rse ? rse.getReason() : e.getMessage();
        String suffix = retried ? " (trotz Wiederholung)" : "";
        if (detail == null || detail.isBlank()) {
            return "KI-Aufruf fehlgeschlagen" + suffix;
        }
        String shortDetail = detail.length() > 500 ? detail.substring(0, 500) : detail;
        return shortDetail + suffix;
    }

    /**
     * Echte Client-Fehler (400/401/403/404/405/422, z. B. falsches Modell, fehlende
     * Einwilligung) werden nicht wiederholt — transiente Fehler (Rate-Limit, Timeout,
     * 502) schon, siehe Retry-Schleife in {@link #evaluate}.
     */
    private static final java.util.Set<Integer> NO_RETRY_STATUS =
        java.util.Set.of(400, 401, 403, 404, 405, 422);

    private boolean isClientError(RuntimeException e) {
        return e instanceof ResponseStatusException rse
            && NO_RETRY_STATUS.contains(rse.getStatusCode().value());
    }

    private String regressionStatus(String expectedOutput, String actualOutput) {
        return missingMarkers(expectedOutput, actualOutput).isEmpty() ? "PASS" : "FAIL";
    }

    /**
     * Uebertraegt eine fruehere ACCEPTED-Freigabe auf den neuen Lauf, wenn sich nichts
     * geaendert hat: gleicher Testfall, gleiche Prompt-Version, gleiches Modell und
     * identischer Output. Aendert sich etwas (z. B. nach KI-/Modellwechsel), bleibt FAIL
     * und braucht neues Review per "Als gueltig uebernehmen".
     */
    private void carryForwardAcceptance(PromptEvaluation evaluation) {
        if (evaluation.getGeneratedOutput() == null) {
            return;
        }
        evaluationRepository
            .findByPromptVersionIdAndRegressionStatusOrderByCreatedAtDesc(
                evaluation.getPromptVersionId(), "ACCEPTED")
            .stream()
            .filter(prior -> prior.getTestCaseId().equals(evaluation.getTestCaseId())
                && java.util.Objects.equals(prior.getModel(), evaluation.getModel())
                && evaluation.getGeneratedOutput().equals(prior.getGeneratedOutput()))
            .findFirst()
            .ifPresent(prior -> {
                evaluation.setRegressionStatus("ACCEPTED");
                evaluation.setReviewer(prior.getReviewer());
                String priorNote = prior.getNote() == null || prior.getNote().isBlank()
                    ? "" : prior.getNote() + " | ";
                evaluation.setNote(priorNote + "Automatisch uebernommen (identischer Output wie Evaluation #"
                    + prior.getId() + ")");
            });
    }

    /**
     * Erwartete Struktur-Marker (Semikolon-separiert), die im KI-Output fehlen.
     * Leere Liste = alle Marker gefunden (PASS). Dient auch der Fehleranzeige im UI.
     * Vergleicht tolerant, weil Modelle formal variieren, ohne inhaltlich zu fehlen:
     * Umlaute ("nächste Schritte" vs. "naechste"), Groß-/Kleinschreibung, Markdown
     * ("**Befund**", "### 1. Befund"), Nummerierung ("1. Befund" vs. "Befund") und
     * Schrägstrich-Abstände ("A/B" vs. "A / B") werden vor dem Vergleich normalisiert.
     * Echte Abweichungen (falsche Sprache, Tippfehler wie "Progression", fehlende
     * Abschnitte) werden weiterhin als fehlend gemeldet.
     */
    public static List<String> missingMarkers(String expectedOutput, String actualOutput) {
        String[] sections = expectedOutput != null && !expectedOutput.isBlank()
            ? expectedOutput.split(";")
            : DEFAULT_SECTIONS;
        String normalizedActual = normalizeForMatch(actualOutput);
        List<String> missing = new ArrayList<>();
        for (String section : sections) {
            String marker = section.trim();
            if (!marker.isEmpty() && (normalizedActual == null
                || !normalizedActual.contains(normalizeForMatch(marker)))) {
                missing.add(marker);
            }
        }
        return missing;
    }

    static String normalizeForMatch(String value) {
        if (value == null) {
            return null;
        }
        String normalized = normalizeUmlauts(value).toLowerCase(java.util.Locale.ROOT)
            .replace("*", "").replace("`", "").replace("#", "").replace("_", "").replace(">", "");
        normalized = normalized.replaceAll("\\s+", " ").replaceAll("\\s*/\\s*", "/");
        normalized = normalized.replaceAll("(^|\\s)\\d+[.)]\\s*", "$1");
        return normalized.trim();
    }

    static String normalizeUmlauts(String value) {
        if (value == null) {
            return null;
        }
        return value.replace("ä", "ae").replace("ö", "oe").replace("ü", "ue")
            .replace("Ä", "Ae").replace("Ö", "Oe").replace("Ü", "Ue")
            .replace("ß", "ss");
    }
}

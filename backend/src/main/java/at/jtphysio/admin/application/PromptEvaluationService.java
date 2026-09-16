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
            AiResult result;
            try {
                if (client instanceof at.jtphysio.ai.KiloAiClient kilo) {
                    result = kilo.generate(new AiRequest(
                        patientRef, testCase.getInputNotes(), version.getContent()), model);
                } else {
                    result = client.generate(new AiRequest(
                        patientRef, testCase.getInputNotes(), version.getContent()));
                }
            } catch (RuntimeException e) {
                if (e instanceof ResponseStatusException rse) {
                    throw rse;
                }
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "KI-Anbieter bei Evaluierung nicht verfuegbar");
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
            if (client instanceof at.jtphysio.ai.KiloAiClient kilo) {
                result = kilo.generate(request, model);
            } else {
                result = client.generate(request);
            }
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
     * Vergleicht Umlaut-tolerant: Modelle schreiben "nächste Schritte"/"Maßnahmen",
     * Marker sind ASCII ("naechste"/"Massnahmen") — beides wird vor dem Vergleich
     * auf Transliteration normalisiert.
     */
    public static List<String> missingMarkers(String expectedOutput, String actualOutput) {
        String[] sections = expectedOutput != null && !expectedOutput.isBlank()
            ? expectedOutput.split(";")
            : DEFAULT_SECTIONS;
        String normalizedActual = normalizeUmlauts(actualOutput);
        List<String> missing = new ArrayList<>();
        for (String section : sections) {
            String marker = section.trim();
            if (!marker.isEmpty() && (normalizedActual == null
                || !normalizedActual.contains(normalizeUmlauts(marker)))) {
                missing.add(marker);
            }
        }
        return missing;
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

package at.jtphysio.admin.application;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import at.jtphysio.admin.domain.PromptEvaluation;
import jakarta.annotation.PreDestroy;

/**
 * Fuehrt Regressionslaeufe im Hintergrund aus. KI-Aufrufe dauern je nach
 * Provider mehrere Minuten — laenger als Reverse-Proxys/Cloudflare eine
 * HTTP-Anfrage offen halten (typ. 100 s -> 502). Daher antwortet der
 * Controller sofort mit 202 + Run-Ticket, das Frontend fragt den Status ab.
 * Tickets leben nur im Speicher (kein Neustart-Schutz, Admin-Werkzeug).
 */
@Service
public class EvaluationRunService {

    private static final Logger log = LoggerFactory.getLogger(EvaluationRunService.class);

    private final PromptEvaluationService evaluationService;
    private final ExecutorService executor = Executors.newSingleThreadExecutor(r -> {
        Thread thread = new Thread(r, "eval-run");
        thread.setDaemon(true);
        return thread;
    });
    private final Map<String, RunState> runs = new ConcurrentHashMap<>();

    public EvaluationRunService(PromptEvaluationService evaluationService) {
        this.evaluationService = evaluationService;
    }

    @PreDestroy
    void shutdown() {
        executor.shutdownNow();
    }

    public RunTicket start(Long organisationId, String actor, Long promptVersionId, String model) {
        int total = evaluationService.testCases(organisationId).size();
        String runId = UUID.randomUUID().toString();
        runs.put(runId, new RunState(runId, organisationId, "RUNNING", total, 0, 0, null));
        executor.submit(() -> execute(runId, organisationId, actor, promptVersionId, model));
        return new RunTicket(runId, "RUNNING");
    }

    public RunState status(Long organisationId, String runId) {
        RunState state = runs.get(runId);
        if (state == null || !state.organisationId().equals(organisationId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Evaluierungslauf nicht gefunden");
        }
        return state;
    }

    private void execute(String runId, Long organisationId, String actor, Long promptVersionId,
                         String model) {
        try {
            List<PromptEvaluation> batch =
                evaluationService.run(organisationId, promptVersionId, actor, model);
            long failed = batch.stream()
                .filter(e -> "FAIL".equals(e.getRegressionStatus()))
                .count();
            runs.put(runId, new RunState(runId, organisationId, "DONE", batch.size(), batch.size(),
                (int) failed, null));
        } catch (RuntimeException e) {
            log.warn("Evaluierungslauf {} fehlgeschlagen: {}", runId, e.getMessage());
            RunState current = runs.get(runId);
            int total = current == null ? 0 : current.total();
            runs.put(runId, new RunState(runId, organisationId, "FAILED", total, 0, 0,
                e instanceof ResponseStatusException rse
                    ? rse.getReason() : "Evaluierungslauf fehlgeschlagen"));
        }
    }

    public record RunTicket(String runId, String status) {
    }

    public record RunState(String runId, Long organisationId, String status, int total, int done,
                           int failed, String error) {
    }
}

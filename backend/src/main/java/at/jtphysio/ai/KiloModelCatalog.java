package at.jtphysio.ai;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/**
 * Konfigurierbare Kilo-Modellliste (KILO_MODELS, Komma-separiert) plus Default
 * (KILO_MODEL). Mit KILO_FREE_ONLY=true (Standard) werden nur Free-Modelle
 * (Suffix :free bzw. /free) in der Selectbox angeboten und validiert.
 * Die per Admin-UI gespeicherte Auswahl (kilo_model_selection) hat Vorrang
 * vor dem env-Standard und bleibt nach Reload erhalten.
 */
@Component
public class KiloModelCatalog {

    private final String envDefault;
    private final List<String> models;
    private final boolean freeOnly;
    private final KiloModelSelectionRepository selectionRepository;

    public KiloModelCatalog(@Value("${app.ai.kilo.model}") String defaultModel,
                            @Value("${app.ai.kilo.models}") String modelsCsv,
                            @Value("${app.ai.kilo.free-only:true}") boolean freeOnly,
                            KiloModelSelectionRepository selectionRepository) {
        String fallback = defaultModel == null || defaultModel.isBlank()
            ? "nvidia/nemotron-3-ultra-550b-a55b:free"
            : defaultModel.trim();
        if (freeOnly && !isFree(fallback)) {
            throw new IllegalStateException(
                "KILO_MODEL muss mit KILO_FREE_ONLY=true ein Free-Modell sein (:free bzw. /free): " + fallback);
        }
        List<String> parsed = modelsCsv == null ? List.of()
            : Arrays.stream(modelsCsv.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .distinct()
                .toList();
        if (freeOnly) {
            parsed = parsed.stream().filter(KiloModelCatalog::isFree).toList();
        }
        if (parsed.isEmpty()) {
            throw new IllegalStateException("KILO_MODELS enthaelt keine anzeigbaren Modelle (freeOnly=" + freeOnly + ")");
        }
        if (!parsed.contains(fallback)) {
            List<String> extended = new ArrayList<>(parsed);
            extended.add(0, fallback);
            parsed = extended;
        }
        this.envDefault = fallback;
        this.models = List.copyOf(parsed);
        this.freeOnly = freeOnly;
        this.selectionRepository = selectionRepository;
    }

    /** Gespeichertes Modell oder env-Standard. */
    public String defaultModel() {
        String stored = selectionRepository.findById(1L)
            .map(KiloModelSelection::getSelectedModel)
            .filter(s -> s != null && !s.isBlank())
            .orElse(envDefault);
        if (freeOnly && !isFree(stored)) {
            return envDefault;
        }
        return stored;
    }

    /** Free-Modellliste inkl. aktuell gespeichertem Modell (falls abweichend). */
    public List<String> models() {
        String current = defaultModel();
        if (models.contains(current)) {
            return models;
        }
        List<String> extended = new ArrayList<>(models);
        extended.add(0, current);
        return List.copyOf(extended);
    }

    public static boolean isFree(String modelId) {
        if (modelId == null) {
            return false;
        }
        String lower = modelId.toLowerCase();
        return lower.endsWith(":free") || lower.endsWith("/free");
    }

    public String resolve(String requested) {
        if (requested == null || requested.isBlank()) {
            return defaultModel();
        }
        String candidate = requested.trim();
        if (!models().contains(candidate)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "Unbekanntes Kilo-Modell: " + candidate);
        }
        if (freeOnly && !isFree(candidate)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "Nur Free-Modelle erlaubt (:free bzw. /free): " + candidate);
        }
        return candidate;
    }

    /** Speichert die Admin-Auswahl (validiert, nur Free-Liste). */
    @org.springframework.transaction.annotation.Transactional
    public String save(String requested) {
        String candidate = resolve(requested);
        KiloModelSelection selection = selectionRepository.findById(1L)
            .orElseGet(KiloModelSelection::new);
        selection.setSelectedModel(candidate);
        selectionRepository.save(selection);
        return candidate;
    }
}

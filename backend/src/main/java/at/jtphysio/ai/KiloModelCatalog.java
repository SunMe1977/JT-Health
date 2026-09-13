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
 */
@Component
public class KiloModelCatalog {

    private final String defaultModel;
    private final List<String> models;

    public KiloModelCatalog(@Value("${app.ai.kilo.model}") String defaultModel,
                            @Value("${app.ai.kilo.models}") String modelsCsv,
                            @Value("${app.ai.kilo.free-only:true}") boolean freeOnly) {
        String fallback = defaultModel == null || defaultModel.isBlank()
            ? "nvidia/nemotron-3-ultra-550b-a55b:free"
            : defaultModel.trim();
        List<String> parsed = modelsCsv == null ? List.of()
            : Arrays.stream(modelsCsv.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .distinct()
                .toList();
        if (freeOnly) {
            parsed = parsed.stream().filter(KiloModelCatalog::isFree).toList();
        }
        if (!parsed.contains(fallback)) {
            List<String> extended = new ArrayList<>(parsed);
            extended.add(0, fallback);
            parsed = extended;
        }
        this.defaultModel = fallback;
        this.models = List.copyOf(parsed);
    }

    public String defaultModel() {
        return defaultModel;
    }

    public List<String> models() {
        return models;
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
            return defaultModel;
        }
        String candidate = requested.trim();
        if (!models.contains(candidate)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "Unbekanntes Kilo-Modell: " + candidate);
        }
        return candidate;
    }
}

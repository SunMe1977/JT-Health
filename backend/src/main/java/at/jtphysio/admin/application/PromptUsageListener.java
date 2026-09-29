package at.jtphysio.admin.application;

import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import at.jtphysio.admin.domain.PromptVersionRepository;
import at.jtphysio.common.events.PromptVersionUsedEvent;

/**
 * Markiert verwendete Prompt-Versionen als unveraenderbar. Laeuft synchron in
 * der Transaktion der Dokumentenerstellung - Verwendung und Markierung sind
 * damit atomar. Das Flag wird nie zurueckgesetzt: Einmal verwendet, bleibt
 * der Inhalt fuer immer erhalten (Copy-on-Write bei Aenderung).
 */
@Component
public class PromptUsageListener {

    private final PromptVersionRepository promptVersionRepository;

    public PromptUsageListener(PromptVersionRepository promptVersionRepository) {
        this.promptVersionRepository = promptVersionRepository;
    }

    @EventListener
    @Transactional
    public void onPromptVersionUsed(PromptVersionUsedEvent event) {
        if (event.promptVersionId() != null) {
            promptVersionRepository.markImmutable(event.promptVersionId());
        }
    }
}

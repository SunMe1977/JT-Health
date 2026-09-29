package at.jtphysio.admin.application;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import at.jtphysio.admin.domain.PromptVersion;
import at.jtphysio.admin.domain.PromptVersionRepository;

/**
 * Legt Prompt-Versionen in eigener Transaktion an. Eigene Transaktion heisst:
 * Schlaegt die Anlage am Unique-Constraint (name, version) fehl, weil parallel
 * eine Version zum selben Namen entstanden ist, rollt nur dieser Versuch
 * zurueck - der Aufrufer kann es in einem neuen Versuch erneut probieren.
 * Die Versionsnummer wird unter pessimistischer Sperre der hoechsten Version
 * ermittelt (serialisiert auf Postgres; zusaetzlich Retry beim Aufrufer).
 */
@Service
public class PromptVersionInserter {

    private final PromptVersionRepository promptVersionRepository;

    public PromptVersionInserter(PromptVersionRepository promptVersionRepository) {
        this.promptVersionRepository = promptVersionRepository;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public PromptVersion insertNext(String name, String content) {
        int version = promptVersionRepository.findFirstByNameOrderByVersionDesc(name)
            .map(PromptVersion::getVersion).orElse(0) + 1;
        return promptVersionRepository.saveAndFlush(PromptVersion.create(name, version, content));
    }
}

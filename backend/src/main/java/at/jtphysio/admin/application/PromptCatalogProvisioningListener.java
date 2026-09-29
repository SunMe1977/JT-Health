package at.jtphysio.admin.application;

import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import at.jtphysio.admin.domain.PromptTestCase;
import at.jtphysio.admin.domain.PromptTestCaseRepository;
import at.jtphysio.admin.domain.PromptVersion;
import at.jtphysio.admin.domain.PromptVersionRepository;
import at.jtphysio.common.events.OrganisationProvisionedEvent;
import at.jtphysio.organisation.Organisation;
import at.jtphysio.organisation.OrganisationRepository;

/**
 * Stellt einer neu provisionierten Organisation die mandanteneigene
 * Grundausstattung bereit: verwaiste Seed-Zeilen (Frischinstallation ohne
 * Demo-Seeds, V22-Uebergang) werden adoptiert; fehlt etwas, wird es frisch
 * angelegt (aktiver Default-Prompt, drei Evaluierungs-Testfaelle). Danach hat
 * die Organisation genau eine aktive Prompt-Version (Generierungs-Default).
 * Bewusst ohne Audit-Eintraege (System-Provisionierung, kein Benutzerakt).
 */
@Component
public class PromptCatalogProvisioningListener {

    /**
     * Spiegel des V4-Seeds (db/migration/V4__prompt_and_provider_seed.sql).
     * Bei Aenderung dort hier angleichen (nur fuer frische Mandanten ohne
     * adoptierbare Seeds relevant).
     */
    static final String DEFAULT_PROMPT_CONTENT =
        "Du bist eine unterstuetzende KI fuer eine Physiotherapie-Praxis. Erstelle aus den Behandlungseingaben des Therapeuten eine strukturierte, fachliche Dokumentation in deutscher Sprache.\n"
            + "\n"
            + "Struktur der Ausgabe:\n"
            + "1. Befund / Anamnese\n"
            + "2. Behandlung / Massnahmen\n"
            + "3. Verlauf und Reaktion des Patienten\n"
            + "4. Empfehlung / naechste Schritte\n"
            + "\n"
            + "Hinweise:\n"
            + "- Formuliere sachlich, praezise und ohne medizinische Diagnosen zu stellen.\n"
            + "- Uebernimm nur Informationen, die tatsaechlich in der Eingabe stehen.\n"
            + "- Kennzeichne unklar formuliertes, statt es zu erfinden.\n"
            + "- Uebliche Begriffe koennen auch mit geschriebenen Umlauten erscheinen.";

    /**
     * Spiegel der V7-Seeds (db/migration/V7__evaluation_and_communication.sql).
     */
    static final String[][] DEFAULT_TEST_CASES = {
        {"KNIE_SCHMERZ", "Kniebeschwerden nach Belastung",
            "Patient klagt ueber Schmerzen im linken Knie beim Treppensteigen nach Laufbelastung. Heute Mobilisation und Krafstraining durchgefuehrt. Uebungen werden gut vertragen."},
        {"RUECKEN_AKUT", "Akute Rueckenschmerzen",
            "Neue Beschwerden im unteren Ruecken nach schwerem Heben. Noch keine Behandlung erfolgt, erstes Aufnahmegespraech."},
        {"SCHULTER_FOLGE", "Folgetermin Schulter",
            "Kontrolltermin Schulter nach sechs Behandlungen. Schmerzreduktion um die Haelfte, Beweglichkeit verbessert. Weiteres Krafstraining vereinbart."},
    };

    private final PromptVersionRepository promptVersionRepository;
    private final PromptTestCaseRepository testCaseRepository;
    private final OrganisationRepository organisationRepository;

    public PromptCatalogProvisioningListener(PromptVersionRepository promptVersionRepository,
                                             PromptTestCaseRepository testCaseRepository,
                                             OrganisationRepository organisationRepository) {
        this.promptVersionRepository = promptVersionRepository;
        this.testCaseRepository = testCaseRepository;
        this.organisationRepository = organisationRepository;
    }

    @EventListener
    @Transactional
    public void onOrganisationProvisioned(OrganisationProvisionedEvent event) {
        Organisation organisation = organisationRepository.findById(event.organisationId())
            .orElseThrow(() -> new IllegalStateException(
                "Unbekannte Organisation fuer Provisionierung: " + event.organisationId()));
        Long orgId = organisation.getId();

        promptVersionRepository.adoptOrphaned(orgId);
        testCaseRepository.adoptOrphaned(orgId);

        if (promptVersionRepository.countByOrganisationId(orgId) == 0) {
            PromptVersion seed = PromptVersion.create("Dokumentation Physiotherapie", 1,
                DEFAULT_PROMPT_CONTENT, organisation);
            seed.setActive(true);
            promptVersionRepository.save(seed);
        } else if (promptVersionRepository.findTopByOrganisationIdAndActiveTrueOrderByIdDesc(orgId)
            .isEmpty()) {
            PromptVersion newest = promptVersionRepository.findTopByOrganisationIdOrderByIdDesc(orgId)
                .orElseThrow(() -> new IllegalStateException(
                    "Provisionierung ohne Prompt-Version fuer Organisation " + orgId));
            newest.setActive(true);
            promptVersionRepository.save(newest);
        }

        if (testCaseRepository.countByOrganisationId(orgId) == 0) {
            for (String[] seed : DEFAULT_TEST_CASES) {
                testCaseRepository.save(new PromptTestCase(organisation, seed[0], seed[1], seed[2]));
            }
        }
    }
}

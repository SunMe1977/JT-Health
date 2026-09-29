package at.jtphysio.user;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import org.assertj.core.api.Assertions;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = {
    "spring.datasource.url=jdbc:h2:mem:bootstrap;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
    // Core-Migrationen OHNE Demo-Seeds: Bootstrap muss den Admin anlegen.
    "spring.flyway.locations=classpath:db/migration",
    "bootstrap.admin-password=bootstrap-geheim-1",
    "bootstrap.org-name=Bootstrap Praxis"
})
class AdminBootstrapTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AppUserRepository appUserRepository;

    @Autowired
    private at.jtphysio.admin.domain.PromptVersionRepository promptVersionRepository;

    @Autowired
    private at.jtphysio.admin.domain.PromptTestCaseRepository testCaseRepository;

    @Test
    void bootstrapCreatesEnabledAdminOnEmptyDatabase() throws Exception {
        AppUser admin = appUserRepository.findByUsername("admin").orElseThrow();
        Assertions.assertThat(admin.getRole()).isEqualTo(AppUserRole.ADMIN);
        Assertions.assertThat(admin.isEnabled()).isTrue();
        Assertions.assertThat(admin.getOrganisation().getName()).isEqualTo("Bootstrap Praxis");

        mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"username":"admin","password":"bootstrap-geheim-1"}"""))
            .andExpect(status().isOk());
    }

    @Test
    void bootstrapProvisionsOwnPromptCatalogForNewOrganisation() {
        Long orgId = appUserRepository.findByUsername("admin").orElseThrow()
            .getOrganisation().getId();

        // V4-Seed wurde adoptiert (kein lebloser Global-Rest): genau eine aktive
        // Version im Besitz der Bootstrap-Organisation.
        var prompts = promptVersionRepository.findByOrganisationIdOrderByIdAsc(orgId);
        Assertions.assertThat(prompts).isNotEmpty();
        Assertions.assertThat(prompts).allMatch(p -> orgId.equals(p.getOrganisation().getId()));
        Assertions.assertThat(prompts.stream().filter(
            at.jtphysio.admin.domain.PromptVersion::isActive).count()).isEqualTo(1);
        Assertions.assertThat(prompts.get(0).getContent()).startsWith("Du bist eine unterstuetzende KI");

        // V7-Testfaelle wurden adoptiert: alle drei Schluessel vorhanden.
        var cases = testCaseRepository.findByOrganisationIdOrderById(orgId);
        Assertions.assertThat(cases).extracting(
            at.jtphysio.admin.domain.PromptTestCase::getTestKey)
            .containsExactlyInAnyOrder("KNIE_SCHMERZ", "RUECKEN_AKUT", "SCHULTER_FOLGE");
    }
}

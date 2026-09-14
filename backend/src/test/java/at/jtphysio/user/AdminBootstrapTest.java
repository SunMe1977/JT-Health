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
}

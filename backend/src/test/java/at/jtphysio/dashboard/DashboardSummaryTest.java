package at.jtphysio.dashboard;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:dash;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class DashboardSummaryTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AppUserRepository appUserRepository;

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    @Test
    void summaryReflectsSeededDemoData() throws Exception {
        mockMvc.perform(get("/api/dashboard/summary").with(as("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.patients").value(3))
            .andExpect(jsonPath("$.openDocuments").value(1))
            .andExpect(jsonPath("$.pendingApprovals").value(1))
            .andExpect(jsonPath("$.aiActivities").value(3));
    }

    @Test
    void summaryIsScopedToOrganisation() throws Exception {
        mockMvc.perform(get("/api/dashboard/summary").with(as("therapeut")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.patients").value(3));
    }
}

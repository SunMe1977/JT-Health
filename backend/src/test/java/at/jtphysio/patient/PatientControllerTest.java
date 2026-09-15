package at.jtphysio.patient;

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
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:pct;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class PatientControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AppUserRepository appUserRepository;

    @Test
    void listPatientsReturnsScopedPatientsOfDemoOrganisation() throws Exception {
        mockMvc.perform(get("/api/patients").with(as("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(3))
            .andExpect(jsonPath("$[0].organisation").value("Physio Praxis JT Demo"));
    }

    @Test
    void pagedVariantReturnsEnvelopeWithServerSideSearch() throws Exception {
        mockMvc.perform(get("/api/patients?page=0&size=24").with(as("therapeut")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content").isArray())
            .andExpect(jsonPath("$.content.length()").value(3))
            .andExpect(jsonPath("$.page").value(0))
            .andExpect(jsonPath("$.totalElements").value(3))
            .andExpect(jsonPath("$.totalPages").value(1));

        mockMvc.perform(get("/api/patients?q=lukas&page=0&size=24").with(as("therapeut")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content.length()").value(1))
            .andExpect(jsonPath("$.content[0].lastName").value("Berger"))
            .andExpect(jsonPath("$.totalElements").value(1));

        mockMvc.perform(get("/api/patients").queryParam("q", "anna mayer").with(as("therapeut")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content.length()").value(1))
            .andExpect(jsonPath("$.content[0].firstName").value("Anna"));

        mockMvc.perform(get("/api/patients?q=unmoeglicher-name-xyz").with(as("therapeut")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.content").isEmpty())
            .andExpect(jsonPath("$.totalElements").value(0));
    }

    @Test
    void pagedVariantCapsPageSize() throws Exception {
        mockMvc.perform(get("/api/patients?page=0&size=500").with(as("therapeut")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.size").value(200));
    }

    @Test
    void listPatientsRequiresAuthentication() throws Exception {
        mockMvc.perform(get("/api/patients"))
            .andExpect(status().isUnauthorized());
    }

    @Test
    void patientDetailContainsAppointmentsNotesAndDocuments() throws Exception {
        mockMvc.perform(get("/api/patients/1").with(as("therapeut")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.firstName").value("Anna"))
            .andExpect(jsonPath("$.appointments.length()").value(1))
            .andExpect(jsonPath("$.notes.length()").value(1))
            .andExpect(jsonPath("$.documents.length()").value(1))
            .andExpect(jsonPath("$.documents[0].status").value("APPROVED"));
    }

    private RequestPostProcessor as(String username) {
        AppUserPrincipal principal = AppUserPrincipal.from(
            appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities()));
    }
}

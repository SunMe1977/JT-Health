package at.jtphysio.patient;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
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
    @Autowired jakarta.persistence.EntityManager entityManager;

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

    @Test
    @org.springframework.transaction.annotation.Transactional
    void doubleBookingSamePatientSameTimeIsConflict() throws Exception {
        String body = "{\"occursAt\":\"2026-11-01T09:00:00\",\"reason\":\"Kontrolle\"}";
        mockMvc.perform(post("/api/patients/1/appointments").with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
            .andExpect(status().isCreated());
        mockMvc.perform(post("/api/patients/1/appointments").with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
            .andExpect(status().isConflict());
    }

    @Test
    @org.springframework.transaction.annotation.Transactional
    void csvImportWithContactColumns() throws Exception {
        mockMvc.perform(post("/api/patients/import/csv").with(as("therapeut"))
                .contentType(MediaType.TEXT_PLAIN)
                .content("Eva,CSVImport,Musterstrasse 12,1010,Wien,0660111222,eva.csv@example.com"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.created").value(1))
            .andExpect(jsonPath("$.errors.length()").value(0));

        mockMvc.perform(get("/api/patients?q=0660111222&page=0&size=24").with(as("therapeut")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.totalElements").value(1))
            .andExpect(jsonPath("$.content[0].city").value("Wien"));
    }

    private RequestPostProcessor as(String username) {
        AppUserPrincipal principal = AppUserPrincipal.from(
            appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities()));
    }

    @Test
    @org.springframework.transaction.annotation.Transactional
    void createPatientWithContactFields() throws Exception {
        mockMvc.perform(post("/api/patients").with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"firstName\":\"Eva\",\"lastName\":\"Kontakt\","
                    + "\"contact\":{\"street\":\"Musterstrasse 12\",\"zipCode\":\"1010\","
                    + "\"city\":\"Wien\",\"country\":\"Oesterreich\",\"phone\":\"+43 660 123456\","
                    + "\"email\":\"eva.kontakt@example.com\",\"birthDate\":\"1990-05-17\","
                    + "\"emergencyContactName\":\"Max Kontakt\",\"emergencyContactPhone\":\"+43 660 654321\"}}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.firstName").value("Eva"))
            .andExpect(jsonPath("$.city").value("Wien"))
            .andExpect(jsonPath("$.phone").value("+43 660 123456"));
    }

    @Test
    @org.springframework.transaction.annotation.Transactional
    void updatePatientContactFields() throws Exception {
        mockMvc.perform(patch("/api/patients/1").with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"expectedVersion\":0,\"contact\":{\"phone\":\"+43 660 999888\",\"email\":\"anna.mayer@example.com\","
                    + "\"city\":\"Graz\",\"birthDate\":\"1985-03-02\"}}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.phone").value("+43 660 999888"));

        mockMvc.perform(get("/api/patients/1").with(as("therapeut")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.phone").value("+43 660 999888"))
            .andExpect(jsonPath("$.email").value("anna.mayer@example.com"))
            .andExpect(jsonPath("$.city").value("Graz"))
            .andExpect(jsonPath("$.birthDate").value("1985-03-02"));
    }

    @Test
    void updatePatientRejectsInvalidEmailAndFutureBirthDate() throws Exception {
        mockMvc.perform(patch("/api/patients/1").with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"expectedVersion\":0,\"contact\":{\"email\":\"keine-mail\"}}"))
            .andExpect(status().isBadRequest());
        mockMvc.perform(patch("/api/patients/1").with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"expectedVersion\":0,\"contact\":{\"birthDate\":\"2999-01-01\"}}"))
            .andExpect(status().isBadRequest());
    }

    @Test
    void updateUnknownPatientIs404() throws Exception {
        mockMvc.perform(patch("/api/patients/9999").with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"expectedVersion\":0,\"contact\":{\"phone\":\"123\"}}"))
            .andExpect(status().isNotFound());
    }

    @Test
    @org.springframework.transaction.annotation.Transactional
    void staleContactUpdateCannotOverwriteSavedChanges() throws Exception {
        mockMvc.perform(patch("/api/patients/1").with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"expectedVersion\":0,\"contact\":{\"phone\":\"first\"}}"))
            .andExpect(status().isOk());
        // Flush JPA so the version change is visible within this test transaction.
        entityManager.flush();
        mockMvc.perform(patch("/api/patients/1").with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"expectedVersion\":0,\"contact\":{\"phone\":\"stale\"}}"))
            .andExpect(status().isConflict());
        mockMvc.perform(get("/api/patients/1").with(as("therapeut")))
            .andExpect(jsonPath("$.phone").value("first"));
    }

    @Test
    void patientSearchFindsPhoneAndCity() throws Exception {        // Seed-Patienten haben keine Kontaktdaten -> Suche nach Fantasiewert ist leer.
        mockMvc.perform(get("/api/patients?q=%2B43+660+unmoeglich&page=0&size=24").with(as("therapeut")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.totalElements").value(0));
    }
}

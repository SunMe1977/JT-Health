package at.jtphysio.patient;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:commflow;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class PatientCommunicationFlowTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AppUserRepository appUserRepository;

    private RequestPostProcessor as(String username) {
        AppUserPrincipal p = AppUserPrincipal.from(appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(p, null, p.getAuthorities()));
    }

    @Test
    void approvedDocumentGeneratesDraftApproveAndSendWithAudit() throws Exception {
        MvcResult gen = mockMvc.perform(post("/api/patients/1/communications/generate")
                .with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"documentationId\":1}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("DRAFT"))
            .andReturn();
        long communicationId = objectMapper.readTree(gen.getResponse().getContentAsString()).get("id").asLong();

        mockMvc.perform(post("/api/patients/1/communications/" + communicationId + "/approve")
                .with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"subject\":\"Ihre Behandlung\",\"body\":\"Vielen Dank fuer Ihren Besuch.\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("APPROVED"))
            .andExpect(jsonPath("$.body").value("Vielen Dank fuer Ihren Besuch."));

        mockMvc.perform(post("/api/patients/1/communications/" + communicationId + "/send")
                .with(as("therapeut")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("SENT"))
            .andExpect(jsonPath("$.deliveryMethod").value("MOCK"));

        String audit = mockMvc.perform(get("/api/audit").with(as("admin"))).andReturn()
            .getResponse().getContentAsString();
        org.assertj.core.api.Assertions.assertThat(audit)
            .contains("\"action\":\"COMMUNICATION_GENERATED\"")
            .contains("\"action\":\"COMMUNICATION_SENT\"")
            .contains("\"entityType\":\"COMMUNICATION\"");
    }

    @Test
    void generationRequiresApprovedDocumentation() throws Exception {
        mockMvc.perform(post("/api/patients/2/communications/generate")
                .with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"documentationId\":2}"))
            .andExpect(status().isConflict());
    }

    @Test
    void sendRequiresApprovedCommunication() throws Exception {
        MvcResult gen = mockMvc.perform(post("/api/patients/1/communications/generate")
                .with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"documentationId\":1}"))
            .andReturn();
        long communicationId = objectMapper.readTree(gen.getResponse().getContentAsString()).get("id").asLong();
        mockMvc.perform(post("/api/patients/1/communications/" + communicationId + "/send")
                .with(as("therapeut")))
            .andExpect(status().isConflict());
    }

    @Test
    void approveAndSendRequireOwnershipUnlessAdmin() throws Exception {
        // ADMIN erzeugt (createdBy=admin) ...
        MvcResult gen = mockMvc.perform(post("/api/patients/1/communications/generate")
                .with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"documentationId\":1}"))
            .andExpect(status().isOk())
            .andReturn();
        long communicationId = objectMapper.readTree(gen.getResponse().getContentAsString()).get("id").asLong();

        // ... THERAPIST darf fremde Entwürfe weder freigeben noch versenden ...
        mockMvc.perform(post("/api/patients/1/communications/" + communicationId + "/approve")
                .with(as("therapeut"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"subject\":\"X\",\"body\":\"Y\"}"))
            .andExpect(status().isForbidden());

        // ... ADMIN (Owner-Bypass) darf freigeben ...
        mockMvc.perform(post("/api/patients/1/communications/" + communicationId + "/approve")
                .with(as("admin"))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"subject\":\"X\",\"body\":\"Y\"}"))
            .andExpect(status().isOk());

        // ... THERAPIST darf fremde Freigaben nicht versenden ...
        mockMvc.perform(post("/api/patients/1/communications/" + communicationId + "/send")
                .with(as("therapeut")))
            .andExpect(status().isForbidden());

        // ... ADMIN versendet (aufraeumen, kein DRAFT-Überhang).
        mockMvc.perform(post("/api/patients/1/communications/" + communicationId + "/send")
                .with(as("admin")))
            .andExpect(status().isOk());
    }
}

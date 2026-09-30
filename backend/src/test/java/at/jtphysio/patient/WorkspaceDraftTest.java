package at.jtphysio.patient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import com.fasterxml.jackson.databind.ObjectMapper;
import at.jtphysio.patient.application.WorkspaceDraftService;
import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties="spring.datasource.url=jdbc:h2:mem:workdraft;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class WorkspaceDraftTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper mapper;
    @Autowired AppUserRepository users;
    @Autowired JdbcTemplate jdbc;
    @Autowired WorkspaceDraftService drafts;
    private RequestPostProcessor as(String username) {
        var user = AppUserPrincipal.from(users.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities()));
    }
    private String key(long patient) throws Exception {
        var user = users.findByUsername("therapeut").orElseThrow();
        return "jt-health:note-draft:" + mapper.writeValueAsString(java.util.List.of(user.getOrganisation().getName(), user.getUsername(), patient))
            + ":branch:" + UUID.randomUUID();
    }
    private String body(String key, String content, String revision) throws Exception {
        var value = new java.util.HashMap<String,Object>();
        value.put("key", key); value.put("content", content); value.put("expectedRevision", revision);
        return mapper.writeValueAsString(value);
    }
    private String save(String key, String content, String revision) throws Exception {
        var result = mvc.perform(put("/api/workspace-drafts").with(as("therapeut"))
            .contentType(MediaType.APPLICATION_JSON).content(body(key,content,revision)))
            .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store")).andReturn();
        return mapper.readTree(result.getResponse().getContentAsString()).get("revision").asText();
    }
    @Test void privateDraftSurvivesReloadButIsInvisibleToOtherAccount() throws Exception {
        String key = key(1);
        save(key,"{\"text\":\"Privater synthetischer Text\"}",null);
        String own = mvc.perform(get("/api/workspace-drafts").with(as("therapeut")))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(own).contains("Privater synthetischer Text");
        String other = mvc.perform(get("/api/workspace-drafts").with(as("admin")))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(other).doesNotContain("Privater synthetischer Text");
        mvc.perform(get("/api/workspace-drafts")).andExpect(status().isUnauthorized());
    }
    @Test void staleUpdateAndStaleDeleteCannotOverwriteNewerVersion() throws Exception {
        String key = key(1);
        String first = save(key,"{\"text\":\"A\"}",null);
        String second = save(key,"{\"text\":\"B\"}",first);
        mvc.perform(put("/api/workspace-drafts").with(as("therapeut")).contentType(MediaType.APPLICATION_JSON)
            .content(body(key,"{\"text\":\"stale\"}",first))).andExpect(status().isConflict());
        mvc.perform(put("/api/workspace-drafts").with(as("therapeut")).contentType(MediaType.APPLICATION_JSON)
            .content(body(key,null,first))).andExpect(status().isConflict());
        save(key,null,second);
        mvc.perform(put("/api/workspace-drafts").with(as("therapeut")).contentType(MediaType.APPLICATION_JSON)
            .content(body(key,"{\"text\":\"resurrect\"}",null))).andExpect(status().isConflict());
    }
    @Test void foreignPatientAndForgedOwnerAreRejected() throws Exception {
        Long other = jdbc.queryForObject("SELECT MIN(p.id) FROM patient p WHERE p.organisation_id<>(SELECT organisation_id FROM app_user WHERE username='therapeut')",Long.class);
        assertThat(other).isNotNull();
        mvc.perform(put("/api/workspace-drafts").with(as("therapeut")).contentType(MediaType.APPLICATION_JSON)
            .content(body(key(other),"{}",null))).andExpect(status().isNotFound());
        mvc.perform(put("/api/workspace-drafts").with(as("therapeut")).contentType(MediaType.APPLICATION_JSON)
            .content(body(key(1).replace("therapeut", "admin"),"{}",null))).andExpect(status().isBadRequest());
    }
    @Test void expiredDataIsHiddenAndPhysicallyPurged() throws Exception {
        String key = key(1);
        save(key,"{}",null);
        jdbc.update("UPDATE workspace_draft SET expires_at=TIMESTAMP '2000-01-01 00:00:00' WHERE draft_key=?",key);
        String result = mvc.perform(get("/api/workspace-drafts").with(as("therapeut"))).andReturn().getResponse().getContentAsString();
        assertThat(result).doesNotContain(key.substring(key.lastIndexOf(':')+1));
        drafts.purgeExpired();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM workspace_draft WHERE draft_key=?",Integer.class,key)).isZero();
    }
    @Test void invalidAndOversizedPayloadsAreRejected() throws Exception {
        for (String payload : new String[]{"[]","invalid","x".repeat(100001)})
            mvc.perform(put("/api/workspace-drafts").with(as("therapeut")).contentType(MediaType.APPLICATION_JSON)
                .content(body(key(1),payload,null))).andExpect(status().isBadRequest());
    }
    @Test void clinicalExportIsTenantBoundAdminOnlyAndExcludesPrivateDrafts() throws Exception {
        save(key(1),"{\"text\":\"PRIVATE-MUST-NOT-BE-EXPORTED\"}",null);
        String result=mvc.perform(get("/api/patients/1/export").with(as("admin")))
            .andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store"))
            .andExpect(jsonPath("$.format").value("jt-health-patient-v1"))
            .andExpect(jsonPath("$.patient.id").value(1))
            .andExpect(jsonPath("$.communications").isArray()).andReturn().getResponse().getContentAsString();
        assertThat(result).doesNotContain("PRIVATE-MUST-NOT-BE-EXPORTED");
        mvc.perform(get("/api/patients/1/export").with(as("therapeut"))).andExpect(status().isForbidden());
        mvc.perform(get("/api/patients/4/export").with(as("admin"))).andExpect(status().isNotFound());
    }
    @Test void patientPurgeAlsoRemovesPrivateDrafts() throws Exception {
        Long org = jdbc.queryForObject("SELECT organisation_id FROM app_user WHERE username='therapeut'",Long.class);
        jdbc.update("INSERT INTO patient(organisation_id,first_name,last_name) VALUES (?, 'Synthetisch','Purge')",org);
        Long id = jdbc.queryForObject("SELECT MAX(id) FROM patient",Long.class);
        String key = key(id);
        save(key,"{}",null);
        mvc.perform(delete("/api/patients/"+id).with(as("admin"))).andExpect(status().isNoContent());
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM workspace_draft WHERE draft_key=?",Integer.class,key)).isZero();
    }
}

package at.jtphysio;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import com.fasterxml.jackson.databind.ObjectMapper;

import at.jtphysio.user.AppUserPrincipal;
import at.jtphysio.user.AppUserRepository;

@Testcontainers
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = "app.jwt.secret=test-only-jwt-secret-key-with-at-least-32-chars")
class PostgresIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:17-alpine");

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AppUserRepository appUserRepository;

    @Autowired
    private ObjectMapper objectMapper;

    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.datasource.driver-class-name", POSTGRES::getDriverClassName);
    }

    @Test
    void fullStackRunsAgainstRealPostgresWithFlywaySeed() throws Exception {
        mockMvc.perform(get("/api/patients").with(as("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(3));

        mockMvc.perform(get("/api/dashboard/summary").with(as("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.patients").value(3))
            .andExpect(jsonPath("$.openDocuments").value(1))
            .andExpect(jsonPath("$.pendingApprovals").value(1))
            .andExpect(jsonPath("$.aiActivities").value(3));
    }

    private RequestPostProcessor as(String username) {
        AppUserPrincipal principal = AppUserPrincipal.from(
            appUserRepository.findByUsername(username).orElseThrow());
        return authentication(new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities()));
    }

    @Test
    void crossTenantResourceIsNotLeakedOnRealPostgres() throws Exception {
        mockMvc.perform(get("/api/patients/4").with(as("admin")))
            .andExpect(status().isNotFound());
    }

    @Test
    void promptsExposeOnlyMetadataOnRealPostgres() throws Exception {
        var result = mockMvc.perform(get("/api/admin/prompts").with(as("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].name").exists())
            .andExpect(jsonPath("$[0].active").exists())
            .andExpect(jsonPath("$[0].content").doesNotExist())
            .andReturn();
        org.assertj.core.api.Assertions.assertThat(result.getResponse().getContentAsString())
            .doesNotContain("Du bist eine unterstuetzende KI");
    }

    @Test
    void providersNeverExposeApiKeysOnRealPostgres() throws Exception {
        var result = mockMvc.perform(get("/api/admin/providers").with(as("admin")))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].name").exists())
            .andExpect(jsonPath("$[0].apiKey").doesNotExist())
            .andReturn();
        org.assertj.core.api.Assertions.assertThat(result.getResponse().getContentAsString())
            .doesNotContain("sk-");
    }

    @Test
    void auditIsAppendOnlyOnRealPostgres() throws Exception {
        mockMvc.perform(put("/api/audit/1").with(as("admin"))
                .contentType("application/json").content("{}"))
            .andExpect(status().isMethodNotAllowed());
        mockMvc.perform(delete("/api/audit/1").with(as("admin")))
            .andExpect(status().isMethodNotAllowed());
    }

    @Test
    void concurrentApproveOnlyOneSucceedsOnRealPostgres() throws Exception {
        MvcResult gen = mockMvc.perform(post("/api/patients/1/documents/generate")
                .with(as("therapeut"))
                .header("Idempotency-Key", java.util.UUID.randomUUID().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"sourceNotes\":\"Parallel-Freigabe-Test.\"}"))
            .andExpect(status().isOk())
            .andReturn();
        long docId = objectMapper.readTree(gen.getResponse().getContentAsString()).get("id").asLong();

        int workers = 2;
        ExecutorService pool = Executors.newFixedThreadPool(workers);
        CountDownLatch ready = new CountDownLatch(workers);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<Integer>> results = new ArrayList<>();
        for (int i = 0; i < workers; i++) {
            results.add(pool.submit(() -> {
                ready.countDown();
                start.await();
                return mockMvc.perform(post("/api/patients/1/documents/" + docId + "/approve")
                        .with(as("therapeut"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"content\":\"Freigabetext\"}"))
                    .andReturn().getResponse().getStatus();
            }));
        }
        ready.await();
        start.countDown();
        pool.shutdown();

        List<Integer> codes = new ArrayList<>();
        for (Future<Integer> f : results) {
            codes.add(f.get());
        }
        org.assertj.core.api.Assertions.assertThat(codes).containsExactlyInAnyOrder(200, 409);
    }
}

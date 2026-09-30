package at.jtphysio.patient;

import static org.assertj.core.api.Assertions.*;
import java.util.UUID;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.web.server.ResponseStatusException;
import at.jtphysio.patient.application.NoteService;

@SpringBootTest
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:noteidempotency;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
class NoteIdempotencyTest {
    @Autowired NoteService notes;

    @Test void retriesReturnSameNote() {
        String key = UUID.randomUUID().toString();
        var first = notes.create(1L, "therapeut", 1L, "Wiederholung", key);
        assertThat(notes.create(1L, "therapeut", 1L, "Wiederholung", key).id()).isEqualTo(first.id());
        assertThatThrownBy(() -> notes.create(1L, "therapeut", 1L, "Anderer Inhalt", key))
            .isInstanceOfSatisfying(ResponseStatusException.class, e -> assertThat(e.getStatusCode().value()).isEqualTo(409));
    }

    @Test void concurrentRequestsCreateOnlyOneNote() throws Exception {
        String key = UUID.randomUUID().toString();
        var gate = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            Callable<Long> create = () -> { gate.await(); return notes.create(1L, "therapeut", 1L, "Parallel", key).id(); };
            var first = pool.submit(create);
            var second = pool.submit(create);
            gate.countDown();
            assertThat(first.get(10, TimeUnit.SECONDS)).isEqualTo(second.get(10, TimeUnit.SECONDS));
        }
    }

    @Test void scopesRequestsToPatientAndAuthor() {
        String key = UUID.randomUUID().toString();
        var first = notes.create(1L, "therapeut", 1L, "Notiz", key);
        assertThat(notes.create(1L, "admin", 1L, "Notiz", key).id()).isNotEqualTo(first.id());
        assertThat(notes.create(1L, "therapeut", 2L, "Notiz", key).id()).isNotEqualTo(first.id());
        assertThatThrownBy(() -> notes.create(2L, "therapeut", 1L, "Notiz", key))
            .isInstanceOfSatisfying(ResponseStatusException.class, e -> assertThat(e.getStatusCode().value()).isEqualTo(404));
    }

    @Test void validatesRequestKey() {
        assertThatThrownBy(() -> notes.create(1L, "therapeut", 1L, "Notiz", "invalid"))
            .isInstanceOfSatisfying(ResponseStatusException.class, e -> assertThat(e.getStatusCode().value()).isEqualTo(400));
    }
}

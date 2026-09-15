package at.jtphysio;

import java.time.LocalDateTime;
import java.util.List;

import org.assertj.core.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.Transactional;

import at.jtphysio.audit.domain.AuditLogEntry;
import at.jtphysio.audit.domain.AuditLogRepository;
import at.jtphysio.organisation.Organisation;
import at.jtphysio.user.AppUser;
import at.jtphysio.user.AppUserRepository;

/**
 * Regressionstest Sortierung: neueste Eintraege zuerst, bei gleichem
 * Zeitpunkt hoehere ID zuerst. Stellt sicher, dass aeltere Eintraege
 * (z. B. 05.09.) niemals ueber neueren (z. B. 13.09.) stehen.
 */
@SpringBootTest
@ActiveProfiles("test")
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:auditorder;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
@Transactional
class AuditOrderingTest {

    @Autowired
    private AuditLogRepository auditLogRepository;

    @Autowired
    private AppUserRepository appUserRepository;

    @Test
    void therapistActivityIsNewestFirstWithIdTiebreak() {
        AppUser therapeut = appUserRepository.findByUsername("therapeut").orElseThrow();
        Organisation org = therapeut.getOrganisation();

        AuditLogEntry old = entry(org, therapeut, "2026-09-05T10:00:00");
        AuditLogEntry middle = entry(org, therapeut, "2026-09-13T10:00:00");
        AuditLogEntry newest = entry(org, therapeut, "2026-09-13T10:00:00");
        auditLogRepository.saveAll(List.of(old, middle, newest));

        List<AuditLogEntry> rows = auditLogRepository.findTherapistActivity(
            org.getId(), "therapeut", List.of("LOGIN"), PageRequest.of(0, 50));

        Assertions.assertThat(rows).extracting(AuditLogEntry::getId)
            .containsExactly(newest.getId(), middle.getId(), old.getId());
    }

    private AuditLogEntry entry(Organisation org, AppUser actor, String createdAt) {
        AuditLogEntry e = new AuditLogEntry(org, null, actor.getId(), actor.getUsername(),
            "LOGIN", "AUTH", null, null, null, null, "Sortier-Test");
        ReflectionTestUtils.setField(e, "createdAt", LocalDateTime.parse(createdAt));
        return e;
    }
}

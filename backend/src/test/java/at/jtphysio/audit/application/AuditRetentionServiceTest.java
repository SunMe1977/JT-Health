package at.jtphysio.audit.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.LocalDateTime;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import at.jtphysio.audit.domain.AuditLogRepository;

class AuditRetentionServiceTest {

    @Test
    void purgeDeletesEntriesOlderThanRetentionWindow() {
        AuditLogRepository repository = mock(AuditLogRepository.class);
        when(repository.deleteByCreatedAtBefore(any())).thenReturn(5L);

        long deleted = new AuditRetentionService(repository, 2555).purgeOlderThan(30);

        assertThat(deleted).isEqualTo(5L);
        ArgumentCaptor<LocalDateTime> cutoff = ArgumentCaptor.forClass(LocalDateTime.class);
        verify(repository).deleteByCreatedAtBefore(cutoff.capture());
        // Cutoff liegt ca. 30 Tage in der Vergangenheit (Toleranz: 1 Tag für langsame CI-Runner).
        assertThat(cutoff.getValue())
            .isAfter(LocalDateTime.now().minusDays(31))
            .isBefore(LocalDateTime.now().minusDays(29));
    }

    @Test
    void nonPositiveRetentionDisablesDeletion() {
        AuditLogRepository repository = mock(AuditLogRepository.class);

        assertThat(new AuditRetentionService(repository, 2555).purgeOlderThan(0)).isZero();
        assertThat(new AuditRetentionService(repository, 2555).purgeOlderThan(-1)).isZero();
        verify(repository, never()).deleteByCreatedAtBefore(any());
    }
}

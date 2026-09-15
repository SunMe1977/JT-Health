package at.jtphysio.audit.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageRequest;

import at.jtphysio.audit.domain.AuditLogEntry;
import at.jtphysio.audit.domain.AuditLogRepository;
import at.jtphysio.organisation.Organisation;
import at.jtphysio.patient.domain.Patient;
import at.jtphysio.security.SecurityService;

class AuditLogServiceTest {

    @Test
    void positiveLimitUsesPagedQueryAndMapsPatientIdWithoutName() {
        AuditLogRepository repository = mock(AuditLogRepository.class);
        SecurityService securityService = mock(SecurityService.class);
        AuditLogEntry entry = mock(AuditLogEntry.class);
        Patient patient = mock(Patient.class);
        when(patient.getId()).thenReturn(7L);
        when(entry.getPatient()).thenReturn(patient);
        when(entry.getActor()).thenReturn("therapeut");
        when(entry.getAction()).thenReturn("LOGIN");
        when(repository.findByOrganisation(1L, PageRequest.of(0, 2))).thenReturn(List.of(entry));

        List<AuditEntry> result = new AuditLogService(repository, securityService).list(1L, 2);

        assertThat(result).singleElement().satisfies(mapped -> {
            assertThat(mapped.actor()).isEqualTo("therapeut");
            // Datensparsamkeit: nur die Referenz, nie der Klarname.
            assertThat(mapped.patientId()).isEqualTo(7L);
        });
        verify(repository).findByOrganisation(1L, PageRequest.of(0, 2));
        verify(patient, org.mockito.Mockito.never()).getFirstName();
        verify(patient, org.mockito.Mockito.never()).getLastName();
    }

    @Test
    void nullLimitDefaultsToPagedQueryWithCap() {
        AuditLogRepository repository = mock(AuditLogRepository.class);
        SecurityService securityService = mock(SecurityService.class);
        AuditLogEntry entry = mock(AuditLogEntry.class);
        when(entry.getPatient()).thenReturn(null);
        when(repository.findByOrganisation(1L, PageRequest.of(0, 50))).thenReturn(List.of(entry));

        List<AuditEntry> result = new AuditLogService(repository, securityService).list(1L, null);

        assertThat(result).singleElement().extracting(AuditEntry::patientId).isNull();
        verify(repository).findByOrganisation(1L, PageRequest.of(0, 50));
    }
}
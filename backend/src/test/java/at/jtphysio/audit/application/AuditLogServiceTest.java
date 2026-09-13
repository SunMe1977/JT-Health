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

class AuditLogServiceTest {

    @Test
    void positiveLimitUsesPagedQueryAndMapsPatientName() {
        AuditLogRepository repository = mock(AuditLogRepository.class);
        AuditLogEntry entry = mock(AuditLogEntry.class);
        Patient patient = mock(Patient.class);
        when(patient.getFirstName()).thenReturn("Anna");
        when(patient.getLastName()).thenReturn("Mayer");
        when(entry.getPatient()).thenReturn(patient);
        when(entry.getActor()).thenReturn("therapeut");
        when(entry.getAction()).thenReturn("LOGIN");
        when(repository.findByOrganisation(1L, PageRequest.of(0, 2))).thenReturn(List.of(entry));

        List<AuditEntry> result = new AuditLogService(repository).list(1L, 2);

        assertThat(result).singleElement().satisfies(mapped -> {
            assertThat(mapped.actor()).isEqualTo("therapeut");
            assertThat(mapped.patientName()).isEqualTo("Anna Mayer");
        });
        verify(repository).findByOrganisation(1L, PageRequest.of(0, 2));
    }

    @Test
    void nullLimitUsesUnpagedQueryAndPreservesMissingPatient() {
        AuditLogRepository repository = mock(AuditLogRepository.class);
        AuditLogEntry entry = mock(AuditLogEntry.class);
        when(entry.getPatient()).thenReturn(null);
        when(repository.findByOrganisation(1L)).thenReturn(List.of(entry));

        List<AuditEntry> result = new AuditLogService(repository).list(1L, null);

        assertThat(result).singleElement().extracting(AuditEntry::patientName).isNull();
        verify(repository).findByOrganisation(1L);
    }
}

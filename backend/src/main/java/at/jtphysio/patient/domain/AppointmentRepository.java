package at.jtphysio.patient.domain;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface AppointmentRepository extends JpaRepository<Appointment, Long> {

    List<Appointment> findByOrganisationIdAndPatientIdOrderByOccursAt(Long organisationId, Long patientId);

    List<Appointment> findByOrganisationIdAndOccursAtBetweenOrderByOccursAtAsc(
        Long organisationId, java.time.LocalDateTime from, java.time.LocalDateTime to);

    long deleteByOrganisationIdAndPatientId(Long organisationId, Long patientId);
}

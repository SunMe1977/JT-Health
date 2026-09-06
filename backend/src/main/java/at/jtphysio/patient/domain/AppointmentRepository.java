package at.jtphysio.patient.domain;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface AppointmentRepository extends JpaRepository<Appointment, Long> {

    List<Appointment> findByOrganisationIdAndPatientIdOrderByOccursAt(Long organisationId, Long patientId);

    long deleteByOrganisationIdAndPatientId(Long organisationId, Long patientId);
}

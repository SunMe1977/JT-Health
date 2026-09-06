package at.jtphysio.patient;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface AppointmentRepository extends JpaRepository<Appointment, Long> {

    List<Appointment> findByOrganisationIdAndPatientIdOrderByOccursAt(Long organisationId, Long patientId);
}

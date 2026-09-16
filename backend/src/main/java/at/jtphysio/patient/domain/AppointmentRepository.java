package at.jtphysio.patient.domain;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface AppointmentRepository extends JpaRepository<Appointment, Long> {

    List<Appointment> findByOrganisationIdAndPatientIdOrderByOccursAt(Long organisationId, Long patientId);

    boolean existsByOrganisationIdAndPatientIdAndOccursAt(Long organisationId, Long patientId,
                                                         java.time.LocalDateTime occursAt);

    @Query("select a from Appointment a join fetch a.patient where a.organisation.id = :orgId and a.occursAt between :from and :to order by a.occursAt asc")
    List<Appointment> findByOrganisationIdAndOccursAtBetweenOrderByOccursAtAsc(
        Long orgId, java.time.LocalDateTime from, java.time.LocalDateTime to);

    long deleteByOrganisationIdAndPatientId(Long organisationId, Long patientId);
}

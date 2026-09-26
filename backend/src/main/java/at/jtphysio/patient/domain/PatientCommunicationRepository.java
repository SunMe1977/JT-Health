package at.jtphysio.patient.domain;

import java.time.LocalDateTime;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PatientCommunicationRepository extends JpaRepository<PatientCommunication, Long> {

    List<PatientCommunication> findByOrganisationIdAndPatientIdOrderByCreatedAtDesc(Long organisationId, Long patientId);

    java.util.Optional<PatientCommunication> findByIdAndOrganisationIdAndPatientId(Long id, Long organisationId,
                                                                                  Long patientId);

    long deleteByOrganisationIdAndPatientId(Long organisationId, Long patientId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("update PatientCommunication c set c.status = :to, c.subject = :subject, c.body = :body "
        + "where c.id = :id and c.organisation.id = :orgId and c.patient.id = :patientId and c.status = :from")
    int transitionToApproved(@Param("id") Long id, @Param("orgId") Long orgId, @Param("patientId") Long patientId,
                             @Param("from") CommunicationStatus from, @Param("to") CommunicationStatus to,
                             @Param("subject") String subject, @Param("body") String body);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("update PatientCommunication c set c.status = :to, c.sentBy = :sentBy, c.sentAt = :sentAt, c.updatedAt = :now "
        + "where c.id = :id and c.organisation.id = :orgId and c.patient.id = :patientId and c.status = :from")
    int transitionToSent(@Param("id") Long id, @Param("orgId") Long orgId, @Param("patientId") Long patientId,
                         @Param("from") CommunicationStatus from, @Param("to") CommunicationStatus to,
                         @Param("sentBy") String sentBy, @Param("sentAt") LocalDateTime sentAt,
                         @Param("now") LocalDateTime now);
}

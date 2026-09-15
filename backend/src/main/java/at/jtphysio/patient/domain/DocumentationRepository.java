package at.jtphysio.patient.domain;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface DocumentationRepository extends JpaRepository<Documentation, Long> {

    List<Documentation> findByOrganisationIdAndPatientIdOrderByCreatedAtDesc(Long organisationId, Long patientId);

    Optional<Documentation> findByIdAndOrganisationIdAndPatientId(Long id, Long organisationId, Long patientId);

    long countByOrganisationIdAndStatus(Long organisationId, DocumentStatus status);

    @Query("select d from Documentation d join fetch d.patient where d.organisation.id = :orgId and d.status = :status order by d.createdAt desc")
    List<Documentation> findTop20ByOrganisationIdAndStatusOrderByCreatedAtDesc(
        Long orgId, DocumentStatus status);

    long deleteByOrganisationIdAndPatientId(Long organisationId, Long patientId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("update Documentation d set d.status = :to, d.content = :content, d.approvedBy = :actor, d.updatedAt = :now "
        + "where d.id = :id and d.organisation.id = :orgId and d.patient.id = :patientId and d.status = :from")
    int transitionToApproved(@Param("id") Long id, @Param("orgId") Long orgId, @Param("patientId") Long patientId,
                             @Param("from") DocumentStatus from, @Param("to") DocumentStatus to,
                             @Param("content") String content, @Param("actor") String actor,
                             @Param("now") LocalDateTime now);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("update Documentation d set d.status = :to, d.updatedAt = :now "
        + "where d.id = :id and d.organisation.id = :orgId and d.patient.id = :patientId and d.status = :from")
    int transitionToRejected(@Param("id") Long id, @Param("orgId") Long orgId, @Param("patientId") Long patientId,
                             @Param("from") DocumentStatus from, @Param("to") DocumentStatus to,
                             @Param("now") LocalDateTime now);
}

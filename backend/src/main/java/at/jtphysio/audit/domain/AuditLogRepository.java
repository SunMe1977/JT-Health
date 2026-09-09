package at.jtphysio.audit.domain;

import java.util.List;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AuditLogRepository extends JpaRepository<AuditLogEntry, Long> {

    @Query("select a from AuditLogEntry a left join fetch a.patient where a.organisation.id = :orgId order by a.createdAt desc, a.id desc")
    List<AuditLogEntry> findByOrganisation(@Param("orgId") Long orgId);

    @Query("select a from AuditLogEntry a left join fetch a.patient where a.organisation.id = :orgId order by a.createdAt desc, a.id desc")
    List<AuditLogEntry> findByOrganisation(@Param("orgId") Long orgId, Pageable pageable);

    long countByOrganisationId(Long organisationId);

    @Query("select count(a) from AuditLogEntry a where a.organisation.id = :orgId and a.action in :actions")
    long countByActions(@Param("orgId") Long orgId, @Param("actions") List<String> actions);

    long deleteByOrganisationIdAndPatientId(Long organisationId, Long patientId);
}

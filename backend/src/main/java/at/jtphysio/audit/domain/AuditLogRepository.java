package at.jtphysio.audit.domain;

import java.time.LocalDateTime;
import java.util.List;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AuditLogRepository extends JpaRepository<AuditLogEntry, Long> {

    @Query("select a from AuditLogEntry a left join fetch a.patient where a.organisation.id = :orgId order by a.createdAt desc, a.id desc")
    List<AuditLogEntry> findByOrganisation(@Param("orgId") Long orgId);

    @Query("select a from AuditLogEntry a left join fetch a.patient where a.organisation.id = :orgId order by a.createdAt desc, a.id desc")
    List<AuditLogEntry> findByOrganisation(@Param("orgId") Long orgId, Pageable pageable);

    /**
     * Paginierte Suche. Bewusst ohne Fetch-Join: Bei {@code Pageable} wuerde
     * Hibernate sonst alles laden und im Speicher paginieren. Der Zugriff auf
     * {@code patient.id} im Service braucht keinen Lazy-Load (Identifier des
     * Proxys), daher kein N+1.
     */
    @Query(value = "select a from AuditLogEntry a where a.organisation.id = :orgId"
        + " and (:action = '' or a.action = :action)"
        + " and (:q = ''"
        + " or lower(a.actor) like concat('%', :q, '%')"
        + " or lower(a.action) like concat('%', :q, '%')"
        + " or lower(coalesce(a.detail, '')) like concat('%', :q, '%')"
        + " or lower(coalesce(a.model, '')) like concat('%', :q, '%'))"
        + " order by a.createdAt desc, a.id desc",
        countQuery = "select count(a) from AuditLogEntry a where a.organisation.id = :orgId"
        + " and (:action = '' or a.action = :action)"
        + " and (:q = ''"
        + " or lower(a.actor) like concat('%', :q, '%')"
        + " or lower(a.action) like concat('%', :q, '%')"
        + " or lower(coalesce(a.detail, '')) like concat('%', :q, '%')"
        + " or lower(coalesce(a.model, '')) like concat('%', :q, '%'))")
    Page<AuditLogEntry> searchPage(@Param("orgId") Long orgId, @Param("q") String q,
                                       @Param("action") String action, Pageable pageable);

    @Query("select a from AuditLogEntry a left join fetch a.patient where a.organisation.id = :orgId"
        + " and a.actor = :actor"
        + " and a.action in :actions"
        + " order by a.createdAt desc, a.id desc")
    List<AuditLogEntry> findOwnActivity(@Param("orgId") Long orgId,
                                                @Param("actor") String actor,
                                                @Param("actions") List<String> actions,
                                                Pageable pageable);

    long countByOrganisationId(Long organisationId);

    @Query("select count(a) from AuditLogEntry a where a.organisation.id = :orgId and a.action in :actions")
    long countByActions(@Param("orgId") Long orgId, @Param("actions") List<String> actions);

    long deleteByOrganisationIdAndPatientId(Long organisationId, Long patientId);

    /**
     * Retention-Löschung (AuditRetentionService). Purge-Tombstones
     * (PATIENT_PURGED) sind reguläre Einträge und altern gleich mit aus —
     * der Patienten-Purge selbst bleibt über die Patienten-Tabelle belegbar.
     */
    @Modifying
    long deleteByCreatedAtBefore(LocalDateTime cutoff);
}

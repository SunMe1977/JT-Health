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

    /**
     * Atomarer Schreibvorgang fuer den Bearbeitungsstand mit Versionspruefung.
     *
     * <p>Die Bedingung {@code draftVersion = :expectedVersion} macht den Vorgang zum
     * Compare-and-set: Bei parallelen Bearbeitungen gewinnt genau der erste
     * Schreibvorgang, alle weiteren liefern 0 zurueck und der Aufrufer meldet 409.
     * Zusaetzlich ist der Status auf DRAFT festgeschrieben, damit ein Werkstand
     * niemals in ein bereits freigegebenes oder abgelehntes Dokument zurueckschreibt.
     *
     * <p>{@code ai_draft} und {@code content} werden hier bewusst nicht angefasst.
     */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("update Documentation d set d.draftContent = :content, d.draftVersion = d.draftVersion + 1, "
        + "d.draftUpdatedBy = :actor, d.draftUpdatedAt = :now, d.updatedAt = :now "
        + "where d.id = :id and d.organisation.id = :orgId and d.patient.id = :patientId "
        + "and d.status = :status and d.draftVersion = :expectedVersion")
    int saveDraftIfVersionMatches(@Param("id") Long id, @Param("orgId") Long orgId,
                                  @Param("patientId") Long patientId,
                                  @Param("content") String content, @Param("actor") String actor,
                                  @Param("now") LocalDateTime now,
                                  @Param("status") DocumentStatus status,
                                  @Param("expectedVersion") long expectedVersion);
}

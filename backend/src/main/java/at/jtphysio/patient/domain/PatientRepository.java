package at.jtphysio.patient.domain;

import java.util.List;
import java.util.Optional;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PatientRepository extends JpaRepository<Patient, Long> {

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from Patient p where p.id = :id and p.organisation.id = :orgId")
    Optional<Patient> lockForNote(@Param("id") Long id, @Param("orgId") Long orgId);

    @Query("select p from Patient p join fetch p.organisation where p.organisation.id = :orgId")
    List<Patient> findAllWithOrganisation(@Param("orgId") Long orgId, Sort sort);

    /**
     * Zweistufige Paginierung: erst IDs (DB-seitig paginiert, daher kein
     * Fetch-Join mit In-Memory-Paging), dann {@link #findWithOrganisationByIds}.
     */
    @Query(value = "select p.id from Patient p where p.organisation.id = :orgId"
        + " and (:q = ''"
        + " or lower(p.firstName) like concat('%', :q, '%')"
        + " or lower(p.lastName) like concat('%', :q, '%')"
        + " or lower(concat(concat(p.firstName, ' '), p.lastName)) like concat('%', :q, '%')"
        + " or lower(coalesce(p.phone, '')) like concat('%', :q, '%')"
        + " or lower(coalesce(p.email, '')) like concat('%', :q, '%')"
        + " or lower(coalesce(p.city, '')) like concat('%', :q, '%'))",
        countQuery = "select count(p) from Patient p where p.organisation.id = :orgId"
        + " and (:q = ''"
        + " or lower(p.firstName) like concat('%', :q, '%')"
        + " or lower(p.lastName) like concat('%', :q, '%')"
        + " or lower(concat(concat(p.firstName, ' '), p.lastName)) like concat('%', :q, '%')"
        + " or lower(coalesce(p.phone, '')) like concat('%', :q, '%')"
        + " or lower(coalesce(p.email, '')) like concat('%', :q, '%')"
        + " or lower(coalesce(p.city, '')) like concat('%', :q, '%'))")
    Page<Long> findIdsPage(@Param("orgId") Long orgId, @Param("q") String q, Pageable pageable);

    @Query("select p from Patient p join fetch p.organisation where p.id in :ids")
    List<Patient> findWithOrganisationByIds(@Param("ids") List<Long> ids);

    @Query("select p from Patient p join fetch p.organisation where p.id = :id and p.organisation.id = :orgId")
    Optional<Patient> findByIdAndOrganisationId(@Param("id") Long id, @Param("orgId") Long orgId);

    long countByOrganisationId(Long organisationId);
}

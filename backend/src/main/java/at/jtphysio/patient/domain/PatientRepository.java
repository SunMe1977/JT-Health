package at.jtphysio.patient.domain;

import java.util.List;
import java.util.Optional;

import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PatientRepository extends JpaRepository<Patient, Long> {

    @Query("select p from Patient p join fetch p.organisation where p.organisation.id = :orgId")
    List<Patient> findAllWithOrganisation(@Param("orgId") Long orgId, Sort sort);

    @Query("select p from Patient p join fetch p.organisation where p.id = :id and p.organisation.id = :orgId")
    Optional<Patient> findByIdAndOrganisationId(@Param("id") Long id, @Param("orgId") Long orgId);

    long countByOrganisationId(Long organisationId);
}

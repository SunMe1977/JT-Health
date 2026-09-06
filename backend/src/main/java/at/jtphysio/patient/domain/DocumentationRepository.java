package at.jtphysio.patient.domain;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface DocumentationRepository extends JpaRepository<Documentation, Long> {

    List<Documentation> findByOrganisationIdAndPatientIdOrderByCreatedAtDesc(Long organisationId, Long patientId);

    Optional<Documentation> findByIdAndOrganisationIdAndPatientId(Long id, Long organisationId, Long patientId);

    long countByOrganisationIdAndStatus(Long organisationId, DocumentStatus status);

    long deleteByOrganisationIdAndPatientId(Long organisationId, Long patientId);
}

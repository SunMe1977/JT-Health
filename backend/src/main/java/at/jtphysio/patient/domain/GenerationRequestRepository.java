package at.jtphysio.patient.domain;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface GenerationRequestRepository extends JpaRepository<GenerationRequest, Long> {

    Optional<GenerationRequest> findByOrganisationIdAndIdempotencyKey(Long organisationId,
                                                                      String idempotencyKey);
}

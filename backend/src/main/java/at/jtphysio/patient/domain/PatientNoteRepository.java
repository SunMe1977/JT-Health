package at.jtphysio.patient.domain;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface PatientNoteRepository extends JpaRepository<PatientNote, Long> {

    Optional<PatientNote> findByOrganisationIdAndPatientIdAndAuthorAndRequestKey(
        Long organisationId, Long patientId, String author, String requestKey);

    List<PatientNote> findByOrganisationIdAndPatientIdOrderByCreatedAtDesc(Long organisationId, Long patientId);

    long deleteByOrganisationIdAndPatientId(Long organisationId, Long patientId);
}

package at.jtphysio.patient;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface PatientNoteRepository extends JpaRepository<PatientNote, Long> {

    List<PatientNote> findByOrganisationIdAndPatientIdOrderByCreatedAtDesc(Long organisationId, Long patientId);
}

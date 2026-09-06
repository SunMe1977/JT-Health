package at.jtphysio.patient.domain;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface PatientCommunicationRepository extends JpaRepository<PatientCommunication, Long> {

    List<PatientCommunication> findByOrganisationIdAndPatientIdOrderByCreatedAtDesc(Long organisationId, Long patientId);

    long deleteByOrganisationIdAndPatientId(Long organisationId, Long patientId);
}

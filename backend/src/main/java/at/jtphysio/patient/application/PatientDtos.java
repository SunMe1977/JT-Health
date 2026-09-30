package at.jtphysio.patient.application;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import at.jtphysio.patient.domain.Appointment;
import at.jtphysio.patient.domain.Documentation;
import at.jtphysio.patient.domain.Patient;
import at.jtphysio.patient.domain.PatientCommunication;
import at.jtphysio.patient.domain.PatientNote;

public final class PatientDtos {

    private PatientDtos() {
    }

    public record PatientDetail(Long id, String firstName, String lastName, String organisation,
                                String street, String zipCode, String city, String country,
                                String phone, String email, LocalDate birthDate,
                                String emergencyContactName, String emergencyContactPhone,
                                List<AppointmentDto> appointments, List<Note> notes, List<Document> documents,
                                long contactVersion) {
    }

    public record AppointmentDto(Long id, Long patientId, LocalDateTime occursAt, String reason,
                                 String createdBy, LocalDateTime createdAt) {
    }

    public record Note(Long id, Long patientId, String body, String author, LocalDateTime createdAt) {
    }

    /**
     * Dokumentansicht. {@code aiDraft} bleibt das KI-Original, {@code content} der
     * freigegebene Endbestand; der bearbeitbare Arbeitsstand steht getrennt in
     * {@code draftContent} mit {@code draftVersion} fuer die Versionspruefung.
     */
    public record Document(Long id, Long patientId, String patientName, String sourceNotes, String aiDraft,
                           String content, String status, String aiProvider, String aiModel,
                           String promptVersion, String createdBy, String approvedBy,
                           LocalDateTime createdAt, LocalDateTime updatedAt,
                           String draftContent, Long draftVersion, String draftUpdatedBy,
                           LocalDateTime draftUpdatedAt) {
    }

    public record Communication(Long id, Long patientId, Long documentationId, String subject, String body,
                                String status, String deliveryMethod, String createdBy, String sentBy,
                                LocalDateTime sentAt, LocalDateTime createdAt, LocalDateTime updatedAt) {
    }

    public static Communication communicationOf(PatientCommunication c) {
        return new Communication(c.getId(), c.getPatient().getId(),
            c.getDocumentation() != null ? c.getDocumentation().getId() : null,
            c.getSubject(), c.getBody(), c.getStatus().name(), c.getDeliveryMethod(),
            c.getCreatedBy(), c.getSentBy(), c.getSentAt(), c.getCreatedAt(), c.getUpdatedAt());
    }

    public static AppointmentDto appointmentOf(Appointment a) {
        return new AppointmentDto(a.getId(), a.getPatient().getId(), a.getOccursAt(), a.getReason(),
            a.getCreatedBy(), a.getCreatedAt());
    }

    public static Note noteOf(PatientNote n) {
        return new Note(n.getId(), n.getPatient().getId(), n.getBody(), n.getAuthor(), n.getCreatedAt());
    }

    public static Document documentOf(Documentation d, String patientName, String promptLabel) {
        return new Document(d.getId(), d.getPatient().getId(), patientName, d.getSourceNotes(),
            d.getAiDraft(), d.getContent(), d.getStatus().name(), d.getAiProvider(), d.getAiModel(),
            promptLabel, d.getCreatedBy(), d.getApprovedBy(), d.getCreatedAt(), d.getUpdatedAt(),
            d.getDraftContent(), d.getDraftVersion(), d.getDraftUpdatedBy(), d.getDraftUpdatedAt());
    }
}

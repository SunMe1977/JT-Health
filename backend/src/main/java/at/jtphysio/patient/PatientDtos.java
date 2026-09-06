package at.jtphysio.patient;

import java.time.LocalDateTime;
import java.util.List;

public final class PatientDtos {

    private PatientDtos() {
    }

    public record PatientDetail(Long id, String firstName, String lastName, String organisation,
                                List<Appointment> appointments, List<Note> notes, List<Document> documents) {
    }

    public record Appointment(Long id, Long patientId, LocalDateTime occursAt, String reason,
                              String createdBy, LocalDateTime createdAt) {
    }

    public record Note(Long id, Long patientId, String body, String author, LocalDateTime createdAt) {
    }

    public record Document(Long id, Long patientId, String patientName, String sourceNotes, String aiDraft,
                           String content, String status, String aiProvider, String aiModel,
                           String promptVersion, String createdBy, String approvedBy,
                           LocalDateTime createdAt, LocalDateTime updatedAt) {
    }

    public static Appointment appointmentOf(at.jtphysio.patient.Appointment a) {
        return new Appointment(a.getId(), a.getPatient().getId(), a.getOccursAt(), a.getReason(),
            a.getCreatedBy(), a.getCreatedAt());
    }

    public static Note noteOf(PatientNote n) {
        return new Note(n.getId(), n.getPatient().getId(), n.getBody(), n.getAuthor(), n.getCreatedAt());
    }

    public static Document documentOf(Documentation d, String patientName, String promptLabel) {
        return new Document(d.getId(), d.getPatient().getId(), patientName, d.getSourceNotes(),
            d.getAiDraft(), d.getContent(), d.getStatus().name(), d.getAiProvider(), d.getAiModel(),
            promptLabel, d.getCreatedBy(), d.getApprovedBy(), d.getCreatedAt(), d.getUpdatedAt());
    }
}

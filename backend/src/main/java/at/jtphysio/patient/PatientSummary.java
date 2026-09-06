package at.jtphysio.patient;

public record PatientSummary(Long id, String firstName, String lastName, String organisation) {

    public static PatientSummary from(Patient patient) {
        return new PatientSummary(
            patient.getId(),
            patient.getFirstName(),
            patient.getLastName(),
            patient.getOrganisation().getName()
        );
    }
}

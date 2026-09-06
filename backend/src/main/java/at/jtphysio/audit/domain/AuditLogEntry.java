package at.jtphysio.audit.domain;

import java.time.LocalDateTime;

import at.jtphysio.organisation.Organisation;
import at.jtphysio.patient.domain.Patient;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

@Entity
@Table(name = "audit_log")
public class AuditLogEntry {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "organisation_id", nullable = false)
    private Organisation organisation;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "patient_id")
    private Patient patient;

    @Column(nullable = false, length = 100)
    private String actor;

    @Column(nullable = false, length = 50)
    private String action;

    @Column(length = 100)
    private String model;

    @Column(name = "prompt_version", length = 200)
    private String promptVersion;

    @Column(name = "documentation_id")
    private Long documentationId;

    @Column(length = 2000)
    private String detail;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    protected AuditLogEntry() {
    }

    public AuditLogEntry(Organisation organisation, Patient patient, String actor, String action,
                         String model, String promptVersion, Long documentationId, String detail) {
        this.organisation = organisation;
        this.patient = patient;
        this.actor = actor;
        this.action = action;
        this.model = model;
        this.promptVersion = promptVersion;
        this.documentationId = documentationId;
        this.detail = detail;
    }

    public Long getId() {
        return id;
    }

    public Organisation getOrganisation() {
        return organisation;
    }

    public Patient getPatient() {
        return patient;
    }

    public String getActor() {
        return actor;
    }

    public String getAction() {
        return action;
    }

    public String getModel() {
        return model;
    }

    public String getPromptVersion() {
        return promptVersion;
    }

    public Long getDocumentationId() {
        return documentationId;
    }

    public String getDetail() {
        return detail;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }
}

package at.jtphysio.patient.domain;

import java.time.LocalDateTime;

import at.jtphysio.organisation.Organisation;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

/**
 * Idempotenz-Auftrag einer KI-Dokumentgenerierung (ein Datensatz je
 * Idempotency-Key und Organisation): Wiederholungen desselben Auftrags liefern
 * das gespeicherte Ergebnis statt eines zweiten Dokuments. Statusmodell:
 * PROCESSING (laeuft) - COMPLETED (Dokument in documentation_id) - FAILED
 * (explizite Wiederaufnahme mit gleichem Inhalt moeglich).
 */
@Entity
@Table(name = "generation_request")
public class GenerationRequest {

    public enum Status {
        PROCESSING,
        COMPLETED,
        FAILED
    }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "organisation_id", nullable = false)
    private Organisation organisation;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "patient_id", nullable = false)
    private Patient patient;

    @Column(name = "idempotency_key", nullable = false, length = 100)
    private String idempotencyKey;

    @Column(name = "content_hash", nullable = false, length = 64)
    private String contentHash;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Status status;

    @Column(name = "documentation_id")
    private Long documentationId;

    @Column(length = 2000)
    private String error;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt = LocalDateTime.now();

    protected GenerationRequest() {
    }

    public GenerationRequest(Organisation organisation, Patient patient, String idempotencyKey,
                             String contentHash) {
        this.organisation = organisation;
        this.patient = patient;
        this.idempotencyKey = idempotencyKey;
        this.contentHash = contentHash;
        this.status = Status.PROCESSING;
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

    public String getIdempotencyKey() {
        return idempotencyKey;
    }

    public String getContentHash() {
        return contentHash;
    }

    public Status getStatus() {
        return status;
    }

    public Long getDocumentationId() {
        return documentationId;
    }

    public String getError() {
        return error;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }

    public LocalDateTime getUpdatedAt() {
        return updatedAt;
    }

    public void setStatus(Status status) {
        this.status = status;
        touch();
    }

    public void setDocumentationId(Long documentationId) {
        this.documentationId = documentationId;
    }

    public void setError(String error) {
        this.error = error;
    }

    public void touch() {
        this.updatedAt = LocalDateTime.now();
    }
}

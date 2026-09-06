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

@Entity
@Table(name = "patient_communication")
public class PatientCommunication {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "organisation_id", nullable = false)
    private Organisation organisation;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "patient_id", nullable = false)
    private Patient patient;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "documentation_id")
    private Documentation documentation;

    @Column(nullable = false, length = 500)
    private String subject;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String body;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private CommunicationStatus status;

    @Column(name = "delivery_method", nullable = false, length = 30)
    private String deliveryMethod = "MOCK";

    @Column(name = "created_by", length = 100)
    private String createdBy;

    @Column(name = "sent_by", length = 100)
    private String sentBy;

    @Column(name = "sent_at")
    private LocalDateTime sentAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt = LocalDateTime.now();

    protected PatientCommunication() {
    }

    public PatientCommunication(Organisation organisation, Patient patient, Documentation documentation,
                                String subject, String body, CommunicationStatus status, String createdBy) {
        this.organisation = organisation;
        this.patient = patient;
        this.documentation = documentation;
        this.subject = subject;
        this.body = body;
        this.status = status;
        this.createdBy = createdBy;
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

    public Documentation getDocumentation() {
        return documentation;
    }

    public String getSubject() {
        return subject;
    }

    public String getBody() {
        return body;
    }

    public CommunicationStatus getStatus() {
        return status;
    }

    public String getDeliveryMethod() {
        return deliveryMethod;
    }

    public String getCreatedBy() {
        return createdBy;
    }

    public String getSentBy() {
        return sentBy;
    }

    public LocalDateTime getSentAt() {
        return sentAt;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }

    public LocalDateTime getUpdatedAt() {
        return updatedAt;
    }

    public void setSubject(String subject) {
        this.subject = subject;
    }

    public void setBody(String body) {
        this.body = body;
    }

    public void setStatus(CommunicationStatus status) {
        this.status = status;
    }

    public void markSent(String sentBy) {
        this.status = CommunicationStatus.SENT;
        this.sentBy = sentBy;
        this.sentAt = LocalDateTime.now();
        this.updatedAt = LocalDateTime.now();
    }
}

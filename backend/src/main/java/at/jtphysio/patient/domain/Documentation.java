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
@Table(name = "documentation")
public class Documentation {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "organisation_id", nullable = false)
    private Organisation organisation;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "patient_id", nullable = false)
    private Patient patient;

    @Column(name = "source_notes", nullable = false, columnDefinition = "TEXT")
    private String sourceNotes;

    @Column(name = "ai_draft", nullable = false, columnDefinition = "TEXT")
    private String aiDraft;

    @Column(columnDefinition = "TEXT")
    private String content;

    /**
     * Serverseitig gespeicherter Bearbeitungsstand (Entwurfs-Werkstand).
     * Bewusst getrennt von {@link #aiDraft} (unveraenderliches KI-Original) und
     * {@link #content} (freigegebener Endbestand): nur dieser Wert wird beim
     * Bearbeiten ueberschrieben.
     */
    @Column(name = "draft_content", columnDefinition = "TEXT")
    private String draftContent;

    /** Optimistic-Locking-Zaehler des Bearbeitungsstands (Start 0). */
    @Column(name = "draft_version", nullable = false)
    private long draftVersion;

    @Column(name = "draft_updated_by", length = 100)
    private String draftUpdatedBy;

    @Column(name = "draft_updated_at")
    private LocalDateTime draftUpdatedAt;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private DocumentStatus status;

    @Column(name = "ai_provider", nullable = false, length = 100)
    private String aiProvider;

    @Column(name = "ai_model", nullable = false, length = 100)
    private String aiModel;

    @Column(name = "prompt_version_id")
    private Long promptVersionId;

    @Column(name = "created_by", length = 100)
    private String createdBy;

    @Column(name = "approved_by", length = 100)
    private String approvedBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt = LocalDateTime.now();

    protected Documentation() {
    }

    public Documentation(Organisation organisation, Patient patient, String sourceNotes, String aiDraft,
                         DocumentStatus status, String aiProvider, String aiModel,
                         Long promptVersionId, String createdBy) {
        this.organisation = organisation;
        this.patient = patient;
        this.sourceNotes = sourceNotes;
        this.aiDraft = aiDraft;
        this.status = status;
        this.aiProvider = aiProvider;
        this.aiModel = aiModel;
        this.promptVersionId = promptVersionId;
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

    public String getSourceNotes() {
        return sourceNotes;
    }

    public String getAiDraft() {
        return aiDraft;
    }

    public String getContent() {
        return content;
    }

    public DocumentStatus getStatus() {
        return status;
    }

    public String getAiProvider() {
        return aiProvider;
    }

    public String getAiModel() {
        return aiModel;
    }

    public Long getPromptVersionId() {
        return promptVersionId;
    }

    public String getCreatedBy() {
        return createdBy;
    }

    public String getApprovedBy() {
        return approvedBy;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }

    public LocalDateTime getUpdatedAt() {
        return updatedAt;
    }

    public String getDraftContent() {
        return draftContent;
    }

    public long getDraftVersion() {
        return draftVersion;
    }

    public String getDraftUpdatedBy() {
        return draftUpdatedBy;
    }

    public LocalDateTime getDraftUpdatedAt() {
        return draftUpdatedAt;
    }

    /**
     * Bearbeitungsstand uebernehmen. Das KI-Original ({@link #aiDraft}) und der
     * freigegebene Endbestand ({@link #content}) bleiben unberuehrt; nur der
     * Werkstand wandert und der Versionszaehler zaehlt hoch.
     */
    public void applyDraft(String draftContent, String actor, LocalDateTime savedAt) {
        this.draftContent = draftContent;
        this.draftVersion = this.draftVersion + 1;
        this.draftUpdatedBy = actor;
        this.draftUpdatedAt = savedAt;
        this.updatedAt = savedAt;
    }

    /**
     * Anzeigetext des Bearbeitungsstands: gespeicherter Werkstand, sonst der
     * freigegebene Inhalt, sonst das KI-Original. So liefert die Entwurfsansicht
     * nach einem Neuladen immer den Stand, den die Bearbeitung zuletzt sah.
     */
    public String effectiveDraftText() {
        if (draftContent != null) {
            return draftContent;
        }
        if (content != null) {
            return content;
        }
        return aiDraft;
    }

    public void setContent(String content) {
        this.content = content;
    }

    public void setStatus(DocumentStatus status) {
        this.status = status;
    }

    public void setApprovedBy(String approvedBy) {
        this.approvedBy = approvedBy;
    }

    public void touch() {
        this.updatedAt = LocalDateTime.now();
    }
}

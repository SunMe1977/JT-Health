package at.jtphysio.admin.domain;

import java.time.LocalDateTime;

import at.jtphysio.organisation.Organisation;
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
@Table(name = "prompt_version")
public class PromptVersion {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 200)
    private String name;

    @Column(nullable = false)
    private int version;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String content;

    @Column(nullable = false)
    private boolean active = true;

    /**
     * Unveraenderbar, sobald die Version von einem Dokument verwendet wurde
     * (documentation.prompt_version_id). Unveraenderbare Inhalte werden nie
     * ueberschrieben - Inhaltsaenderungen legen eine neue Version an.
     */
    @Column(nullable = false)
    private boolean immutable = false;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    /**
     * Mandantenzugehoerigkeit (V22). Prompts sind strikt pro Organisation
     * getrennt; eine Organisation sieht oder veraendert niemals fremde
     * Versionen. Technisch nullable (Uebergang vor Provisionierung), vom
     * Service wird immer eine Organisation gesetzt.
     */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "organisation_id")
    private Organisation organisation;

    protected PromptVersion() {
    }

    public static PromptVersion create(String name, int version, String content,
                                       Organisation organisation) {
        PromptVersion promptVersion = new PromptVersion();
        promptVersion.setName(name);
        promptVersion.setVersion(version);
        promptVersion.setContent(content);
        promptVersion.setActive(false);
        promptVersion.setOrganisation(organisation);
        return promptVersion;
    }

    public Long getId() {
        return id;
    }

    public String getName() {
        return name;
    }

    public int getVersion() {
        return version;
    }

    public void setVersion(int version) {
        this.version = version;
    }

    public String getContent() {
        return content;
    }

    public boolean isActive() {
        return active;
    }

    public boolean isImmutable() {
        return immutable;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }

    public String label() {
        return name + " v" + version;
    }

    public void setName(String name) {
        this.name = name;
    }

    public void setContent(String content) {
        this.content = content;
    }

    public void setActive(boolean active) {
        this.active = active;
    }

    public Organisation getOrganisation() {
        return organisation;
    }

    public void setOrganisation(Organisation organisation) {
        this.organisation = organisation;
    }

    public void setImmutable(boolean immutable) {
        this.immutable = immutable;
    }
}

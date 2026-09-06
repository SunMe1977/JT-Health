package at.jtphysio.organisation;

import java.time.LocalDateTime;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "organisation")
public class Organisation {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 200)
    private String name;

    @Column(name = "external_ai_consent", nullable = false)
    private boolean externalAiConsent = false;

    @Column(name = "created_at", nullable = false, updatable = false, insertable = false)
    private LocalDateTime createdAt;

    protected Organisation() {
    }

    public Organisation(String name) {
        this.name = name;
    }

    public Long getId() {
        return id;
    }

    public String getName() {
        return name;
    }

    public boolean isExternalAiConsent() {
        return externalAiConsent;
    }

    public void setExternalAiConsent(boolean externalAiConsent) {
        this.externalAiConsent = externalAiConsent;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }
}

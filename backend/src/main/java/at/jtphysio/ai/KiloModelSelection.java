package at.jtphysio.ai;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * Einzeilige Ablage (id = 1) des per Admin-UI gespeicherten Kilo-Modells.
 * Fehlt die Zeile, gilt der env-Standard (KILO_MODEL).
 */
@Entity
@Table(name = "kilo_model_selection")
public class KiloModelSelection {

    @Id
    private Long id = 1L;

    @Column(name = "selected_model", nullable = false, length = 200)
    private String selectedModel;

    protected KiloModelSelection() {
    }

    public KiloModelSelection(String selectedModel) {
        this.selectedModel = selectedModel;
    }

    public Long getId() {
        return id;
    }

    public String getSelectedModel() {
        return selectedModel;
    }

    public void setSelectedModel(String selectedModel) {
        this.selectedModel = selectedModel;
    }
}

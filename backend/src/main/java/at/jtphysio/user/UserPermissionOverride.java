package at.jtphysio.user;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

/**
 * Individueller Permission-Override eines Benutzers.
 *
 * <p>Effektive Permissions = Rollen-Matrix überlagert mit diesen Overrides
 * (siehe {@link RolePermissions#effective}). {@code granted=true} gewährt eine
 * Permission zusätzlich zur Rolle, {@code granted=false} entzieht sie explizit
 * (Deny gewinnt). Keine Zeile = vererbt (Inherited).
 *
 * <p>Bewusst schlank (kein Audit-/History-Modell): jede Änderung wird als
 * Audit-Event ({@code USER_PERMISSION_GRANTED/REVOKED}) protokolliert.
 */
@Entity
@Table(name = "user_permission_override",
    uniqueConstraints = @UniqueConstraint(name = "uq_user_permission_override",
        columnNames = { "user_id", "permission" }))
public class UserPermissionOverride {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private AppUser user;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 50)
    private AppPermission permission;

    @Column(nullable = false)
    private boolean granted;

    protected UserPermissionOverride() {
    }

    public UserPermissionOverride(AppUser user, AppPermission permission, boolean granted) {
        this.user = user;
        this.permission = permission;
        this.granted = granted;
    }

    public Long getId() {
        return id;
    }

    public AppUser getUser() {
        return user;
    }

    public AppPermission getPermission() {
        return permission;
    }

    public boolean isGranted() {
        return granted;
    }

    public void setGranted(boolean granted) {
        this.granted = granted;
    }
}

package at.jtphysio.user;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface UserPermissionOverrideRepository extends JpaRepository<UserPermissionOverride, Long> {

    List<UserPermissionOverride> findByUserId(Long userId);

    Optional<UserPermissionOverride> findByUserIdAndPermission(Long userId, AppPermission permission);

    void deleteByUserIdAndPermission(Long userId, AppPermission permission);

    @Query("select count(o) from UserPermissionOverride o where o.user.organisation.id = :orgId")
    long countByOrganisationId(@Param("orgId") Long orgId);

    @Query("select count(distinct o.user.id) from UserPermissionOverride o"
        + " where o.user.organisation.id = :orgId")
    long countDistinctUsersByOrganisationId(@Param("orgId") Long orgId);
}

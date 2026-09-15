package at.jtphysio.common.api;

import java.util.List;
import java.util.function.Function;

import org.springframework.data.domain.Page;

/**
 * Generischer Seiten-Envelope fuer Listen-Endpunkte. Neue paginierte
 * Endpunkte nutzen diesen Typ (statt je Domäne eigener Records);
 * {@code AuditPage} bleibt aus Kompatibilitaet bestehen.
 */
public record PageResponse<T>(List<T> content, int page, int size,
                              long totalElements, int totalPages) {

    public static <U, T> PageResponse<T> of(Page<U> page, Function<U, T> mapper) {
        return new PageResponse<>(page.getContent().stream().map(mapper).toList(),
            page.getNumber(), page.getSize(), page.getTotalElements(), page.getTotalPages());
    }
}

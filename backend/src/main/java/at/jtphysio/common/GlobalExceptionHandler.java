package at.jtphysio.common;

import java.util.LinkedHashMap;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.validation.BindException;
import org.springframework.validation.FieldError;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/**
 * Zentraler Fehler-Handler der Applikation.
 *
 * Wandelt alle Exceptions in das einheitliche {@link ApiError}-Format um. So bleibt
 * das Frontend-Kontrakt stabil, ungeachtet ob ein Validierung-, Auth-, Logik- oder
 * Infrastrukturfehler auftritt. Interne Exception-Details gelangen niemals nach aussen,
 * sondern nur in die Server-Logs.
 */
@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<Map<String, Object>> handleValidation(MethodArgumentNotValidException ex) {
        Map<String, String> violations = new LinkedHashMap<>();
        for (FieldError fe : ex.getBindingResult().getFieldErrors()) {
            violations.put(fe.getField(), fe.getDefaultMessage());
        }
        ApiError body = ApiError.withViolations(
            HttpStatus.BAD_REQUEST.value(), "VALIDATION_ERROR", "Eingabe ungueltig", violations);
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(body.toBody());
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Map<String, Object>> handleUnreadable(HttpMessageNotReadableException ex) {
        ApiError body = ApiError.of(
            HttpStatus.BAD_REQUEST.value(), "MALFORMED_JSON", "Anfrage-Body ist nicht lesbar oder ungueltig");
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(body.toBody());
    }

    @ExceptionHandler(org.springframework.web.HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<Map<String, Object>> handleMediaType(
            org.springframework.web.HttpMediaTypeNotSupportedException ex) {
        ApiError body = ApiError.of(HttpStatus.UNSUPPORTED_MEDIA_TYPE.value(), "UNSUPPORTED_MEDIA_TYPE",
            "Content-Type wird nicht unterstuetzt");
        return ResponseEntity.status(HttpStatus.UNSUPPORTED_MEDIA_TYPE).body(body.toBody());
    }

    @ExceptionHandler(org.springframework.web.bind.MissingServletRequestParameterException.class)
    public ResponseEntity<Map<String, Object>> handleMissingParameter(
            org.springframework.web.bind.MissingServletRequestParameterException ex) {
        ApiError body = ApiError.of(HttpStatus.BAD_REQUEST.value(), "MISSING_PARAMETER",
            "Erforderlicher Parameter fehlt: " + ex.getParameterName());
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(body.toBody());
    }

    @ExceptionHandler(org.springframework.web.method.annotation.MethodArgumentTypeMismatchException.class)
    public ResponseEntity<Map<String, Object>> handleTypeMismatch(
            org.springframework.web.method.annotation.MethodArgumentTypeMismatchException ex) {
        ApiError body = ApiError.of(HttpStatus.BAD_REQUEST.value(), "VALIDATION_ERROR",
            "Ungueltiger Wert fuer Parameter: " + ex.getName());
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(body.toBody());
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, Object>> handleResponseStatus(ResponseStatusException ex) {
        HttpStatus status = HttpStatus.resolve(ex.getStatusCode().value());
        int code = ex.getStatusCode().value();
        String reason = ex.getReason() != null ? ex.getReason() : (status != null ? status.getReasonPhrase() : "Fehler");
        ApiError body = ApiError.of(code, status != null ? status.name() : "ERROR", reason);
        return ResponseEntity.status(code).body(body.toBody());
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<Map<String, Object>> handleAccessDenied(AccessDeniedException ex) {
        ApiError body = ApiError.of(
            HttpStatus.FORBIDDEN.value(), "ACCESS_DENIED", "Zugriff verweigert");
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(body.toBody());
    }

    @ExceptionHandler({HttpRequestMethodNotSupportedException.class})
    public ResponseEntity<Map<String, Object>> handleMethodNotAllowed(HttpRequestMethodNotSupportedException ex) {
        ApiError body = ApiError.of(
            HttpStatus.METHOD_NOT_ALLOWED.value(), "METHOD_NOT_ALLOWED", "HTTP-Methode nicht unterstuetzt");
        return ResponseEntity.status(HttpStatus.METHOD_NOT_ALLOWED).body(body.toBody());
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<Map<String, Object>> handleNoResource(NoResourceFoundException ex) {
        ApiError body = ApiError.of(
            HttpStatus.NOT_FOUND.value(), "NOT_FOUND", "Ressource nicht gefunden");
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(body.toBody());
    }

    @ExceptionHandler(jakarta.validation.ConstraintViolationException.class)
    public ResponseEntity<Map<String, Object>> handleConstraintViolation(
            jakarta.validation.ConstraintViolationException ex) {
        Map<String, String> violations = new LinkedHashMap<>();
        ex.getConstraintViolations().forEach(v ->
            violations.put(v.getPropertyPath().toString(), v.getMessage()));
        ApiError body = ApiError.withViolations(
            HttpStatus.BAD_REQUEST.value(), "VALIDATION_ERROR", "Eingabe ungueltig", violations);
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(body.toBody());
    }

    @ExceptionHandler(BindException.class)
    public ResponseEntity<Map<String, Object>> handleBind(BindException ex) {
        Map<String, String> violations = new LinkedHashMap<>();
        for (FieldError fe : ex.getBindingResult().getFieldErrors()) {
            violations.put(fe.getField(), fe.getDefaultMessage());
        }
        ApiError body = ApiError.withViolations(
            HttpStatus.BAD_REQUEST.value(), "VALIDATION_ERROR", "Eingabe ungueltig", violations);
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(body.toBody());
    }

    @ExceptionHandler(AuthenticationException.class)
    public ResponseEntity<Map<String, Object>> handleAuthentication(AuthenticationException ex) {
        ApiError body = ApiError.of(
            HttpStatus.UNAUTHORIZED.value(), "UNAUTHORIZED", "Authentifizierung erforderlich");
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(body.toBody());
    }

    /** Wirft KEINE internen Stack-Details in die HTTP-Antwort - nur eine generische 500. */
    @ExceptionHandler(Exception.class)
    public ResponseEntity<Map<String, Object>> handleGeneric(Exception ex) {
        log.error("Unbehandelte Exception", ex);
        ApiError body = ApiError.of(
            HttpStatus.INTERNAL_SERVER_ERROR.value(), "INTERNAL_ERROR", "Interner Serverfehler");
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(body.toBody());
    }
}

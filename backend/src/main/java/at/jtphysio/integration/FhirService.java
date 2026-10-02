package at.jtphysio.integration;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import at.jtphysio.patient.application.PatientQueryService;
/** R4 collection export, not a FHIR server or SMART authorization server. */
@Service
public class FhirService {
    private final PatientQueryService patients;
    private final IntegrationService integrations;
    public FhirService(PatientQueryService patients,IntegrationService integrations) {this.patients=patients;this.integrations=integrations;}
    public record Preview(String patientName,String sourceHash,List<String> documents,String notice) {}
    public Preview preview(JsonNode bundle) {
        if(bundle==null || bundle.toString().length()>200000 || !"Bundle".equals(bundle.path("resourceType").asText()) || !"collection".equals(bundle.path("type").asText()) || !bundle.path("entry").isArray() || bundle.path("entry").size()>50)
            throw IntegrationService.error(HttpStatus.BAD_REQUEST,"Erwartet wird ein begrenztes FHIR-R4-Collection-Bundle");
        JsonNode patient=null; String patientRef=null; List<String> documents=new ArrayList<>();
        for(JsonNode entry:bundle.path("entry")) if("Patient".equals(entry.path("resource").path("resourceType").asText())) {
            if(patient!=null) throw IntegrationService.error(HttpStatus.BAD_REQUEST,"Genau ein Patient pro Import erforderlich");
            patient=entry.path("resource"); patientRef=entry.path("fullUrl").asText();
        }
        if(patient==null || patientRef==null || patientRef.isBlank()) throw IntegrationService.error(HttpStatus.BAD_REQUEST,"Patient mit fullUrl fehlt");
        for(JsonNode entry:bundle.path("entry")) {
            var resource=entry.path("resource");
            if(!"DocumentReference".equals(resource.path("resourceType").asText())) continue;
            if(!patientRef.equals(resource.path("subject").path("reference").asText()) || !"current".equals(resource.path("status").asText())) throw IntegrationService.error(HttpStatus.BAD_REQUEST,"Dokumentzuordnung oder Status ungültig");
            for(JsonNode item:resource.path("content")) {
                var attachment=item.path("attachment");
                if(!Set.of("text/plain","text/plain; charset=utf-8").contains(attachment.path("contentType").asText()) || attachment.has("url")) throw IntegrationService.error(HttpStatus.BAD_REQUEST,"Nur eingebetteter UTF-8-Klartext wird importiert; keine externen URLs");
                try {
                    byte[] bytes=Base64.getDecoder().decode(attachment.path("data").asText());
                    String content=StandardCharsets.UTF_8.newDecoder().decode(java.nio.ByteBuffer.wrap(bytes)).toString();
                    documents.add(IntegrationService.bounded(content,50000));
                } catch(Exception e) {throw IntegrationService.error(HttpStatus.BAD_REQUEST,"Dokumentinhalt ungültig");}
            }
        }
        if(documents.isEmpty() || String.join("\n\n",documents).length()>49000) throw IntegrationService.error(HttpStatus.BAD_REQUEST,"Keine Textdokumente oder Import zu groß");
        var name=patient.path("name").path(0);
        return new Preview(name.path("given").path(0).asText()+" "+name.path("family").asText(),IntegrationService.hash(bundle.toString()),documents,"Identität anhand Originalunterlagen prüfen. Import ist ungeprüfte Patientenunterlage, keine freigegebene Praxisdokumentation.");
    }
    @Transactional
    public Object export(long org,long patient,String actor) {
        var detail=patients.detail(org,patient);
        String patientRef="urn:uuid:"+UUID.randomUUID();
        var person=new LinkedHashMap<String,Object>();
        person.put("resourceType","Patient"); person.put("id",Long.toString(patient));
        person.put("name",List.of(Map.of("family",detail.lastName(),"given",List.of(detail.firstName()))));
        if(detail.birthDate()!=null) person.put("birthDate",detail.birthDate().toString());
        List<Object> entries=new ArrayList<>(); entries.add(Map.of("fullUrl",patientRef,"resource",person));
        for(var doc:detail.documents()) if("APPROVED".equals(doc.status()) && doc.content()!=null) {
            String ref="urn:uuid:"+UUID.randomUUID();
            var resource=Map.of("resourceType","DocumentReference","id",doc.id().toString(),"status","current","docStatus","final",
                "subject",Map.of("reference",patientRef),"content",List.of(Map.of("attachment",Map.of("contentType","text/plain; charset=utf-8","data",Base64.getEncoder().encodeToString(doc.content().getBytes(StandardCharsets.UTF_8))))));
            entries.add(Map.of("fullUrl",ref,"resource",resource));
            entries.add(Map.of("fullUrl","urn:uuid:"+UUID.randomUUID(),"resource",Map.of("resourceType","Provenance","target",List.of(Map.of("reference",ref)),"recorded",Instant.now().toString(),"agent",List.of(Map.of("who",Map.of("display","JT Health export"))),"activity",Map.of("text","Export einer intern freigegebenen Dokumentation; Zeitpunkt bezeichnet Export"))));
        }
        integrations.audit(org,actor,"INTEGRATION_FHIR_EXPORTED");
        return Map.of("resourceType","Bundle","type","collection","timestamp",Instant.now().toString(),"entry",entries);
    }
}

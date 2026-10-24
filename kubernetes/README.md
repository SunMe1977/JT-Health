# Kubernetes Beispiele

[Projektübersicht](../README.md) · [Dokumentation](../docs/README.md) · [Betrieb](../docs/OPERATIONS.md) ·
[Pilot](../docs/PILOT.md)

Die Manifeste sind Infrastrukturbeispiele und kein vollständiges, getestetes Kubernetes-Pilotpaket. Der
dokumentierte Pilot-Releaseweg verwendet Docker Compose. Zusätzliche Clusterkonfiguration und
Funktionsnachweise sind erforderlich, bevor diese Beispiele für einen Betrieb verwendet werden.

## Enthaltene Bausteine

| Datei                                                          | Inhalt                                                              |
| -------------------------------------------------------------- | ------------------------------------------------------------------- |
| [backend.yaml](backend.yaml)                                   | Deployment mit RollingUpdate, Probes, Produktions-Guard und Service |
| [frontend.yaml](frontend.yaml)                                 | Frontenddeployment und Service                                      |
| [frontend-nginx-configmap.yaml](frontend-nginx-configmap.yaml) | API-Proxy und SPA-Fallback                                          |
| [postgres.yaml](postgres.yaml)                                 | PostgreSQL-StatefulSet, Service und PVC                             |
| [secrets-template.yaml](secrets-template.yaml)                 | Platzhalter für Secret-Referenzen; keine Betriebsgeheimnisse        |
| [ingress-tls.yaml](ingress-tls.yaml)                           | Ingress mit TLS-Anforderung                                         |
| [networkpolicy.yaml](networkpolicy.yaml)                       | Default-Deny und Regeln für Frontend, Backend, DB und DNS           |
| [hpa.yaml](hpa.yaml)                                           | Autoscaling-Beispiel von einer bis vier Backendinstanzen            |
| [prometheus-rules.yaml](prometheus-rules.yaml)                 | Alert-Regeln; benötigt einen eingerichteten Monitoring-Stack        |

## Vor Anwendung zu ergänzen

1. Eigenen Namespace, Registry und feste, geprüfte Imageversionen festlegen. Die `latest`-Werte der Beispiele
   nicht als reproduzierbaren Release behandeln.
2. Secret-Bereitstellung außerhalb des Repositorys organisieren. Keine echten Werte in die versionierte
   Vorlage schreiben. CORS-Origin, Ingresshost und Zertifikate müssen zusammenpassen.
3. ingress-nginx, cert-manager mit passendem ClusterIssuer, StorageClass, CNI mit NetworkPolicy-Unterstützung
   und gegebenenfalls metrics-server bereitstellen.
4. Netzwerkregeln für tatsächlich benötigte externe Dienste und optionale interne Dienste bewusst ergänzen.
   Die vorhandene Default-Deny-Policy erlaubt dem Backend nur DB und DNS; **externe KI-Aufrufe werden damit
   nicht freigeschaltet**.
5. Die nginx-ConfigMap mit den benötigten Routen und Limits abgleichen. Sie ist nicht auf dem gleichen
   Funktionsstand wie `frontend/nginx.conf`: insbesondere fehlen dedizierte Health-Proxys,
   Whisper-Upload-/Timeout-Einstellungen und der Referenzanbieterpfad.
6. MFA-/Pilotkonfiguration, Whisper, PDF/OCR, Referenzanbieter, Backups und Alarmierung gesondert planen.
   Diese werden durch die Basismanifeste nicht automatisch aus Compose übernommen.

## Mehrere Backendinstanzen

`minReplicas: 1` verhindert keine Skalierung: `maxReplicas: 4` erlaubt dem HPA mehrere Instanzen. Auch ein
RollingUpdate kann vorübergehend zwei Instanzen erzeugen. Vorher mindestens gemeinsame Ratenlimits und die
Grenzen des instanzlokalen Access-Token-Widerrufs prüfen.

`RATELIMIT_STORE=redis` allein stellt noch keinen Redis-Dienst, keine Netzwerkfreigabe und keinen gemeinsamen
JWT-Widerruf bereit. Details:
[Sicherheitsarchitektur](../docs/security-architecture.md#grenzen-des-access-widerrufs).

## Health und Monitoring

Backend-Probes verwenden `/actuator/health/liveness` und `/actuator/health/readiness`. Ein Aufruf von
`/actuator/health` über die unveränderte Frontend-ConfigMap kann dagegen im SPA-Fallback landen und ist kein
zuverlässiger Backendnachweis. Healthrouting erst korrekt einrichten und den Antwortinhalt prüfen.

Die Prometheus-Regeln benötigen eingerichtetes Scraping und einen tatsächlich unterstützten
Authentifizierungsweg. Die Mitarbeiter-API akzeptiert keinen allgemeinen Basic-/Bearer-Fallback; die
Kommentarvorschläge im Regelbeispiel richten daher keinen funktionierenden Scrape-Zugang ein.
Monitoringzugriff separat implementieren bzw. konfigurieren und testen.

## Freigabe und Grenzen

Der ProductionGuard verweigert unter anderem Demo-Profil, Mock und ungeeignete Secrets. Sein erfolgreicher
Start bestätigt keine funktionierende KI-Verbindung oder vollständige Betriebsbereitschaft.

Vor Anwendung konkrete Manifestkombination, Berechtigungen, Netzwerk und Images prüfen. Nicht pauschal den
gesamten Ordner anwenden: HPA, Default-Deny und PrometheusRule haben eigene Voraussetzungen. Backup,
Offsite-Transfer, Ersatzserver-/Cluster-Restore, Alarmzustellung und fachlicher Ablauf sind auf der
tatsächlichen Zielumgebung nachzuweisen. Die [Go-live-Matrix](../docs/GO-LIVE.md) bleibt maßgeblich.

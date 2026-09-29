# JT-Health auf Kubernetes (Beispiel, kein Managed-Prod-Setup)

## Enthalten

| Datei | Inhalt |
|---|---|
| `backend.yaml` | Deployment (RollingUpdate, Probes) + Service |
| `frontend.yaml` | Deployment (2 Replikas) + Service, nginx-Config via ConfigMap |
| `frontend-nginx-configmap.yaml` | `/api/` → `jt-health-backend:8080`, SPA-Fallback |
| `postgres.yaml` | StatefulSet (Single-Writer) + PVC 10Gi + Service |
| `secrets-template.yaml` | Platzhalter — VOR Apply befuellen oder durch External Secrets/Vault ersetzen |
| `ingress-tls.yaml` | TLS via cert-manager, Host anpassen |
| `networkpolicy.yaml` | Default-Deny + Frontend→Backend→Postgres (+ DNS) |
| `hpa.yaml` | Backend 1–4 Replikas (min 1 wegen In-Memory-Rate-Limit, s. Warnung in der Datei) |
| `prometheus-rules.yaml` | Alert-Regeln (BackendDown, 5xx-Rate, KI-Rate-Limit); braucht Cluster-Prometheus + ServiceMonitor mit Auth |

## Deploy

```bash
# 1. Images bauen + pushen (Tags in den YAMLs anpassen)
docker build -t <registry>/jt-health-backend:latest ./backend
docker build -t <registry>/jt-health-frontend:latest ./frontend
docker push <registry>/jt-health-backend:latest
docker push <registry>/jt-health-frontend:latest

# 2. Secrets (ODER External Secrets — empfohlen)
#    secrets-template.yaml mit echten Werten befuellen, dann:
kubectl apply -f kubernetes/secrets-template.yaml

# 3. Alles anwenden
kubectl apply -f kubernetes/

# 4. Host/DNS + TLS pruefen (cert-manager ClusterIssuer "letsencrypt-prod" noetig)
kubectl get ingress jt-health
curl -sf https://jt-health.example.com/actuator/health
```

## Voraussetzungen (Cluster-seitig, NICHT im Repo)

- ingress-nginx (Namespace gelabelt: `kubectl label ns ingress-nginx name=ingress-nginx`)
- cert-manager + `ClusterIssuer/letsencrypt-prod`
- metrics-server (fuer HPA)
- StorageClass fuer PVC (`pgdata`, 10Gi)
- CNI mit NetworkPolicy-Support (z.B. Calico/Cilium)

## Produktions-Startpruefung (Guard)

Das Deployment setzt `APP_ENV=production`: Der Backend-Start scheitert mit
verstaendlicher Meldung bei Demo-Profil, Mock-Provider, fehlendem API-Key,
Demo-Secrets (unveraenderte `CHANGEME`-Werte!) oder ungeeigneten CORS-Origins
(nur https, kein localhost — `CORS_ALLOWED_ORIGINS` in `backend.yaml` an die
echte Domain anpassen, passend zum Ingress-Host). Logs pruefen:
`kubectl logs deploy/jt-health-backend | grep "Produktions-Start"`.

## Nicht enthalten (bewusst, s. Technik-Doku §7/§8)

TLS-Zertifikatsverwaltung ausserhalb cert-manager, Vault/KMS-Anbindung,
zentrales Logging/Monitoring/Alerting, WAF, DB-Backup-Verschluesselung +
Offsite, Image-Signierung. Demo-Profil (`postgres,demo`) wird hier NICHT
verwendet — `SPRING_PROFILES_ACTIVE=postgres` (bereits im Deployment) plus
`BOOTSTRAP_ADMIN_PASSWORD` (bereits als Secret-Ref verdrahtet, s.
`secrets-template.yaml`).

---
title: Zertifikat erneuern
tags: [runbook, zertifikat]
owner: Team Betrieb
reviewBy: 2027-03-31
---

## Auslöser

Ein App-Zertifikat läuft in weniger als 30 Tagen ab.

## Beheben

```bash
openssl req -x509 -newkey rsa:3072 -sha256 -days 365 -nodes \
  -keyout app.key -out app.crt -subj "/CN=app-kb"
```

1. Zertifikat in der App-Registrierung hochladen.
2. Neuen Fingerabdruck in der Konfiguration eintragen.
3. Altes Zertifikat nach erfolgreichem Test entfernen.

> [!TIP]
> Ablaufdaten aller App-Registrierungen lassen sich mit Microsoft Graph abfragen und überwachen.

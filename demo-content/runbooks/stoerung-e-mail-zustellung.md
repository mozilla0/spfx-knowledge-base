---
title: Störung E-Mail-Zustellung
tags: [runbook, exchange, stoerung]
owner: Team Betrieb
---

## Auslöser

Benutzer melden, dass Mails nicht ankommen oder mit einer Unzustellbarkeitsmeldung zurückkommen.

## Prüfen

1. Status im Microsoft 365 Admin Center unter *Dienststatus* ansehen.
2. Nachrichtenablaufverfolgung:

   ```powershell
   Get-MessageTraceV2 -SenderAddress anna@contoso.ch -StartDate (Get-Date).AddHours(-6) -EndDate (Get-Date)
   ```

3. Bei Verteilerlisten: Einstellungen für externe Absender prüfen, siehe [[Dynamische Verteilerlisten]].

## Beheben

> [!CAUTION]
> Mailflussregeln nie direkt in der Produktion ändern, ohne die Änderung im Change-Board einzutragen.

## Abschliessen

- Ticket mit Ursache und Massnahme dokumentieren
- Falls neu: Erkenntnis hier im Runbook ergänzen

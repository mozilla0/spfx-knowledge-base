---
title: Dynamische Verteilerlisten
tags: [exchange, verteiler, powershell]
owner: Team M365
reviewBy: 2027-06-30
---

Dynamische Verteilerlisten berechnen ihre Mitglieder bei jedem Versand aus Attributen im Verzeichnis. Sie eignen sich für Gruppen, die sich häufig ändern.

## Wann verwenden

- Empfängerkreis folgt klaren Attributen (Abteilung, Standort)
- Keine manuelle Pflege gewünscht
- Kein Einsatz als Sicherheitsgruppe nötig

> [!NOTE]
> In Outlook sind dynamische Listen im Adressbuch nicht aufklappbar.

## Einrichtung

```powershell
New-DynamicDistributionGroup -Name "IT-Alle" `
  -RecipientFilter "(Department -eq 'IT')"
```

## Filter testen

```powershell
$group = Get-DynamicDistributionGroup "IT-Alle"
Get-Recipient -RecipientPreviewFilter $group.RecipientFilter | Select-Object DisplayName
```

| Attribut | Beispiel |
| --- | --- |
| Department | IT |
| Office | Standort Nord |

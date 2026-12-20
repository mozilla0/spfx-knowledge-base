---
title: Postfachberechtigungen
tags: [exchange, berechtigungen]
owner: Team M365
---

| Berechtigung | Wirkung | Befehl |
| --- | --- | --- |
| Vollzugriff | Postfach öffnen und lesen | `Add-MailboxPermission` |
| Senden als | Als Postfach senden | `Add-RecipientPermission` |
| Senden im Auftrag | «im Auftrag von» | `Set-Mailbox -GrantSendOnBehalfTo` |

```powershell
Add-MailboxPermission -Identity info@contoso.ch -User anna@contoso.ch -AccessRights FullAccess -AutoMapping $true
```

> [!WARNING]
> Vollzugriff gibt Einsicht in **alle** Mails des Postfachs. Nur nach Freigabe durch den Postfachbesitzer vergeben.

# Panel einrichten: Bluetooth-Protokoll

Für die App und die Firmware unter `firmware/hans_display/` (Seeed reTerminal E1002). Bild und
Code danach: [GERAETE-SCHNITTSTELLE.md](GERAETE-SCHNITTSTELLE.md). Updates:
[UPDATES.md](UPDATES.md).

## Entscheidung

Das Panel spricht **dasselbe Protokoll wie der Sparrow**: Espressifs WiFi Provisioning über
Bluetooth mit Security 1, also verschlüsselt. Improv entfällt, denn dort geht das
WLAN-Passwort unverschlüsselt über die Luft.

Geprüft am 15. Dezember 2026: Espressifs Bereitstellung kompiliert als eigene
ESPHome-Komponente (ESPHome 2026.8.0, ESP-IDF 5.5.5, ESP32-S3, NimBLE). Auf einem echten Panel
ist sie noch nicht gelaufen.

Speicher: Bluetooth läuft nur während der Einrichtung, danach startet das Panel neu. Bild und
Bildschirmpuffer (zusammen rund 1 MB) liegen im PSRAM (8 MB), Bluetooth und WLAN im internen
Speicher. Sie nehmen sich nichts weg.

Die App kann ihren Sparrow-Teil wiederverwenden. Alles aus
[SPARROW-EINRICHTUNG.md](SPARROW-EINRICHTUNG.md) zu „Immer nur eine Anfrage“, „WLAN übergeben“
und „Erneut `set`/`apply` oder `again`“ gilt unverändert. Hier steht, was anders ist.

## Überblick

| | Panel | Sparrow zum Vergleich |
|---|---|---|
| Bluetooth-Name | `Panel XXXX` (letzte zwei Bytes der MAC, groß), Suche mit Präfix `Panel ` | `Sparrow XXXX` |
| Name ablesen | steht groß auf dem Bildschirm des Panels | Karte in der Box |
| Sicherheit | Security 1, `connect('')` | gleich |
| Dienst, `prov-config`, `prov-scan` | Espressif-Standard, 2,4 GHz | gleich |
| `hans-info` | **andere Felder**, siehe unten | `id`, `secret_sha256` |
| `hans-status`, `hans-end` | gleich | |
| Anmelden | mit dem **Code vom Bildschirm** (`claim_device`), erst nach dem WLAN | `register_sparrow`, vor dem WLAN |
| Fenster | 10 Minuten, einmalig 5 Minuten länger, sobald WLAN-Daten ankommen | gleich |

## Ablauf

1. Das Panel zeigt ohne WLAN von selbst eine Anleitung und seinen Namen. Person drückt kurz die
   **grüne Taste** und öffnet damit die Einrichtung. Beim allerersten Einschalten ist sie schon
   offen. Die grüne Lampe blinkt langsam, solange das Panel sichtbar ist.
2. `searchESPDevices('Panel ', ble, secure)`, Person wählt nach dem Namen auf dem Bildschirm,
   dann `connect('')`.
3. `sendData('hans-info', '{}')`.
4. `scanWifiList()`, Netz wählen.
5. `set`, dann `apply` an `prov-config`, zusammen höchstens 20 s.
6. `hans-status` im Sekundentakt bis zum Endzustand, höchstens 75 s.
7. Bei `online`: `sendData('hans-end', 'done')`, dann `disconnect()`. Das Panel startet neu.
8. War `paired` in `hans-info` `false`: Auf dem Bildschirm erscheint der achtstellige Code, Person
   tippt ihn in der App ein (`claim_device`). War es `true`: fertig, das Panel zeigt gleich
   wieder das Bild des Haushalts.

**Bis der Code zu sehen ist, dauert es etwa eine Minute** nach `done`: Neustart, WLAN, Abruf,
dann rund 30 s Bildaufbau. Der Bildschirm flackert dabei, das ist normal. Die App sollte beides
sagen und das Code-Feld schon zeigen. Nach 2 Minuten ohne Code: grüne Taste einmal kurz drücken.

Nach der Code-Eingabe fragt das Panel 15 Minuten lang alle 15 s nach und zeigt dann von selbst
das Bild des Haushalts. Danach lädt es nach 2 und nach 5 Minuten noch einmal, damit Layout, Räume
und Wetterort aus der App ankommen. Später dauert eine Änderung bis zu 15 Minuten,
nachts zwischen 0 und 6 Uhr bis zu gut einer Stunde. Sofort geht es mit einem kurzen Druck auf eine
Taste. Das gehört als Hinweis hinter „Layout gespeichert“.

## Endpunkte

Verschlüsselt innerhalb der Sitzung, Antworten sind JSON.

**`hans-info`** (Anfrage beliebig, nicht leer)

```json
{ "v": 1, "kind": "panel", "name": "Panel A3F2", "firmware": "2.0.0", "hw": "E1002", "paired": false }
```

- `kind` ist immer `panel`. Beim Sparrow fehlt das Feld.
- `paired`: Gehörte das Panel bei der letzten Antwort des Servers zu einem Haushalt? Vor dem
  ersten Kontakt `false`. Ist es inzwischen entfernt worden, steht hier noch `true`, das Panel
  zeigt dann aber einen Code. Die App sollte deshalb auch bei `true` einen Weg zur Code-Eingabe
  anbieten.
- Eine Geräte-ID gibt es nicht: Das Panel kennt sie selbst nicht, sie steht in der Antwort von
  `claim_device`. Sein Schlüssel kommt nie über Bluetooth, auch nicht als Hash.
- Bei höherem `v` soll die App um ein Update bitten.

**`hans-status`**: `{ "state": "…" }` mit denselben Werten wie beim Sparrow:

| `state` | Endzustand | App |
|---|---|---|
| `waiting`, `connecting` (höchstens 45 s), `checking` | | weiter fragen |
| `online` | ja | `hans-end` mit `done` |
| `wrong_password`, `network_not_found` | ja | erneut `set`/`apply`, ohne Neustart |
| `wifi_failed` | ja | `hans-end` mit `again` |
| `no_internet`, `server_unreachable` | nein, nach 75 s ja | weiter fragen, dann `done` oder anderes WLAN mit `again` |

`online` heißt: Der Server für das Bild hat mit gültigem Zertifikat geantwortet. Ein falsches
Passwort kann je nach Router auch als `wifi_failed` enden. Der Text dort sollte deshalb ebenfalls
„Passwort prüfen“ enthalten.

**`hans-end`**: Text `done` oder `again`, Antwort `{ "ok": true }`.

- `done`: Neustart ins normale Bild. `ok: false`, solange kein WLAN gespeichert ist.
- `again`: Neustart zurück in die Einrichtung, nach rund 5 s wieder sichtbar. Der Bildschirm
  bleibt dabei stehen.

## Tasten und Lampe

Alle drei Tasten sitzen oben am Panel, die grüne ist die rechte (GPIO3).

| Bedienung | ohne WLAN | mit WLAN |
|---|---|---|
| grüne Taste kurz | öffnet die Einrichtung | lädt das Bild neu |
| eine weiße Taste kurz | öffnet die Einrichtung | lädt das Bild neu |
| **grüne Taste 5 Sekunden halten** | öffnet die Einrichtung | **öffnet die Einrichtung**, um das WLAN zu wechseln |

Beim Halten geht die Lampe an, sobald die 5 Sekunden um sind: Dann loslassen. Blinkt sie
langsam, ist das Panel per Bluetooth sichtbar. Ist sie aus, schläft es oder lädt gerade.

Baut das Panel gerade ein Bild auf, reagiert es erst danach (bis 30 s).

## WLAN wechseln

Grüne Taste 5 Sekunden halten, dann derselbe Ablauf ohne Code. Das alte WLAN wird erst ersetzt,
wenn das neue steht. Läuft das Fenster ab, geht es mit dem alten WLAN weiter. Schlüssel,
Haushalt, Raum und Layout bleiben.

Erreicht das Panel viermal hintereinander (rund eine Stunde) den Server nicht, ersetzt es das
Bild durch einen Hinweis, wie man das WLAN wechselt. Es versucht es weiter, dann stündlich.

## Findet die App kein Panel

Reihenfolge für den Hinweis in der App:

1. Grüne Taste drücken. Zeigt das Panel schon das Bild eines Haushalts: 5 Sekunden halten.
2. Blinkt die Lampe nicht: Schiebeschalter am Panel einschalten, USB-C einstecken (Akku leer).
3. Näher herangehen.

Ist der Akku leer, öffnet sich die Einrichtung erst mit USB-C.

## Fristen

| | |
|---|---|
| Fenster der Einrichtung | 10 min, einmalig +5 min |
| WLAN-Versuch | 45 s |
| `set` und `apply` | 20 s (App) |
| `hans-status` | 75 s (App) |
| `done` bis Code sichtbar | rund 1 min |
| Nachfragen, solange kein Haushalt da ist | alle 15 s, 15 min lang; danach alle 15 min oder nach Tastendruck |
| Bild im Betrieb | alle 15 min, von 0 bis 6 Uhr etwa stündlich |

## Grenze der Verschlüsselung

Wie beim Sparrow: Mitgelesenes Bluetooth ist wertlos. Wer in Reichweite ist, kann sich während
des offenen Fensters aber selbst verbinden.

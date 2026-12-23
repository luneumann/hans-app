# Sparrow einrichten: Bluetooth-Protokoll

Für die App. Die Firmware liegt in `firmware/sparrow/`. Meldungen danach:
[GERAETE-SCHNITTSTELLE.md](GERAETE-SCHNITTSTELLE.md). Updates über den Server kommen ab 1.1:
[UPDATES.md](UPDATES.md).

## Geändert in 1.2.0

Für Hans - App. Bluetooth-Protokoll und Zustände sind unverändert.

1. **Strom an öffnet die Einrichtung**, mit und ohne gespeichertes WLAN. Mit Akku: Akkustecker
   abziehen, bis fünf zählen, zügig wieder anstecken, ohne USB-Kabel; klappt es nicht, noch
   einmal. Ohne Akku genügt USB-C einstecken. RESET und BOOT braucht niemand mehr (RESET ist im
   Gehäuse versteckt und nur für Entwickler), Texte dazu gehören aus App und Karte.
2. **WLAN wechseln** ist derselbe Weg. Das Halten von BOOT gibt es nicht mehr.
3. **Leerer Akku:** Unter 3,30 V (nach „zu leer“ erst ab 3,45 V) öffnet sich nichts, erst laden.
   Ein Wackler beim Anstecken kann als Brownout zählen und das Fenster verhindern, dann noch
   einmal.
4. **Kabelerkennung an D2 entfällt**, der Code bleibt ruhend, keine Widerstände nötig.
5. Der Akkuweg ist aus dem Code bestätigt, am Board nicht geprüft (Luki hat den Zehnfach-Test
   ausgelassen, kein offener Prüfpunkt).

## Geändert in 1.0.1

Für Hans - App:

1. **Anfragen strikt nacheinander.** Die App schickt `set` und `apply` selbst an `prov-config`
   statt `provision()`, wartet höchstens 20 s auf die Antwort auf `apply` und fragt erst danach
   `hans-status` ab, höchstens 75 s lang. Siehe [WLAN übergeben](#wlan-übergeben).
2. BOOT zählte ab dem Start (mit 1.2.0 entfallen).
3. Leerer Akku: unter 3,30 V keine Einrichtung (ab 1.2.0 auch nicht mehr am Kabel, erst laden).
4. **Anderes WLAN nach `no_internet` oder `server_unreachable`** nur über `hans-end` mit
   `again`, dann neu verbinden und `set`/`apply` erneut. Bis dahin gilt das zuletzt
   gespeicherte WLAN.
5. **`wifi_failed` ist endgültig.** Nach 45 s bricht der Sparrow den Versuch ab, spätere
   Meldungen des Routers ändern nichts mehr, gespeichert wird nichts. Weiter nur mit
   `hans-end` und `again`.
6. **Name auf der Quick-Start-Karte.** `Sparrow XXXX` steht auf der Karte in der Box, außen am
   Gehäuse nur die Hardware-Revision.

## Überblick

Grundlage ist Espressifs WiFi Provisioning über BLE (Security 1) aus ESP-IDF 4.4.7. In der App:
`@orbital-systems/react-native-esp-idf-provisioning`, aber ohne dessen `provision()` (siehe
unten). Läuft nicht in Expo Go und braucht ein echtes iPhone.

| | |
|---|---|
| Bluetooth-Name | `Sparrow XXXX` (letzte zwei Bytes der MAC), Suche mit Präfix `Sparrow ` |
| Sicherheit | Security 1 (`ESPSecurity.secure`), ohne Proof of Possession: `connect('')` |
| Fenster | 10 Minuten ab Einstecken (oder Strom an), einmalig 5 Minuten länger, sobald WLAN-Daten ankommen |

## Ablauf

1. `searchESPDevices('Sparrow ', ble, secure)`, Person wählt nach dem Namen auf der
   Quick-Start-Karte in der Box, dann `connect('')`.
2. `sendData('hans-info', '{}')` lesen und mit diesen Angaben das Gerät im Haushalt anmelden.
   Siehe [Anmelden](#anmelden).
3. `scanWifiList()`, Netz wählen lassen. Der ESP32-C3 sieht nur 2,4 GHz.
4. WLAN übergeben: `set`, dann `apply` an `prov-config`. Siehe
   [WLAN übergeben](#wlan-übergeben).
5. `hans-status` im Sekundentakt abfragen, bis ein Endzustand da ist, höchstens 75 s.
6. Bei `online`: `sendData('hans-end', 'done')`, dann `disconnect()`. Der Sparrow startet neu
   und meldet sofort die erste Messung.

Erst anmelden (2), dann beenden (6): Sonst läuft die erste Meldung in 401 und die nächste
kommt erst nach 5 Minuten.

### Immer nur eine Anfrage

Bei Security 1 ver- und entschlüsseln alle Endpunkte einer Sitzung mit einem gemeinsamen
AES-CTR-Zähler. Zwei Anfragen gleichzeitig bringen die Zähler beider Seiten auseinander, danach
versteht keine Seite mehr die andere. Deshalb:

- Jede Anfrage erst nach der Antwort auf die vorige, über alle Endpunkte hinweg.
- `provision()` der Bibliothek nicht benutzen: Es fragt nach `apply` selbst weiter den Stand
  ab und käme damit `hans-status` in die Quere.
- Nach einem Fehler oder einer abgelaufenen Zeitgrenze ist der Zählerstand unsicher: Verbindung
  trennen und neu verbinden.

### WLAN übergeben

Die App schickt selbst zwei Nachrichten an den Endpunkt `prov-config` (Espressifs
`wifi_config.proto`), mit `sendRawData`:

1. `set` (`CmdSetConfig` mit SSID und Passwort), Antwort abwarten.
2. `apply` (`CmdApplyConfig`), Antwort abwarten.

Beide zusammen höchstens **20 s** (`HANDOVER_MS`). Ist eine Antwort kein Erfolg, oder kommt sie
nicht rechtzeitig, ist die Übergabe gescheitert.

Erst nach der Antwort auf `apply` beginnt die Abfrage: `hans-status` im Sekundentakt, eine
Anfrage nach der anderen, bis ein Endzustand kommt, höchstens **75 s** ab der Antwort auf
`apply`.

**Die Antwort auf `apply` kommt sofort**, nicht erst nach dem Verbinden. Geprüft im Quelltext
von ESP-IDF 4.4.7: `cmd_apply_config_handler` (`wifi_config.c`) ruft
`wifi_prov_mgr_configure_sta` (`manager.c`). Das speichert die Daten im WLAN-Treiber, startet
einen Zeitgeber, der erst eine Sekunde später `esp_wifi_connect()` aufruft („so that the
response can be sent to the client successfully“), meldet `WIFI_PROV_CRED_RECV` und kehrt
zurück. Die Antwort geht also nach Millisekunden raus. 20 s sind reichlich und decken langsames
Bluetooth ab.

**Warum 75 s reichen:** Die 45 s des Sparrows (`SETUP_CONNECT_S`) laufen ab
`WIFI_PROV_CRED_RECV`, und das fällt noch vor die Antwort auf `apply`. Spätestens 45 s nach der
Antwort steht also `wifi_failed` da, oder das WLAN steht und die Internetprüfung läuft. Die
Prüfung braucht im Normalfall wenige Sekunden: DNS, TCP mit 5 s Grenze, dann ab 1.1.1 HTTP ohne
TLS mit 5 s Grenze. Nur wenn darauf keine Antwort kommt, folgt HTTPS mit 10 s Grenze. Im
schlechtesten Fall, wenn das WLAN erst bei 45 s steht und alle Schritte ihre Zeitgrenzen
ausschöpfen, sind das grob 20 bis 30 s, zusammen also bis rund 75 s. Dann kann die App knapp
vorher aufgeben. Am Board gemessen ist das noch nicht.

Ist die Frist um und der letzte Zustand `checking`, ist die Prüfung ungewöhnlich langsam. Mehr
dazu in der Tabelle.

### Findet die App keinen Sparrow

Mit Akku: Akkustecker abziehen, bis fünf zählen, zügig wieder anstecken, ohne USB-Kabel. Klappt es
nicht, noch einmal. Ohne Akku: USB-C einstecken. Danach ist er 10 Minuten sichtbar. Bei leerem
Akku (unter 3,30 V, nach „zu leer“ erst ab 3,45 V) öffnet sich nichts, erst laden. Für Entwickler
wirkt auch RESET.

## Anmelden

```ts
const { data, error } = await supabase.schema('hans').rpc('register_sparrow', {
  household, device: info.id, secret_sha256: info.secret_sha256, name: info.name,
  room: 'Küche', outdoor: false,
})
```

| `data.status` | Bedeutung | App |
|---|---|---|
| `ok` | angemeldet, dazu `device_id` und `kind` | weiter mit Schritt 3 |
| `taken` | gehört einem anderen Haushalt oder passt nicht zum Schlüssel | erst dort entfernen lassen |
| `full` | 20 Geräte im Haushalt, oder 100 vom selben Konto angemeldet (entfernte zählen mit) | Gerät entfernen, sonst an Luki wenden |
| `limited` | zu viele Fehlversuche, `minutes` bis zum nächsten | warten |

Wiederholen ist unschädlich: Gehört der Sparrow dem Haushalt schon, werden nur Raum und
drinnen/draußen übernommen. `error` kommt bei fehlenden Rechten (`42501`, nur der Besitzer
darf anmelden) und bei ungültigen Angaben (`22023`, `22P02`).

## Endpunkte

Alle verschlüsselt innerhalb der Sitzung, Antworten sind JSON.

**`hans-info`** (Anfrage beliebig, nicht leer)

```json
{ "v": 1, "id": "<uuid>", "name": "Sparrow A3F2", "secret_sha256": "<64 hex>", "firmware": "1.0.1" }
```

`secret_sha256` ist der SHA-256 des Schlüssels **als Hex-Text** (64 Zeichen), genau wie
`hans.sha256_hex(secret)`. Der Schlüssel selbst verlässt das Gerät nur in den Meldungen an den
Server. Bei höherem `v` soll die App um ein Update bitten.

**`hans-status`** (Anfrage beliebig, nicht leer): `{ "state": "…" }`

**Endzustand** heißt: Die Abfrage endet, der Sparrow ändert den Zustand nicht mehr von selbst.

| `state` | Endzustand | Bedeutung | App |
|---|---|---|---|
| `waiting` | | noch keine WLAN-Daten | – |
| `connecting` | | verbindet mit dem WLAN, höchstens 45 s | weiter fragen |
| `wrong_password` | ja | Passwort falsch | erneut `set`/`apply`, ohne Neustart |
| `network_not_found` | ja | Netz nicht gefunden | erneut `set`/`apply`, ohne Neustart |
| `wifi_failed` | ja | nach 45 s keine Verbindung, Versuch abgebrochen, nichts gespeichert | `hans-end` mit `again` |
| `checking` | | WLAN steht und ist gespeichert, prüft Internet | weiter fragen |
| `online` | ja | Server erreichbar | `hans-end` mit `done` |
| `no_internet` | nein, nach 75 s ja | WLAN ja, Internet nein; prüft alle 10 s neu | weiter fragen bis `online` oder 75 s, dann `done` oder anderes WLAN |
| `server_unreachable` | nein, nach 75 s ja | Internet ja, Server antwortet nicht gültig, z. B. Hotel-Anmeldeseite. Bis 1.1.0 auch fälschlich bei gutem WLAN | wie `no_internet` |

Nach 75 s ohne Endzustand gilt der letzte Zustand: `no_internet` und `server_unreachable`
bleiben, was sie sind. `waiting` und `connecting` behandelt die App wie `wifi_failed`. Bei
`checking` steht das WLAN schon: Dort und bei einem unbekannten Zustand zeigt sie eine neutrale
Seite mit „Später weitermachen“, ohne `hans-end`. Der Sparrow startet dann nach Ablauf des
Fensters von selbst.

Ein falsches Passwort lässt sich bei schwachem Empfang nicht sicher von einer abgebrochenen
Anmeldung unterscheiden. Text deshalb eher „Passwort prüfen“.

#### Erneut `set`/`apply` oder `again`

Espressifs Provisioning-Manager nimmt in ESP-IDF 4.4.7 neue WLAN-Daten nur an, solange er noch
keine angenommen hat (`wifi_prov_mgr_configure_sta` lehnt ab ab `WIFI_PROV_STATE_CRED_RECV`).
Zurücksetzen kann ihn nur `wifi_prov_mgr_reset_sm_state_on_failure()`, und das nur im Zustand
`WIFI_PROV_STATE_FAIL`, den der Manager selbst nach Passwort- oder Netzfehler setzt.

- **`wrong_password`, `network_not_found`:** Der Sparrow setzt den Manager zurück. Die App
  schickt ohne Neustart erneut `set`/`apply`.
- **`wifi_failed`:** Der Manager steht dann noch in `WIFI_PROV_STATE_CRED_RECV`, das
  Zurücksetzen greift nicht. Der Sparrow stoppt den Funk (`esp_wifi_stop`), damit der Versuch
  wirklich endet: `esp_wifi_disconnect()` genügt nicht, der Manager verbindet nach jeder
  Trennung ohne Passwort- oder Netzfehler sofort neu. Ein neues `apply` beantwortet der Sparrow
  mit Fehler. Weiter geht es nur mit `hans-end` und `again`.
- **`checking`, `online`, `no_internet`, `server_unreachable`:** Die Bereitstellung gilt als
  abgeschlossen (`WIFI_PROV_STATE_SUCCESS`), 4.4.7 hat keinen Weg zurück. Für ein anderes WLAN:
  `hans-end` mit `again`, nach dem Neustart neu verbinden, `set`/`apply` erneut. Bis dahin
  gilt das zuletzt gespeicherte WLAN.

„Gespeichert“ meint die eigenen WLAN-Daten des Sparrows. Espressif legt bei `apply` zusätzlich
eine Kopie im WLAN-Treiber ab, die der Sparrow nicht benutzt.

**`hans-end`**: Anfrage ist der Text `done` oder `again`, Antwort `{ "ok": true }`.

- `done`: Einrichtung beenden, Neustart in den Messbetrieb. `ok: false`, solange kein WLAN
  gespeichert ist. Auch bei `no_internet` und `server_unreachable` erlaubt und `ok: true`, weil das
  WLAN dann schon gespeichert ist. Die App nutzt das für „Später weitermachen“. Nach `wifi_failed` beim WLAN-Wechsel startet er mit dem alten WLAN.
- `again`: Neustart zurück in die Einrichtung, danach neu verbinden. Nötig nach `wifi_failed`
  und wenn das WLAN schon stand, aber ein anderes gewählt werden soll.

## WLAN wechseln

Strom an (Akkustecker abziehen, bis fünf zählen, anstecken; ohne Akku USB-C einstecken). Gleicher Ablauf, Schritt 2
entfällt, wenn die `id` dem Haushalt schon gehört. Das alte WLAN wird erst ersetzt, wenn das neue
steht. Wer abbricht, behält das alte, nach dem Fenster misst er damit weiter.

## Grenze der Verschlüsselung

Ohne Proof of Possession ist mitgelesenes Bluetooth wertlos, ein aktiver Angreifer in
Reichweite könnte sich während des Fensters aber dazwischenschalten oder selbst verbinden.

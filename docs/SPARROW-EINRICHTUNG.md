# Sparrow einrichten: Bluetooth-Protokoll

Für die App. Die Firmware liegt in `firmware/sparrow/`. Meldungen danach:
[GERAETE-SCHNITTSTELLE.md](GERAETE-SCHNITTSTELLE.md).

Grundlage ist Espressifs WiFi Provisioning über BLE (Security 1). Empfohlen für Expo:
`@orbital-systems/react-native-esp-idf-provisioning` (gesichtet 0.8.0, Config-Plugin
vorhanden, iOS-Teil nutzt Espressifs `ESPProvision`). Läuft nicht in Expo Go und braucht ein
echtes iPhone. Mit Expo 54 und einem Board noch nicht ausprobiert.

| | |
|---|---|
| Bluetooth-Name | `Sparrow XXXX` (letzte zwei Bytes der MAC), Suche mit Präfix `Sparrow ` |
| Sicherheit | Security 1 (`ESPSecurity.secure`), ohne Proof of Possession: `connect('')` |
| Fenster | 10 Minuten ab RESET, einmalig 5 Minuten länger, sobald WLAN-Daten ankommen |

## Ablauf

1. `searchESPDevices('Sparrow ', ble, secure)`, Person wählt nach dem Namen am Gehäuse,
   dann `connect('')`.
2. `sendData('hans-info', '{}')` lesen und mit diesen Angaben das Gerät im Haushalt anmelden.
   Siehe [Anmelden](#anmelden).
3. `scanWifiList()`, Netz wählen lassen. Der ESP32-C3 sieht nur 2,4 GHz.
4. `provision(ssid, passwort)`, ohne darauf zu warten: Das Promise kann hängen, wenn das WLAN
   gar nicht antwortet. Fehler abfangen, für Texte zählt nur `hans-status`.
5. `hans-status` jede Sekunde abfragen, bis ein Endzustand da ist.
6. Bei `online`: `sendData('hans-end', 'done')`, dann `disconnect()`. Der Sparrow startet neu
   und meldet sofort die erste Messung.

Erst anmelden (2), dann beenden (6): Sonst läuft die erste Meldung in 401 und die nächste
kommt erst nach 5 Minuten.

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
{ "v": 1, "id": "<uuid>", "name": "Sparrow A3F2", "secret_sha256": "<64 hex>", "firmware": "1.0.0" }
```

`secret_sha256` ist der SHA-256 des Schlüssels **als Hex-Text** (64 Zeichen), genau wie
`hans.sha256_hex(secret)`. Der Schlüssel selbst verlässt das Gerät nur in den Meldungen an den
Server. Bei höherem `v` soll die App um ein Update bitten.

**`hans-status`** (Anfrage beliebig, nicht leer): `{ "state": "…" }`

| `state` | Bedeutung | App |
|---|---|---|
| `waiting` | noch keine WLAN-Daten | – |
| `connecting` | verbindet mit dem WLAN | warten |
| `wrong_password` | Passwort falsch | erneut `provision` |
| `network_not_found` | Netz nicht gefunden | erneut `provision` |
| `wifi_failed` | nach 45 s keine Verbindung | `hans-end` mit `again` |
| `checking` | WLAN steht, prüft Internet | warten |
| `online` | Server erreichbar | `hans-end` mit `done` |
| `no_internet` | WLAN ja, Internet nein; prüft alle 10 s neu | warten oder `again` |
| `server_unreachable` | Internet ja, Server antwortet nicht gültig, z. B. Hotel-Anmeldeseite | warten oder `again` |

Ein falsches Passwort lässt sich bei schwachem Empfang nicht sicher von einer abgebrochenen
Anmeldung unterscheiden. Text deshalb eher „Passwort prüfen“.

**`hans-end`**: Anfrage ist der Text `done` oder `again`, Antwort `{ "ok": true }`.

- `done`: Einrichtung beenden, Neustart in den Messbetrieb. `ok: false`, solange kein WLAN
  gespeichert ist.
- `again`: Neustart zurück in die Einrichtung, danach neu verbinden. Nötig, wenn das WLAN schon
  stand, aber ein anderes gewählt werden soll.

## WLAN wechseln

Person drückt RESET und hält dann BOOT 2 Sekunden. Gleicher Ablauf, Schritt 2 entfällt, wenn
die `id` dem Haushalt schon gehört. Das alte WLAN wird erst ersetzt, wenn das neue steht.

## Grenze der Verschlüsselung

Ohne Proof of Possession ist mitgelesenes Bluetooth wertlos, ein aktiver Angreifer in
Reichweite könnte sich während des Fensters aber dazwischenschalten oder selbst verbinden.

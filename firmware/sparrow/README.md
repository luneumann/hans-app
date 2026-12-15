# Sparrow-Firmware

Für Seeed XIAO ESP32-C3 mit BME280 und LiPo. Ein Image für alle Geräte: Nichts wird je
Gerät eingetragen. Die alte Firmware für ESP8266 liegt in `../sparrow_sensor/`.

## Flashen

Sparrow per USB anstecken, dann:

```bash
./flash.sh
```

Am Ende steht der Name, z. B. `Sparrow A3F2`. Den auf die Quick-Start-Karte für die Box
schreiben. Außen am Gehäuse steht nur die Hardware-Revision.

- **Findet das Skript keinen Sparrow:** einmal kurz RESET drücken. Ein schlafender Sparrow ist
  am USB nicht zu sehen. Hilft das nicht: BOOT halten, RESET drücken, BOOT loslassen.
- **Neu flashen** behält Geräte-ID, Schlüssel und WLAN. Nur ein vollständiges Löschen
  (`pio run -t erase`) entfernt sie. Dann ist es für die Datenbank ein neues Gerät.
- **Supabase-URL:** wird aus `../sparrow_sensor/secrets.h` gelesen, sonst aus der
  Umgebungsvariable `HANS_SUPABASE_URL`.

## Verkabelung

| Teil | XIAO |
|---|---|
| BME280 VIN, GND | 3V3, GND |
| BME280 SDA | D4 (GPIO6) |
| BME280 SCL | D5 (GPIO7) |
| LiPo + und − | BAT+ und BAT− auf der Unterseite |
| Teiler: BAT+ → 220 kΩ → **D1** → 220 kΩ → GND | D1 (GPIO3) |

Der Teiler darf fehlen, dann meldet der Sparrow keinen Akkustand und schützt den Akku auch
nicht vor dem Leerlaufen. D1 statt A0, weil A0 (GPIO2) beim Einschalten mitbestimmt, ob das
Board startet. Das Gehäuse muss RESET und BOOT erreichbar lassen.

## Einrichten

- **Erstes Mal:** RESET drücken. Der Sparrow ist 10 Minuten per Bluetooth für die App sichtbar,
  danach schläft er bis zum nächsten RESET.
- **WLAN wechseln:** RESET loslassen, dann BOOT 2 Sekunden halten. Der Knopf zählt ab dem
  Start, das Fenster dafür ist 10 Sekunden lang. Klappt das neue WLAN nicht, bleibt das alte
  gespeichert.
- **Findet die App keinen Sparrow:** Akku laden, USB-C einstecken. Bei leerem Akku (unter
  3,30 V, siehe unten) öffnet RESET die Einrichtung nicht. Am USB-C misst er die Ladespannung,
  dann geht es sofort.

Protokoll für die App: [SPARROW-EINRICHTUNG.md](../../docs/SPARROW-EINRICHTUNG.md).

## Verhalten

- Misst und meldet alle 5 Minuten. Alle Einstellwerte stehen in `src/config.h`.
- Ohne WLAN puffert er bis zu 500 Messungen (rund 41 Stunden). RESET oder Stromausfall leeren
  den Puffer. Ab drei Fehlversuchen sucht er nur noch alle 30 Minuten nach dem WLAN.
- Unter 3,30 V funkt er nicht mehr und prüft alle 6 Stunden. Ab 3,45 V läuft er wieder. Das
  gilt auch nach RESET: Unter 3,30 V öffnet sich die Einrichtung nicht. Mit USB-C misst er die
  Ladespannung, dann öffnet sie sich sofort.

## Prüfen

```bash
pio test -e native
```

### Erster Test am Gerät

Noch nie auf einem Board gelaufen. Zu prüfen:

1. `flash.sh` findet das Board und zeigt den Namen. Zweites Mal flashen: gleiche Geräte-ID.
2. Bluetooth, WLAN und TLS gleichzeitig: Reicht der Arbeitsspeicher? (Zeile „freier Speicher“.
   Meldet die Einrichtung bei funktionierendem Internet `server_unreachable`, reicht er nicht.)
3. Einrichtung: richtiges Passwort, falsches Passwort, unbekanntes Netz, Router ohne Internet,
   Router, der nicht antwortet (nach 45 s `wifi_failed`, danach bleibt es dabei).
4. Die App liest `hans-info`, `hans-status` und beendet mit `hans-end`.
5. RESET loslassen, dann BOOT 2 s halten öffnet die Einrichtung, auch gleich nach dem Loslassen.
   Bricht man ab, gilt das alte WLAN.
6. Meldung kommt mit 200 an, also auch: TLS-Zertifikat wird akzeptiert.
7. Akkuspannung gegen ein Multimeter, mit und ohne Teiler. Startet das Board zuverlässig?
   Ist ein Kondensator am Messpunkt nötig?
8. Tiefschlafstrom und Wachzeit, daraus die Laufzeit.
9. Router eine Stunde aus: Die Messungen kommen nach und `age_s` stimmt.
10. Unterspannung (Labornetzteil): Er hört unter 3,30 V auf zu funken.

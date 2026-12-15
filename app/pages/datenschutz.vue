<template>
  <LegalPage title="Datenschutzerklärung">
    <p>
      Hans zeigt Temperatur, Luftfeuchtigkeit und Luftdruck in deiner Wohnung. Die Werte messen kleine
      Sensoren, die Sparrows. Hans ist ein privates Projekt für Freunde, ohne Werbung und ohne Tracking.
      Diese Erklärung gilt für die App Hans für iPhone und Android, für die Sparrows und für diese Website.
    </p>

    <h2>1. Verantwortlicher</h2>
    <LegalContact />

    <h2>2. Welche Daten anfallen</h2>
    <p><strong>Dein Konto.</strong> Du meldest dich mit deiner E-Mail-Adresse an und bekommst einen Code per
      E-Mail, ein Passwort gibt es nicht. Gespeichert werden die E-Mail-Adresse, eine zufällige Nutzer-ID und
      Zeitpunkte der Anmeldung. Gibst du mehrmals eine ungültige Einladung ein oder schlägt das Hinzufügen eines
      Sparrows fehl, merkt sich Hans die Zeitpunkte, um weitere Versuche kurz zu sperren.</p>
    <p><strong>Dein Haushalt.</strong> Der Name des Haushalts, wer dazugehört und wem er gehört. Lädst
      du jemanden ein, speichert Hans den Namen, den du für die Person eingibst, und wann die Einladung angenommen
      wurde. Vom Einladungslink speichert Hans nur eine Prüfsumme.</p>
    <p><strong>Deine Sparrows.</strong> Geräte-ID und Name des Sparrows, der Raumname, den du vergibst, und ob er
      draußen hängt. Dazu der Gerätezustand: wann er sich zuletzt gemeldet hat, Akkustand, WLAN-Signalstärke und
      Firmware-Version.</p>
    <p><strong>Messwerte.</strong> Temperatur, Luftfeuchtigkeit und Luftdruck mit Zeitpunkt, je Sparrow und
      damit je Haushalt. Messwerte können verraten, wann jemand zu Hause ist. Deshalb sieht sie nur dein
      Haushalt.</p>
    <p><strong>Wetterort.</strong> Nur falls ihr für ein E-Ink-Panel einen Wetterort festlegt: der Ortsname und
      seine Koordinaten. Für die Wetteranzeige gehen nur die Koordinaten an Open-Meteo, ohne Bezug zu dir.</p>

    <h2>3. Was nur auf deinem Handy bleibt</h2>
    <ul>
      <li><strong>Bluetooth</strong> nutzt Hans nur beim Einrichten eines Sparrows, um ihn zu finden und mit dem
        WLAN zu verbinden. Auf Android ab Version 12 fragt Hans dafür nach „Geräte in der Nähe“, ohne Standort.
        Auf älteren Android-Versionen verlangt das System dafür die Standort-Berechtigung. Hans ermittelt und
        speichert dabei keinen Standort.</li>
      <li><strong>Dein WLAN-Passwort</strong> geht verschlüsselt per Bluetooth direkt an den Sparrow und bleibt
        nur dort. Es wird weder an Hans' Server geschickt noch in der App gespeichert.</li>
      <li><strong>Die Anmeldung</strong> liegt im geschützten Speicher deines Handys (Schlüsselbund bzw.
        Keystore), der zuletzt geladene Stand im Speicher der App. Beim Abmelden wird beides gelöscht.</li>
    </ul>
    <p>Die App verschickt keine Push-Mitteilungen und enthält keine Werbung, keine Analyse- und keine
      Tracking-Werkzeuge.</p>

    <h2>4. Wer die Daten sieht</h2>
    <p>Messwerte, Raumnamen und Wetterort sieht nur dein Haushalt. Den Gerätezustand der Sparrows sieht
      zusätzlich der Betreiber, damit er bei Problemen helfen kann. Als Betreiber der Datenbank könnte er
      technisch auch an Messwerte kommen. Die App zeigt sie aber nur deinem Haushalt, und er sieht sie nicht ein.</p>

    <h2>5. Dienstleister</h2>
    <p>Hans nutzt diese Dienstleister. </p>
    <ul>
      <li><strong>Supabase</strong> (Supabase Inc.): Datenbank, Anmeldung und die Annahme der Messwerte der
        Sparrows. Dabei fallen technisch IP-Adressen in Protokollen an.</li>
      <li><strong>Vercel</strong> (Vercel Inc.): diese Website und das Bild für das E-Ink-Panel. Dabei fallen
        technisch IP-Adressen in Protokollen an.</li>
      <li><strong>Resend</strong> (Resend Inc.): Versand der E-Mails mit dem Anmeldecode an deine E-Mail-Adresse.</li>
      <li><strong>Open-Meteo</strong>: Wetterdaten für das E-Ink-Panel, nur Koordinaten, siehe oben.</li>
    </ul>
    <p>Supabase, Vercel und Resend sind Unternehmen aus den USA. Daten können deshalb auch dort verarbeitet
      werden. Die App lädst du über den App
      Store von Apple oder Google Play. Dafür gelten deren Datenschutzbestimmungen.</p>

    <h2>6. Rechtsgrundlage</h2>
    <p>Die Daten sind nötig, damit Hans funktioniert: Konto, Haushalt, Sparrows und Messwerte (Art. 6 Abs. 1
      lit. b DSGVO). Die Sperre nach falschen Codes und technische Protokolle dienen der Sicherheit, das ist
      unser berechtigtes Interesse (Art. 6 Abs. 1 lit. f DSGVO).</p>

    <h2>7. Wie lange</h2>
    <ul>
      <li>Messwerte bleiben, solange der Sparrow zu einem Haushalt gehört. Entfernt man ihn aus dem Haushalt,
        wird sein Verlauf gelöscht.</li>
      <li>Löschst du dein Konto, werden deine E-Mail-Adresse und deine Mitgliedschaften gelöscht. Haushalte, in
        denen nur du bist, werden mit allen Messwerten gelöscht. Gehören einem Haushalt weitere Personen an,
        übernimmt ihn die Person, die am längsten dabei ist.</li>
      <li>Einladungen gelten 48 Stunden. Der Name, der beim Einladen eingegeben wurde, bleibt gespeichert, bis der
        Haushalt gelöscht wird oder die Person ihr Konto löscht, die eingeladen hat.</li>
    </ul>

    <h2>8. Konto und Daten löschen</h2>
    <p>In der App: Übersicht → Zahnrad → „Konto löschen“, ohne Haushalt unten auf dem Startbildschirm. Ohne App geht es auch per E-Mail, siehe
      <NuxtLink to="/konto-loeschen">Konto löschen</NuxtLink>.</p>

    <h2>9. Deine Rechte</h2>
    <p>Du hast das Recht auf Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16), Löschung (Art. 17),
      Einschränkung der Verarbeitung (Art. 18), Datenübertragbarkeit (Art. 20) und Widerspruch (Art. 21).
      Schreib dafür einfach eine E-Mail an die Adresse oben. Du kannst dich außerdem bei einer
      Datenschutz-Aufsichtsbehörde beschweren, zum Beispiel bei der deines Wohnorts.</p>

    <p class="legal-date">Stand: Dezember 2026</p>
  </LegalPage>
</template>

<script setup lang="ts">
definePageMeta({ public: true })
</script>

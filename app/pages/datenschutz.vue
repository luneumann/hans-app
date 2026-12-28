<template>
  <LegalPage title="Datenschutzerklärung">
    <p>
      Hans zeigt Temperatur, Luftfeuchtigkeit und Luftdruck in deiner Wohnung. Die Werte messen kleine
      Sensoren, die Sparrows, und das E-Ink-Panel. Außerdem hilft Hans dir und deinem Haushalt beim Gießen eurer Pflanzen. Hans ist ein privates Projekt für Freunde, ohne Werbung und ohne Tracking.
      Diese Erklärung gilt für die App Hans für iPhone und Android, für die Sparrows, für das E-Ink-Panel und
      für diese Website.
    </p>

    <h2>1. Verantwortlicher</h2>
    <LegalContact />

    <h2>2. Welche Daten anfallen</h2>
    <p><strong>Dein Konto.</strong> Du meldest dich mit deiner E-Mail-Adresse an und bekommst einen Code per
      E-Mail, ein Passwort gibt es nicht. Gespeichert werden die E-Mail-Adresse, eine zufällige Nutzer-ID und
      Zeitpunkte der Anmeldung. Gibst du eine ungültige Einladung oder einen falschen Panel-Code ein oder schlägt das
      Hinzufügen eines Sparrows fehl, merkt sich Hans die Zeitpunkte, um weitere Versuche kurz zu sperren.</p>
    <p><strong>Dein Haushalt.</strong> Der Name des Haushalts, wer dazugehört und wem er gehört. Lädst
      du jemanden ein, speichert Hans den Namen, den du für die Person eingibst, und wann die Einladung angenommen
      wurde. Du kannst auch selbst eintragen, wie du für die anderen heißt. Vom Einladungslink speichert Hans nur eine
      Prüfsumme.</p>
    <p><strong>Deine Sparrows.</strong> Geräte-ID und Name des Sparrows, der Raumname, den du vergibst, und ob er
      draußen hängt. Dazu der Gerätezustand: wann er sich zuletzt gemeldet hat, Akkustand, WLAN-Signalstärke und
      Firmware-Version.</p>
    <p><strong>Dein E-Ink-Panel.</strong> Falls du eins hast: Geräte-ID, der Raum, in dem es steht, das gewählte
      Layout und die Räume, die es zeigt. Dazu der Gerätezustand wie beim Sparrow und wann es zuletzt ein Bild abgerufen hat.
      Das Bild mit den Werten deines Haushalts erzeugt Hans' Server bei jedem Abruf neu.</p>
    <p><strong>Messwerte.</strong> Temperatur, Luftfeuchtigkeit und Luftdruck mit Zeitpunkt, je Sparrow
      oder Panel und damit je Haushalt. Ein Panel misst keinen Luftdruck. Messwerte können verraten, wann jemand zu Hause ist. Deshalb sieht sie nur dein
      Haushalt.</p>
    <p><strong>Wetterort.</strong> Nur falls ihr für ein E-Ink-Panel einen Wetterort festlegt: der Ortsname und
      die Koordinaten des Ortes. Du wählst ihn über eine Suche nach Ortsnamen. Der Ort verrät
      ungefähr, wo ihr wohnt, deshalb steht er im App Store und bei Google Play als „Ungefährer Standort“. Den
      Standort deines Handys fragt Hans dafür nicht ab. Was du in die Suche eintippst, schickt die App direkt an Open-Meteo. Dabei sieht
      Open-Meteo auch die IP-Adresse deines Handys, aber weder dein Konto noch deinen Haushalt. Für die
      Wetteranzeige schickt später Hans' Server nur die Koordinaten des Ortes, ohne Bezug zu dir.</p>
    <p><strong>Deine Pflanzen.</strong> Name, Art, Raum und Platz, Gießrhythmus, Steckbrief und Foto, dazu wer die
      Pflanze wann angelegt hat. Im Logbuch steht, wer wann gegossen, behandelt oder etwas notiert hat, auf Wunsch mit
      Notiz und Foto. Für den Haushalt speichert Hans die Gießtage und die Uhrzeit der Erinnerung.</p>
    <p><strong>Fotos.</strong> Hans bekommt nur Fotos, die du aufnimmst oder auswählst. Die App verkleinert sie
      auf dem Handy und entfernt dabei Aufnahmeort, Uhrzeit und Kameradaten. Gespeichert werden die verkleinerten Fotos, wenn
      du die Pflanze oder den Eintrag speicherst.</p>
    <p><strong>Bestimmung per Foto.</strong> Hans kann mit einer KI nachsehen, welche Pflanze es ist. Vor dem ersten Mal
      fragt die App, ob du einverstanden bist. Erst dann geht eine verkleinerte Fassung des Fotos über Hans' Server
      an Anthropic. Trägst du die Art selbst ein und willst einen Steckbrief, geht nur ihr Name dorthin. Hans schickt
      weder deinen Namen noch deine E-Mail-Adresse, deinen Haushalt oder die IP-Adresse deines Handys mit. Nimm am besten
      nur die Pflanze auf und keine Personen. Ohne Zustimmung legst du die Pflanze von Hand an. Zurücknehmen
      kannst du die Zustimmung unter „Neue Pflanze“.</p>
    <p><strong>Zahl der Bestimmungen.</strong> Jede Bestimmung kostet Geld. Deshalb gibt es eine Grenze je Person und Tag
      und eine für alle zusammen im Monat. Dafür speichert Hans, wer wann eine Bestimmung gestartet hat, aber nicht das Foto und
      nicht das Ergebnis.</p>
    <p><strong>Erinnerungen ans Gießen.</strong> Sie sind auf jedem Handy am Anfang aus. Schaltest du sie unter
      „Gießtage“ ein, speichert Hans eine Empfänger-Kennung dieses Handys und ob es ein iPhone oder ein Android-Handy ist. In der
      Mitteilung stehen die Namen von höchstens drei Pflanzen. Mitgeschickt wird die Kennung deines Haushalts, damit
      die App beim Antippen den richtigen öffnet. Hans vermerkt, an welchen Tagen euer Haushalt erinnert wurde.
      Zurzeit gibt es Erinnerungen nur auf dem iPhone.</p>

    <h2>3. Was nur auf deinem Handy bleibt</h2>
    <ul>
      <li><strong>Bluetooth</strong> nutzt Hans nur beim Einrichten eines Sparrows oder E-Ink-Panels, um das
        Gerät zu finden und mit dem WLAN zu verbinden. Auf Android ab Version 12 fragt Hans dafür nach „Geräte in der Nähe“, ohne Standort.
        Auf älteren Android-Versionen verlangt das System dafür die Standort-Berechtigung. Hans ermittelt und
        speichert dabei keinen Standort.</li>
      <li><strong>Dein WLAN-Passwort</strong> geht verschlüsselt per Bluetooth direkt an den Sparrow
        oder das Panel und wird nie an Hans' Server geschickt. Neuere Versionen der App merken es sich für dein
        nächstes Gerät, nur im geschützten Speicher deines Handys und ohne Abgleich mit der iCloud. Sie löschen es, wenn
        du dich abmeldest oder dein Konto löschst. Entfernst du auf dem iPhone nur die App, verschwindet es erst,
        wenn du sie wieder installierst und öffnest. Melde dich deshalb vorher ab.</li>
      <li><strong>Die Anmeldung</strong> liegt im geschützten Speicher deines Handys (Schlüsselbund bzw.
        Keystore), der zuletzt geladene Stand im Speicher der App, auch der deiner Pflanzen und ihrer Fotos. Beim Abmelden
        wird beides gelöscht.</li>
      <li><strong>Deine Zustimmung zur Bestimmung</strong> merkt sich nur dein Handy. Nach dem Abmelden fragt die App
        neu.</li>
      <li><strong>Kopien beim Auswählen:</strong> Nimmst du ein Foto auf oder wählst eins aus, legt das Handy Kopien
        im Zwischenspeicher der App ab. Sie bleiben dort auch nach dem Abmelden, bis das Handy aufräumt oder du die App
        entfernst.</li>
    </ul>
    <p>Die App enthält keine Werbung, keine Analyse- und keine
      Tracking-Werkzeuge.</p>

    <h2>4. Wer die Daten sieht</h2>
    <p>Messwerte, Raumnamen, Wetterort und die Einstellungen des Panels sieht nur dein Haushalt, dazu jeder, der
      vor dem Panel steht. Pflanzen, Logbuch und Fotos sieht der ganze Haushalt, auch, wer was eingetragen hat. Jeder im
      Haushalt darf Pflanzen anlegen, ändern und löschen und Einträge löschen. Den Gerätezustand der Sparrows und Panels sieht
      zusätzlich der Betreiber, damit er bei Problemen helfen kann. Als Betreiber der Datenbank könnte er
      technisch auch an Messwerte, Pflanzen und Fotos kommen. Die App zeigt sie aber nur deinem Haushalt, und er sieht sie nicht ein.</p>

    <h2>5. Dienstleister</h2>
    <p>Hans nutzt diese Dienstleister. </p>
    <ul>
      <li><strong>Supabase</strong> (Supabase Inc.): Datenbank, Anmeldung, Speicher für die Pflanzenfotos und die Annahme der
        Messwerte der Sparrows. Auch die Bestimmung und die Erinnerungen laufen darüber. Dabei fallen technisch IP-Adressen in Protokollen an.</li>
      <li><strong>Vercel</strong> (Vercel Inc.): diese Website und das Bild für das E-Ink-Panel. Dabei fallen
        technisch IP-Adressen in Protokollen an.</li>
      <li><strong>Resend</strong> (Resend Inc.): Versand der E-Mails mit dem Anmeldecode an deine E-Mail-Adresse.</li>
      <li><strong>Open-Meteo</strong>: Ortssuche in der App und Wetterdaten für das E-Ink-Panel. Dorthin gehen der
        Suchtext mit der IP-Adresse deines Handys und später die Koordinaten des Ortes, siehe oben.</li>
      <li><strong>Anthropic</strong> (Anthropic Ireland, Limited): Bestimmung der Pflanzen und Steckbriefe mit der KI Claude, nur
        nach deiner Zustimmung. Anthropic speichert Foto oder Artname und die Antwort in den USA und löscht sie
        nach eigenen Angaben innerhalb von 30 Tagen. Verstößt etwas gegen die Nutzungsregeln, kann es
        bis zu zwei Jahre dauern, die Bewertung dazu bleibt bis zu sieben Jahre. Auch gesetzliche Pflichten können die Frist
        verlängern. Rechnen kann Anthropic auch in anderen Ländern in Europa, Asien und Australien. Zum
        Trainieren der KI nutzt Anthropic die Daten nicht.</li>
      <li><strong>Expo</strong> (650 Industries, Inc.): Versand der Erinnerungen, nur wenn du sie einschaltest. Dein Handy
        meldet sich dafür bei Expo an. Dabei erhält Expo Kennungen für das Handy und die App und sieht die
        IP-Adresse. Expo speichert die Empfänger-Kennung, den Inhalt der Mitteilungen nach eigenen Angaben nur
        bis zur Übergabe an Apple oder Google.</li>
      <li><strong>Apple</strong> stellt die Erinnerungen auf dem iPhone zu, <strong>Google</strong> auf Android, sobald es sie
        dort gibt. Ist dein Handy nicht erreichbar, soll die Mitteilung nach zwölf Stunden verfallen.</li>
    </ul>
    <p>Supabase, Vercel, Resend, Expo, Apple und Google sind Unternehmen aus den USA. Daten können deshalb auch dort
      verarbeitet werden. Die App lädst du über den App
      Store von Apple oder Google Play. Dafür gelten deren Datenschutzbestimmungen.</p>

    <h2>6. Rechtsgrundlage</h2>
    <p>Die Daten sind nötig, damit Hans funktioniert: Konto, Haushalt, Sparrows, Panel,
      Wetterort, Messwerte, Pflanzen und Logbuch (Art. 6 Abs. 1
      lit. b DSGVO). Die Bestimmung mit KI und die Erinnerungen gibt es nur mit deiner Einwilligung (Art. 6 Abs. 1 lit. a
      DSGVO). Du kannst sie jederzeit zurücknehmen, das gilt dann ab diesem Moment. Die Sperre nach falschen Codes, die
      Grenze für Bestimmungen und technische Protokolle schützen Hans vor Missbrauch und Kosten, das ist
      unser berechtigtes Interesse (Art. 6 Abs. 1 lit. f DSGVO).</p>

    <h2>7. Wie lange</h2>
    <ul>
      <li>Messwerte bleiben, solange der Sparrow oder das Panel zu einem Haushalt gehört. Entfernt man das Gerät
        aus dem Haushalt, wird sein Verlauf gelöscht.</li>
      <li>Layout und Räume eines Panels bleiben, bis man es aus dem Haushalt entfernt. Der Wetterort bleibt, bis
        ihr ihn ändert oder der Haushalt gelöscht wird.</li>
      <li>Pflanzen, Logbuch und Fotos bleiben, bis jemand aus dem Haushalt sie löscht oder der Haushalt gelöscht wird.
        Mit einer Pflanze verschwindet auch ihr Logbuch. Gelöschte Fotos entfernt Hans in der Regel innerhalb von zwei Tagen vom
        Server.</li>
      <li>Verlässt du einen Haushalt oder löschst dein Konto und es bleibt noch jemand, bleiben deine Pflanzen, Einträge,
        Notizen und Fotos dort, aber ohne deinen Namen. Im Logbuch steht dann „von einem ehemaligen Mitglied“.</li>
      <li>Wann du Pflanzen bestimmen lässt, speichert Hans mindestens 31 Tage. Ältere Zeitpunkte löscht Hans, sobald
        das nächste Mal jemand eine Pflanze bestimmen lässt. Löschst du dein Konto, bleibt nur der Zeitpunkt ohne Person.</li>
      <li>Die Empfänger-Kennung löscht Hans, wenn du die Erinnerung ausschaltest, dich abmeldest, deinen letzten Haushalt
        verlässt oder dein Konto löschst. Bist du dabei offline, sperrt die App die Kennung auf dem Handy, und Hans löscht
        sie, sobald eine Erinnerung nicht mehr ankommt. Belege über den Versand bleiben etwa einen Tag, der Vermerk
        über den Tag der Erinnerung etwa einen Monat.</li>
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

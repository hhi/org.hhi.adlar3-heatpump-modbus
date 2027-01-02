Adlar Castra Waermepumpe (Modbus)

Diese App gibt Homey Pro lokalen Modbus-TCP-Zugriff auf eine Adlar Castra / Aurora III Waermepumpe ueber ein Elfin EW11A oder ein anderes Modbus-TCP-zu-RS485-Gateway. Fuer den taeglichen Betrieb ist keine Cloud-Verbindung erforderlich.

Aktueller Stand der Implementierung

- Beim Koppeln werden nur die Modbus-Gateway-Daten verwendet: IP-Adresse, TCP-Port (Standard 502) und Modbus Unit ID (Standard 1).
- Alte Tuya-Felder wie Device ID, Local Key und Protokollversion werden in dieser Modbus-App nicht verwendet.
- Die Polling-Intervalle sind in den Geraeteeinstellungen konfigurierbar (Standard superschnell/schnell/mittel/langsam: 5 s / 10 s / 30 s / 300 s). Superschnelles Polling kann nach Live-Wertaenderungen kurz auf 2 s beschleunigen.
- Das aktuelle Register-Mapping ist auf Adlar Castra / Aurora III Geraete ausgerichtet.
- Der Dashboard-Server enthaelt Read-only-, interaktive, Live-Capability-, Expertenregister- und Register-Change-Log-Dashboards.
- Das Experten-Dashboard enthaelt die Aurora III Input- und Holding-Registerkarte, nach Funktion gruppiert.
- Aurora III Temperaturregister verwenden x10-Skalierung (Dezi-°C).

Voraussetzungen

- Homey Pro mit Firmware 12.3.0 oder neuer
- Adlar Castra / Aurora III Waermepumpe mit Modbus/RS485-Anschluss
- Modbus-TCP-Gateway wie ein Elfin EW11A

Was heute funktioniert

Auslesen
- Heiz-, Kuehl-, Warmwasser- und Fussbodenheizungs-Sollwerte
- Auslass-, Einlass-, Aussen-, Verdampfer-, Saug-, Verdichterauslass-, Warmwasser-, Economizer-, Saettigungs-, Puffer- und Zonentemperaturen
- Leistung, Energie, Spannung, Strom, Verdichterfrequenz, Ventilatordrehzahl, EEV-Schritt, Pumpen-PWM und Wasserdurchfluss
- Betriebszustand, Abtauung, Frostschutz, Sterilisation und decodierte Stoerungsinformationen
- Lokale Dashboards standardmaessig unter http://<homey-ip>:8090/, inklusive Live-Capability-Kacheln, interaktiver Sollwertbedienung, Experten-Modbus-Werkzeugen und Registeraenderungsstatistiken

Steuerung aus Homey
- Haupt-Ein/Aus ueber Zonenregister 4-2101; das Schalten ist experimentell und muss in den Geraeteeinstellungen aktiviert werden
- Warmwasserfunktion ein/aus, Leisemodus (aus, Stufe 1, Stufe 2) und erzwungene elektrische Zusatzheizung
- Betriebsmodus und Arbeitsmodus
- Heiz-Sollwert
- Kuehl-Sollwert
- Warmwasser-Sollwert
- Heizkurven-Preset und Warmwasser-Kurven-Preset
- Gewuenschte Innentemperatur fuer adaptive Regelung
- Flow-Karten fuer direktes Modbus-Register Lesen/Schreiben
- Utility-Flow-Karten fuer generische Kurvenabfrage, Vorheizzeit und zeitbasierte Wertberechnung

Berechnete Werte
- COP und SCOP auf Basis von Modbus-Leistung, Wasser-Temperaturdifferenz und Wasserdurchfluss
- Externe Leistung, Durchfluss, Aussentemperatur, Innentemperatur, Energiepreise, Solarleistung, Sonnenstrahlung und Winddaten koennen ueber Flow-Karten geliefert werden
- Schwellenwert-, Alarm- und Stoerungs-Flow-Karten sind fuer ueberwachte Modbus-Werte verfuegbar

Aktuelle Einschraenkungen

- Ein Modbus-TCP-Gateway ist erforderlich; diese App verwendet weder Tuya-Cloud noch Tuya-Local-Zugangsdaten.
- Der Fussbodenheizungs-Sollwert wird gelesen, angezeigt und ist ueber die Geraetecapability schreibbar; es gibt noch keine eigene Flow-Aktion dafuer.
- Erweiterte Modbus-Schreibwerkzeuge sind ueber Flow-Karten und das Experten-Dashboard verfuegbar; verwenden Sie sie vorsichtig.
- Der COP kann fehlen oder ungenauer sein, wenn nutzbare Leistungs- oder Durchflussdaten fehlen.
- Adaptive Regelung, Gebaeudemodell-Lernen, Wettervorhersage, Preisoptimierung, COP-Optimierung und Windkorrektur sind Opt-in-Funktionen. Einige davon benoetigen externe Innenraumtemperatur-, Wetter-, Wind- oder Preisdaten, bevor sie sinnvolle Ergebnisse liefern.
- Diese App ist Aurora III-only; legacy Aurora II/R32-Registerkarten sind nicht enthalten.

Installation

1. Verbinden Sie den RS485/Modbus-Bus der Waermepumpe mit einem Elfin EW11A oder einem vergleichbaren Modbus-TCP-Gateway.
2. Stellen Sie sicher, dass das Gateway von Homey im lokalen Netzwerk erreichbar ist.
3. Fuegen Sie in Homey das Geraet "Adlar Castra Waermepumpe" hinzu.
4. Geben Sie IP-Adresse, TCP-Port und Modbus Unit ID des Gateways ein.
5. Passen Sie nach dem Koppeln bei Bedarf Polling-Intervalle und weitere Geraeteeinstellungen an.

Die vollstaendige Installationsanleitung zum Anschliessen der Waermepumpe ueber ein Modbus-TCP-Gateway finden Sie unter docs/setup/README.md.

Lokale Dashboards

Oeffnen Sie die Dashboards mit einem Browser im selben lokalen Netzwerk wie Homey:

- http://<homey-ip>:8090/ - Read-only-Registerdashboard mit aktuellen Waermepumpenwerten
- http://<homey-ip>:8090/interactive - interaktives Dashboard mit Live-Uebersicht, Sparklines und sicherer Sollwertbedienung
- http://<homey-ip>:8090/live - Live-Capability-Dashboard, gruppiert nach Status, Sollwerten, Sensoren, Leistung, Performance und Diagnostik
- http://<homey-ip>:8090/expert - Experten-Dashboard mit Modbus-Adressen, P/L-Parameter-IDs und Live-Lese-/Schreibwerkzeugen
- http://<homey-ip>:8090/changelog - Register Change Log mit Aenderungszaehlern, Intervallen und Pollgruppen-Empfehlungen pro Register
- http://<homey-ip>:8090/grafieken - Diagramme der letzten 31 Tage, mit den aktuellen und geaenderten Einstellungen, Tagessummen und Speichern als CSV
- http://<homey-ip>:8090/processchema - Live-Prozessschema

Das Ansehen erfordert keinen Code. Zum Anpassen eines Wertes geben Sie einmal pro Browser den Zugangscode ein. Homey zeigt ihn in den Einstellungen unter Zugangscode Live-Monitoring.

Ersetzen Sie <homey-ip> durch die IP-Adresse Ihres Homey Pro. Verwenden Sie das Experten-Dashboard vorsichtig: schreibbare Modbus-Register koennen das Verhalten der Waermepumpe aendern.
Der Standard-Dashboard-Port ist 8090; wenn Sie die Einstellung Dashboard-Port geaendert haben, verwenden Sie diesen Port in der URL.

Geraeteeinstellungen

- IP-Adresse des Modbus-Gateways
- TCP-Port
- Modbus Unit ID
- Dashboard-Port (Standard 8090)
- Superschnelle, schnelle, mittlere und langsame Polling-Intervalle
- COP-Berechnungsschalter; wenn deaktiviert, werden COP- und SCOP-Capability-Updates gestoppt
- Interne Leistungsmessungs-Capabilities sind fuer Aurora III standardmaessig aktiviert
- Adaptive Regelung, Gebaeudemodell, Gebaeudeerkenntnisse, Wettervorhersage, Preisoptimierung, COP-Optimierung und Windkorrektur bleiben standardmaessig deaktiviert, bis sie konfiguriert sind
- Log-Level

Praktische Hinweise

- Empfohlene Standardwerte: Port 502, Unit ID 1.
- Geben Sie dem Gateway nach Moeglichkeit eine feste DHCP-Reservierung oder statische IP-Adresse, um Reconnect-Probleme zu vermeiden.

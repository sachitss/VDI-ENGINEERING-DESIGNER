# Erste Schritte {#start}
Der VDI 3805 BIM Engineering Designer, powered by BIMDAS, plant die Heizung eines Gebäudes mit echten Herstellerprodukten aus Katalogen nach VDI 3805. Sie planen eine einzelne Heizzentrale oder ein ganzes Haus mit Räumen, Türen, Treppen, Dach, Solarfeldern und Elektroplanung. Rohre, Nennweiten, Schema, 3D-Modell, Kollisionsprüfung und Stückliste folgen aus Ihren Eingaben.

![Ein fertiges Hausprojekt in 3D](house3d)

## Programm starten
| Ausgabe | So starten Sie |
| HTML-Datei | Doppelklick. Nehmen Sie Microsoft Edge oder Google Chrome: Nur diese beiden können Sicherungen in einen Ordner schreiben. Installation, Server und Internet sind nicht nötig. |
| Windows-Programm | Setup-Datei ausführen, danach das Programm über das Startmenü öffnen. Die Setup-Datei ist nicht signiert. Windows fragt deshalb vielleicht nach. |

Beide Ausgaben sind dasselbe Programm. Die Projekte der HTML-Datei und des Windows-Programms liegen an getrennten Orten. Mit einer Projektdatei bringen Sie ein Projekt von einer zur anderen.

## Das erste Projekt in sieben Schritten
1. Geben Sie in der Titelleiste einen Projektnamen ein.
2. Für ein Haus öffnen Sie das Register **Gebäude** und klicken auf **Neues Haus**. Für eine einzelne Heizzentrale geben Sie links im Register **Anlage** Erzeuger, Heizkreise und Raum ein.
3. Öffnen Sie die Produktdatenbank: Register **VDI 3805**, Schaltfläche **Produktdatenbank öffnen** oder **Hauptdatenbank**.
4. Ordnen Sie den Bauteilen Produkte zu, oder setzen Sie neue aus dem Register **Einfügen** ein.
5. Arbeiten Sie unten die Liste **Prüfung** ab, bis nur noch Punkte übrig sind, die Sie bewusst hinnehmen.
6. Sehen Sie die Liste **Kollisionen** durch und lösen Sie jeden Eintrag.
7. Geben Sie Zeichnungen, Modell, Listen und Bericht im Register **Import / Export** aus.

> Tipp: Das Programm startet immer mit einer vollständigen Beispielanlage oder mit Ihrem letzten Projekt. Sie können jeden Schritt sofort ausprobieren.

## Woher die Daten kommen
Das VDI DMS Kit (Microsoft Access) importiert und pflegt die Kataloge nach VDI 3805. Der Designer liest dessen Datenbanken nur. Es wird nichts hineingeschrieben, und nichts verlässt Ihren Computer.

> Achtung: Die Ergebnisse sind Werte einer Vorplanung. Das Programm ist nach keiner Norm zertifiziert. Vor der Ausführung muss eine Fachplanerin oder ein Fachplaner die Planung prüfen.

# Der Bildschirm {#screen}
In der Mitte steht die Zeichnung. Alles darum herum lässt sich einklappen.

![Der Bildschirm mit Menüband, linkem Bereich, Zeichnung, Eigenschaften und unterem Bereich](screen)

| Bereich | Wofür er da ist |
| Titelleiste | Projektname und Zeit der letzten Speicherung. Ein Klick auf die Zeit öffnet die Sicherungen. |
| Schnellzugriff | Öffnen, Speichern, Rückgängig und Wiederholen. In jedem Register sichtbar. |
| Menüband | Alle Werkzeuge, nach Registern sortiert. Der Pfeil rechts oder **Strg+F1** blendet es aus. |
| Linker Bereich | Anlage oder Haus (Daten des Projekts), Bauteile, Produkte (Suche in der Datenbank), Gruppen |
| Zeichnung | Schema, Grundriss, 3D, Isometrie, Von oben und Schnitt desselben Modells |
| Rechter Bereich | Eigenschaften der Auswahl. Ohne Auswahl eine Übersicht. Den linken Rand ziehen, um die Breite zu ändern. |
| Unterer Bereich | Prüfung, Kollisionen, Pumpen, Abgleich, Teilstrecken, Listen, Revisionen und Zusammenfassung |

## Kurzhilfe an der Maus
Lassen Sie die Maus auf einer Schaltfläche des Menübands ruhen. Die Kurzhilfe zeigt Name, Tastenkürzel und was die Schaltfläche tut. Ist sie grau, steht dort auch, was fehlt, zum Beispiel, dass Sie zuerst ein Objekt auswählen müssen. **F1** öffnet das Kapitel zum aktuellen Register.

![Die Kurzhilfe erklärt eine Schaltfläche und warum sie grau ist](tooltip)

## Bereiche einklappen und Fenster verschieben
- Der kleine Doppelpfeil im Kopf eines Bereichs klappt ihn zu einem schmalen Streifen ein. Ein Klick auf den Streifen holt ihn zurück.
- Überschriften mit Dreieck klappen einen Abschnitt ein. Das Programm merkt sich beides.
- Fenster wie die Produktauswahl bewegen Sie an der Titelleiste, um das Projekt dahinter zu sehen. **Eigenes Fenster** öffnet sie getrennt, zum Beispiel auf einem zweiten Bildschirm.
- Ein Doppelklick auf die Punkte in der Titelleiste setzt das Fenster wieder in die Mitte.

## Eine Auswahl für alles
Klicken Sie ein Teil im Schema, im Grundriss, in 3D oder in einer Tabelle an, und es ist überall ausgewählt.

> Tipp: Auf einem kleinen Bildschirm blenden Sie beim Zeichnen das Menüband mit **Strg+F1** aus und klappen den unteren Bereich ein.

# Projekte, Speichern und Sicherung {#home}
Register: **Start**. Jede Änderung wird sofort gespeichert. Sie müssen nie von Hand speichern, sollten aber einen Sicherungsordner einrichten.

![Das Register Start](rib-start)

| Schaltfläche | Was sie tut |
| Neu | Beginnt ein neues Beispielprojekt. Das vorige bleibt gespeichert. |
| Öffnen (Strg+O) | Öffnet eine Projektdatei (.ved.json). Das offene Projekt wird vorher gesichert. |
| Projektdatei speichern (Strg+S) | Schreibt das Projekt in eine Datei, zum Weitergeben oder Archivieren |
| Jetzt sichern | Legt eine Sicherung an, die bleibt, bis Sie sie löschen |
| Sicherungen, Projekte | Öffnet das Fenster mit den Sicherungen |
| Projekt bereinigen | Findet ungenutzte Daten und Reste, siehe unten |
| Rückgängig, Wiederholen (Strg+Z, Strg+Y) | Bis zu 100 Schritte |
| Löschen (Entf) | Entfernt die Auswahl |

## Das Fenster der Sicherungen
![Sicherungen und Projekte](backup)

- Die **automatische Sicherung** läuft, wenn sich etwas geändert hat: alle 5, 10, 15, 30 oder 60 Minuten, oder gar nicht. Voreingestellt sind 10 Minuten.
- **Aufbewahrt werden** die letzten 20 automatischen Sicherungen je Projekt und die letzte jedes Tages für 14 Tage.
- **Sicherungsordner:** Wählen Sie einen Ordner auf Ihrem Computer (Edge und Chrome). Ohne Ordner liegen die Sicherungen nur im Browser und verschwinden, wenn dessen Websitedaten gelöscht werden.
- **Wiederherstellen** holt eine Sicherung zurück. Der jetzige Stand wird vorher gesichert.
- **Alle Projekte in eine Datei** und **Archiv einlesen** bringen alles auf einen anderen Computer. Vorhandene Projekte werden nicht überschrieben.
- **Projekte in diesem Browser** listet alle Projekte zum Öffnen und Löschen. Beim Löschen bleibt eine Sicherung.

Nach einem Neustart fragt der Browser vielleicht erneut nach dem Zugriff auf den Ordner. Die Titelleiste zeigt dann, dass der Ordner nicht erreichbar ist. Öffnen Sie das Fenster und wählen Sie **Zugriff wieder erlauben**.

## Ein Projekt bereinigen
Klicken Sie am Ende eines Projekts auf **Projekt bereinigen**. Das Fenster nennt ungenutzte Daten, doppelte und verlorene Objekte und alte Stände, mit ihrem Speicherbedarf. Nichts ist angekreuzt, und nichts wird entfernt, bevor Sie es auswählen. Freigegebene Revisionen bleiben immer.

![Projekt bereinigen zeigt, was entfernt werden kann](purge)

> Richtig: Speichern Sie am Ende jedes Arbeitstags eine Projektdatei, und geben Sie jedem Stand, den Sie verschicken, eine eigene Revision.
> Falsch: Verlassen Sie sich nicht allein auf den Speicher des Browsers. Wer die Browserdaten löscht, löscht auch die Projekte darin.

# Gebäude: Räume und Geschosse {#building}
Register: **Gebäude**. Hier planen Sie ein Haus mit mehreren Geschossen. Rohre, Schema, 3D-Modell und Listen folgen aus den Grundrissen.

![Das Register Gebäude](rib-building)

## Ein Haus beginnen
1. Klicken Sie auf **Neues Haus**. Sie erhalten Keller, Erdgeschoss und zwei Obergeschosse, alle noch leer.
2. Geben Sie rechts Länge, Breite und Wanddicke ein. Alle Gebäudemaße sind Innenmaße.
3. Links hat jedes Geschoss die Schaltfläche **Höhen** für lichte Höhe und Decke. Dort können Sie Geschosse auch hinzufügen, umbenennen und entfernen.

## Räume zeichnen
1. Wählen Sie das Geschoss in der kleinen Liste neben der Zeichnung.
2. Wählen Sie die **Raumnutzung** und geben Sie einen **Raumnamen** ein.
3. Klicken Sie auf **Raum zeichnen** und ziehen Sie ein Rechteck auf. Beim Ziehen sehen Sie die Größe in Metern, und die Kanten rasten an Wänden und Räumen ein.
4. Das Werkzeug bleibt aktiv. Ändern Sie den Namen und zeichnen Sie den nächsten Raum. **Esc** beendet es.

![Ein Raum wird im Grundriss gezeichnet](drawroom)

Die Nutzung bestimmt die Raumtemperatur und den geschätzten Wärmebedarf je Quadratmeter. Ein Raum eines beheizten Hauses muss die Nutzung **Technikraum** haben: Dort steht der Verteiler.

Wählen Sie einen Raum aus, um Fläche und Wärmebedarf zu sehen. Ersetzen Sie die Schätzung durch den Wert der Heizlastberechnung nach DIN EN 12831.

![Der Grundriss des ersten Obergeschosses](floor1)

> Tipp: Arbeiten Sie vom Großen zum Kleinen: zuerst alle Räume, dann Türen und Fenster, dann Treppen, dann die Heizung, zuletzt die Produkte.
> Achtung: Überschneidet ein Raum einen anderen, lehnt das Programm ihn ab und nennt den Grund. Der Umriss des Hauses ist ein Rechteck.

## Geräte im Raum
**Waschmaschine**, **Trockner**, **Waschbecken**, **Gefrierschrank** und **Regal** rasten an der Wand ein, neben die Sie klicken. In der Kollisionsprüfung sind sie Hindernisse. Ihre Maße sind übliche Werte, keine Herstellerdaten. Geben Sie rechts die echten Maße ein.

# Türen, Fenster, Treppen und Garagen {#openings}
Register: **Gebäude**.

## Türen und Fenster
1. Wählen Sie einen Typ unter **Türen und Tore** oder **Fensterarten**, oder nehmen Sie die einfachen Schaltflächen **Tür** und **Fenster**.
2. Klicken Sie neben eine Wand. Zu kurze oder schon belegte Stellen lehnt das Programm ab. Haustüren, Hebe-Schiebetüren und Garagentore gehen nur in Außenwände.
3. Stellen Sie rechts Breite, Höhe, Brüstung, Anschlag und Sonnenschutz ein. Brandschutzklasse, Einbruchhemmung und U-Wert sind Ihre eigenen Angaben, kein Nachweis.
4. **Auf Mauermaß runden** setzt die Breite auf Schritte von 12,5 cm plus 1 cm.
5. Die Schaltfläche am Ende überträgt Maße und Daten auf alle Öffnungen desselben Typs.

![Eigenschaften eines Fensters](window)

Ziehen Sie eine Tür oder ein Fenster an der Wand entlang, um sie zu verschieben. **Öffnet zur anderen Seite** ändert die Seite einer Tür. **Entf** löscht die ausgewählte Öffnung.

Die **Türen- und Fensterliste** zeigt jede Öffnung mit Nummer, Räumen und Maßen und speichert sie als CSV. Die Prüfung meldet Öffnungen, die sich überschneiden oder höher als der Raum sind, und Aufenthaltsräume mit einer Fensterfläche unter 1/8 der Grundfläche.

![Die Türen- und Fensterliste](openings)

## Treppen
1. Wählen Sie eine Form: gerade, mit Podest, L oder U mit Podest, gewendelt oder Spindel.
2. Klicken Sie in den Raum, in dem die Treppe beginnt. Steigung, Auftritt und Anzahl der Stufen folgen aus der Geschosshöhe.
3. Ändern Sie rechts Breite, Richtung, Seite der Wendelung und Anzahl der Stufen.
4. Die **Treppenplanung** listet alle Treppen des Hauses mit Maßen und Prüfungen.

![Die Treppenplanung](stairs)

Die Öffnung in der Decke entsteht von selbst. Rohre weichen ihr aus, wo es einen Weg gibt, und die Kopfhöhe wird geprüft. Das ist kein statischer Nachweis, und es gilt die Bauordnung Ihres Landes.

> Tipp: Setzen Sie die Treppen vor den Heizkörpern. Dann finden die Rohre von Anfang an ihren Weg um die Treppenöffnungen.

## Garagen
**Neue Garage** beginnt ein eigenes Projekt in einer von vier Größen, mit Tor, Nebentür, Fenster, Stellplätzen, Licht, Steckdosen und Verteiler. Eine Garage hat keine Heizung. Ein Raum mit der Nutzung Technikraum oder ein Heizkreis ergänzt die Anlage.

![Eine Doppelgarage in 3D](garage)

Die Liste **Garage** ergänzt Teile wie Werkbank, Regale, Bodenablauf oder Torantrieb. Die Prüfung vergleicht jeden Stellplatz mit der Muster-Garagenverordnung: 5,00 m lang und je nach seitlichen Wänden 2,30 bis 2,50 m breit.

# Heizung im Haus {#heating}
Register: **Gebäude**, Gruppe **Heizung**.

## Die richtige Reihenfolge
1. **Steigeschacht:** Alle Rohre zu den anderen Geschossen laufen durch diese eine Stelle. Setzen Sie ihn in die Mitte des Hauses, und halten Sie ihn in jedem Geschoss frei.
2. **Warmwasserspeicher:** Klicken Sie auf einen Platz im Technikraum.
3. **Fußboden-Zone:** Wählen Sie den Rohrabstand und klicken Sie dann die Räume an. Jeder Klick ergibt eine Zone mit eigenem Kreis.
4. **Heizkreisverteiler:** Klicken Sie neben eine Wand, nahe bei den beheizten Räumen. Die Kreise erscheinen sofort.
5. **Heizkörper:** Wählen Sie Länge und Höhe und klicken Sie neben eine Wand. Ein guter Platz ist unter dem Fenster.
6. **Außeneinheit:** Klicken Sie neben das Haus. Die Wärmepumpe wird zum Splitgerät mit der Inneneinheit im Technikraum.

![Erdgeschoss mit sechs Zonen Fußbodenheizung](floorheat)

Nach jedem Klick sucht das Programm die Rohrwege neu.

## Armaturen, Sicherheit und Regelung
**Fehlendes ergänzen** setzt die üblichen Armaturen, Sicherheitsteile, Fühler, Stellantriebe, Entlüfter, Entleerungen und den Regler. Eine Meldung nennt jedes Teil. Vorhandenes bleibt unverändert, und ein einziges **Strg+Z** nimmt alles zurück.

![Fehlendes ergänzen nennt jedes neue Teil](missing)

Das Register **Regelung** unten ist die Liste für den Elektriker: Kennzeichen, Raum, Signal und ein Vorschlag für die Leitung.

## Sind die Heizkörper groß genug?
Ordnen Sie den Heizkörpern ein Produkt zu. Das Programm rechnet die Leistung des Herstellers auf Ihre Vorlauftemperatur um. Ist ein Heizkörper zu klein, nennt eine Warnung den Raum. Wählen Sie unter **Baulänge aus dem Katalog** einen längeren.

> Richtig: Prüfen Sie jeden Heizkörper neu, wenn Sie die Vorlauftemperatur senken. Bei einer Wärmepumpe ist das der häufigste Fehler.
> Falsch: Bestellen Sie kein Material, solange die Stückliste noch Platzhalter zeigt.

**Baulänge nach Bedarf** in den Eigenschaften eines Heizkörpers nimmt die kürzeste Baulänge des Katalogs, die den Wärmebedarf bei den Temperaturen des Heizkreises deckt. Sind mehrere Heizkörper gewählt, gilt es für alle.

# Anlagendaten und Auslegungsregeln {#system}
Das Register **Anlage** im linken Bereich enthält die Eingaben für die Anlage. Nach jeder Eingabe werden Netz, Nennweiten, Schema, 3D-Modell und Prüfung neu berechnet.

![Die Anlagendaten im linken Bereich](system)

## Erzeugung
- **Erzeuger:** Wärmepumpe, Heizkessel oder Fernwärme, mit Leistung, Vorlauftemperatur und Spreizung.
- **Druckverlust:** der Wert aus dem Datenblatt. Er steht auf „Fehlt“, bis Sie ihn eingeben. Das Programm erfindet keinen, und bis dahin ist die Förderhöhe der Pumpe unvollständig.
- **Entkopplung:** hydraulische Weiche oder Pufferspeicher. Beim Speicher geben Sie den Inhalt ein.

## Heizkreise
Die Schaltflächen mit dem Pluszeichen ergänzen Heizkörper, Fußbodenheizung, Lüftungsgerät, Gebläsekonvektoren oder Trinkwassererwärmung. Klicken Sie einen Kreis an, um ihn rechts zu bearbeiten: Name, Art der Verbraucher, Vorlauf- und Rücklauftemperatur, Rohrführung, Verbraucher und Platz am Verteiler. Ein Mischventil ist nötig, wenn der Kreis kälter ist als der Verteiler. Die Prüfung sagt es Ihnen.

## Regeln für die Auslegung
| Regel | Bedeutung |
| Rohr | Stahl EN 10255 / 10220 oder Kupfer EN 1057 |
| Rohrreibung max. | Höchste Rohrreibung in Pa/m. Das Programm nimmt die kleinste Nennweite, die diesen Wert und die Geschwindigkeit einhält. |
| Geschwindigkeit | Höchste Geschwindigkeit in m/s |
| Dämmung | Dicke in mm, für 3D und die Kollisionsprüfung |
| Mindestabstand | Abstand in mm zwischen Teilen des Verteilers. Er ändert die Rohrführung. |

## Raum der Heizzentrale
Für eine einzelne Heizzentrale geben Sie Länge, Tiefe und Höhe in Metern ein. Ein Unterzug lässt sich unter der Decke ergänzen. Die Kollisionsprüfung berücksichtigt Unterzüge und Wände. Im Haus folgt der Raum aus dem Grundriss.

> Tipp: Warmwasser hat meist Vorrang vor der Heizung. Dann addiert das Programm seine Leistung nicht zur Heizlast. Vergleichen Sie die Leistung des Erzeugers mit der Last bei Ihrer Auslegungstemperatur.

# Schema und Bauteile {#schematic}
Das Schema zeigt das ganze Netz, Vorlauf rot und Rücklauf blau. Das Mausrad vergrößert, Ziehen am Hintergrund verschiebt das Bild, und **F** zeigt alles.

![Das Schema des Hauses](schematic)

## Werte ablesen
Klicken Sie ein Bauteil oder ein Rohr an. Rechts stehen Volumenstrom, Temperatur, Druckverlust, Lage und Größe. Eine Marke sagt, woher ein Wert kommt:
| Marke | Bedeutung |
| Berechnet | Folgt aus Ihren Eingaben |
| Schätzung | Allgemeiner Wert, zum Beispiel für Bögen und T-Stücke |
| Katalogwert | Kommt aus dem zugeordneten Produkt |
| Fehlt | Ein nötiger Wert wurde noch nicht eingegeben. Ergebnisse, die davon abhängen, tragen ein „>“. |

## Bauteile einsetzen und ändern
- **Einsetzen:** Öffnen Sie links das Register **Bauteile** und ziehen Sie ein Bauteil auf ein Rohr. Oder klicken Sie es an und dann ein markiertes Rohr. **Esc** bricht ab.
- **Nennweite:** automatisch oder von Hand festgelegt.
- **Eigene Werte:** Ihr eigener Kvs- oder Zeta-Wert, solange kein Produkt zugeordnet ist. Ein leeres Feld bedeutet automatisch.
- **Bezeichnung:** ein kurzer Name wie MV-01. Er ersetzt den Standardnamen in den Listen.
- **Gegen Fließrichtung eingebaut** dreht das Bauteil um.
- **Typ ändern** im Kontextmenü macht aus einem Bauteil ein anderes, zum Beispiel aus einem Kessel eine Wärmepumpe.
- **Entf** nimmt ein Bauteil heraus. Das Rohr schließt sich wieder.

> Achtung: Ordnen Sie das Produkt erst zu, wenn der Typ stimmt. Solange ein Produkt zugeordnet ist, ist der Typ gesperrt.

# VDI 3805: Kataloge und echte Produkte {#vdi}
Register: **VDI 3805**. Ein zugeordnetes Produkt ersetzt die Schätzwerte eines Bauteils durch die Werte des Herstellers: Kvs, Nennweite, Nenndruck, Temperaturgrenzen, Maße und Form.

![Das Register VDI 3805](rib-vdi)

## Die Produkte öffnen
| Was Sie haben | Was Sie tun |
| Hauptdatenbank (.vedcat) | Auf **Produktdatenbank öffnen** klicken und die Datei wählen. Sie wird gespeichert und bei jedem Start wieder geladen. |
| Eine Datenbank des Kits (.accdb) | Auf **Produktdatenbank öffnen** klicken. Sie wird allein verwendet und nach jedem Start neu geöffnet. |
| Mehrere Datenbanken des Kits | Alle auf einmal auswählen. Sie werden zur Hauptdatenbank vereint. |

Sie können die Dateien auch in das Fenster ziehen. Schon zugeordnete Produkte bleiben auch ohne Datenbank im Projekt.

## Produktgruppen
![Die Hauptdatenbank mit ihren Produktgruppen](maindb)

Die Kataloge sind in zehn Produktgruppen sortiert. Kreuzen Sie im Fenster **Hauptdatenbank** die Gruppen an, die das Projekt braucht. Nur diese werden geladen und durchsucht. So braucht das Programm weniger Speicher, und die Listen bleiben kurz.
| Gruppe | Blätter der VDI 3805 |
| Wärmeerzeuger und Wärmepumpen | 3, 22 |
| Speicher und Solar | 19, 20 |
| Heizkörper und Konvektoren | 6 |
| Flächenheizung und Verteiler | 18, 32 |
| Heizungsarmaturen | 2 |
| Pumpen | 4 |
| Lüftung und Brandschutz | 5, 14, 16, 23, 35 |
| Trinkwasser und Sanitär | 17, 21 |
| Rohre und Formstücke | 29 |
| Regelung und Allgemeines | 24, 99 |

- Die Auswahl wird im Projekt gespeichert. Ein neues Projekt beginnt mit allen Gruppen.
- **Nur verwendete** behält die Gruppen der schon zugeordneten Produkte.
- Ein Klick auf ein graues Blatt im Menüband schaltet seine Gruppe ein.
- **Nur Projektgruppen speichern** schreibt eine kleinere .vedcat-Datei, zum Beispiel für Kolleginnen und Kollegen.

## Ein Produkt zuordnen
1. Wählen Sie ein Bauteil aus. Für mehrere gleiche nehmen Sie zuerst **Ähnliche auswählen** oder **Gleiches Produkt**.
2. Drücken Sie **T**, oder wählen Sie **Produkt zuordnen** im Kontextmenü.
3. Grenzen Sie die Liste ein: Hersteller, Katalog, Artikelnummer, **DN** und **PN**. Die Zahl neben jeder Größe nennt die Anzahl der Produkte.
4. Sehen Sie sich Form und Daten an und klicken Sie auf die Schaltfläche zum Zuordnen.

![Produkte zuordnen, mit Filtern für DN und PN](assign)

Das Fenster bleibt neben der Zeichnung offen. Verdeckt es das Projekt, ziehen Sie es an der Titelleiste weg. Rechts stehen danach alle technischen Daten des Produkts, mit Quelldatei und Datum. **Produktzuordnung entfernen** nimmt es wieder weg.

Ein Filter blendet Produkte aus, deren Katalog keine DN oder PN nennt. Das Fenster sagt, wie viele das sind. **Filter aufheben** zeigt sie wieder.

## Anschlüsse des Produkts
Die Rohre enden an den Anschlüssen des zugeordneten Produkts. Ein Erzeuger mit mehreren Anschlüssen zeigt eine Warnung: Der Katalog sagt nicht, was wo fließt. Wählen Sie Vorlauf und Rücklauf in den Eigenschaften.

## Darstellung der Produkte
| Schaltfläche | Gezeichnete Form |
| Symbol | Vereinfachter Körper, die schnellste Wahl |
| Grob [970.02] (Taste G) | Grobe Geometrie des Herstellers |
| Fein [970.03] (Taste D) | Feine Geometrie des Herstellers |
Liefert ein Hersteller nur eine Stufe, wird diese gezeichnet.

> Tipp: Arbeiten Sie mit **Symbol** oder **Grob**. Schalten Sie nur für Bilder und zum Prüfen des Platzes um ein Gerät auf **Fein**.

# Neue Produkte einfügen {#insert}
Register: **Einfügen**, oder die Taste **I**. Eine Schaltfläche je Blatt der VDI 3805, sortiert nach Heizung, Lüftung, Sanitär und Regelung.

![Das Register Einfügen](rib-insert)

## Ein Produkt setzen
- **In ein Rohr:** Armaturen und Pumpen kommen in das Rohrnetz. Klicken Sie auf **Einfügen** und dann auf ein markiertes Rohr im Schema. Klicken Sie stattdessen ein Bauteil derselben Art an, bekommt dieses das Produkt.
- **Als Erzeuger:** Wärmeerzeuger und Wärmepumpen können der Erzeuger der Anlage werden.
- **Frei im Raum:** Alles andere steht frei. Wählen Sie die Befestigung: auf dem Boden, an der Wand oder an der Decke. Bewegen Sie die Maus an den Platz und klicken Sie. **R** dreht um 90° im Uhrzeigersinn, **Umschalt+R** dagegen, **Esc** beendet das Setzen.

![Das Produktfenster mit Vorschau und Filtern](insertwin)

Freie Produkte erscheinen in 3D, Grundriss, Stückliste, IFC und Kollisionsprüfung. An der Berechnung nehmen sie nicht teil. Rohre zu ihnen legen Sie mit **Verbinden**, siehe das Kapitel über Auswählen und Verschieben.

Die meisten Heizkörper (Blatt 6) sind in den Katalogen nur durch Formeln beschrieben. Sie werden als Quader aus Höhe, Tiefe und gewählter Länge gezeichnet.

# Auswählen, verschieben, verbinden {#modify}
Register: **Ändern**. Diese Werkzeuge gelten für freie Produkte und für Bauteile der Anlage. Kopieren, Spiegeln und Array gibt es nur für freie Produkte.

![Das Register Ändern](rib-modify)

## Auswählen
| Aktion | Ergebnis |
| Klick | Wählt ein Objekt aus |
| Strg+Klick oder Strg+Rechtsklick | Nimmt ein Objekt in die Auswahl auf oder heraus |
| Strg+Klick, Umschalt+Klick auf Zeilen einer Liste | Im unteren Bereich: sammelt einzelne Zeilen oder alle Zeilen dazwischen, zum Beispiel zehn Fühler, die dasselbe Produkt bekommen |
| Fenster | Nach rechts gezogen: nur was ganz darin liegt. Nach links gezogen: auch was das Fenster berührt. |
| Ähnliche auswählen | Alle Objekte desselben Typs |
| Gleiches Produkt | Alles mit demselben Produkt |
| Ganzer Kreis | Alle Bauteile desselben Heizkreises |
| Strg+A | Alles |
| Esc | Beendet das Werkzeug und hebt dann die Auswahl auf |

Das zuerst gewählte Objekt ist der Bezug für das Ausrichten und für feste Abstände. Klicken Sie rechts in der Liste ein anderes an, um es zum Bezug zu machen.

## Verschieben und kippen
- **Ziehen verschiebt** ist eingeschaltet. Ziehen Sie ein Bauteil in 3D oder im Grundriss. Nur dieses Bauteil bewegt sich, und seine Rohre folgen.
- Halten Sie in 3D beim Ziehen **Umschalt** gedrückt, um nur nach oben oder unten zu verschieben.
- Die **Pfeiltasten** verschieben um den Rasterschritt, mit **Umschalt** um 1 cm. **Bild auf** und **Bild ab** ändern die Höhe.
- **K** kippt ein Bauteil am Rohr.
- **Um Wert** verschiebt um genaue Maße. **Punkt auf Punkt** nimmt einen Punkt am Objekt und dann das Ziel.
- **Automatische Lage** setzt ein Bauteil an den Platz zurück, den das Programm gewählt hat.

![Mehrere Bauteile sind ausgewählt und werden zusammen verschoben](moved)

## Drehen
Alle Richtungen gelten von oben gesehen. Mehrere Objekte drehen sich gemeinsam um die Mitte der Auswahl.
| Werkzeug | Was es tut |
| 90° rechts drehen (**R**) | Eine Vierteldrehung im Uhrzeigersinn |
| 90° links drehen (**Umschalt+R**) | Eine Vierteldrehung gegen den Uhrzeigersinn |
| Um Winkel drehen | Ihr eigener Winkel, in beide Richtungen, mit Vorschau |
| Winkel mit Pfeil links und rechts in den Eigenschaften | Winkel eingeben, dann die Seite anklicken |
| Richtung in den Eigenschaften | Setzt die Richtung eines freien Produkts, von 0 bis 360° |

Freie Produkte dürfen jeden Winkel haben, zum Beispiel 12,5°. Bauteile am Rohr drehen sich in Schritten von 90°, weil ihre Rohre rechtwinklig laufen. Kollisionsprüfung, Grundriss und Ausgaben verwenden die echte Richtung. Freiräume um ein gedrehtes Produkt werden mit dem Quader um seine Ecken geprüft.

> Achtung: Ein Rohr verlässt ein gedrehtes Produkt in der Wandrichtung, die seinem Anschluss am nächsten liegt.

Heizkörper, Fußboden-Zonen und Geräte eines Hauses gehören zu ihren Räumen. Verschieben Sie sie im Grundriss.

## Fang
Schalten Sie ein, woran ein Objekt beim Ziehen einrastet: **Objekte**, **Wände** oder **Raster**, mit dem Schritt daneben.

## Bauteile verbinden
1. Wählen Sie zwei oder mehr Bauteile aus, zum Beispiel mit **Strg** und der rechten Maustaste.
2. Klicken Sie mit rechts und wählen Sie **Verbinden**, oder nehmen Sie die Schaltfläche im Register **Ändern**.

Das Programm legt Rohre zwischen die Anschlüsse, um andere Teile herum. Ein einzelnes ausgewähltes Produkt wird mit der Anlage verbunden. Angenommene Anschlussstellen sind markiert. Diese Rohre stehen in der Stückliste, aber nicht in der Berechnung des Druckverlusts.

![Verbinden legt die Rohre zwischen ausgewählte Produkte](connect)

## Ausrichten, verteilen, vervielfältigen
- **Ausrichten:** Wählen Sie eine Kante oder eine Mittellinie. Das erste Objekt bleibt stehen.
- **Verteilen:** gleiche lichte Abstände zwischen drei oder mehr Objekten.
- **Array:** Reihen, Spalten und Lagen, oder ein Kreis. Die Anzahl zählt das Original mit.
- **Symmetrie:** spiegelt an einer Ebene, zum Beispiel an der Raummitte.
- **Spiegeln:** spiegelt an einer Linie, die Sie mit zwei Klicks zeichnen. Halten Sie beim zweiten Klick **Strg**, um das Original zu verschieben.

Eine Vorschau zeigt das Ergebnis, bevor Sie es anwenden.

> Achtung: Spiegeln ändert Lage und Richtung, nicht das Produkt. Linke und rechte Ausführungen sind eigene Artikel und müssen getrennt gewählt werden.

## Gruppen
| Art | Bedeutung |
| Gruppe | Objekte, die gemeinsam ausgewählt und verschoben werden |
| Untergruppe | Eine Gruppe in einer Gruppe |
| Bündel | Eine feste Einheit. Ihre Teile lassen sich nicht einzeln verschieben, und in IFC wird sie eine Baugruppe. |
**Auflösen** entfernt die Gruppe und behält die Objekte. **Liste** zeigt alle Gruppen im linken Bereich.

# Dach und Solar {#roof}
Register: **Dach und Solar**. Es setzt ein Dach auf das Haus, verlegt Felder für Photovoltaik und Solarthermie, verbindet die Kollektoren mit dem Speicher und prüft das Dach auf Kollisionen.

![Das Register Dach und Solar](rib-roof)

## Ein Dach aufsetzen
1. Klicken Sie auf eine Dachform: Flachdach, Pultdach, Satteldach, Walmdach, Krüppelwalmdach, Zeltdach oder Mansarddach. Ein Klick auf eine andere Form ändert das Dach.
2. Unter **Maße, Tragwerk** stellen Sie Neigung, Firstrichtung, Überstand, Aufbau sowie Querschnitte und Abstände der Hölzer ein.
3. Sehen Sie das Ergebnis mit **Dachplan** oder **Dach in 3D** an. **Deckung geschlossen** verdeckt die Sparren.
4. **Dachfenster**, **Schornstein** und **Dunstrohr** setzen Sie mit einem Klick in den Dachplan. **Sparren im Weg auswechseln** schafft die Öffnung im Tragwerk.

![Das Dach mit Tragwerk und Solarfeldern](roof3d)

## Standort und Sonne
Geben Sie Breite und Länge des Standorts ein, auf der Nord- oder Südhalbkugel, und die Himmelsrichtung des Plans. Das Programm zeigt den Lauf der Sonne, die beste Neigung und Ausrichtung und die Einstrahlung auf jede Dachfläche im Vergleich zur besten Fläche.

![Standort, Lauf der Sonne und beste Neigung](sun)

> Tipp: Südlich des Äquators steht die Mittagssonne im Norden. Geben Sie eine negative Breite ein, und das Programm dreht seine Vorschläge um.

## Module und Kollektoren verlegen
- Von Hand: Wählen Sie Reihen, Spalten und die lange Seite, klicken Sie auf **Photovoltaik** oder **Solarthermie** und dann in den Dachplan. Ein Feld verschieben Sie durch Ziehen.
- **Automatisch verlegen** füllt eine Dachfläche oder alle geeigneten. Der Abstand zu Rand, Schornsteinen und Fenstern bleibt gewahrt. Auf Flachdächern stehen die Reihen so weit auseinander, dass es auch am kürzesten Tag des Jahres genügt.
- In den Eigenschaften eines Felds nimmt ein Klick auf einen einzelnen Platz ein Modul heraus oder setzt es zurück.
- **PV-Stränge** ermittelt die Module je Strang aus den Spannungen von Modul und Wechselrichter. Geben Sie diese aus den Datenblättern ein.

![Dachplan mit Modulen und Kollektoren](roofplan)

Der PV-Ertrag ist eine Schätzung aus Klimadaten. Berge, Bäume und Nachbarhäuser sind nicht enthalten.

## Kollektoren mit dem Speicher verbinden
**Mit Speicher verbinden** führt Vorlauf und Rücklauf durch Dach und Schacht zu einer Solarstation und zum Warmwasserspeicher. Wählen Sie den Glykolanteil und den Volumenstrom je m². Das Programm legt das Rohr aus und berechnet seinen Druckverlust. Die Verluste von Kollektor, Wärmetauscher und Station geben Sie aus den Datenblättern ein. Bis dahin ist die nötige Förderhöhe nur ein Mindestwert.

![Der Solarkreis vom Dach zum Speicher](solarloop)

## Technik auf dem Flachdach
**Dach belegen** stellt die Technik eines größeren Gebäudes auf sein Flachdach: die Außeneinheiten der Wärmepumpen in einer Reihe, ein Lüftungsgerät am Schachtkopf, Photovoltaik auf den freien Flächen und Kollektoren mit Anschluss an den Warmwasserspeicher.

1. Wählen Sie das Flachdach. Automatisch geht es ab 24 × 12 m. Auf kleineren Dächern platzieren Sie die Teile einzeln.
2. Klicken Sie auf **Dach belegen** und haken Sie an, was Sie brauchen: Wärmepumpen, Lüftungsgerät, PV, Kollektoren.
3. Lesen Sie die Werte in den Eigenschaften: Geräte, Luftmengen, Module, Kollektorfläche, Stützen und Laufwege.
4. Ziehen Sie ein Gerät im Dachplan, um es zu verschieben. Rohre, Kanäle und Stützen folgen.
5. Lesen Sie die Kollisionsprüfung. Ein Gerät oder Feld auf einem Laufweg ist eine eigene Meldung.

![Wärmepumpen, Lüftungsgerät, PV und Kollektoren auf dem Dach](roofplant)

- Die Geräte stehen auf Rahmen 0,4 m über der Deckung. Rohre laufen auf Dachstützen zum Schachtkopf und im Schacht nach unten.
- Gibt es auch ein Gerät im Untergeschoss, versorgt es Untergeschoss und Erdgeschoss. Das Dachgerät versorgt die Geschosse darüber.
- Die Photovoltaik deckt einen Teil des Stroms der Wärmepumpen. Im Winter, wenn der Wärmebedarf am größten ist, ist der Ertrag am kleinsten.

> Tipp: Fragen Sie den Tragwerksplaner nach den Lasten der Geräte und der Beschwerung, und prüfen Sie Wind, Schall, Blitzschutz und Absturzsicherung. Das Programm berechnet sie nicht.

> Falsch: Bestellen Sie nicht nach den Platzhaltermaßen. Ordnen Sie die echten Produkte zu und prüfen Sie die Kollisionen noch einmal.

## Kollisionsprüfung des Dachs
| Geprüft | Gemeldet als |
| Rohre, Bauteile und Produkte in Sparren, Pfetten, Deckung oder Modulen | Harte Kollision, oder weiche bei zu wenig Abstand |
| Dachfenster und Schornsteine in Sparren, Pfetten oder Kehlbalken | Harte Kollision, bis die Sparren ausgewechselt sind |
| Module auf Fenstern, Schornsteinen, Dunstrohren oder anderen Modulen | Harte Kollision |
| Module über den Rand hinaus oder zu nah daran | Eigene Meldung in der Prüfung |

> Falsch: Nehmen Sie die Holzquerschnitte nicht als Statik. Sie sind Startwerte für die Koordination.

# Elektro und Automation {#electric}
Register: **Elektro und Automation**. Es umfasst Steckdosen, Schalter, Leuchten, Verteiler, Gebäudeautomation, Sicherheit, Kameras und das Datennetz.

![Das Register Elektro und Automation](rib-electric)

1. **Räume ausstatten** setzt Steckdosen, Schalter, Leuchten, Datendosen und Rauchmelder nach der Nutzung der Räume. Die Anzahlen sind Startwerte.
2. Setzen Sie einen **Hauptverteiler**, und bei Bedarf einen **Netzwerkschrank** und eine **Automationsstation**.
3. Ergänzen Sie einzelne Teile aus den Listen. Kameras zeigen ihr Blickfeld.
4. Lesen Sie die Ergebnisse im unteren Bereich.

![Elektroteile im Grundriss](electric)

| Liste | Inhalt |
| Stromkreise | Last, Sicherung, Leiterquerschnitt, Länge und Spannungsfall jedes Stromkreises |
| Datenpunkte | Eingänge und Ausgänge der Gebäudeautomation, mit Art und Station |
| Leitungen | Daten- und Steuerleitungen mit ihren Längen |

**Elektroplanung** enthält die Einstellungen und zeigt, welchen Funktionen der Gebäudeautomation noch ein Teil fehlt. Auch Speicherdauer der Videos, Datenmenge und Netzwerkanschlüsse werden dort berechnet.

![Stromkreise mit Leiterquerschnitt und Spannungsfall](circuits)

> Achtung: Das ist eine Vorplanung. Kurzschlussstrom, Selektivität, Abschaltzeiten, Erdung und Blitzschutz werden nicht berechnet. Eine Elektrofachkraft muss sie prüfen.

# Trassen: Lüftung, Sprinkler, Kabelrinnen und Abhängungen {#services}
Reiter: **Trassen und Lüftung**. Er verlegt Luftkanäle, Sprinklerleitungen, Wasserleitungen und Kabelrinnen, hängt sie von der Decke ab und prüft sie gegeneinander. Derselbe Reiter beginnt ein ganzes Bürogebäude.

![Der Reiter Trassen und Lüftung](rib-services)

## Ein Bürogebäude beginnen
1. Klicken Sie auf **Bürogebäude**.
2. Geben Sie die Zahl der Obergeschosse (1 bis 12), die Breite eines Büros und die Zahl der Wärmepumpen in der Kaskade ein.
3. Lassen Sie **Heizung**, **Trassen** und **Einrichtung** eingeschaltet, oder schalten Sie ab, was Sie selbst planen.
4. Liegt im jetzigen Projekt eine importierte Zeichnung, nimmt **Importierte Zeichnung unter das Erdgeschoss übernehmen** sie mit.
5. Klicken Sie auf **Gebäude anlegen**. Das jetzige Projekt bleibt gespeichert.

![Das Fenster für ein neues Bürogebäude](office)

| Geschoss | Räume |
| Untergeschoss | Tiefgarage, Lager, Verpackung, Technikraum Heizung, Lüftungszentrale, Löschanlage, Elektroraum |
| Erdgeschoss | Konferenzsaal, Empfang, Büros, Technikraum, Serverraum, getrennte WCs; 24 Zonen Fußbodenheizung |
| Obergeschosse | je 24 Büros, Besprechung, Kopierraum, Technikraum, getrennte WCs; zwei Heizkörper je Geschoss |

> Achtung: Das Gebäude ist ein Vorentwurf. Ab etwa 22 m bis zum obersten Fußboden gilt ein Gebäude in Deutschland als Hochhaus und braucht ein eigenes Brandschutzkonzept. Die oberen Büros haben im Vorentwurf keine Heizung; die Prüfung weist darauf hin.

Auch ein einzelnes Geschoss lässt sich wiederholen: Im Fenster **Haus** übernimmt **Geschoss mit allem übernehmen** Räume, Türen, Fenster, Geräte, Elektroteile und Trassen vom Geschoss darunter. Die Raumnummern folgen dem Geschoss.

## Trassen eines Geschosses verlegen
1. Klicken Sie auf **Trassen planen** und wählen Sie rechts das Geschoss.
2. Kreuzen Sie Lüftung, Sprinkler, Kabelrinnen oder Wasser an. Was schon da ist, trägt den Zusatz **geplant**.
3. Klicken Sie auf **Geschoss planen**, danach auf **Steigleitungen** für den Schacht. Darunter steht, was verlegt wurde und warum ein Raum ausgelassen ist.
4. **Entfernen** nimmt ein Gewerk des Geschosses wieder weg. So planen Sie es mit anderen Regeln neu.

![Automatisch verlegen und die Regeln dazu](services)

Die Trassen folgen dem Flur in Schichten: oben die Kanäle, darunter die Querungen, unten die Kabelrinnen. Starkstrom und Daten haben getrennte Rinnen. Serverraum und Elektroräume bekommen keine Sprinkler, weil Wasser dort schadet.

## Eine Leitung von Hand zeichnen
1. Wählen Sie Art, Größe und System. Lassen Sie **Höhe** leer für eine Leitung unter der Decke, oder geben Sie die Höhe der Achse über dem Fußboden ein.
2. Klicken Sie auf **Leitung zeichnen** und danach die Punkte im Grundriss an. Die Leitung knickt rechtwinklig ab.
3. Doppelklick, **Eingabetaste** oder rechte Maustaste legt sie an. **Esc** beendet das Werkzeug.
4. Zum Verschieben ziehen Sie die Leitung im Grundriss. In den Eigenschaften ändern Sie Größe, Dämmung und jeden Punkt oder verschieben sie um einen Schritt, auch nach oben und unten.

Sprinkler, Auslässe, Ventile, Sanitärteile und Möbel stehen in den Listen des Menübands: Teil wählen, dann im Grundriss klicken.

## Abhängungen und Durchführungen
Das Programm setzt die Abhängungen selbst und berechnet sie nach jeder Änderung neu.

- Ein einzelnes kleines Rohr hängt an einer Stange, alles andere an einer Traverse aus Schiene und zwei Stangen.
- Jedes Gewerk hat eine eigene Traverse: Rohre mit Rohren, Rinnen mit Rinnen, Kanäle mit Kanälen. **Rohre und Rinnen gemeinsam an einer Traverse** in den Regeln erlaubt die Mischung.
- Eine Stange geht nie durch ein Rohr, einen Kanal oder eine Rinne. Ist innerhalb von 0,6 m kein Platz frei, wird die Abhängung markiert und in der Prüfung genannt.
- Rohre tragen Schilder mit System, Größe und Fließrichtung in der Farbe des Systems.
- Wo eine Leitung durch eine Wand oder Decke geht, steht eine Durchführung in der Liste.

![Traversen im Flur](hangers)

| Liste | Inhalt |
| Trassen | Geschoss, System, Größe, Länge, Höhe und Durchfluss jeder Leitung |
| Abhängungen | Was eine Abhängung trägt, Breite der Traverse, Länge der Stangen, Last je Stange |

> Achtung: Abstände, Lasten, Fläche je Sprinkler und Luftgeschwindigkeiten sind Startwerte des Programms. Sie sind weder Normwerte noch ein statischer oder hydraulischer Nachweis. Die Fachplanung legt sie für das Projekt fest.

# Lüftung und Raumklima {#hvac}
Das Register **Lüftung und Klima** plant Raumklimageräte, Raumregler und Luftkanäle. Die Eigenschaften rechts beginnen mit den Summen des Gebäudes: Räume mit Kühllast, Last, Innengeräte, Außeneinheiten und Räume mit Raumregler.

![Register Lüftung und Klima](hvac)

## Raumklima eines Geschosses planen
1. Auf **Lüftung und Klima planen** klicken und rechts das Geschoss wählen.
2. **Geschoss planen** oder **Alle Geschosse** für das ganze Gebäude. Jeder Raum mit Kühllast bekommt Geräte nach Fläche und Nutzung: Deckenkassetten bei abgehängter Decke, sonst Wandgeräte.
3. Neben der Tür wird ein Raumregler gesetzt. In einem Gebäude mit Flur werden auch die Kältemittel- und Kondensatleitungen verlegt. Das Kondensat läuft zu einer Abwasserleitung.
4. **Außeneinheiten aufs Dach** setzt je Geschoss eine Außeneinheit auf das Flachdach und führt die Kältemittelleitungen durch den Schacht. Ohne Flachdach setzen Sie die Außeneinheiten einzeln neben das Haus.
5. Die Tabelle **Räume** zeigt Last, Geräte, Luft und Regler jedes Raums. Die Liste **Raumklima** unter der Zeichnung enthält alle Geschosse.

> Tipp: Ein Gerät, das Sie von Hand setzen, bekommt die Größe, die sein Raum noch braucht. Die Leistung ändern Sie danach in den Eigenschaften des Geräts.

## Regeln für die Größen
Unter **Kühllast je Nutzung** tragen Sie die Last in W/m² für jede Raumnutzung ein. **Gleichzeitig in Betrieb** macht die Außeneinheit kleiner als die Summe ihrer Innengeräte.

> Achtung: Die Lasten je m² sind eigene Startwerte für den Vorentwurf. Sie ersetzen weder die Kühllastberechnung nach VDI 2078 noch die Auslegung des Herstellers. Die Geräte sind Platzhalter ohne Herstellerdaten.

Die Prüfung auf Räume ohne Heizfläche zählt einen Raum als beheizt, wenn seine Klimageräte ihn heizen können. Das Gerät heizt dann mit Strom über die Außeneinheit und gehört nicht zu den Heizkreisen.

# Kabeltrassen {#trays}
Das Register **Kabeltrassen** baut Trassen für Starkstrom, Daten und Automation ein und zeigt, wie voll sie sind.

![Register Kabeltrassen mit System und Füllgrad](trays)

## System wählen
| Eingabe | Bedeutung |
|---|---|
| Bauart | gelochte Kabelrinne, Kabelleiter, Gitterrinne oder Kabelkanal mit Deckel |
| Breite Starkstrom, Breite Daten | 100 bis 600 mm, gilt für die nächste automatische Planung |
| Seitenhöhe | 35 bis 110 mm |
| Füllgrad höchstens | Grenze für die Prüfung, in Prozent des Querschnitts |
| Starkstrom zu Daten | Abstand der beiden Trassen |
| Abhängung höchstens | größter Abstand der Abhängungen |

**Bauart für alle Trassen übernehmen** ändert die Bauart der vorhandenen Trassen. Ihre Größe bleibt.

## Trassen einbauen
1. Auf **Kabeltrassen planen** klicken, das Geschoss wählen und **Geschoss planen** oder **Alle Geschosse** klicken. Starkstrom und Daten liegen im Flur unter den Kanälen, mit Abhängungen.
2. **Steigtrassen** verbindet die Geschosse durch den Schacht.
3. **Starkstrom**, **Daten** und **Automation** im Menüband zeichnen eine Trasse von Hand: Punkte im Grundriss anklicken, ein Doppelklick beendet den Verlauf.
4. Die Kollisionsprüfung erfasst Trassen und Abhängungen.

## Füllgrad
Die Tabelle **Füllgrad** zählt die Stromkreise und Leitungen des Projekts am vollsten Querschnitt jeder Trasse und schlägt eine Breite vor. **Breite übernehmen** trägt sie ein. Brandmelder, Handmelder und Sirenen zählen als Ringleitungen mit bis zu 60 Teilen.

> Achtung: Die Kabeldurchmesser sind eigene Annahmen. Reserve, Erwärmung der Kabel und Brandlast prüft die Elektroplanung.

# Brandschutz {#firesafe}
Das Register **Brandschutz** zeigt Brandabschnitte und Rettungswege im Grundriss und setzt die Teile, die dazugehören.

![Register Brandschutz mit Rettungswegen](firesafe)

## Ein Geschoss planen
1. Auf **Brandschutz planen** klicken und das Geschoss wählen.
2. Wählen, was geplant wird: Rettungszeichen und Fluchtpläne, Sicherheitsleuchten, Brandmeldeanlage, Feuerlöscher, Feuerwiderstand der Türen.
3. **Geschoss planen** oder **Alle Geschosse** klicken. Ergänzt wird nur, was fehlt. Vorhandene Teile und Türangaben bleiben.
4. **Sprinkler planen** verlegt Sprinklerleitungen und Sprinkler des Geschosses.

**Rettungswege zeigen** schaltet Abschnitte, Wege und Brandschutzklappen in allen Ansichten und Exporten ein und aus.

## Rettungswege
Das Programm sucht den kürzesten Weg von der entferntesten Ecke jedes Raums zu einem Treppenraum oder zu einer Tür ins Freie. Der Weg führt durch die Türen und um Wände herum. Möbel werden nicht berücksichtigt. Die Tabelle zeigt je Geschoss die Zahl der Ausgänge, den längsten Weg, den längsten Weg zu einem Feuerlöscher und die Räume ohne Melder. Die Liste **Rettungswege** zeigt jeden Raum.

## Brandabschnitte
**Eigene Brandabschnitte** listet die abgetrennten Räume: als Vorschlag Treppenräume, Aufzüge, Technik, Lager und Garage. Sie ändern jeden Raum über sein Kästchen. Wo ein Kanal durch eine solche Wand führt, kommt eine Brandschutzklappe hinzu; Rohre und Trassen bekommen Abschottungen.

## Grenzwerte
| Eingabe | Startwert |
|---|---|
| Rettungsweg höchstens | 35 m |
| Weg zum Feuerlöscher | 20 m |
| Fläche je Brandmelder | 60 m² |
| Abstand der Sicherheitsleuchten | 8 m |
| Feuerwiderstand der Wände | 90 Minuten |

> Achtung: 35 m und 20 m sind in Deutschland üblich, die übrigen Werte sind eigene Startwerte. Was für das Projekt gilt, legen Brandschutzkonzept und Behörde fest. Das Programm ersetzt beides nicht.

# Kennlinien und Betrieb {#curves}
Das Register **Kennlinien** zeigt, wie die Heizung an einem normalen Tag arbeitet, nicht nur am kältesten. Ein Fenster enthält Heizkurve, Pumpe, Ventile und Überströmventil. Sie öffnen es auch mit **Kennlinien und Einstellung** im Kontextmenü einer Pumpe oder eines Ventils, oder aus deren Eigenschaften. Das Fenster darf neben dem Projekt oder auf dem zweiten Bildschirm stehen.

Orange Werte in den Feldern sind Startwerte des Programms. Überschreiben Sie sie mit Ihren eigenen. Nichts in diesem Fenster ändert eine Nennweite. Nur ein Kvs-Wert, den Sie wählen, ändert die Berechnung der Auslegung.

## Heizkurve
Die Heizkurve sagt dem Regler, welche Vorlauftemperatur zu welcher Außentemperatur gehört.

![Heizkurve mit einem um 5 K zu hohen Niveau](curveheat)

1. Wählen Sie den Heizkreis.
2. Geben Sie die Norm-Außentemperatur des Standorts, die Raumtemperatur und den Exponenten der Heizflächen aus dem Datenblatt ein.
3. Stellen Sie **Steigung** und **Niveau** ein. Die grüne Linie ist Ihre Einstellung, die gestrichelte der Bedarf der Heizflächen.
4. Geben Sie Grenzen für den Vorlauf ein, wenn Fußboden oder Wärmepumpe sie brauchen.

| Einstellung | Wirkung |
| Steigung | Wirkt an kalten Tagen stärker als an milden. Erhöhen, wenn es nur bei Frost zu kalt ist. |
| Niveau | Verschiebt die ganze Kurve. Senken, wenn es immer zu warm ist. |
| Vorlauf mindestens, Vorlauf höchstens | Begrenzt die Kurve unten oder oben. |

Die Spalte **Raum ohne Regelung** zeigt die Raumtemperatur, die diese Kurve ohne Thermostatventile ergäbe. **Kurve aus der Auslegung** kehrt zur berechneten Kurve zurück. Die Steigung ist hier der Anstieg von der Raum- zur Auslegungsvorlauftemperatur, geteilt durch den Unterschied zwischen Raum- und Norm-Außentemperatur. Manche Regler zählen anders.

## Pumpe und Betrieb
Wählen Sie die Regelung der Pumpe: Konstantdruck, Proportionaldruck oder feste Drehzahl. Die Tabelle zeigt für jede Außentemperatur Volumenstrom, Förderdruck, den an den Ventilen verbleibenden Druck und den Hub des Mischers. Liegt die Kurve höher als nötig, drosseln die Thermostatventile, und der Volumenstrom sinkt.

Eine feste Drehzahl braucht eine Pumpenkennlinie oder den Förderdruck bei Durchfluss null aus dem Datenblatt. Ohne sie zeigt das Programm keinen Wert.

![Pumpe mit Proportionaldruck in Teillast](curvepump)

## Durchflusskurve
Die gestrichelte Linie ist das Ventil allein, die grüne das Ventil in Ihrer Anlage. Je kleiner die Autorität, desto stärker wölbt sich die grüne Linie nach oben, und desto schwieriger wird die Regelung. Wählen Sie gleichprozentig oder linear und das Stellverhältnis aus dem Datenblatt. Enthält der Katalog eine Tabelle über dem Hub, verwendet das Programm sie.

Bei Strangregulier- und Thermostatventilen mit **Voreinstellung** liest das Programm die kv-Tabelle des Herstellers (VDI 3805, Satzart 710.01), schlägt die kleinste Einstellung vor, die genug durchlässt, und zeigt den Durchfluss zur gewählten Einstellung.

## Kvs-Diagramm
Jede Linie ist ein Kvs-Wert: Druckverlust über Durchfluss, beide Achsen in Zehnerschritten. Der Punkt ist Ihre Auslegung. Die Liste daneben zeigt Verlust und Autorität für die nächstkleineren und nächstgrößeren Werte. **wählen** übernimmt einen davon.

![Kvs-Diagramm mit dem Auslegungspunkt](curvekvs)

## Überströmventil
Das einstellbare Überströmventil (Differenzdruck) öffnet, wenn Thermostatventile schließen und der Druck steigt. Das Rohr vom Ventil zum Rücklauf legt das Programm selbst: in Schema, Grundriss, 3D, Kollisionsprüfung und Stückliste. Klicken Sie unter **Ventil einsetzen** auf einen Heizkreis und stellen Sie den Öffnungsdruck ein. Mit einem Produkt aus dem Katalog deckt der Schieber dessen Bereich ab, und die Skala des Herstellers erscheint, wenn der Katalog eine hat.

- Stellen Sie den Öffnungsdruck höher ein als den Förderdruck der Auslegung. Sonst fließt immer Wasser an den Heizkörpern vorbei, und der Rücklauf wird warm.
- Bei einer druckgeregelten Pumpe öffnet das Ventil oft nie. Die Prüfung sagt es Ihnen.
- Der Bereich bis ganz offen steht im Datenblatt des Ventils. 10 kPa ist nur ein Startwert.

> Richtig: Drucken Sie den Bericht. Er enthält Heizkurve und Betrieb für jeden Heizkreis.
> Falsch: Verwechseln Sie dieses Ventil nicht mit dem Sicherheitsventil. Das Sicherheitsventil schützt vor zu hohem Druck in der Anlage und bleibt nötig.

# Messen und Freiräume {#measure}
Register: **Messen**.

![Das Register Messen](rib-measure)

## Abstände und Maße
- **Punkt–Punkt** (Taste **M**): zwei Punkte anklicken. Ecken rasten ein.
- **Objekt–Objekt:** zwei Objekte anklicken, oder ein Objekt und eine Wand oder den Boden. Sie erhalten den Abstand in jeder Richtung.
- **Auswahl bemaßen** setzt Maße zwischen alle ausgewählten Objekte.
- Mit **Maße behalten** bleibt jeder gemessene Abstand im Projekt und geht mit, wenn sich ein Objekt bewegt.
- Wählen Sie die Einheit, lichten Abstand oder Mitte zu Mitte, und die Art der Linien.

![Abstand zwischen zwei Bauteilen](dimension)

## Mit festem Abstand setzen
1. Wählen Sie zuerst den Bezug aus, dann mit **Strg+Klick** die Objekte, die sich bewegen sollen.
2. Klicken Sie auf **Fester Abstand**.
3. Wählen Sie, wo der Abstand beginnt: am ersten Objekt, an einer Wand, am Boden oder an der Decke.
4. Wählen Sie die Richtung und einen Abstand von 0 bis 1000 mm, oder geben Sie einen eigenen ein.
5. Prüfen Sie die Vorschau und klicken Sie auf **Anwenden**.

## Hüllkörper und Freiräume
**Hüllkörper** zeigt die Quader, die für Abstände und Kollisionen gelten. **Freiräume** zeigt in 3D und im Grundriss die Flächen, die frei bleiben müssen: Bedien-, Montage-, Einbring- und Produkträume nach VDI 3805, die Bereiche an Türen und Fenstern, die Kopfhöhe der Treppen und Ihre eigenen.

Für eine einzelne Art nehmen Sie die Schalter im Register **Ansicht** oder **Freiräume** im Kontextmenü. Siehe den Abschnitt über Bedien-, Montage- und Wartungsräume im Kapitel zur Ansicht.

Viele Kataloge enthalten diese Räume nicht. Wählen Sie das Objekt aus, klicken Sie auf **Freiraum eingeben**, geben Sie für jede Seite den Abstand in mm ein, und wählen Sie, wofür der Platz ist: Bedienung, Montage oder Wartung.

![Freiräume an Türen und Fenstern im Grundriss](spaces)

# Kollisionsprüfung {#clash}
Die Kollisionsprüfung läuft nach jeder Änderung von selbst. Das Register **Kollisionen** im unteren Bereich zeigt Einstellungen und Ergebnisse.

![Die Liste der Kollisionen](clashes)

| Art | Eine Kollision wird gemeldet, wenn |
| Hart | zwei Körper sich um mehr als die Toleranz überschneiden |
| Weich | zwei Körper näher beieinander sind als der Mindestabstand |
| Freiraum | ein Körper im Freiraum eines anderen Objekts steht |
| Türen und Fenster | ein Teil in der Öffnung (hart) oder davor (Freiraum) steht |
| Dach | ein Teil Tragwerk, Deckung oder ein Solarfeld berührt |
| Nur die Hüllkörper überschneiden sich | sich die Quader des Katalogs überschneiden, die gezeichneten Teile aber nicht berühren. Eine Warnung mit dem echten Abstand |

## Die Liste abarbeiten
1. Klicken Sie auf eine Zeile. Beide Objekte sind ausgewählt und werden in 3D gezeigt.
2. Verdecken andere Geschosse die Stelle, zeigen Sie in der Liste neben der Zeichnung nur ein Geschoss.
3. Suchen Sie die gemeinsame Ursache. Eine einzige Tür am falschen Platz kann viele Einträge erzeugen.
4. Verschieben Sie eines der Objekte. Die Liste folgt sofort.

![Eine Kollision in 3D markiert](clash3d)

## Einstellungen der Prüfung
- Toleranz für harte und Mindestabstand für weiche Kollisionen. Ein leerer Mindestabstand verwendet den Wert aus den Auslegungsregeln.
- Der freie Bereich ist an Türen 600 mm und an Fenstern 300 mm tief. Das sind Planungswerte, keine Werte einer Norm.
- Die Dämmung zählt beim Mindestabstand mit, zusätzlich als harter Körper, oder gar nicht.
- Für jedes Paar, etwa Rohr und freies Produkt, können Sie die Prüfung ausschalten oder einen eigenen Abstand setzen.

**Wirkung der Toleranz** zeigt, wie viele harte Befunde bei 0, 5, 10, 25 und 50 mm bleiben. Klicken Sie auf **Befunde je Toleranz zählen**, danach übernimmt **Übernehmen** einen Wert.

- Eine Toleranz von 0 nennt auch Teile, die sich nur berühren. Das sind oft keine echten Kollisionen.
- Eine große Toleranz verbirgt echte Überschneidungen. Ein Rohr, das 20 mm in einem Kanal liegt, verschwindet bei 25 mm aus der Liste, aber nicht aus dem Gebäude.

![Wirkung der Toleranz](tolerance)

Die Einstellungen ändern nur die Prüfung. Sie verschieben nie ein Rohr oder ein Produkt.

> Richtig: Wiederholen Sie die Prüfung nach jedem Produktwechsel. Echte Produkte sind oft größer als die Platzhalter.
> Falsch: Schalten Sie keine Prüfung aus, nur damit die Liste leer wird. Lösen Sie die Ursache, oder schreiben Sie auf, warum Sie sie hinnehmen.
> Achtung: Kessel, Wärmepumpen, Speicher und andere stehende Produkte werden mit einem Quader um jedes gezeichnete Teil geprüft, alles andere mit seinem Hüllkörper. Die Prüfung kennt nur, was im Modell steht. Sie ersetzt nicht die Koordination in Ihrem BIM-Programm.

# Ansicht, Darstellung und Farben {#view}
Register: **Ansicht**.

![Das Register Ansicht](rib-view)

## In 3D bewegen
Linke Taste: drehen. Rechte Taste: Bild verschieben. Mausrad: vergrößern. **F** zeigt alles, **Z** geht zum ausgewählten Objekt, **+** und **−** vergrößern in Schritten.
| Ansicht | Taste |
| Vorne, Hinten, Links, Rechts | 1, 2, 3, 4 |
| Oben, Unten | 5, 6 |
| Isometrie | 7 |
| Perspektive | P |
| Schnitt | im Menüband, mit einem Schieber für die Schnitttiefe |

## Bedien-, Montage- und Wartungsräume
Das Register **Ansicht** hat für jede Art von Freiraum einen Schalter. Dieselben Schalter stehen im Kontextmenü unter **Freiräume**. Sie wirken in 3D und im Grundriss.

![Der Montageraum einer Wärmepumpe, wie ihn der Hersteller liefert](areas)

| Schalter | Zeigt |
| Alle Freiräume | Alles auf einmal, oder nichts |
| Bedienraum | Platz zum Bedienen des Geräts, Satzart 970.12, oder Ihr eigener |
| Montageraum | Platz für die Montage, Satzart 970.14, oder Ihr eigener |
| Wartungsraum | Ihre eigenen Räume für die Wartung |
| Einbringraum, Produktraum | Satzarten 970.13 und 970.11 des Herstellers |
| Eigene Freiräume | Ihre eigenen Räume ohne genannten Zweck |
| Türen und Fenster | Die freien Bereiche davor |
| Kopfraum der Treppen | Die freie Höhe über den Stufen |
| Nur gewählte Objekte | Beschränkt die Räume auf die ausgewählten Objekte |
| Freiräume für Geräte | Trägt Räume für viele Geräte auf einmal ein |

Sind alle Räume aus, zeigt ein Klick auf einen Schalter nur diese Art. Weitere Klicks ergänzen oder verbergen andere.

> Achtung: Die VDI 3805 hat keine eigene Satzart für die Wartung, und viele Kataloge enthalten gar keine Freiräume. Entnehmen Sie die Abstände der Montageanleitung und geben Sie sie selbst ein.

> Tipp: Die Schalter ändern nur die Anzeige. Die Kollisionsprüfung prüft immer alle Freiräume, solange **Freiraum** im Register **Messen** eingeschaltet ist.

## Nichts zu sehen?
Ein Freiraum kann nur erscheinen, wo ein Gerät Daten dafür hat. Hat keines welche, sagt das eine Meldung in der Ansicht.

1. Klicken Sie in der Meldung auf **Freiräume für Geräte eingeben**, oder auf **Freiräume für Geräte** im Register **Ansicht** oder im Kontextmenü.
2. Kreuzen Sie Bedien-, Montage- und Wartungsraum an und geben Sie die Abstände vorne, seitlich und oben ein.
3. Kreuzen Sie die Geräte an. Geräte, die schon Freiräume haben, bleiben, wie sie sind.
4. Klicken Sie auf **Eingeben und zeigen**.

![Freiräume für viele Geräte auf einmal](areasentry)

> Achtung: Die Zahlen in diesem Fenster sind Startwerte des Programms. Sie stammen von keinem Hersteller und aus keiner Norm. Ersetzen Sie sie durch die Werte der Montageanleitung.

Gibt es Freiräume, die durch Schalter, Geschoss oder Auswahl verborgen sind, hat die Meldung die Schaltfläche **Alle zeigen**. Für ein einzelnes Gerät nehmen Sie **Freiraum eingeben**: Jeder Zweck hat eigene Abstände.

## Darstellungsarten
![Sechs Darstellungsarten](styles)

| Darstellung | Gut für |
| Schattiert | Ein ruhiges Gesamtbild |
| Schattiert + Kanten | Die tägliche Arbeit |
| Drahtgitter | Alle Kanten, auch verdeckte |
| Drahtgitter, Facetten | Den Aufbau der Herstellerformen prüfen |
| Drahtgitter, Umrisse | Eine leichte Umrisszeichnung |
| Verdeckte Linien | Gedruckte Zeichnungen und Berichte |

**Transparenz** zeigt Teile hinter anderen. **Orbit** dreht jede Ansicht mit der Maus, auch Grundriss und Schnitt; Objekte lassen sich währenddessen nicht ziehen. **Automatisch** dreht das Modell von selbst.

## Systemfarben
Jedes Rohr gehört zu einem System mit Kurzzeichen und Farbe, und jedes Teil hat einen Typ mit eigener Farbe und IFC-Klasse. **Farb- und Systembibliothek** öffnet die Listen.

![Die Farb- und Systembibliothek](colours)

| Auswahl unter Farben | Ergebnis |
| Zeichnung (wie geliefert) | Vorlauf rot und durchgezogen, Rücklauf blau und gestrichelt, mit eigenem Ton je Art des Heizkreises |
| Einfach | Ein Rot und ein Blau für alle Heizkreise |
| DIN 2403 | Farbe nach dem Durchflussstoff: Heizungsvorlauf und Rücklauf sind beide Wasser und deshalb beide grün |

- Klicken Sie auf das Farbfeld einer Zeile, um eine Farbe zu wählen. Ein neues Kurzzeichen geben Sie in derselben Zeile ein. Es ist auch der Name der Ebene in DXF.
- **Bibliothek speichern** und **Bibliothek laden** übertragen den Standard Ihres Büros auf andere Projekte.
- **Legende** zeigt die Systeme des Projekts in der Zeichnung. **Nach Material** färbt nach Stahl, Kupfer, Messing und Dämmung.

> Achtung: Die Farben stammen aus öffentlichen Tabellen und CAD-Regeln, nicht aus dem Text der Normen. Eine Farbe in der Zeichnung ersetzt nicht die Kennzeichnung der Rohre auf der Baustelle.

# Prüfung und Listen {#checks}
Der untere Bereich wird nach jeder Änderung neu berechnet. Ein Klick auf eine Zeile wählt das Teil in der Zeichnung aus.

![Prüfung mit Fehlern, Warnungen und Hinweisen](checks)

| Register | Inhalt |
| Prüfung | Fehler, Warnungen und Hinweise, jeweils mit einem Vorschlag |
| Kollisionen | Einstellungen und Ergebnisse der Kollisionsprüfung |
| Pumpen und Ventile | Volumenstrom, Förderhöhe und ungünstigster Verbraucher jeder Pumpe; Kvs, Druckverlust und Autorität jedes Regelventils |
| Abgleich | Druckverlust, Überschuss und nötige Ventileinstellung je Verbraucher |
| Teilstrecken | Nennweite, Volumenstrom, Temperatur, Geschwindigkeit, Rohrreibung und Druckverlust jeder Teilstrecke |
| Regelung | Fühler, Stellantriebe und Regler mit Signal und Leitung |
| Türen und Fenster | Nummerierte Liste aller Öffnungen |
| Trassen, Abhängungen | Alle Kanäle, Rohre und Rinnen mit ihren Längen und was sie hält |
| Stromkreise, Datenpunkte, Leitungen | Ergebnisse der Elektroplanung |
| Stückliste | Rohre, Dämmung, Formstücke, Bauteile und freie Produkte |
| Produktänderungen | Unterschiede zwischen zugeordneten Produkten und der geöffneten Datenbank |
| Revisionen | Gespeicherte Stände des Projekts |
| Zusammenfassung | Eckdaten, wichtige Punkte, mögliche Fehlerquellen und nächste Schritte |

## Fehler, Warnungen, Hinweise
- **Fehler:** Die Planung kann so nicht funktionieren oder nicht gebaut werden. Lösen Sie ihn.
- **Warnung:** Etwas liegt außerhalb des üblichen Bereichs, oder ein Wert fehlt. Lösen Sie sie, oder nehmen Sie sie mit einem Grund hin.
- **Hinweis:** eine Annahme, die Sie kennen sollten.

## Mit einem Klick beheben
Manche Funde haben rechts eine Schaltfläche.
| Schaltfläche | Was sie tut |
| Raum verlängern, erhöhen oder vertiefen | Setzt das fehlende Maß des Technikraums, auf 10 cm aufgerundet |
| An freie Stelle rücken | Schiebt das freie Produkt an die nächste Stelle ohne Kollision. Angeschlossene Rohre folgen |

**Strg+Z** nimmt die Änderung zurück. Ohne Ihren Klick ändert das Programm nichts. Keine Funde heißt nicht, dass die Planung freigegeben ist.

## Stückliste
![Die Stückliste](bom)

Die Liste passt immer zum Modell. Rohre stehen nach Nennweite mit ihrer Länge darin. Zugeordnete Produkte zeigen Hersteller und Artikelnummer, wenn der Katalog eine nennt. Andere Teile sind als Platzhalter gekennzeichnet.

> Tipp: Rechnen Sie einen Zuschlag für Verschnitt, Befestigung und Kleinmaterial ein. Das Programm zählt genau das, was im Modell steht.

## Produktänderungen und Revisionen
Öffnen Sie eine neuere Datenbank, und **Produktänderungen** listet jedes zugeordnete Produkt, das sich geändert hat oder nicht mehr vorhanden ist. Nichts wird geändert, bevor Sie zustimmen. Unter **Revisionen** geben Sie eine Notiz ein und wählen **Stand sichern** oder **Als freigegeben sichern**. **Wiederherstellen** holt eine Revision als neue Änderung zurück.

## Zusammenfassung
![Die Zusammenfassung des Projekts](summary)

Die Zusammenfassung entsteht aus dem aktuellen Projekt. Gehen Sie die wichtigen Punkte mit dem Bauherrn durch: Sie sind die Annahmen der Planung. Ist eine davon falsch, ist auch das Ergebnis falsch.

# Import und Export {#io}
Register: **Import / Export**. Die Dateien landen im Download-Ordner. Ihre Sprache folgt der Sprache des Programms.

![Das Register Import / Export](rib-io)

| Ausgabe | Datei | Zweck |
| Grundrisse DXF, DWG | .dxf, .dwg | Alle Geschosse in einer Zeichnung in wahrer Größe, mit Ebenen für Wände, Rohre, Geräte und Text |
| Grundriss SVG | .svg | Das Geschoss auf dem Bildschirm, für Dokumente |
| 3D DXF, DWG | .dxf, .dwg | Das ganze Modell als 3D-Zeichnung |
| STL, OBJ | .stl, .obj | Oberflächenmodelle für Betrachter, Visualisierung und 3D-Drucker |
| IFC4 | .ifc | BIM-Modell mit Geschossen, Räumen, Wänden, Rohren, Geräten und ihren Daten |
| Schema DXF, DWG, SVG | .dxf, .dwg, .svg | Das Schema, ohne Maßstab |
| Bericht | .html | Daten, Schema, Ergebnisse, Funde und Listen. Aus dem Browser gedruckt wird daraus ein PDF. |
| Listen | .csv | Stückliste, Teilstrecken, Regelung, Türen und Fenster, für Excel |
| Projektdatei | .ved.json | Das ganze Projekt mit Produkten und Revisionen |

## DWG
Grundrisse, Schema und 3D-Modell lassen sich als DWG speichern, im Format AutoCAD 2000. Linien, Ebenen und Texte sind dieselben wie in der DXF-Datei. Ein ganzes Haus als 3D-Modell braucht einige Sekunden. Eine Meldung zeigt, wann die Datei fertig ist.

Prüfen Sie nach dem ersten Öffnen Maßstab und Ebenen. Die Einheit ist Millimeter. DWG-Dateien anderer Programme öffnen Sie als Layout, siehe nächstes Kapitel.

## Was sich importieren lässt
Der Designer öffnet Zeichnungen in den Formaten DWG, DXF und IFC, die Datenbanken des VDI DMS Kit, Hauptdatenbanken und Projektdateien. Neue Kataloge nach VDI 3805 importieren Sie im Kit. Die nächsten beiden Kapitel beschreiben Zeichnungen, Blätter und Drucken.

> Richtig: Öffnen Sie die Datei nach der ersten Ausgabe im Zielprogramm und prüfen Sie einmal Maßstab, Einheit und Ebenen.

# Eine Zeichnung importieren {#drawings}
Register **Import / Export**, Schaltfläche **Zeichnung importieren**. Die Zeichnung des Architekten liegt dann unter Ihrem Grundriss. Räume, Wände und Geräte rasten an ihren Linien ein.

## Import in fünf Schritten
1. Klicken Sie auf **Zeichnung importieren** und wählen Sie die Datei, oder ziehen Sie sie in das Fenster.
2. Das Fenster listet die gefundenen Pläne: einen bei DWG oder DXF, einen je Geschoss bei IFC. Wählen Sie zu jedem Plan das Geschoss im Haus.
3. Prüfen Sie den Maßstab. Nennt die Datei keine passende Einheit, schätzt das Programm sie und sagt das. Klicken Sie auf **Bekannte Länge messen**, dann auf zwei Punkte, und geben Sie deren wahren Abstand ein.
4. Prüfen Sie die Lage. Die Ecke der Wände wird an die Ecke des Hauses gelegt. **Nullpunkt setzen**, **Verschieben** und **Ausrichten** korrigieren sie.
5. Blenden Sie Ebenen aus, die Sie nicht brauchen. **Nur Wände** ist ein guter Anfang.

| Einstellung | Was sie tut |
| Einheit, Korrektur | Einheit der Datei und ein Faktor für falsche Maßstäbe |
| Nullpunkt setzen | Innere Ecke der Außenwand hinten links anklicken. Sie wird die Ecke des Hauses. |
| Verschieben | Einen Punkt der Zeichnung und dann sein Ziel anklicken |
| Ausrichten | Zwei Punkte einer Wand anklicken. Sie liegt danach waagerecht oder senkrecht. |
| An Hausecke | Legt die Ecke der gezeichneten Wände an die Ecke des Hauses |
| Hausmaße abgreifen | Zwei gegenüberliegende innere Ecken anklicken. Länge und Breite des Hauses folgen. |
| Räume der IFC-Datei | Rechteckige Räume der Datei werden Räume des Hauses. Andere werden genannt, weil das Programm sie nicht verbiegt. |
| Deckkraft, Farben | Wie stark die Zeichnung erscheint, einfarbig oder in den Farben der Datei |
| Zeiger rastet an den Linien ein | Zuerst Ecken, dann Wandlinien |
| Auch in 3D auf dem Boden zeigen | Legt die Linien auf den Boden des Geschosses |

Die Geschosse einer IFC-Datei gehören zusammen: Verschieben, Drehen und Skalieren eines Geschosses ändert alle. Die Zeichnung wird in der Projektdatei gespeichert.

## Revit
Revit-Dateien (.rvt) haben ein geschlossenes Format. Nur Revit selbst kann das Gebäude daraus lesen. Das Programm erkennt eine solche Datei, zeigt ihre Version und beschreibt den Weg: In Revit **Datei > Exportieren > IFC** wählen, die Räume mit ausgeben und die IFC-Datei hier öffnen. IFC bringt Geschosse, Höhen und Räume mit. Für einen einzelnen Plan genügt eine DWG.

> Achtung: Texte, Blöcke, Bögen und Umrisse von Schraffuren werden gelesen. Eingebettete Bilder, externe Referenzen und besondere Objekte anderer Programme können fehlen. Vergleichen Sie den Plan einmal mit dem Original.

# Zeichnungsblätter, 3D-PDF und Drucken {#sheets}
Register **Import / Export**, Gruppe **PDF und Druck**.

![3D-PDF und Zeichnungsblätter](sheets)

## Ein 3D-PDF erstellen
1. Klicken Sie auf **3D-PDF, Blätter**.
2. Auf der Seite **Blatt und Inhalt** wählen Sie die Größe A4 bis A0 und den Inhalt: 3D-Modell, Grundrisse, Ansichten, Schnitte und Stückliste. Die Vorschau zeigt jedes Blatt so, wie es gedruckt wird.
3. Auf der Seite **Schriftfeld** geben Sie Auftraggeber, Titel, Zeichnungsnummer, Revision und Namen ein. Diese Angaben gehören zum Projekt.
4. Auf der Seite **Eigenes Aussehen** wählen Sie Logo, zweites Logo, Firma, Adresse und Farbe. Diese Angaben bleiben auf diesem Computer für alle Projekte.
5. Klicken Sie auf **3D-PDF speichern**.

| Art des Blatts | Was sich einstellen lässt |
| 3D-Modell | Darstellung, Startansicht, Gebäude durchsichtig oder nicht, Dämmung, Rohre der Fußbodenheizung |
| Grundrisse | Ein Blatt je Geschoss, Dachplan, Maßstab, importierte Zeichnung darunter, Schnittlinien |
| Ansichten | Vier Seiten mit Geschosshöhen und Gelände, Maßstab |
| Schnitte | A-A längs und B-B quer durch das Haus, jeder mit eigenem Abstand zur Wand |
| Stückliste | Die ganze Liste als Tabelle, auf so vielen Blättern wie nötig |

Jede Art darf ihre eigene Papiergröße haben: Wählen Sie sie in der kleinen Liste neben der Überschrift. Das Modell kann auf A3 stehen und die Stückliste auf A4. Alle Blätter kommen trotzdem in eine PDF-Datei.

Der Maßstab **passend zum Blatt** ist der größte übliche Maßstab für das Blatt. Wählen Sie selbst einen und ist die Zeichnung größer als ihr Platz, warnt das Fenster. Bei den Grundrissen wählt der Knopf **Format … für die Grundrisse nehmen** das kleinste Blatt, auf das alle Grundrisse mit Maßen und Schnittlinien passen. Sonst nehmen Sie ein größeres Blatt oder einen kleineren Maßstab.

Das Modell in der PDF-Datei drehen Sie am Computer in Adobe Acrobat oder Acrobat Reader. Klicken Sie auf das Bild, um es zu starten. Acrobat fragt vielleicht zuerst nach der Erlaubnis. Die Liste der Ansichten bietet das Modell ohne Dach, nur die Technik, und alle Seiten. Andere PDF-Programme, Telefone und Papier zeigen stattdessen das Bild.

| Teil des Blatts | Grundlage |
| Größen, Rahmen, Mittenmarken und Feldeinteilung | EN ISO 5457 |
| Felder des Schriftfelds | EN ISO 7200 |
| Faltmarken auf A4 mit Heftrand | DIN 824, Form A |

> Achtung: Die Gestaltung folgt diesen Normen aus allgemeinem Wissen und ist nicht zertifiziert. Vergleichen Sie sie mit dem Standard Ihres Büros, und falten Sie ein Blatt zur Probe, bevor Sie einen ganzen Satz drucken.

## Drucker
Klicken Sie auf **Drucken** oder drücken Sie **Strg+P**. Wählen Sie Dokument, Papier und Drucker.

| Einstellung | Was sie tut |
| Standarddrucker | Der Standarddrucker von Windows oder ein fester für dieses Programm |
| PDF-Drucker | Eingebaut: speichert die Datei direkt. Oder ein PDF-Drucker von Windows, der selbst nach dem Dateinamen fragt. |
| Exemplare, Farbe, Beidseitig | Gelten auch für die nächsten Druckaufträge |
| Druckfenster von Windows zeigen | Für Papierfächer und andere Einstellungen des Druckers |

Drucker lassen sich nur im installierten Windows-Programm wählen. In der HTML-Datei öffnet sich das Druckfenster des Browsers, weil eine Webseite die Drucker nicht lesen darf.

Blätter verschiedener Größe kommen als Gruppen in das Druckfenster, eine je Papiergröße. Drucken Sie sie nacheinander, damit jede Gruppe das richtige Papier bekommt.

> Tipp: Ist ein Blatt größer als das Papier, wird es verkleinert. Der Maßstab im Schriftfeld stimmt dann auf dem Papier nicht mehr.

# Rendering, Film und Präsentation {#present}
Register **Import / Export**, Gruppe **Präsentation**: Bilder und ein Film des Hauses und eine PowerPoint-Datei für den Bauherrn.

![Rendering des Hauses](render)

## Bilder des Hauses
1. Klicken Sie auf **Rendering** und wählen Sie einen Blickpunkt: die vier Ecken des Hauses, von oben, von der Straße, die Technik im durchsichtigen Haus oder einen Raum.
2. Ziehen Sie im Bild, um den Blick zu drehen. Das Mausrad geht näher heran oder weiter weg.
3. Wählen Sie das Licht: Mittag, Morgen, Abend oder bewölkt.
4. Wählen Sie die Bildgröße, bis 3840 × 2160, und klicken Sie auf **Bild speichern**.

## Rundgang als Film
![Den Rundgang einrichten](film)

1. Klicken Sie auf **Rundgang als Film**. Das Programm sucht einen Weg durch alle Räume, die Treppen hinauf und durch den Technikraum. Räume ohne freien Weg werden genannt: Meist fehlt ihnen eine Tür.
2. Wählen Sie Szenen, Gehgeschwindigkeit und was eingeblendet wird: Raumname, Fläche und Heizung, ein Titel und Ihr Logo.
3. Prüfen Sie den Film mit **Abspielen**, oder ziehen Sie den Schieber an eine beliebige Stelle.
4. Wählen Sie die Filmgröße und klicken Sie auf **Film aufnehmen**. Das Programm zeichnet Bild für Bild. Das kann länger dauern als der Film selbst, aber er ruckelt nie.

Im Gebäude mit vielen gleichen Räumen hält **Von gleichen Räumen nur einen besuchen** den Film kurz, und Geschosse, die ein anderes wiederholen, sind anfangs abgewählt.

Für einen eigenen Weg klicken Sie auf **Selbst gehen** und dann auf **Weg aufzeichnen**. Gehen Sie mit **W A S D** oder den Pfeiltasten, ziehen Sie zum Umsehen, und nehmen Sie **Bild auf** und **Bild ab** für die Höhe und **Umschalt** für mehr Tempo. Ihr Weg ist danach eine Szene wie die anderen. **Esc** beendet das Gehen.

Der Film ist eine MP4-Datei, wenn der Computer H.264 anbietet, was unter Windows üblich ist. Sonst ist er eine WebM-Datei. Diese kann PowerPoint nicht einbetten.

> Achtung: Licht und Farben dienen nur der Anschauung. Das ist keine Lichtberechnung.

## PowerPoint-Präsentation
![Die Präsentation erstellen](deck)

1. Nehmen Sie zuerst den Rundgang auf, wenn der Film in die Datei soll.
2. Klicken Sie auf **PowerPoint**. Geben Sie Titel, Auftraggeber und Adresse für die Titelfolie ein.
3. Wählen Sie die Folien und klicken Sie auf **PowerPoint speichern**.

| Folie | Inhalt |
| Titel | Rendering, Projekt, Auftraggeber, Ihr Logo und Ihre Farbe |
| Projekt auf einen Blick | Fläche, Wärmebedarf, Heizkörper, Zonen der Fußbodenheizung und Eckdaten |
| Haus und Technik | Das Haus von außen und durchsichtig |
| Geschosse | Grundriss und Raumliste mit Fläche und Heizung |
| Technikraum | Rendering und zugeordnete Produkte |
| Schema, Schnitt | Die Zeichnungen als Bilder |
| Rundgang | Der aufgenommene Film, eingebettet |
| Kollisionsprüfung und Prüfliste | Anzahl der Kollisionen, Fehler und Warnungen, und die wichtigsten davon |
| Stückliste | Summen je Bauteilart |
| Wichtige Punkte, mögliche Fehlerquellen, nächste Schritte | Aus der Zusammenfassung des Projekts |

Texte und Tabellen bleiben in PowerPoint änderbar. Die Notizen unter den Folien helfen beim Vortrag. Alle Zahlen gelten für den Stand beim Speichern: Erstellen Sie die Datei nach einer Änderung neu.

> Richtig: Lesen Sie die Folie mit der Kollisionsprüfung vor dem Termin. Sie zeigt offene Kollisionen ehrlich, und der Bauherr wird danach fragen.

# Kontextmenü (rechte Maustaste) {#context}
Klicken Sie ein Bauteil im Schema, im Grundriss oder in 3D mit der rechten Maustaste an. Der Klick wählt es zugleich aus. Auf freier Fläche zeigt das Menü nur die Befehle für die Ansicht.

![Das Kontextmenü](context)

| Eintrag | Was er tut | Taste |
| Verbinden | Legt Rohre zwischen die ausgewählten Objekte oder zur Anlage |  |
| Produkt zuordnen, Produkt tauschen | Öffnet die Produktauswahl bei der jetzigen Baureihe. Lage und Einstellungen bleiben. | T |
| Typ ändern | Macht aus dem Bauteil einen anderen Typ. Gesperrt, solange ein Produkt zugeordnet ist. |  |
| Produktzuordnung entfernen | Das Bauteil bleibt, ohne Herstellerdaten. |  |
| Produktansicht, Eigenschaften | Zeigt das Produkt groß oder öffnet den rechten Bereich |  |
| Verschieben und drehen | Um Wert, Punkt auf Punkt, nach beiden Seiten drehen, um Winkel drehen, kippen, automatische Lage | R, Umschalt+R, K |
| Ähnliche auswählen, Alles auswählen, Weitere Auswahl | Erweitert die Auswahl | Strg+A |
| Detailstufe | Symbol, grob oder fein |  |
| Ansicht, Visualisierung | Kameras und Darstellungsarten |  |
| Freiräume | Zeigt Bedien-, Montage-, Wartungs- und andere Freiräume einzeln. **Freiraum eingeben** ergänzt Ihren eigenen. |  |
| Zoom, Alles zeigen | Einen Schritt näher oder weiter, alles, oder die Auswahl | +, −, F, Z |

In 3D verschiebt Ziehen mit der rechten Taste weiterhin das Bild. Während Sie etwas setzen oder zeichnen, bricht ein Rechtsklick ab.

> Tipp: Halten Sie **Strg** und klicken Sie Objekte mit der rechten Taste an, um sie zu sammeln. Das Menü bleibt zu, bis Sie ohne **Strg** rechts klicken.

# Einstellungen und Hilfe {#help}
**Einstellungen** ändert die Sprache (Deutsch oder Englisch) und das Farbschema: hell, dunkel oder wie Windows. Berichte und Zeichnungen bleiben immer hell.

![Das Hilfefenster im Programm](helpwin)

Das Register **Hilfe** hat vier Einträge:
- **Handbuch** öffnet diesen Text im Programm, mit einer Suche. **F1** öffnet das Kapitel zum aktuellen Register.
- **Hilfedatei (.chm)** öffnet die Hilfedatei von Windows mit allen Bildern. Sie gehört zum Windows-Programm.
- **Tastenkürzel** zeigt alle Tasten auf einen Blick.
- **Über** zeigt die Version.

Handbuch und Hilfedatei folgen der Sprache des Programms.

## Wenn die Hilfedatei leere Seiten zeigt
Windows sperrt .chm-Dateien, die aus dem Internet oder von einem Netzlaufwerk kommen. Klicken Sie die Datei mit rechts an, wählen Sie **Eigenschaften**, kreuzen Sie **Zulassen** an und öffnen Sie sie erneut. Legen Sie die Datei auf ein lokales Laufwerk.

# Beispiel: ein Wohnhaus in zehn Schritten {#example}
Das Video „Wohnhaus in zehn Schritten“ zeigt dieses Projekt vom leeren Plan bis zur Zusammenfassung. Das Haus hat einen Keller, ein Erdgeschoss und zwei Obergeschosse, eine Split-Wärmepumpe von Bosch, sechs Zonen Fußbodenheizung und sechzehn Heizkörper.

## Schritt 1: Projekt anlegen und speichern
**Gebäude**, **Neues Haus**. Geben Sie die Innenlänge 10,8 m und die Innenbreite 9 m ein. Geben Sie den Projektnamen ein und speichern Sie die Projektdatei mit **Strg+S**. Speichern Sie nach jedem Schritt erneut. Liegt ein Plan des Architekten vor, laden Sie ihn mit **Import / Export**, **Zeichnung importieren**.

## Schritt 2: Obergeschosse zeichnen
Erstes Obergeschoss: vier Schlafzimmer, zwei Badezimmer und ein Flur. Zweites Obergeschoss: drei Zimmer, ein Badezimmer und ein Flur. Setzen Sie Türen, Fenster und Treppen.

![Erstes Obergeschoss des Beispiels](ex-floor1)

## Schritt 3: Erdgeschoss planen
Zeichnen Sie Küche, Esszimmer, Wohnzimmer, Arbeitszimmer, Schlafzimmer und Diele. Setzen Sie die Haustür in die Diele und die Terrassentür in das Wohnzimmer. Klicken Sie mit **Fußboden-Zone** jeden Raum an. Das ergibt sechs Zonen.

![Erdgeschoss des Beispiels](ex-ground)

## Schritt 4: Keller planen
Technikraum mit der Nutzung **Technikraum**, Lager, Vorratskeller, Kellerflur, und die Waschküche mit Waschmaschine und Trockner.

![Keller des Beispiels](ex-cellar)

## Schritt 5: Technikraum einrichten
Steigeschacht, Warmwasserspeicher, Heizkreisverteiler in der Diele, Außeneinheit neben dem Haus und sechzehn Heizkörper. Ordnen Sie Wärmepumpe und Heizkörper aus der Hauptdatenbank zu, danach Speicher, Pumpen, Mischventile, Regler und Fühler.

![Der Technikraum des Beispiels](ex-plant)

## Schritt 6: Rohre und Dämmung
Die Rohre verlegen sich von selbst. Prüfen Sie Werkstoff, Rohrreibung, Geschwindigkeit und Dämmung im Register **Anlage**. Klicken Sie auf **Fehlendes ergänzen**. Ergänzen Sie danach bei Bedarf Dach, Solarfelder und Elektroplanung.

![Die Rohre des Beispiels](ex-pipes)

## Schritt 7: Kollisionen prüfen
Suchen Sie gemeinsame Ursachen. Im Beispiel öffnet sich die Tür des Wohnzimmers in den Heizkreisverteiler. Eine verschobene Tür löst alle Einträge dieser Art auf einmal.

## Schritt 8: Stückliste erzeugen
Öffnen Sie die Liste unten, klären Sie die Platzhalter und speichern Sie sie als CSV für Excel.

## Schritt 9: CAD-Formate und Blätter ausgeben
Geben Sie Grundrisse, Schema, 3D DXF, STL, OBJ und IFC4 aus. Grundrisse, Schema und 3D-Modell gibt es auch als DWG. **3D-PDF, Blätter** erstellt den Satz mit Grundrissen, vier Ansichten, den Schnitten A-A und B-B und der Stückliste. Drucken Sie ein Blatt zur Probe und messen Sie nach: Im Maßstab 1:50 ist 1 m auf dem Papier 20 mm lang.

## Schritt 10: Zusammenfassen
Lesen Sie Eckdaten, wichtige Punkte und mögliche Fehlerquellen, und sichern Sie den Stand als Revision. Für den Bauherrn ergänzen Sie Rendering, Film und PowerPoint.

# Beispiel: ein Bürogebäude in fünfzehn Schritten {#office}
Das Video „Office building in fifteen steps“ (Englisch) zeigt diesen Weg mit Untergeschoss, Erdgeschoss und acht Obergeschossen.

1. **Anlegen und importieren.** Neues Projekt beginnen, speichern und den DWG- oder DXF-Plan unter den Grundriss legen (**Import / Export**, **Zeichnung importieren**).
2. **Gebäude.** **Trassen und Lüftung**, **Bürogebäude** mit acht Obergeschossen öffnen. Jedes hat 24 Büros, Technikraum, getrennte WCs, Besprechung und Kopierraum.
3. **Erdgeschoss.** Konferenzsaal, Empfang, Technikraum, Serverraum und Büros prüfen. Die 24 Zonen der Fußbodenheizung sind gesetzt.
4. **Untergeschoss.** Technikraum Heizung, Lüftungszentrale, Löschanlage, Lager, Verpackung und Stellplätze ansehen.
5. **Heizzentrale.** Die Wärmepumpe aus dem Katalog zuordnen, die Zahl der Geräte in der Kaskade prüfen und die Außeneinheiten auf dem Dach ansehen. Verteiler, Fußbodenheizung und 16 Heizkörper folgen.
6. **Trassen.** Luftkanäle, Sprinkler, Kabelrinnen und Wasser mit Abhängungen verlegen. Raumklimageräte und Raumregler (**Lüftung und Klima**), den Füllgrad der Trassen (**Kabeltrassen**) sowie Rettungswege und Brandabschnitte (**Brandschutz**) prüfen. Danach Fühler, Regler und Kameras (**Elektro und Automation**). Auf dem Dach Lüftungsgerät, Außeneinheiten des Raumklimas, PV, Kollektoren und Laufwege prüfen (**Dach und Solar**, **Dach belegen**).
7. **Kollisionsprüfung.** Die Liste abarbeiten, dann die Wirkung der Toleranz ansehen.
8. **Stückliste.** Listen für Bauteile, Trassen und Abhängungen lesen und als CSV speichern.
9. **CAD-Formate.** IFC, DXF, DWG, OBJ und STL ausgeben.
10. **3D-PDF und Drucklayouts.** Blätter für Grundrisse, Ansichten, Schnitte und Stückliste wählen.
11. **Drucktest.** Ein Blatt in wahrer Größe drucken und die Maßstabsleiste nachmessen.
12. **Rendering.** Licht, Standort und Szenen wählen.
13. **Rundgang.** Den Film aufnehmen. Gleiche Räume und gleiche Geschosse bleiben weg.
14. **Präsentation.** Die PowerPoint-Datei speichern. Gleiche Geschosse teilen sich eine Folie.
15. **Zusammenfassung.** Merkpunkte und mögliche Fehlerquellen mit dem Kunden lesen.

# Praktische Hinweise {#hints}
## Das sollten Sie tun
- Geben Sie die echte Heizlast nach DIN EN 12831 ein, bevor Sie die Wärmepumpe wählen.
- Geben Sie die Druckverluste aus den Datenblättern ein. Ohne sie ist die Förderhöhe nur ein Mindestwert.
- Setzen Sie Steigeschacht und Treppen vor den Heizkörpern.
- Laden Sie nur die Produktgruppen, die Sie brauchen.
- Prüfen Sie Türen und Fenster nach jedem neuen Gerät noch einmal.
- Prüfen Sie Schall und Abstand der Außeneinheit zum Nachbarn.
- Geben Sie jedem Stand, der das Büro verlässt, eine Revision.

## Das sollten Sie lassen
- Bestellen Sie nicht nach Platzhaltern.
- Übergehen Sie keine Warnungen, nur weil die Zahl der Fehler null ist.
- Nehmen Sie 600 mm nicht als Regel für jede Tür. Fluchtwege und barrierefreie Türen brauchen mehr.
- Kippen Sie keine Pumpe, ohne in ihre Anleitung zu sehen. Die Welle muss meist waagerecht liegen.
- Bearbeiten Sie die Datenbanken des Kits nicht, während der Designer sie liest.

## Mögliche Fehlerquellen
| Ursache | Folge | Was Sie tun |
| Wärmebedarf aus W/m² | Wärmepumpe und Heizkörper zu groß oder zu klein | Berechnete Heizlast eingeben |
| Fehlende Druckverluste | Förderhöhe zu gering | Aus den Datenblättern entnehmen |
| Heizkörperleistung bei falscher Temperatur | Räume bleiben kalt | Produkt zuordnen und die Prüfung lesen |
| Maße von Platzhaltern | Kollisionen erscheinen erst mit dem echten Produkt | Kollisionsprüfung nach dem Zuordnen wiederholen |
| Freiräume fehlen im Katalog | Kein Platz für die Wartung | Eigene Freiräume eingeben |
| Vorlauf und Rücklauf am Erzeuger vertauscht | Falscher Anschluss auf der Baustelle | Anschlüsse in den Eigenschaften wählen, mit der Anleitung vergleichen |
| Dicke der Dämmung | Wärmeverlust oder kein Platz | Gesetzliche Vorgabe prüfen, dann Kollisionsprüfung wiederholen |
| Maßstab und Einheit nach der Ausgabe | Falsche Maße im CAD | Nach dem Öffnen eine bekannte Länge prüfen |

## Bevor Sie das Projekt verschicken
1. Keine Fehler in der **Prüfung**, und jede Warnung gelöst oder erklärt.
2. Keine Kollisionen, oder ein schriftlicher Grund für jede.
3. Keine Platzhalter mehr in der Stückliste.
4. **Zusammenfassung** gelesen und offene Punkte mit dem Bauherrn geklärt.
5. Projekt bereinigt, Stand als Revision gesichert, Projektdatei archiviert.

# Tastenkürzel {#keys}
| Taste | Wirkung |
| F1 | Handbuch, beim Kapitel zum aktuellen Register |
| Strg+O, Strg+S | Projektdatei öffnen oder speichern |
| Strg+Z, Strg+Y | Rückgängig, Wiederholen |
| Entf | Auswahl löschen |
| Esc | Werkzeug beenden, dann Auswahl aufheben |
| Strg+A | Alles auswählen |
| Strg+Klick, Strg+Rechtsklick | In die Auswahl aufnehmen oder herausnehmen |
| T | Produkt zuordnen oder tauschen |
| I | Produkt einfügen |
| R | Um 90° im Uhrzeigersinn drehen, auch beim Setzen eines Produkts |
| Umschalt+R | Um 90° gegen den Uhrzeigersinn drehen, auch beim Setzen |
| K | Bauteil am Rohr um 90° kippen |
| Pfeiltasten | Auswahl um den Rasterschritt verschieben, mit Umschalt um 1 cm |
| Bild auf, Bild ab | Auswahl nach oben oder unten verschieben |
| Umschalt+Ziehen | In 3D: nur nach oben oder unten. Im Schema: Auswahlfenster. |
| M | Punkt–Punkt messen |
| G, D | Grobe, feine Geometrie |
| F, Z | Alles zeigen, Auswahl zeigen |
| +, − | Vergrößern, verkleinern |
| 1 bis 7, P | Vorne, Hinten, Links, Rechts, Oben, Unten, Isometrie, Perspektive |
| Strg+P | Drucken |
| Strg+F1 | Menüband ein- oder ausblenden |

# Grenzen und Fehlerbehebung {#limits}
## Grenzen dieser Version
- Berechnet werden Heizungsverteilungen mit Wasser. Luftkanäle, Sprinkler- und Wasserleitungen werden mit einfachen Geschwindigkeiten und Flächen ausgelegt; ihr Druckverlust wird nicht berechnet.
- Verluste von Bögen, T-Stücken und Teilen ohne Produkt sind allgemeine Werte, als Schätzung gekennzeichnet.
- Die Datenbanken enthalten keine Pumpenkennlinien. Das Programm zeigt nötigen Volumenstrom und Förderhöhe, kann aber nicht bestätigen, dass eine Pumpe sie erreicht.
- Formen, die ein Hersteller nur durch Formeln beschreibt, werden als Quader gezeichnet oder als Platzhalter gekennzeichnet.
- Trinkwasser und Abwasser werden nur für die WCs eines Bürogebäudes verlegt. Gefälle und Spülung sind nicht geprüft, Grenzwerte für Kältemittel nicht geplant.
- Der Umriss des Hauses ist ein Rechteck mit einem Dach. Gauben, L-förmige Dächer und angebaute Garagen werden nicht abgebildet.
- Holzquerschnitte und Treppen sind kein statischer Nachweis.
- Der Wärmeertrag der Kollektoren wird nicht berechnet. PV-Leitungen werden nicht verlegt.
- Elektroleitungen sind nicht Teil der Kollisionsprüfung.
- Der Betrieb in Teillast nimmt an, dass alle Verbraucher eines Kreises gleich drosseln und der Verteiler seine Auslegungstemperatur behält. Die Stromaufnahme der Pumpen wird nicht berechnet.
- Das Rohr vom Überströmventil zum Rücklauf beginnt an einer angenommenen Stelle des Ventils, weil wenige Kataloge die Lage des Abgangs nennen.
- DWG-Dateien liest eine Programmbibliothek. Sehr neue oder beschädigte Dateien können scheitern. Speichern Sie sie dann als DXF.
- Zum Drehen des Modells im 3D-PDF ist Adobe Acrobat oder Acrobat Reader nötig.
- Bilder haben keine Pflanzen und kein berechnetes Licht. Der Rundgang prüft nicht, ob ein Mensch überall durchpasst.

## Fehlerbehebung
| Was Sie sehen | Was Sie tun |
| Titelleiste meldet, dass hier nicht gespeichert wird | Datei direkt in Edge oder Chrome öffnen, nicht in einer Vorschau |
| Titelleiste meldet, dass der Sicherungsordner nicht erreichbar ist | Fenster der Sicherungen öffnen und **Zugriff wieder erlauben** wählen |
| Die Datenbank ist das Frontend des Kits | VDI_Backend.accdb wählen, nicht die Programmdatei des Kits |
| Die Datenbank ist zu groß für diesen Browser | Die Hauptdatenbank nehmen und nur nötige Gruppen laden |
| Ein Blatt ist im Register Einfügen grau | Es fehlt in der geöffneten Datenbank. Eine andere öffnen. |
| Ein Produkt steht nicht in der Liste | Filter aufheben. Sein Katalog nennt vielleicht keine DN oder PN. |
| Die Förderhöhe zeigt „>“ | Fehlende Druckverluste eingeben, die in der Prüfung stehen |
| Ein Objekt lässt sich nicht verschieben | Es gehört zu einem Raum (im Grundriss verschieben) oder zu einem Bündel, **Ziehen verschiebt** ist aus, oder **Orbit** ist an |
| Das eigene Fenster öffnet sich nicht | Pop-ups für diese Datei im Browser erlauben |
| Die Zeichnung ist leer oder weit weg | **F** drücken |
| Die Hilfedatei zeigt leere Seiten | Zulassen, siehe das Kapitel zu Einstellungen und Hilfe |

# Glossar {#glossary}
| Begriff | Bedeutung |
| VDI 3805 | Richtlinie für den Austausch von Produktdaten in der Gebäudetechnik. Jedes Blatt behandelt eine Produktgruppe. |
| 970.02, 970.03 | Satzarten der groben und der feinen Geometrie im Katalog |
| DN, PN | Nennweite und Nenndruck |
| Kvs, kv | Durchfluss in m³/h bei 1 bar Druckverlust, durch das ganz offene Ventil oder bei der jetzigen Einstellung |
| Autorität | Anteil des Regelventils am Druckverlust seines Kreises. Mehr bedeutet bessere Regelung. |
| Spreizung | Unterschied zwischen Vorlauf- und Rücklauftemperatur |
| Förderhöhe | Druck, den eine Pumpe liefern muss, in Metern Wassersäule |
| Tichelmann | Rohrführung mit gleicher Länge für jeden Verbraucher |
| Steigeschacht | Stelle, an der alle Rohre durch die Geschosse gehen |
| Hüllkörper | Quader um ein Objekt, für Abstände und Kollisionen |
| Freiraum | Bereich, der für Bedienung, Türen oder Fenster frei bleiben muss |
| IFC | Offenes Format für Gebäudemodelle |
| Bündel | Feste Einheit aus mehreren Produkten |
| .vedcat | Hauptdatenbank des Designers |
| .ved.json | Projektdatei des Designers |

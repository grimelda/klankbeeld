/*
 * The language of the interface. English is written in the code itself and is the key
 * to its translation here; {0}, {1} are filled in. A text that is missing here stays
 * English, and tests/i18n.test.js fails.
 */
export const NL = {
  // index.html
  'Sound in and out': 'Geluid in en uit', 'Colours': 'Kleuren', 'Colours (C)': 'Kleuren (C)', 'Settings': 'Instellingen', 'Settings (M)': 'Instellingen (M)',
  'Spectrum and waterfall of the sound': 'Spectrum en waterval van het geluid',
 
  'Reset highest': 'Hoogste wissen',
  'Level range: drag, or use the arrow keys': 'Niveaubereik: sleep, of gebruik de pijltjestoetsen',
  'Drag to move or stretch. Double-click to reset': 'Sleep om te schuiven of te rekken. Dubbelklik om te herstellen',
  'Frequency axis: drag, or use the arrow keys': 'Frequentieas: sleep, of gebruik de pijltjestoetsen',
  'Drag along to move, across to zoom. Double-click to reset': 'Sleep langs de as om te schuiven, dwars erop om te zoomen. Dubbelklik om te herstellen',
  'Time on screen: drag, or use the arrow keys': 'Tijd in beeld: sleep, of gebruik de pijltjestoetsen',
  'Drag to stretch time. Double-click to reset': 'Sleep om de tijd te rekken. Dubbelklik om te herstellen',
  'Drag to resize the response graph': 'Sleep om de grafiek groter of kleiner te maken',
  'Live': 'Live', 'Show only the waterfall': 'Toon alleen de waterval', 'Only the waterfall (H)': 'Alleen de waterval (H)',
  'Peaks and troughs: tap to show or hide, hold for the list': 'Pieken en dalen: tik om te tonen of te verbergen, houd vast voor de lijst',
  'Drag to resize. Double-click to put it back': 'Sleep om de grootte te veranderen. Dubbelklik om het terug te zetten', 'Drag to resize the tuner': 'Sleep om het stemapparaat groter of kleiner te maken', 'Dial': 'Wijzer', 'Double-click for 440 Hz': 'Dubbelklik voor 440 Hz', 'Twelve notes': 'Twaalf noten', 'Close the tuner': 'Stemapparaat sluiten',
  'Play or sing a note': 'Speel of zing een noot', 'Open the tuner?': 'Stemapparaat openen?',
  'Bookmark: tap to start, tap again to end': 'Bladwijzer: tik om te beginnen, tik nog eens om te stoppen', 'Back to live': 'Terug naar live',
  'Note names on the waterfall': 'Nootnamen op de waterval', 'No note names on the waterfall': 'Geen nootnamen op de waterval',
 
  'Save {0}': '{0} bewaren', 'New version: tap to load': 'Nieuwe versie: tik om te laden', 'Version {0}': 'Versie {0}',
  'Save this sound': 'Dit geluid bewaren', 'Pinned sections': 'Vastgezette stukken', 'Play': 'Afspelen', 'Pause': 'Pauze', 'Position': 'Positie',
  'Open': 'Open', 'Library': 'Archief', 'Record': 'Opnemen', 'Record (R)': 'Opnemen (R)', 'Freeze': 'Bevries', 'Graph': 'Grafiek', 'Close': 'Sluiten',

  // main.js: listening and files
  'The microphone was disconnected': 'De microfoon is losgekoppeld',
  'Waiting for the microphone': 'Wachten op de microfoon',
  'Tap anywhere to start': 'Tik ergens om te beginnen',
  'This device gives {0} kHz instead': 'Dit apparaat geeft in plaats daarvan {0} kHz',
  'No microphone yet. Allow it in your browser, then tap Listen, or open a sound file.': 'Nog geen microfoon. Sta hem toe in je browser en tik op Luister, of open een geluidsbestand.',
  'No microphone was found. Connect one, or open a sound file.': 'Geen microfoon gevonden. Sluit er een aan, of open een geluidsbestand.',
  'The microphone could not start: {0}': 'De microfoon kon niet starten: {0}',
  'The analysis stopped. Reload the page to continue.': 'De analyse is gestopt. Herlaad de pagina om verder te gaan.',
  'The analysis stopped': 'De analyse is gestopt',
 
  'This device cannot keep up. Try a longer transform interval in the settings.': 'Dit apparaat kan het niet bijhouden. Probeer een langer interval in de instellingen.',
  'This file is too large to open here (400 MB at most)': 'Dit bestand is te groot om hier te openen (hooguit 400 MB)',
  'Opening {0}…': '{0} openen…', 'it contains no sound': 'er zit geen geluid in', 'unknown sound format': 'onbekend geluidsformaat',
  'Opened as a living waterfall': 'Geopend als levende waterval', 'Opened {0}': '{0} geopend',
  'This file could not be opened: {0}': 'Dit bestand kon niet worden geopend: {0}',
  'The analysis failed: {0}': 'De analyse is mislukt: {0}',
  'That was too short to keep': 'Dat was te kort om te bewaren',
  // main.js: saving
  'Position in the sound': 'Positie in het geluid', 'Name': 'Naam', 'Save': 'Bewaar', 'Stop': 'Stop', 'Recording': 'Opname',
  'Small, with the waterfall as album art': 'Klein, met de waterval als albumhoes',
  'High quality, with a PNG picture': 'Hoge kwaliteit, met een PNG-afbeelding', 'High quality, with a JPG picture': 'Hoge kwaliteit, met een JPG-afbeelding',
  'Saved {0}': '{0} bewaard', ' and ': ' en ', 'Try again': 'Opnieuw', 'Saving failed: {0}': 'Bewaren is mislukt: {0}',
  'Close, keep it in the library': 'Sluiten, het blijft in het archief', 'Later: it stays in the library': 'Later: het blijft in het archief',
  'Kept in the Library, below': 'Staat in het Archief, hieronder',
  'Speech': 'Spraak', 'Journal': 'Dagboek', 'Live music': 'Livemuziek', 'Song take': 'Songopname', 'Measurement': 'Meting',
  // main.js: pieces and library
  'Pin': 'Zet vast', 'Unpin': 'Maak los',
  'There is no sound there yet': 'Daar is nog geen geluid',
  'Five sections is the most that fit. Unpin one first.': 'Er passen hooguit vijf stukken. Maak er eerst een los.',
  'Play {0}': '{0} afspelen', 'Unpin {0}': '{0} losmaken', 'Open {0}': '{0} openen',
  'Bookmarks in this file': 'Bladwijzers in dit bestand', '{0} to {1}': '{0} tot {1}', 'Recording {0}': 'Opname {0}',
  ', saved': ', bewaard', ', not saved yet': ', nog niet bewaard', 'Remove': 'Verwijderen', 'Recordings': 'Opnames', 'Bookmarks': 'Bladwijzers',
 
 
  'Not saved yet. Tap again to remove it for good.': 'Nog niet bewaard. Tik nog eens om het voorgoed te verwijderen.',
  'Drag the axes to move and stretch them. Press and hold the waterfall to start a bookmark.': 'Sleep de assen om ze te schuiven en te rekken. Houd de waterval ingedrukt om een bladwijzer te beginnen.',
  'Press and hold to start a bookmark': 'Houd ingedrukt om een bladwijzer te beginnen', 'Bookmark #{0}': 'Bladwijzer #{0}', 'End this bookmark': 'Stop deze bladwijzer',
  'Bookmark #{0} is running. Press and hold again to end it.': 'Bladwijzer #{0} loopt. Houd nog eens ingedrukt om hem te stoppen.', 'Bookmark #{0} is in the Library': 'Bladwijzer #{0} staat in het Archief',
  'The line in this colour on the graph is its average': 'De lijn in deze kleur op de grafiek is het gemiddelde ervan',
  'Recordings and bookmarks of this visit appear here. To bookmark a stretch of sound, press and hold the waterfall where it starts. Press and hold again to end it, or drag right away to cover a stretch.': 'Hier verschijnen de opnames en bladwijzers van dit bezoek. Houd de waterval ingedrukt waar een bladwijzer begint. Houd nog eens ingedrukt om hem te stoppen, of sleep meteen om een stuk te kiezen.',
  'Tap a name to rename or save it. What you do not save disappears when you close the page.': 'Tik op een naam om die te wijzigen of het geluid te bewaren. Wat je niet bewaart, verdwijnt als je de pagina sluit.',
  'No sound comes in. Another app may be using the microphone.': 'Er komt geen geluid binnen. Misschien gebruikt een andere app de microfoon.',
  'Press and hold the graph to get here': 'Houd de grafiek ingedrukt om hier te komen',
  // main.js: sound in and out
  'The browser reports that it applies {0}.': 'De browser meldt dat hij dit toepast: {0}.',
  'The browser does not say whether it applies {0}. The check below tells you more.': 'De browser zegt niet of hij dit toepast: {0}. De controle hieronder vertelt je meer.',
  ' or ': ' of ',
  'The browser reports no echo cancellation, noise reduction or automatic gain. The system or the microphone itself could still do something, which the check below can hear.': 'De browser meldt geen echo-onderdrukking, ruisonderdrukking of automatische versterking. Het systeem of de microfoon zelf kan nog wel iets doen; dat hoort de controle hieronder.',
  'There is no treble at all in this sound, which points to a call-quality connection.': 'Dit geluid heeft helemaal geen hoge tonen. Dat wijst op een verbinding met telefoonkwaliteit.',
  'Test sounds': 'Testgeluiden', 'Test sounds (T)': 'Testgeluiden (T)', 'Volume': 'Volume', 'Pink': 'Roze', 'Brown': 'Bruin', 'White': 'Wit', 'Rain': 'Regen',
  'Input gain': 'Ingangsversterking', 'Fixed, per microphone and browser': 'Vast, per microfoon en browser', 'Too loud for this input gain. Lower it in the settings.': 'Te hard voor deze ingangsversterking. Zet hem lager bij de instellingen.',
  'Peaks and troughs on the waterfall': 'Pieken en dalen op de waterval', 'Steady tones, peaks and troughs, at its end': 'Vaste tonen, pieken en dalen, aan het einde', 'Peaks and troughs on the graph': 'Pieken en dalen op de grafiek', 'The same finds, at their place on the line': 'Dezelfde vondsten, op hun plek op de lijn',
  'playing': 'speelt', 'silent': 'stil', 'filtered': 'gefilterd', 'unfiltered': 'ongefilterd', 'unknown': 'onbekend',
  'Not listening': 'Luistert niet', 'In: {0}': 'In: {0}', 'Out: {0}. {1}': 'Uit: {0}. {1}', '{0}. Out: {1}': '{0}. Uit: {1}', 'In': 'In', 'Out': 'Uit',
  'Reading the file {0}. The microphone is off.': 'Leest het bestand {0}. De microfoon staat uit.', 'The microphone is off.': 'De microfoon staat uit.',
  'Built in': 'Ingebouwd', 'External': 'Extern',
  'You can change the microphone when the recording has stopped.': 'Je kunt een andere microfoon kiezen als de opname is gestopt.',
  'Sampling rate': 'Samplefrequentie', 'Half of it is the highest pitch': 'De helft ervan is de hoogste toon',
  'Listen to the microphone': 'Luister naar de microfoon', 'Tip: {0}': 'Tip: {0}', 'Is my sound unfiltered?': 'Is mijn geluid ongefilterd?',
  'Plays two tones and listens for changes. Use the speaker, in a quiet room.': 'Speelt twee tonen en luistert of er iets verandert. Gebruik de luidspreker, in een stille kamer.',
  'Start the 10-second check': 'Start de controle van 10 seconden', 'Check again': 'Controleer opnieuw', 'Listening…': 'Luistert…',
  'Klankbeeld is playing sound now.': 'Klankbeeld speelt nu geluid.',
  'Klankbeeld is silent. It only makes sound when you play something back or run the check.': 'Klankbeeld is stil. Het maakt alleen geluid als je iets afspeelt of de controle doet.',
  'That output cannot be used': 'Die uitgang kan niet worden gebruikt',
  'This browser always uses the output chosen in your system settings.': 'Deze browser gebruikt altijd de uitgang uit je systeeminstellingen.',
  // main.js: the rest
  'Raw': 'Ruw', 'Difference of two pins': 'Verschil tussen twee stukken', 'Difference with pin': 'Verschil met vastgezet stuk', 'Curves': 'Krommen',
  'Stop recording': 'Stop de opname', 'Listen': 'Luister', 'Frozen': 'Bevroren', 'Nothing to look at yet': 'Er is nog niets te zien',
  'Copying is not allowed here, so it was saved as a file': 'Kopiëren mag hier niet, dus het is als bestand bewaard',
  'Settings copied. Paste them anywhere.': 'Instellingen gekopieerd. Plak ze waar je wilt.', 'Settings loaded': 'Instellingen geladen',
  'That file holds no Klankbeeld settings': 'In dat bestand staan geen instellingen van Klankbeeld',
  'Move the mouse or tap to see the buttons': 'Beweeg de muis of tik om de knoppen te zien', '{0} to {1} dB': '{0} tot {1} dB', '{0} seconds on screen': '{0} seconden in beeld',
  'The microphone was interrupted while the page was away': 'De microfoon werd onderbroken terwijl de pagina weg was',
  'Note': 'Noot', 'Stands out': 'Steekt uit', 'Copy list': 'Kopieer lijst', 'List copied': 'Lijst gekopieerd', 'Copying is not allowed here': 'Kopiëren mag hier niet',
  'Tones that are always there, broad peaks and troughs, in the sound now on screen. A higher Q is narrower.': 'Tonen die er steeds zijn, brede pieken en dalen, in het geluid dat nu in beeld is. Een hogere Q is smaller.',
  'None found yet. It takes about ten seconds of sound.': 'Nog geen gevonden. Er is ongeveer tien seconden geluid nodig.',
  'Tone': 'Toon', 'Peak': 'Piek', 'Trough': 'Dal', 'Peaks and troughs': 'Pieken en dalen', 'Peaks and troughs shown': 'Pieken en dalen zichtbaar', 'Peaks and troughs hidden': 'Pieken en dalen verborgen',
  'Steady tone at {0}, {1}': 'Vaste toon op {0}, {1}', 'Trough at {0}, {1}, Q {2}': 'Dal op {0}, {1}, Q {2}', 'Peak at {0}, {1}, Q {2}': 'Piek op {0}, {1}, Q {2}',

  // audio.js
  'The microphone only works on a secure (https) page.': 'De microfoon werkt alleen op een beveiligde pagina (https).',
  'This browser gives no access to the microphone.': 'Deze browser geeft geen toegang tot de microfoon.',
  'echo cancellation': 'echo-onderdrukking', 'noise reduction': 'ruisonderdrukking', 'automatic gain': 'automatische versterking', 'voice isolation': 'stemisolatie',
  'Microphone': 'Microfoon', 'Unknown sound format': 'Onbekend geluidsformaat',
  'The microphone barely heard the tone. Turn the volume up, use the speaker instead of headphones, and try again.': 'De microfoon hoorde de toon nauwelijks. Zet het volume hoger, gebruik de luidspreker in plaats van een koptelefoon en probeer het opnieuw.',
  'The steady tone faded by {0} dB. Something is reducing noise, and it treats held notes as noise.': 'De vaste toon zakte {0} dB weg. Iets onderdrukt ruis, en ziet aangehouden noten aan voor ruis.',
  'The steady tone stayed level, which is a good sign. The soft tone was too close to the background to check automatic gain.': 'De vaste toon bleef even sterk, dat is een goed teken. De zachte toon lag te dicht bij de achtergrond om automatische versterking te controleren.',
  'The soft tone came back louder than it should. Automatic gain is changing your levels.': 'De zachte toon kwam harder terug dan zou moeten. Automatische versterking verandert je niveaus.',
  'Both tones arrived as they were sent. Nothing seems to be filtering the sound.': 'Beide tonen kwamen aan zoals ze waren verstuurd. Niets lijkt het geluid te filteren.',
  'Bluetooth microphones often switch to call quality and lose treble. Use a built-in, wired or USB microphone, and keep Bluetooth for listening.': 'Bluetooth-microfoons schakelen vaak over op telefoonkwaliteit en verliezen dan hoge tonen. Gebruik een ingebouwde, bedrade of USB-microfoon, en Bluetooth alleen om te luisteren.',
  'Some Android phones filter their own microphone before the browser gets it. A wired or USB microphone often avoids that.': 'Sommige Android-telefoons filteren hun eigen microfoon al voor de browser hem krijgt. Een microfoon met draad of USB heeft daar vaak geen last van.',
  'While Klankbeeld listens, open Control Centre and set Mic Mode to Standard, not Voice Isolation.': 'Open terwijl Klankbeeld luistert het bedieningspaneel en zet de microfoonmodus op Standaard, niet op Stemisolatie.',
  'While Klankbeeld listens, click the microphone or video icon in the menu bar and set Mic Mode to Standard, not Voice Isolation.': 'Klik terwijl Klankbeeld luistert op het microfoon- of camerasymbool in de menubalk en zet de microfoonmodus op Standaard, niet op Stemisolatie.',
  'Check the sound settings of your computer for “enhancements” or noise reduction, and switch them off.': 'Kijk in de geluidsinstellingen van je computer naar ‘verbeteringen’ of ruisonderdrukking, en zet die uit.',

  // files.js
  'The MP3 encoder could not start': 'De MP3-maker kon niet starten', 'The picture could not be made': 'De afbeelding kon niet worden gemaakt',

  // settings.js and ui.js
  'Tuner': 'Stemapparaat', 'Tuner: dial': 'Stemapparaat: wijzer', 'Tuner: twelve notes': 'Stemapparaat: twaalf noten', 'Dial tuner opened': 'Wijzer geopend', 'Twelve note tuner opened': 'Twaalf noten geopend', 'Tuner hidden': 'Stemapparaat verborgen', 'Offer the tuner': 'Stemapparaat aanbieden', 'A small button when you hold one clear note': 'Een knopje als je één duidelijke noot aanhoudt', 'Input': 'Ingang', 'Screen': 'Scherm', 'Keep the screen on': 'Scherm aan houden', 'While it listens or plays': 'Zolang het luistert of afspeelt', 'This browser cannot do that': 'Deze browser kan dat niet', 'What you heard so far stays': 'Wat al te zien is blijft staan',
  'Fit to this sound': 'Pas aan op dit geluid', 'too much work for this device': 'te veel werk voor dit apparaat', 'uses under 1% of one core': 'gebruikt minder dan 1% van één kern', 'uses {0}% of one core': 'gebruikt {0}% van één kern',
  'Share and reset': 'Delen en herstellen', 'Copy settings': 'Kopieer instellingen', 'Save as file': 'Bewaar als bestand', 'Load file': 'Laad bestand', 'Reset': 'Herstel',
  'All settings are back to normal': 'Alle instellingen staan weer op normaal', 'MP3s are made with LAME.': 'MP3’s worden gemaakt met LAME.',
  'Klankbeeld is made with love by Silly Sound Systems. Enjoying it?': 'Klankbeeld is met liefde gemaakt door Silly Sound Systems. Blij mee?', 'Buy us a coffee.': 'Trakteer ons op een koffie.', 'Or contribute on GitHub.': 'Of werk mee op GitHub.',
  'Pro look': 'Pro-uiterlijk', 'A finer finish for the menus': 'Een fijnere afwerking van de menu’s',
  '{0} is called {1} in Dutch, which means “sound image”.': '{1} heet in andere talen {0}.', 'See how it is made on GitHub.': 'Bekijk op GitHub hoe het is gemaakt.',
  'Upgrade to Pro': 'Upgrade naar Pro', 'This is Pro. Thank you for your support.': 'Dit is Pro. Bedankt voor je steun.',
  'A finer finish for the menus, and a way to support the makers. Everything else is the same.': 'Een fijnere afwerking van de menu’s, en een manier om de makers te steunen. Verder is alles hetzelfde.',
  'Picture': 'Beeld', 'Labels': 'Labels', 'Analysis': 'Analyse', 'Language': 'Taal', 'Automatic': 'Automatisch', 'As your browser, or your own choice': 'Zoals je browser, of je eigen keuze',
  'Brightness': 'Helderheid', 'Lifts quiet sound': 'Tilt zacht geluid op',
  'Moves the middle of the colour curve. The curve works like a compressor: nothing is cut off at either end.': 'Verschuift het midden van de kleurkromme. De kromme werkt als een compressor: aan geen van beide kanten wordt iets afgekapt.',
  'Contrast': 'Contrast', 'Of the colour curve': 'Van de kleurkromme',
  'Lower evens out loud and quiet, higher separates levels that are close together. Quiet sound keeps its colour at any contrast.': 'Lager brengt hard en zacht dichter bij elkaar, hoger scheidt niveaus die dicht bij elkaar liggen. Zacht geluid houdt bij elk contrast zijn kleur.',
  'Sharpness': 'Scherpte', 'Thins the lines': 'Maakt de lijnen dunner',
  'Every tone spreads over a few neighbouring frequencies. This darkens that spread, never below the sound around it, and leaves the tone itself as it is. 0 shows the bare analysis.': 'Elke toon spreidt zich uit over een paar frequenties ernaast. Dit maakt die spreiding donkerder, nooit donkerder dan het geluid eromheen, en laat de toon zelf zoals hij is. 0 toont de kale analyse.',
  'Frequency axis': 'Frequentieas', 'Drag the axis to zoom': 'Sleep de as om te zoomen', 'Logarithmic': 'Logaritmisch', 'Linear': 'Lineair', 'Note names': 'Nootnamen',
  'Lowest': 'Laagste', 'Or drag the low end of the axis': 'Of sleep het lage eind van de as',
  'Where the axis starts. Very low sound needs more decimations to show detail, and many microphones hear little below 20 Hz.': 'Waar de as begint. Heel laag geluid heeft meer decimaties nodig om detail te tonen, en veel microfoons horen weinig onder 20 Hz.',
  'Highest': 'Hoogste', 'This sound reaches {0} kHz': 'Dit geluid reikt tot {0} kHz',
  'Where the axis ends. The sound itself stops at half the sampling rate: 24 kHz for the usual 48 kHz. To see more, choose 96 kHz under Sound in and out, with a microphone that can do it.': 'Waar de as eindigt. Het geluid zelf stopt bij de helft van de samplefrequentie: 24 kHz bij de gewone 48 kHz. Kies voor meer 96 kHz onder Geluid in en uit, met een microfoon die dat kan.',
  'Averaging': 'Middeling',
  'Lays a calm line over the graph: the average of the last moments. The raw sound stays visible underneath.': 'Legt een rustige lijn over de grafiek: het gemiddelde van de laatste momenten. Het ruwe geluid blijft eronder zichtbaar.',
  'Held levels': 'Vastgehouden niveaus', 'Longer is fainter': 'Langer is vager', 'Ever': 'Altijd',
  'Lines at the loudest level of the last seconds or minutes, from the raw sound. Switch on as many as you like. Ever keeps the highest until you reset it. Looking back is limited by Look back, below.': 'Lijnen op het hardste niveau van de laatste seconden of minuten, uit het ruwe geluid. Zet er zoveel aan als je wilt. Altijd houdt het hoogste vast tot je het wist. Hoe ver dit teruggaat, bepaalt Terugkijken, hieronder.',
  'Longer is calmer': 'Langer is rustiger', 'Averages longer held levels more': 'Middelt langere niveaus meer',
  'Off, a held level shows every short peak. On, the sound is averaged before its loudest is kept: 0.1 s for the line of 3 seconds, up to 10 s for the line of 10 minutes.': 'Uit: een vastgehouden niveau toont elke korte piek. Aan: het geluid wordt gemiddeld voordat het hardste wordt bewaard, van 0.1 s voor de lijn van 3 seconden tot 10 s voor de lijn van 10 minuten.',
 
  'A line marks a tone that never stops, such as mains hum, a fan or a transformer. A ∧ marks a broad peak, a ∨ a trough. Tones are looked for in the quiet moments of the sound on screen, at least the last 20 seconds. Hold the button in the corner for a list with the Q and gain of each.': 'Een streepje is een toon die nooit ophoudt, zoals netbrom, een ventilator of een transformator. Een ∧ is een brede piek, een ∨ een dal. Tonen worden gezocht in de stille momenten van het geluid in beeld, minstens de laatste 20 seconden. Houd de knop in de hoek vast voor een lijst met de Q en versterking van elk.',
 
  'Splits the average of the last 20 seconds into the bands of a parametric equalizer. The small number is the Q to dial in: higher is narrower. Three to eight are shown, the clearest first; a fainter label is less certain. Point at one for its gain.': 'Splitst het gemiddelde van de laatste 20 seconden in de banden van een parametrische equalizer. Het kleine getal is de Q om in te stellen: hoger is smaller. Er staan er drie tot acht, de duidelijkste eerst; een vager label is minder zeker. Wijs er een aan voor de versterking.',
  'Notes on the waterfall': 'Noten op de waterval', 'Named for the pitch it settles on': 'Naar de toon waar hij op uitkomt',
  'Notes on the graph': 'Noten op de grafiek', 'Beside the frequency': 'Naast de frequentie',
  'Label strength': 'Sterkte van labels', 'How visible they are': 'Hoe zichtbaar ze zijn', 'Reference pitch': 'Referentietoon',
  'FFT size': 'FFT-grootte', 'Treble: {0} steps, {1}': 'Hoog: stappen van {0}, {1}',
  'Samples in each look at the sound. Larger gives finer frequency detail and blurrier timing. Each step slightly more than doubles the work.': 'Aantal samples per blik op het geluid. Groter geeft fijner detail in frequentie en vagere timing. Elke stap is iets meer dan twee keer zoveel werk.',
  'Decimations': 'Decimaties', 'Bass: {0} steps, {1}': 'Laag: stappen van {0}, {1}',
  'Extra looks at half the sampling rate, a quarter, and so on. More gives finer bass that reacts more slowly. Each adds one FFT per update.': 'Extra blikken op de helft van de samplefrequentie, een kwart, enzovoort. Meer geeft fijner laag dat trager reageert. Elke stap kost één extra FFT per keer.',
  'Window': 'Venster', 'Flat top': 'Flat-top', 'Rectangular': 'Rechthoekig', 'How a slice fades': 'Hoe een plakje uitdooft',
  'Blackman-Harris separates loud from quiet, Hann draws thinner lines, flat top reads levels most steadily. All cost the same.': 'Blackman-Harris scheidt hard van zacht, Hann tekent dunnere lijnen, flat-top leest niveaus het stabielst. Ze kosten allemaal evenveel.',
  'Interval': 'Interval', '{0} looks per second': '{0} blikken per seconde',
  'Time between two looks. Longer is coarser and saves battery. No sound is skipped, whatever you choose.': 'Tijd tussen twee blikken. Langer is grover en spaart de batterij. Er wordt nooit geluid overgeslagen, wat je ook kiest.',
  'Save as': 'Bewaar als', 'MP3 is small, with the picture as album art': 'MP3 is klein, met het beeld als albumhoes',
  'Look back': 'Terugkijken', 'Up to about {0} MB of memory': 'Tot ongeveer {0} MB geheugen',

  // palettes.js
  'Synesthesia': 'Synesthesie', 'Deep water': 'Diep water', 'Ember': 'Gloed', 'Aurora': 'Poollicht', 'Dusk': 'Schemer', 'Orchid': 'Orchidee', 'Moss': 'Mos',
  'Copper and patina': 'Koper en patina', 'Moonlight': 'Maanlicht', 'Ink on paper': 'Inkt op papier', 'Cyanotype': 'Cyanotypie'
};

let dutch = false;

/*
 * The app from Google Play is called Soundfall, except in Dutch. It is told apart by the
 * shop that Android adds to the page; everywhere else this is Klankbeeld.
 */
export const PLAY = typeof self !== 'undefined' && !!self.AndroidShop;
export const appName = () => (PLAY && !dutch ? 'Soundfall' : 'Klankbeeld');

// 'auto' follows the browser.
export function setLanguage(id) {
  const wish = id === 'auto' ? (typeof navigator === 'undefined' ? 'en' : navigator.language || 'en') : id;
  dutch = /^nl/i.test(wish);
  return dutch ? 'nl' : 'en';
}

export function t(text) {
  const values = arguments, s = (dutch && Object.prototype.hasOwnProperty.call(NL, text) ? NL[text] : text).replace(/Klankbeeld/g, appName());
  return values.length < 2 ? s : s.replace(/\{(\d)\}/g, (all, i) => values[+i + 1]);
}

// Translates what is written in the page itself. The English is kept, to switch back.
const own = [];
export function translatePage(root) {
  if (!own.length) {
    root.querySelectorAll('*').forEach((e) => {
      ['aria-label', 'title'].forEach((a) => { if (e.getAttribute(a)) own.push([e, a, e.getAttribute(a)]); });
      if (!e.children.length && /[A-Za-z]{2}/.test(e.textContent) && !e.closest('svg, script, noscript') && e.id !== 'route-text') own.push([e, '', e.textContent]);
    });
  }
  own.forEach((x) => { if (x[1]) x[0].setAttribute(x[1], t(x[2])); else x[0].textContent = t(x[2]); });
}

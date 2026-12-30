/*
 * The language of the interface. English is written in the code itself and is the key
 * to its translation here; {0}, {1} are filled in. A text that is missing here stays
 * English, and tests/i18n.test.js fails.
 */
export const NL = {
  // index.html
  'Sound in and out': 'Geluid in en uit', 'Colours': 'Kleuren', 'Settings': 'Instellingen',
  'Spectrum and waterfall of the sound': 'Spectrum en waterval van het geluid',
  'Reset highest': 'Hoogste wissen',
  'Level range: drag, or use the arrow keys': 'Niveaubereik: sleep, of gebruik de pijltjestoetsen',
  'Drag to move or stretch. Double-click to reset': 'Sleep om te schuiven of te rekken. Dubbelklik om te herstellen',
  'Frequency axis: drag, or use the arrow keys': 'Frequentieas: sleep, of gebruik de pijltjestoetsen',
  'Drag along to move, across to zoom. Double-click to reset': 'Sleep langs de as om te schuiven, dwars erop om te zoomen. Dubbelklik om te herstellen',
  'Time on screen: drag, or use the arrow keys': 'Tijd in beeld: sleep, of gebruik de pijltjestoetsen',
  'Drag to stretch time. Double-click to reset': 'Sleep om de tijd te rekken. Dubbelklik om te herstellen',
  'Drag to resize the response graph': 'Sleep om de grafiek groter of kleiner te maken',
  'Live': 'Live', 'Show only the waterfall': 'Toon alleen de waterval', 
  'Peaks and troughs: tap to show or hide, hold for the list': 'Pieken en dalen: tik om te tonen of te verbergen, houd vast voor de lijst',
  'Drag to resize. Double-click to put it back': 'Sleep om de grootte te veranderen. Dubbelklik om het terug te zetten', 'Drag to resize the tuner': 'Sleep om het stemapparaat groter of kleiner te maken', 'Dial': 'Wijzer', 'Double-click for 440 Hz': 'Dubbelklik voor 440 Hz', 'Twelve notes': 'Twaalf noten', 'Close the tuner': 'Stemapparaat sluiten',
  'Play or sing a note': 'Speel of zing een noot', 'Open the tuner?': 'Stemapparaat openen?',
  'Bookmark: tap to start, tap again to end': 'Bladwijzer: tik om te beginnen, tik nog eens om te stoppen', 'Back to live': 'Terug naar live',
  'Note names on the waterfall': 'Nootnamen op de waterval', 'No note names on the waterfall': 'Geen nootnamen op de waterval',
  'New version: tap to load': 'Nieuwe versie: tik om te laden', 'Version {0}': 'Versie {0}',
  'Save this sound': 'Dit geluid bewaren', 'Pinned sections': 'Vastgezette stukken', 'Play': 'Afspelen', 'Pause': 'Pauze', 'Position': 'Positie',
  'Open': 'Open', 'Library': 'Archief', 'Record': 'Opnemen', 'Freeze': 'Bevries', 'Graph': 'Grafiek', 'Close': 'Sluiten',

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
  'Play {0}': '{0} afspelen', 'Open {0}': '{0} openen',
  'Bookmarks in this file': 'Bladwijzers in dit bestand', '{0} to {1}': '{0} tot {1}', 'Recording {0}': 'Opname {0}',
  ', saved': ', bewaard', ', not saved yet': ', nog niet bewaard', 'Remove': 'Verwijderen', 'Recordings': 'Opnames', 'Bookmarks': 'Bladwijzers',
  'Not saved yet. Tap again to remove it for good.': 'Nog niet bewaard. Tik nog eens om het voorgoed te verwijderen.',
  'Drag the axes to move and stretch them. Press and hold the waterfall to start a bookmark.': 'Sleep de assen om ze te schuiven en te rekken. Houd de waterval ingedrukt om een bladwijzer te beginnen.',
  'Press and hold to start a bookmark': 'Houd ingedrukt om een bladwijzer te beginnen', 'End this bookmark': 'Stop deze bladwijzer',
  'Recordings and bookmarks of this visit appear here. To bookmark a stretch of sound, press and hold the waterfall where it starts. Press and hold again to end it, or drag right away to cover a stretch.': 'Hier verschijnen de opnames en bladwijzers van dit bezoek. Houd de waterval ingedrukt waar een bladwijzer begint. Houd nog eens ingedrukt om hem te stoppen, of sleep meteen om een stuk te kiezen.',
  'Tap a name to rename or save it. What you do not save disappears when you close the page.': 'Tik op een naam om die te wijzigen of het geluid te bewaren. Wat je niet bewaart, verdwijnt als je de pagina sluit.',
  'No sound comes in. Another app may be using the microphone.': 'Er komt geen geluid binnen. Misschien gebruikt een andere app de microfoon.',
  // main.js: sound in and out
  'The browser reports that it applies {0}.': 'De browser meldt dat hij dit toepast: {0}.',
  'The browser does not say whether it applies {0}. The check below tells you more.': 'De browser zegt niet of hij dit toepast: {0}. De controle hieronder vertelt je meer.',
  ' or ': ' of ',
  'The browser reports no echo cancellation, noise reduction or automatic gain. The system or the microphone itself could still do something, which the check below can hear.': 'De browser meldt geen echo-onderdrukking, ruisonderdrukking of automatische versterking. Het systeem of de microfoon zelf kan nog wel iets doen; dat hoort de controle hieronder.',
  'There is no treble at all in this sound, which points to a call-quality connection.': 'Dit geluid heeft helemaal geen hoge tonen. Dat wijst op een verbinding met telefoonkwaliteit.',
  'Test sounds': 'Testgeluiden', 'Volume': 'Volume', 'Pink': 'Roze', 'Brown': 'Bruin', 'White': 'Wit', 'Rain': 'Regen',
  'Noise': 'Ruis', 'Sweep': 'Sweep', 'Sub': 'Sub', 'Low': 'Laag', 'Mid': 'Mid', 'High': 'Hoog', 'Full': 'Alles', 'Shape: {0}': 'Vorm: {0}', 'For the sweeps and the tone. Tap for the next: sine, square, saw.': 'Voor de sweeps en de toon. Tik voor de volgende: sinus, blok, zaag.', 'Sine': 'Sinus', 'Square': 'Blok', 'Saw': 'Zaag', 'Tone: sounds while you hold it': 'Toon: klinkt zolang je hem vasthoudt', 'Sweep from {0} to {1}': 'Sweep van {0} tot {1}',
  'Input gain': 'Ingangsversterking', 'Too loud for this input gain. Lower it in the settings.': 'Te hard voor deze ingangsversterking. Zet hem lager bij de instellingen.',
  'playing': 'speelt', 'silent': 'stil', 'filtered': 'gefilterd', 'unfiltered': 'ongefilterd', 'unknown': 'onbekend',
  'Not listening': 'Luistert niet', 'In: {0}': 'In: {0}', 'Out: {0}. {1}': 'Uit: {0}. {1}', '{0}. Out: {1}': '{0}. Uit: {1}', 'In': 'In', 'Out': 'Uit',
  'Reading the file {0}. The microphone is off.': 'Leest het bestand {0}. De microfoon staat uit.', 'The microphone is off.': 'De microfoon staat uit.',
  'Built in': 'Ingebouwd', 'External': 'Extern',
  'You can change the microphone when the recording has stopped.': 'Je kunt een andere microfoon kiezen als de opname is gestopt.',
  'Sampling rate': 'Samplefrequentie', 
  'Listen to the microphone': 'Luister naar de microfoon', 'Tip: {0}': 'Tip: {0}', 'Is my sound unfiltered?': 'Is mijn geluid ongefilterd?',
  'This beeps for about {0} seconds: a loud tone and a soft one, to hear what the microphone makes of them. Use the speaker, in a quiet room. A second click stops it.': 'Dit piept ongeveer {0} seconden: een harde en een zachte toon, om te horen wat de microfoon ervan maakt. Gebruik de luidspreker, in een stille kamer. Een tweede klik stopt het.',
  'Start the check, with a beep': 'Start de controle, met een piep', 'Stop the beep': 'Stop de piep', 'Check again': 'Controleer opnieuw',
  'Klankbeeld is playing sound now.': 'Klankbeeld speelt nu geluid.',
  'Klankbeeld is silent. It only makes sound when you play something back or run the check.': 'Klankbeeld is stil. Het maakt alleen geluid als je iets afspeelt of de controle doet.',
  'That output cannot be used': 'Die uitgang kan niet worden gebruikt',
  'This browser always uses the output chosen in your system settings.': 'Deze browser gebruikt altijd de uitgang uit je systeeminstellingen.',
  // main.js: the rest
  'Raw': 'Ruw', 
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

  // main.js: what each icon is and does
  'Then you can name it and save it.': 'Daarna kun je hem een naam geven en bewaren.',
  'Records the sound with its waterfall. Press again to stop, and save it as MP3 or WAV.': 'Neemt het geluid op, met de waterval erbij. Druk nog eens om te stoppen, en bewaar het als MP3 of WAV.',
  'Choose the microphone and the output, and check whether the sound is unfiltered.': 'Kies de microfoon en de uitgang, en controleer of het geluid ongefilterd is.',
  'Noise, sweeps and a tone, to test a speaker, a microphone or a room.': 'Ruis, sweeps en een toon, om een luidspreker, microfoon of ruimte te testen.',
  'Input, picture, labels, recording, language and analysis.': 'Ingang, beeld, labels, opname, taal en analyse.',
  'Returns to the sound of this moment.': 'Gaat terug naar het geluid van dit moment.',
  'Choose the colours of the waterfall.': 'Kies de kleuren van de waterval.',
  'Then you can play, pin or save it.': 'Daarna kun je hem afspelen, vastzetten of bewaren.',
  'Marks a stretch of sound from now on. Press again to end it, then play, pin or save it.': 'Markeert een stuk geluid vanaf nu. Druk nog eens om het te stoppen; daarna kun je het afspelen, vastzetten of bewaren.',
  'Names the notes on the waterfall, and how far they are out of tune. Press to show or hide.': 'Noemt de noten op de waterval, en hoe ver ze ernaast zitten. Druk om te tonen of te verbergen.',
  'Shows how far a note is out of tune. Each press goes on to the next: dial, twelve notes, off.': 'Toont hoe ver een noot ernaast zit. Elke druk gaat een stap verder: wijzer, twaalf noten, uit.',
  'Marks steady tones, broad peaks and troughs. Press to show or hide, hold for the list.': 'Merkt vaste tonen, brede pieken en dalen. Druk om te tonen of te verbergen, houd vast voor de lijst.',
  'Show everything': 'Toon alles',
  'Brings back the graph, the axes and the buttons.': 'Haalt de grafiek, de assen en de knoppen terug.',
  'Only the waterfall': 'Alleen de waterval',
  'Hides everything else. The buttons come back when you move or tap.': 'Verbergt al het andere. De knoppen komen terug als je beweegt of tikt.',
  'Opens a sound file, such as MP3, WAV, M4A, FLAC or OGG.': 'Opent een geluidsbestand, zoals MP3, WAV, M4A, FLAC of OGG.',
  'Your recordings and bookmarks of this visit, to play, name and save.': 'Je opnames en bladwijzers van dit bezoek, om af te spelen, te benoemen en te bewaren.',
  'Listens to the microphone.': 'Luistert naar de microfoon.',
  'Holds the picture still, while listening goes on. Press again to go back to live.': 'Zet het beeld stil, terwijl het luisteren doorgaat. Druk nog eens om terug te gaan naar live.',
  'Press to go back to live.': 'Druk om terug te gaan naar live.',
  'Space': 'Spatie',
  'The level of each frequency at this moment. Press to show or hide.': 'Het niveau van elke frequentie op dit moment. Druk om te tonen of te verbergen.',
  'Press to switch between the dial and the twelve notes.': 'Druk om te wisselen tussen de wijzer en de twaalf noten.',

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
  'Tuner': 'Stemapparaat', 'Tuner: dial': 'Stemapparaat: wijzer', 'Tuner: twelve notes': 'Stemapparaat: twaalf noten', 'Dial tuner opened': 'Wijzer geopend', 'Twelve note tuner opened': 'Twaalf noten geopend', 'Tuner hidden': 'Stemapparaat verborgen', 'Input': 'Ingang', 'Keep the screen on': 'Scherm aan houden', 
  'Fit to this sound': 'Pas aan op dit geluid', 'too much work for this device': 'te veel werk voor dit apparaat', 'uses under 1% of one core': 'gebruikt minder dan 1% van één kern', 'uses {0}% of one core': 'gebruikt {0}% van één kern',
  'Share and reset': 'Delen en herstellen', 'Copy settings': 'Kopieer instellingen', 'Save as file': 'Bewaar als bestand', 'Load file': 'Laad bestand', 'Reset': 'Herstel',
  'All settings are back to normal': 'Alle instellingen staan weer op normaal', 'MP3s are made with LAME.': 'MP3’s worden gemaakt met LAME.',
  'Klankbeeld (Dutch: “sound image”) is a project by': 'Klankbeeld is een project van',
  'It’s a tuner, BPM counter, and it does sound spectrum analysis recognising peaks and dips, all lightweight from your browser.': 'Het is een stemapparaat en BPM-teller, en het analyseert het geluidsspectrum en herkent pieken en dalen, allemaal lichtgewicht vanuit je browser.',
  'Enjoying it? Buy us': 'Blij mee? Trakteer ons op', 'a coffee': 'een koffie', ', or contribute': ', of werk mee', 'via GitHub': 'via GitHub',
  'Pro look': 'Pro-uiterlijk', 
  '{0} is called {1} in Dutch, which means “sound image”.': '{1} heet in andere talen {0}.', 'Made in the open: look for “klankbeeld” on GitHub.': 'Openbaar gemaakt: zoek “klankbeeld” op GitHub.', 'Privacy': 'Privacy', 'Terms': 'Voorwaarden',
  'Unlock a Pro look': 'Ontgrendel een Pro-uiterlijk', 'Thank you for your support.': 'Bedankt voor je steun.',
  'Finer finishes for the app; everything else is the same. Buying one encourages active development. Feature ideas and feedback are welcome on GitHub!': 'Fijnere afwerkingen voor de app; verder is alles hetzelfde. Met je aankoop moedig je actieve ontwikkeling aan. Ideeën en feedback zijn welkom op GitHub!',
  'Picture': 'Beeld', 'Labels': 'Labels', 'Analysis': 'Analyse', 'Language': 'Taal', 'Automatic': 'Automatisch', 
  'Brightness': 'Helderheid', 
  'Contrast': 'Contrast', 
  'Sharpness': 'Scherpte', 
  'Logarithmic': 'Logaritmisch', 'Linear': 'Lineair', 'Note names': 'Nootnamen',
  'Averaging': 'Middeling',
  'Ever': 'Altijd',
  'Notes on the waterfall': 'Noten op de waterval', 
  'Notes on the graph': 'Noten op de grafiek', 
  'Reference pitch': 'Referentietoon',
  'FFT size': 'FFT-grootte', 
  'Decimations': 'Decimaties', 
  'Window': 'Venster', 'Flat top': 'Flat-top', 'Rectangular': 'Rechthoekig', 
  'Interval': 'Interval', 
  'Look back': 'Terugkijken', 

  // settings.js: what each setting does
  'General': 'Algemeen', 'Frequency scale': 'Frequentieschaal', 'Lowest frequency': 'Laagste frequentie', 'Highest frequency': 'Hoogste frequentie', 'Peaks on the waterfall': 'Pieken op de waterval', 'Peaks on the graph': 'Pieken op de grafiek',
  'Label brightness': 'Helderheid van labels', 'Suggest the tuner': 'Stemapparaat voorstellen', 'Tuning of A4': 'Stemming van A4', 'Peak hold': 'Piekniveaus', 'Calmer long holds': 'Lange pieklijnen rustiger', 'File type': 'Bestandstype', 'on': 'aan', 'off': 'uit', 'More options': 'Meer opties',
  'The screen stays on while Klankbeeld listens or plays.': 'Het scherm blijft aan zolang Klankbeeld luistert of afspeelt.', 'This browser cannot do that.': 'Deze browser kan dat niet.',
  'Automatic follows your browser.': 'Automatisch volgt je browser.', 'A finer finish for the menus, icons and note names. Financial support encourages active development. Feature ideas and feedback are welcome on GitHub!': 'Een fijnere afwerking van de menu’s, iconen en nootnamen. Financiële steun moedigt actieve ontwikkeling aan. Ideeën en feedback zijn welkom op GitHub!',
  'Where the sound comes from. What is already on screen stays when you switch.': 'Waar het geluid vandaan komt. Wat al in beeld is, blijft staan als je wisselt.',
  'Makes this microphone louder or softer in this browser. It never changes by itself.': 'Maakt deze microfoon in deze browser harder of zachter. Dit verandert nooit vanzelf.',
  'Half of it is the highest frequency you can see: 48 kHz reaches 24 kHz.': 'De helft ervan is de hoogste frequentie die je kunt zien: 48 kHz reikt tot 24 kHz.',
  'In most palettes the colour follows the pitch, and louder is lighter.': 'Bij de meeste paletten volgt de kleur de toonhoogte, en is harder lichter.',
  'Higher brings out quiet sound.': 'Hoger maakt zacht geluid zichtbaarder.',
  'Higher sets loud and quiet further apart. Nothing is cut off at any contrast.': 'Hoger zet hard en zacht verder uit elkaar. Bij geen enkel contrast wordt iets afgekapt.',
  'Higher draws thinner lines. 0 shows the sound exactly as measured.': 'Hoger tekent dunnere lijnen. 0 toont het geluid precies zoals gemeten.',
  'Logarithmic gives every octave the same space, linear every hertz. Note names does as logarithmic, with notes along the axis.': 'Logaritmisch geeft elk octaaf evenveel ruimte, lineair elke hertz. Nootnamen is als logaritmisch, met noten langs de as.',
  'Where the frequency axis starts. You can also drag that end of the axis.': 'Waar de frequentieas begint. Je kunt dat eind van de as ook slepen.',
  'Where the frequency axis ends. A higher sampling rate reaches higher.': 'Waar de frequentieas eindigt. Een hogere samplefrequentie reikt hoger.', 'This sound reaches {0} kHz.': 'Dit geluid reikt tot {0} kHz.',
  'Marks what stays, at the end of the waterfall: | a steady tone, ∧ a broad peak, ∨ a trough. Hold its button on the picture for a list with gain and Q.': 'Merkt aan het einde van de waterval wat blijft: | een vaste toon, ∧ een brede piek, ∨ een dal. Houd de knop ervan op het beeld vast voor een lijst met versterking en Q.',
  'The same marks on the graph, with the Q to dial in on an equalizer. Fainter is less certain.': 'Dezelfde merktekens op de grafiek, met de Q om op een equalizer in te stellen. Vager is minder zeker.',
  'Names each note, and how far it is out of tune. A note that goes on keeps its name at the front of the waterfall. Overtones are fainter.': 'Noemt elke noot, en hoe ver hij ernaast zit. Een noot die doorklinkt houdt zijn naam vooraan in de waterval. Boventonen zijn vager.',
  'Chords': 'Akkoorden', 'Names the chord that the notes form together, along the time axis. It takes about a second, and shows nothing when it is not sure.': 'Noemt het akkoord dat de noten samen vormen, langs de tijdas. Dat duurt ongeveer een seconde, en bij twijfel staat er niets.',
  'Tempo': 'Tempo', 'Beats per minute, at the front of the waterfall. It needs about five seconds of a steady beat.': 'Tellen per minuut, vooraan in de waterval. Er is ongeveer vijf seconden een vaste beat voor nodig.', 'Adds the note to the frequency.': 'Zet de noot bij de frequentie.',
  'How clearly the labels stand out from the picture.': 'Hoe duidelijk de labels afsteken tegen het beeld.', 'Shows a small button when you hold one clear note.': 'Toont een knopje als je één duidelijke noot aanhoudt.',
  'The pitch that all notes are measured from. 440 Hz is the standard.': 'De toon waar alle noten vanaf worden gemeten. 440 Hz is de standaard.',
  'Adds a calm line: the average over this time. The raw line stays visible. Hold the graph to get here.': 'Voegt een rustige lijn toe: het gemiddelde over deze tijd. De ruwe lijn blijft zichtbaar. Houd de grafiek vast om hier te komen.',
  'Lines at the loudest level of the last seconds or minutes. Longer is fainter. Ever holds until you reset it.': 'Lijnen op het hardste niveau van de laatste seconden of minuten. Langer is vager. Altijd blijft staan tot je het wist.',
  'Long peak hold lines follow the average, so one short click does not move them.': 'Lange pieklijnen volgen het gemiddelde, zodat één korte tik ze niet verschuift.',
  'MP3 is small, with the waterfall as its cover. WAV keeps all quality, with the picture beside it.': 'MP3 is klein, met de waterval als hoes. WAV houdt alle kwaliteit, met de afbeelding ernaast.',
  'How far back you can scroll.': 'Hoe ver je terug kunt scrollen.', 'Uses up to about {0} MB of memory.': 'Gebruikt tot ongeveer {0} MB geheugen.',
  'How much sound is measured at a time. Larger tells pitches apart better, smaller reacts faster. Each step doubles the work.': 'Hoeveel geluid er per keer wordt gemeten. Groter houdt tonen beter uit elkaar, kleiner reageert sneller. Elke stap verdubbelt het werk.', 'Treble: steps of {0}, in {1}.': 'Hoog: stappen van {0}, in {1}.',
  'Extra measurements for the bass. More shows finer bass that reacts more slowly. Each adds a little work.': 'Extra metingen voor de lage tonen. Meer toont fijner laag dat trager reageert. Elke kost een beetje werk.', 'Bass: steps of {0}, in {1}.': 'Laag: stappen van {0}, in {1}.',
  'Flat top reads levels best, Blackman-Harris separates loud from quiet, Hann draws thinner lines. All take the same work.': 'Flat-top leest niveaus het best, Blackman-Harris scheidt hard van zacht, Hann tekent dunnere lijnen. Ze kosten allemaal evenveel werk.',
  'Time between two measurements. Longer is coarser and saves battery.': 'Tijd tussen twee metingen. Langer is grover en spaart de batterij.', '{0} times per second.': '{0} keer per seconde.',
  // ui.js: the note with the Pro look
  'Thank you for supporting the development of silly sound systems :)': 'Bedankt dat je de ontwikkeling van silly sound systems steunt :)',
  'Want to help it grow? Look for “klankbeeld” on GitHub, to share ideas, report bugs or help with the code.': 'Wil je helpen om het te laten groeien? Zoek “klankbeeld” op GitHub, en deel ideeën, meld fouten of help met de code.',
  'Looking good :) Please consider supporting the development of Klankbeeld.': 'Staat goed :) Overweeg om de ontwikkeling van Klankbeeld te steunen.',
  'Please consider unlocking {0}. You support the development, and get a simple visual upgrade :)': 'Overweeg om {0} te ontgrendelen. Je steunt de ontwikkeling, en krijgt er een simpele visuele upgrade voor :)',
  'Unlock {0}': 'Ontgrendel {0}', 'Standard': 'Standaard', 'Brass': 'Messing', 'Tube glow': 'Buizengloed', 'Pearl': 'Parelmoer',
  'Buy us a coffee': 'Trakteer ons op een koffie', 'Contribute on GitHub': 'Werk mee op GitHub', 'Close': 'Sluit',
  // main.js: labels of bookmarks and pins
  'Bookmark': 'Bladwijzer', 'Rename': 'Hernoemen', '{0} is running. Press and hold again to end it.': '{0} loopt. Houd nog eens ingedrukt om hem te stoppen.', '{0} is in the Library': '{0} staat in het Archief',
  'Its line on the graph': 'Zijn lijn op de grafiek', '{0} is on the graph': '{0} staat op de grafiek', '{0} is off the graph': '{0} staat niet meer op de grafiek',
  'Difference with this pin': 'Verschil met dit stuk', 'The graph shows the difference with {0}': 'De grafiek toont het verschil met {0}', 'The graph shows the sound again': 'De grafiek toont weer het geluid',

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

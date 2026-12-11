# Virtual Tutor

Läs `README.md`. Anteckningar finns i `vault/` (Obsidian, gitignorerad).

- Port 8480. Starta med `./tools/start.sh` (exporterar ELEVENLABS_API_KEY).
- Claude Code-sessionerna MÅSTE vara isolerade (`lib/claude.js`). Lägg aldrig till `--setting-sources user` eller ärvd miljö, för då läser och skriver appen i användarens personliga minne.
- Bilder förminskas till långsida ≤ 1568 px innan de skickas, så att Claudes pixelkoordinater gäller den sparade bilden.
- ElevenLabs-tal skapas bara när användaren klickar på Lyssna, aldrig automatiskt eller i förväg (Anders beslut). ElevenLabs kostar pengar. Testa med uppläsning avslagen, och generera aldrig ljud i tester utan att användaren sagt ja.
- Illustrationer: Claude skriver skript mot `public/tk.js`. Ändrar du tk:s API, uppdatera `TK_DOC` i `lib/widget.js` och höj `KIT_VERSION` om gamla skript kan gå sönder.

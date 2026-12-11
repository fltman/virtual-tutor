# Virtual Tutor

[![Support me on Patreon](https://img.shields.io/badge/Patreon-Support%20my%20work-FF424D?style=flat&logo=patreon&logoColor=white)](https://www.patreon.com/AndersBjarby)

*A web shell around Claude Code: snap a photo of a textbook page with your phone, see its concepts light up in a HUD layer in the desktop browser, click one and get an explanation tailored to the person you're explaining it to, with streamed text, per-paragraph speech (ElevenLabs) and an interactive illustration built on the fly.*

Ett webbskal på Claude Code. Du fotar något med mobilen, och kortet dyker upp i webbläsaren på datorn. Ett HUD-lager markerar begrepp, uppgifter och formler. Klickar du på ett av dem blurras bilden bort och en förklaring tar över:

- texten skrivs fram ord för ord
- varje stycke kan läsas upp för sig
- en interaktiv illustration byggs medan du läser

Allt anpassas efter vem förklaringen är till och hur den ska förklaras.

![HUD-lagret markerar begrepp, formler och uppgifter på ett fotograferat kort](docs/hud.png)

![En förklaring med text, uppläsning per stycke och interaktiv illustration](docs/forklaring.png)

## Så fungerar det

1. **Importera** visar en QR-kod. Mobilen (på samma wifi) öppnar en enkel kamerasida och skickar fotot. Det går också att dra in, välja eller klistra in en bild.
2. Claude Code ser bilden och svarar med begrepp, uppgifter och formler och deras exakta placering i pixlar. De visas som ett HUD-lager ovanpå kortet. Håller du muspekaren över en zon fälls en linje ut till en ruta med namn och ledtråd. Med hjulet eller ett nyp zoomar du in i bilden, och sedan kan du dra för att flytta den. Dubbelklick eller `0` visar hela bilden igen.
3. När du klickar på något körs två saker parallellt:
   - **Förklaringen** strömmas fram. Den har avsnitt, det viktigaste, en kontrollfråga och förslag att utforska vidare.
   - **Illustrationen** skrivs som ett kort skript mot det lilla ramverket [`tk`](public/tk.js), vilket tar cirka 15 s. Kraschar den rättar Claude den automatiskt en gång.
4. **Lyssna** finns per stycke. Talet skapas först när du klickar, med ElevenLabs `eleven_v4_turbo`, och sparas så att varje stycke bara kostar en gång.
5. **Inställningar:** profiler (vem förklarar jag för, och hur), språk, längd, röst, tempo och vilken modell som gör vad.

## Starta

```bash
npm install
export ELEVENLABS_API_KEY=...   # bara för uppläsning; tools/start.sh läser den från ~/.zprofile
./tools/start.sh                 # eller: npm start
open http://localhost:8480
```

Kräver Node 20+ och [Claude Code](https://claude.com/claude-code) installerat och inloggat (`claude`). Appen kör Claude Code headless med din egen inloggning.

## Säkerhet och integritet

- Allt utom mobilens uppladdningssida (med en slumpad token som gäller i 12 h) svarar bara för `localhost`.
- Claude Code-sessionerna körs isolerade från din egen konfiguration:
  - inga inställningar, ingen CLAUDE.md och inget auto-minne
  - inga MCP-servrar och inga verktyg
  - bara en tillåtelselista av miljövariabler
- Illustrationerna körs i en sandlådad iframe utan nätåtkomst.
- Foton, svar och ljud sparas lokalt i `data/`.

## Delar

| Fil | Vad |
|---|---|
| `server.js` | Express: uppladdning, SSE, cache, strömning, ElevenLabs-proxy |
| `lib/claude.js` | Kör `claude -p` isolerat med bild, JSON-schema och strömmade delsvar |
| `lib/prompts.js` | Promptar och scheman, där det mesta av beteendet bor |
| `lib/widget.js` | Sätter ihop illustrationer och beskriver `tk`-API:t för Claude |
| `public/tk.js` | Ramverket för illustrationerna |
| `public/partial-json.js` | Tolkar ofullständig JSON medan den strömmar |
| `public/` | Skrivbordet (`index.html`, `app.js`, `style.css`) och mobilsidan |

```bash
npm test
```

## Licens

MIT

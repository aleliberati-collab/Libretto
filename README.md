# Libretto

Registro finanziario personale come web app installabile (PWA): conti, sottoconti, depositi, investimenti per bucket, piano mensile e glide-path verso un obiettivo di capitale.

- **Offline:** dopo la prima apertura funziona senza rete.
- **Dati solo sul dispositivo:** tutto resta nel browser del telefono; il backup è un file JSON da esportare. Nessun dato personale vive in questo repository.
- **Coach:** i consigli automatici sono calcolati sul telefono. Collegando Claude (chiave API personale, salvata solo sul dispositivo) il coach risponde sui dati e propone modifiche da confermare; in quel caso i dati necessari alla risposta vanno ad Anthropic.
- **Parametri personali nelle Impostazioni:** obiettivo, ripartizione, percentuali del piano e nomi dei conti viaggiano nel backup, mai nel codice.

## Struttura

| File | Ruolo |
|---|---|
| `src/logic.js` | regole e calcoli, funzioni pure |
| `src/mutate.js` | tutte le modifiche ai dati, comprese quelle proposte dal coach (con controllo e anteprima) |
| `src/fisse.js`, `src/fisse.jsx` | spese fisse, media mensile e fondo d'emergenza |
| `src/tips.js` | consigli automatici e cose da fare |
| `src/coach.js`, `src/coach.jsx` | collegamento a Claude e conversazione |
| `src/store.js` | salvataggio: localStorage nella PWA, archivio della pagina su claude.ai |
| `src/app.jsx`, `src/movimenti.jsx`, `src/parts.jsx` | interfaccia |
| `app.js`, `sw.js` | generati da `npm run build` |
| `artifact/` | generata dalla build: la stessa app per claude.ai (non versionata) |

## Modificare

```
npm install
npm run build
```

Ogni build aggiorna `app.js` e la versione in `sw.js`: all'apertura successiva l'app mostra "Nuova versione pronta".

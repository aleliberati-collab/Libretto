// Build di Libretto: unisce src/ in app.js, rigenera sw.js con una nuova versione
// e prepara artifact/ (la stessa app per claude.ai: senza service worker, con i dati nell'archivio della pagina).
// Uso: npm install && npm run build
import { build } from "esbuild";
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { createHash } from "node:crypto";

await build({
  entryPoints: ["src/app.jsx"],
  outfile: "app.js",
  bundle: true,
  format: "iife",
  loader: { ".jsx": "jsx" },
  jsxFactory: "React.createElement",
  jsxFragment: "React.Fragment",
  target: ["chrome111", "safari16.4"],
  minify: true,
  charset: "utf8",
  legalComments: "none",
  logLevel: "info",
});

// la versione dipende dal contenuto: cambia solo se cambia davvero qualcosa
const hash = createHash("sha256");
for (const f of ["index.html", "style.css", "app.js", "manifest.webmanifest", "fonts/schibsted.woff2", "fonts/figtree.woff2"]) hash.update(readFileSync(f));
const version = hash.digest("hex").slice(0, 12);
writeFileSync("sw.js", readFileSync("sw.js.template", "utf8").replace("__VERSION__", version));
console.log("sw.js versione", version);

// ---------- versione per claude.ai ----------
const html = readFileSync("index.html", "utf8")
  .replace(/<meta name="theme-color"[^>]*>\n/g, "").replace(/<link rel="(manifest|icon|apple-touch-icon)"[^>]*>\n/g, "")
  .replace(/<div class="update-bar"[\s\S]*?<\/div>\n<\/div>\n/, "")
  .replace(/<script>\n\/\/ chiede al browser[\s\S]*?<\/script>\n/, "")
  .replace("</title>", `</title>\n<meta name="claude:search" content="Libretto: app di finanza personale in italiano. Conti, movimenti, investimenti, piano mensile grafici del patrimonio, del ritmo di spesa e un obiettivo di capitale. Un coach collegato a Claude risponde sui dati e propone modifiche da confermare. Budget tracker, registro spese, patrimonio.">`);
mkdirSync("artifact/fonts", { recursive: true });
mkdirSync("artifact/vendor", { recursive: true });
writeFileSync("artifact/index.html", html);
for (const f of ["app.js", "style.css", "fonts/schibsted.woff2", "fonts/figtree.woff2", "vendor/react.production.min.js", "vendor/react-dom.production.min.js"]) copyFileSync(f, "artifact/" + f);

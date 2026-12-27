// Teste de fumaça no navegador: abre o jogo em modo auto, joga uma partida inteira sozinho,
// tira prints de cada fase e falha se houver erro no console.
// Uso: npm run dev (em outro terminal) e depois `npm run e2e` ou `node tests/e2e/smoke.mjs http://localhost:5173`.
// Primeira vez: `npx playwright install chromium`.
import { mkdirSync } from "node:fs";
import { chromium, devices } from "playwright";

const base = process.argv[2] ?? "http://localhost:5173";
const out = new URL("./out/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader"] });
const page = await browser.newPage({ ...devices["iPhone 13"] });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

await page.goto(`${base}/?auto&seed=7&speed=12`);
const seen = new Set();
const deadline = Date.now() + 120_000;
while (Date.now() < deadline) {
  const phase = await page.evaluate(() => document.documentElement.dataset.phase ?? "TITLE");
  if (!seen.has(phase)) {
    seen.add(phase);
    await page.screenshot({ path: `${out}${seen.size}-${phase}.png` });
  }
  if (await page.locator('[data-testid="winner"]').count()) break;
  await page.waitForTimeout(150);
}
await page.screenshot({ path: `${out}final.png` });
const winner = await page
  .locator('[data-testid="winner"]')
  .first()
  .textContent()
  .catch(() => null);
await browser.close();

console.log("Fases vistas:", [...seen].join(" → "));
console.log("Resultado:", winner ?? "(não chegou ao fim)");
if (errors.length) console.error(`Erros no console:\n${errors.join("\n")}`);
process.exit(winner && errors.length === 0 ? 0 : 1);

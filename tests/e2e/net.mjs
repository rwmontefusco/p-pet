// Partida em dois aparelhos num Chromium de verdade: duas páginas, cada uma como um aparelho.
// 1) QR code: o anfitrião gera a oferta, o convidado abre o link #join= e devolve a resposta.
// 2) Código de sala: passa pelo ntfy.sh (precisa de internet).
// As duas páginas jogam no modo auto até o resultado aparecer nas duas telas.
// Uso: node tests/e2e/net.mjs http://localhost:4173 [qr|room|all]
import { mkdirSync } from "node:fs";
import { chromium, devices } from "playwright";

const base = process.argv[2] ?? "http://localhost:5173";
const which = process.argv[3] ?? "all";
const out = new URL("./out/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const Q = "?auto&speed=12";

const browser = await chromium.launch({
  args: [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    // Sem isso o Chromium esconde o endereço local atrás de um nome .local, que o runner não resolve.
    "--disable-features=WebRtcHideLocalIpsWithMdns",
  ],
});

async function device(name) {
  const ctx = await browser.newContext({ ...devices["iPhone 13"] });
  const page = await ctx.newPage();
  const errors = [];
  const logs = [];
  page.on("console", (m) => logs.push(`${name} ${m.type()}: ${m.text()}`));
  page.on("pageerror", (e) => errors.push(`${name}: ${e}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${name}: ${m.text()}`));
  return { page, errors, logs, name };
}

async function playToEnd(tag, host, guest) {
  const deadline = Date.now() + 240_000;
  let video = 0;
  let shots = 0;
  while (Date.now() < deadline) {
    const [hw, gw] = await Promise.all([
      host.page.locator('[data-testid="winner"]').count(),
      guest.page.locator('[data-testid="winner"]').count(),
    ]);
    const vw = await guest.page.evaluate(() => {
      const v = document.querySelector(".netvideo:not([hidden]) video");
      return v ? v.videoWidth : 0;
    });
    if (vw > video) {
      video = vw;
      if (shots++ < 2) {
        await guest.page.screenshot({ path: `${out}${tag}-guest-minigame-${shots}.png` });
        await host.page.screenshot({ path: `${out}${tag}-host-minigame-${shots}.png` });
      }
    }
    if (hw && gw) break;
    if (await guest.page.locator(".netlost").count()) throw new Error("o convidado perdeu a conexão");
    await host.page.waitForTimeout(150);
  }
  await host.page.screenshot({ path: `${out}${tag}-host-final.png` });
  await guest.page.screenshot({ path: `${out}${tag}-guest-final.png` });
  const hostWin = await host.page
    .locator('[data-testid="winner"]')
    .first()
    .textContent()
    .catch(() => null);
  const guestWin = await guest.page
    .locator('[data-testid="winner"]')
    .first()
    .textContent()
    .catch(() => null);
  return { hostWin, guestWin, video };
}

async function qr() {
  const host = await device("anfitrião");
  const guest = await device("convidado");
  await host.page.goto(`${base}/${Q}&net=host`);
  const offer = host.page.locator('[data-testid="offer"]');
  await host.page.waitForFunction(() => document.querySelector('[data-testid="offer"]')?.textContent, null, {
    timeout: 20_000,
  });
  const code = await offer.textContent();
  await host.page.screenshot({ path: `${out}qr-host-room.png` });
  console.log(`QR: oferta com ${code.length} caracteres`);
  await guest.page.goto(`${base}/${Q}#join=${code}`);
  await guest.page.waitForFunction(
    () => document.querySelector('[data-testid="answer"]')?.textContent,
    null,
    {
      timeout: 20_000,
    },
  );
  const answer = await guest.page.locator('[data-testid="answer"]').textContent();
  await guest.page.screenshot({ path: `${out}qr-guest-answer.png` });
  await host.page.evaluate((a) => {
    document.querySelector('[data-testid="answer-in"]').value = a;
    document.querySelector('[data-testid="answer-go"]').click();
  }, answer);
  const r = await playToEnd("qr", host, guest);
  return { ...r, errors: [...host.errors, ...guest.errors] };
}

async function room() {
  const host = await device("anfitrião");
  const guest = await device("convidado");
  await host.page.goto(`${base}/${Q}&net=host`);
  await host.page.waitForFunction(
    () => /^[A-Z]{4}$|^—$/.test(document.querySelector('[data-testid="code"]')?.textContent ?? ""),
    null,
    { timeout: 20_000 },
  );
  const code = await host.page.locator('[data-testid="code"]').textContent();
  if (code === "—") return { skipped: "o servidor de códigos não respondeu" };
  console.log(`Sala: código ${code}`);
  await guest.page.goto(`${base}/${Q}&net=join`);
  await guest.page.locator('[data-testid="code-in"]').fill(code);
  await guest.page.locator('[data-testid="code-go"]').click();
  await guest.page.waitForTimeout(20_000);
  const st = await guest.page.evaluate(
    () => document.querySelector("[data-st]")?.textContent ?? "(sem status)",
  );
  console.log(`Sala: status do convidado depois de 20 s: ${st}`);
  if (/serviço de códigos|servidor de códigos/.test(st))
    return { skipped: "o ntfy.sh recusou o runner do CI (bloqueia IPs de datacenter)" };
  console.log([...host.logs, ...guest.logs].filter((l) => /\[sala\]|\[rede\]|error/.test(l)).join("\n"));
  const r = await playToEnd("room", host, guest);
  return { ...r, errors: [...host.errors, ...guest.errors] };
}

let ok = true;
for (const [name, fn] of [
  ["qr", qr],
  ["room", room],
]) {
  if (which !== "all" && which !== name) continue;
  try {
    const r = await fn();
    if (r.skipped) {
      console.log(`${name}: pulado (${r.skipped})`);
      continue;
    }
    console.log(`${name}: anfitrião "${r.hostWin}", convidado "${r.guestWin}", vídeo ${r.video}px`);
    if (r.errors.length) console.error(`${name}: erros no console:\n${r.errors.join("\n")}`);
    const pass = r.hostWin && r.hostWin === r.guestWin && r.video > 0 && r.errors.length === 0;
    if (!pass) ok = false;
    console.log(`${name}: ${pass ? "PASSOU" : "FALHOU"}`);
  } catch (e) {
    ok = false;
    console.error(`${name}: FALHOU (${e})`);
  }
}
await browser.close();
process.exit(ok ? 0 : 1);

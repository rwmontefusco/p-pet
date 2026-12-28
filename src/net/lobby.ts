import { t } from "../i18n/t";
import { el, esc } from "../ui/dom";
import { Link } from "./link";
import { QrScanner, qrSvg } from "./qr";
import { joinRoom, normalizeCode, RoomHost } from "./room";
import { packSdp, unpackSdp } from "./sdpcode";

export type NetRole = "host" | "guest";
export interface NetSession {
  link: Link;
  role: NetRole;
}

/** O que vem depois de #join= no link do QR da sala. */
export function joinFromHash(hash: string): string | null {
  const m = /^#?join=([A-Za-z0-9_-]+)$/.exec(hash);
  return m ? m[1]! : null;
}

function withTimeout<T>(p: Promise<T>, ms: number, err: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(err)), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

function screen(host: HTMLElement, html: string): HTMLDivElement {
  const s = el("div", "screen title net-lobby");
  s.innerHTML = `<div class="box">${html}</div>`;
  host.append(s);
  return s;
}

function errText(e: unknown, code = ""): string {
  const m = e instanceof Error ? e.message : String(e);
  if (m === "no-room") return t("net.err_room", { code });
  if (m.startsWith("broker")) return t("net.err_server");
  if (m === "bad code") return t("net.err_code");
  return t("net.err_lan");
}

/**
 * Menu de rede. `auto` (testes): "host" cria a sala sozinho, "join" abre a tela de entrar.
 * `presetOffer`: o convidado chegou pelo link do QR, vai direto para a resposta.
 */
export async function netLobby(
  host: HTMLElement,
  opts: { auto: "host" | "join" | null; presetOffer?: string | null },
): Promise<NetSession | null> {
  if (opts.presetOffer) {
    const link = await answerScreen(host, opts.presetOffer);
    return link ? { link, role: "guest" } : null;
  }
  for (;;) {
    const s = screen(
      host,
      `<h1 class="small">${esc(t("net.title"))}</h1>
      <p>${esc(t("net.same_wifi"))}</p>
      <button class="primary" data-go="create" data-testid="net-create">${esc(t("net.create"))}</button>
      <button data-go="join" data-testid="net-join">${esc(t("net.join"))}</button>
      <button data-go="back">${esc(t("net.back"))}</button>`,
    );
    const go = await new Promise<string>((resolve) => {
      s.addEventListener("click", (e) => {
        const g = (e.target as HTMLElement).closest<HTMLElement>("[data-go]")?.dataset.go;
        if (g) resolve(g);
      });
      if (opts.auto === "host") setTimeout(() => resolve("create"), 150);
      if (opts.auto === "join") setTimeout(() => resolve("join"), 150);
    });
    s.remove();
    if (go === "back") return null;
    const link = go === "create" ? await hostScreen(host) : await joinScreen(host);
    if (link) return { link, role: go === "create" ? "host" : "guest" };
  }
}

/** Sala: mostra o código de 4 letras e o QR ao mesmo tempo. Vale o que conectar primeiro. */
function hostScreen(host: HTMLElement): Promise<Link | null> {
  const s = screen(
    host,
    `<p>${esc(t("net.same_wifi"))}</p>
    <p><b>${esc(t("net.code_label"))}</b></p>
    <div class="code" data-testid="code">····</div>
    <p class="hint" data-code-hint>${esc(t("net.code_wait"))}</p>
    <div class="qr" data-qr>${esc(t("net.qr_preparing"))}</div>
    <p class="hint">${esc(t("net.qr_hint"))}</p>
    <span hidden data-testid="offer"></span>
    <button data-go="scan">${esc(t("net.scan_answer"))}</button>
    <video class="cam" hidden playsinline muted></video>
    <details><summary>${esc(t("net.paste"))}</summary>
      <textarea data-testid="answer-in" autocapitalize="off" autocomplete="off" spellcheck="false"></textarea>
      <button data-go="paste" data-testid="answer-go">${esc(t("net.paste_go"))}</button></details>
    <p class="status" data-st></p>
    <button data-go="cancel">${esc(t("net.cancel"))}</button>`,
  );
  const q = <T extends HTMLElement>(sel: string) => s.querySelector<T>(sel)!;
  const status = (text: string, bad = false) => {
    const st = q("[data-st]");
    st.textContent = text;
    st.classList.toggle("bad", bad);
  };
  const room = new RoomHost();
  let qrLink: Link | null = null;
  let scanner: QrScanner | null = null;

  return new Promise((resolve) => {
    let done = false;
    const finish = (link: Link | null) => {
      if (done) {
        if (link) link.close();
        return;
      }
      done = true;
      scanner?.stop();
      room.close();
      if (qrLink && qrLink !== link) qrLink.close();
      s.remove();
      resolve(link);
    };

    room
      .open()
      .then((code) => {
        if (done) return room.close();
        q("[data-testid=code]").textContent = code;
        q("[data-code-hint]").textContent = t("net.code_hint");
        return room.waitGuest().then((link) => {
          status(t("net.connected"));
          finish(link);
        });
      })
      .catch(() => {
        q("[data-testid=code]").textContent = "—";
        q("[data-code-hint]").textContent = t("net.code_off");
      });

    void Link.host().then(async ({ link, offer }) => {
      if (done) return link.close();
      qrLink = link;
      const packed = await packSdp("offer", offer);
      const url = `${location.origin}${location.pathname}#join=${packed}`;
      q("[data-qr]").innerHTML = qrSvg(url);
      q("[data-testid=offer]").textContent = packed;
      link.ready.then(() => finish(link));
    });

    const acceptAnswer = async (text: string) => {
      try {
        const { kind, sdp } = await unpackSdp(text);
        if (kind !== "answer" || !qrLink) throw new Error("bad code");
        status(t("net.connecting"));
        await qrLink.accept(sdp);
        await withTimeout(qrLink.ready, 15000, "no-lan");
      } catch (e) {
        status(errText(e), true);
      }
    };

    s.addEventListener("click", async (e) => {
      const go = (e.target as HTMLElement).closest<HTMLElement>("[data-go]")?.dataset.go;
      if (go === "cancel") finish(null);
      if (go === "paste") void acceptAnswer(q<HTMLTextAreaElement>("textarea").value);
      if (go === "scan") {
        const video = q<HTMLVideoElement>("video");
        video.hidden = false;
        status(t("net.scanning"));
        scanner?.stop();
        scanner = new QrScanner(video);
        try {
          const text = await scanner.scan((x) => /^[zp][A-Za-z0-9_-]{20,}$/.test(x.trim()));
          video.hidden = true;
          void acceptAnswer(text);
        } catch (err) {
          video.hidden = true;
          if (!done && String(err).indexOf("stopped") < 0) status(t("net.camera_off"), true);
        }
      }
    });
  });
}

/** Entrar: código de 4 letras, ou ler o QR da sala com a câmera, ou colar o código. */
function joinScreen(host: HTMLElement): Promise<Link | null> {
  const s = screen(
    host,
    `<p>${esc(t("net.same_wifi"))}</p>
    <input class="codein" data-testid="code-in" maxlength="4" placeholder="${esc(t("net.code_input"))}" autocapitalize="characters" autocomplete="off" spellcheck="false">
    <button class="primary" data-go="enter" data-testid="code-go">${esc(t("net.enter"))}</button>
    <button data-go="scan">${esc(t("net.scan_room"))}</button>
    <video class="cam" hidden playsinline muted></video>
    <details><summary>${esc(t("net.paste"))}</summary>
      <textarea data-testid="offer-in" autocapitalize="off" autocomplete="off" spellcheck="false"></textarea>
      <button data-go="paste">${esc(t("net.paste_go"))}</button></details>
    <p class="status" data-st></p>
    <button data-go="back">${esc(t("net.back"))}</button>`,
  );
  const q = <T extends HTMLElement>(sel: string) => s.querySelector<T>(sel)!;
  const status = (text: string, bad = false) => {
    const st = q("[data-st]");
    st.textContent = text;
    st.classList.toggle("bad", bad);
  };
  const input = q<HTMLInputElement>("input");
  input.addEventListener("input", () => {
    input.value = normalizeCode(input.value);
  });
  let scanner: QrScanner | null = null;
  let busy = false;

  return new Promise((resolve) => {
    const toAnswer = async (raw: string) => {
      const packed = joinFromHash(raw.slice(raw.indexOf("#"))) ?? raw.trim();
      try {
        const { kind } = await unpackSdp(packed);
        if (kind !== "offer") throw new Error("bad code");
      } catch (e) {
        status(errText(e), true);
        return;
      }
      scanner?.stop();
      s.remove();
      resolve(await answerScreen(host, packed));
    };
    s.addEventListener("click", async (e) => {
      const go = (e.target as HTMLElement).closest<HTMLElement>("[data-go]")?.dataset.go;
      if (go === "back") {
        scanner?.stop();
        s.remove();
        resolve(null);
      }
      if (go === "enter" && !busy) {
        const code = normalizeCode(input.value);
        if (code.length !== 4) return status(t("net.code_input"), true);
        busy = true;
        status(t("net.connecting"));
        try {
          const link = await joinRoom(code);
          scanner?.stop();
          s.remove();
          resolve(link);
        } catch (err) {
          status(errText(err, code), true);
        } finally {
          busy = false;
        }
      }
      if (go === "paste") void toAnswer(q<HTMLTextAreaElement>("textarea").value);
      if (go === "scan") {
        const video = q<HTMLVideoElement>("video");
        video.hidden = false;
        status(t("net.scanning"));
        scanner?.stop();
        scanner = new QrScanner(video);
        try {
          const text = await scanner.scan(
            (x) => x.includes("#join=") || /^[zp][A-Za-z0-9_-]{20,}$/.test(x.trim()),
          );
          video.hidden = true;
          void toAnswer(text);
        } catch (err) {
          video.hidden = true;
          if (String(err).indexOf("stopped") < 0) status(t("net.camera_off"), true);
        }
      }
    });
  });
}

/** Convidado com a oferta em mãos: mostra o QR da resposta para quem criou a sala ler. */
async function answerScreen(host: HTMLElement, packedOffer: string): Promise<Link | null> {
  const s = screen(
    host,
    `<h1 class="small">${esc(t("net.answer_title"))}</h1>
    <p>${esc(t("net.answer_hint"))}</p>
    <div class="qr" data-qr>${esc(t("net.qr_preparing"))}</div>
    <span hidden data-testid="answer"></span>
    <button data-go="copy">${esc(t("net.copy"))}</button>
    <p class="status" data-st></p>
    <button data-go="back">${esc(t("net.cancel"))}</button>`,
  );
  const q = <T extends HTMLElement>(sel: string) => s.querySelector<T>(sel)!;
  const status = (text: string, bad = false) => {
    const st = q("[data-st]");
    st.textContent = text;
    st.classList.toggle("bad", bad);
  };
  let link: Link | null = null;
  try {
    const { kind, sdp } = await unpackSdp(packedOffer);
    if (kind !== "offer") throw new Error("bad code");
    const res = await Link.guest(sdp);
    link = res.link;
    const packed = await packSdp("answer", res.answer);
    q("[data-qr]").innerHTML = qrSvg(packed);
    q("[data-testid=answer]").textContent = packed;
  } catch (e) {
    q("[data-qr]").textContent = "";
    status(errText(e), true);
  }
  return new Promise((resolve) => {
    const finish = (l: Link | null) => {
      s.remove();
      resolve(l);
    };
    link?.ready.then(() => finish(link));
    s.addEventListener("click", async (e) => {
      const go = (e.target as HTMLElement).closest<HTMLElement>("[data-go]")?.dataset.go;
      if (go === "back") {
        link?.close();
        finish(null);
      }
      if (go === "copy") {
        try {
          await navigator.clipboard.writeText(q("[data-testid=answer]").textContent ?? "");
          status(t("net.copied"));
        } catch {
          status(t("net.err_code"), true);
        }
      }
    });
  });
}

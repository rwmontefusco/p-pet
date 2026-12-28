/**
 * Empacota uma descrição WebRTC (SDP) num texto curto para QR code ou link: deflate + base64url.
 * Prefixo "z" = comprimido, "p" = puro (navegador sem CompressionStream).
 */

function toB64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const res = new Response(
    new Blob([data as BlobPart])
      .stream()
      .pipeThrough(stream as unknown as TransformStream<Uint8Array, Uint8Array>),
  );
  return new Uint8Array(await res.arrayBuffer());
}

/** Tira do SDP o que não muda nada numa rede local, para o QR ficar menor. */
export function slimSdp(sdp: string): string {
  return sdp
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith("a=extmap-allow-mixed") && !l.startsWith("a=msid-semantic"))
    .join("\r\n")
    .concat("\r\n");
}

export async function packSdp(kind: "offer" | "answer", sdp: string): Promise<string> {
  const text = `${kind === "offer" ? "o" : "a"}${slimSdp(sdp)}`;
  const raw = new TextEncoder().encode(text);
  if (typeof CompressionStream !== "undefined") {
    try {
      return `z${toB64url(await pipe(raw, new CompressionStream("deflate-raw")))}`;
    } catch {
      /* cai para o texto puro */
    }
  }
  return `p${toB64url(raw)}`;
}

export async function unpackSdp(code: string): Promise<{ kind: "offer" | "answer"; sdp: string }> {
  const c = code.trim();
  const body = fromB64url(c.slice(1));
  let bytes: Uint8Array;
  if (c[0] === "z") bytes = await pipe(body, new DecompressionStream("deflate-raw"));
  else if (c[0] === "p") bytes = body;
  else throw new Error("bad code");
  const text = new TextDecoder().decode(bytes);
  const kind = text[0] === "o" ? "offer" : text[0] === "a" ? "answer" : null;
  if (!kind || !text.includes("v=0")) throw new Error("bad code");
  return { kind, sdp: text.slice(1) };
}

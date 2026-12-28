/**
 * Efeitos sonoros provisórios, sintetizados na hora (sem arquivos).
 * Quando o Rafael gravar os sons, troque cada entrada por um AudioBuffer carregado de public/audio/.
 * O iOS só libera áudio depois de um toque: chame unlockAudio() no primeiro clique.
 */
export type Sfx = "dice" | "coin" | "lose" | "star" | "hop" | "win" | "tap" | "spend" | "fail" | "item";

let ctx: AudioContext | null = null;
let muted = false;

export function unlockAudio(): void {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
  } catch {
    ctx = null;
  }
}

export function setMuted(m: boolean): void {
  muted = m;
}

const NOTES: Record<Sfx, [number, number, OscillatorType][]> = {
  dice: [
    [300, 0.04, "square"],
    [420, 0.04, "square"],
  ],
  hop: [[520, 0.06, "sine"]],
  coin: [
    [988, 0.06, "square"],
    [1319, 0.12, "square"],
  ],
  lose: [
    [330, 0.1, "triangle"],
    [247, 0.18, "triangle"],
  ],
  star: [
    [784, 0.08, "triangle"],
    [988, 0.08, "triangle"],
    [1319, 0.25, "triangle"],
  ],
  win: [
    [523, 0.1, "triangle"],
    [659, 0.1, "triangle"],
    [784, 0.3, "triangle"],
  ],
  tap: [[660, 0.03, "sine"]],
  spend: [
    [880, 0.05, "square"],
    [660, 0.05, "square"],
    [440, 0.09, "square"],
  ],
  fail: [
    [180, 0.12, "sawtooth"],
    [140, 0.2, "sawtooth"],
  ],
  item: [
    [523, 0.06, "sine"],
    [784, 0.06, "sine"],
    [1047, 0.14, "sine"],
  ],
};

let tap: ((name: Sfx) => void) | null = null;
let remoteOnly = false;

/**
 * Partida em dois aparelhos. Anfitrião: `tap` recebe todo som tocado, para mandar ao convidado.
 * Convidado: `remoteOnly` cala os sons locais e só toca os que chegam com `playRemote`,
 * assim os dois ouvem o mesmo, na mesma hora.
 */
export function setSfxTap(fn: ((name: Sfx) => void) | null): void {
  tap = fn;
}

export function setRemoteOnly(on: boolean): void {
  remoteOnly = on;
}

export function playRemote(name: string): void {
  if (name in NOTES) play(name as Sfx);
}

export function sfx(name: Sfx): void {
  tap?.(name);
  if (remoteOnly) return;
  play(name);
}

function play(name: Sfx): void {
  if (!ctx || muted) return;
  let t = ctx.currentTime;
  for (const [freq, dur, type] of NOTES[name]) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + dur);
    t += dur * 0.9;
  }
}

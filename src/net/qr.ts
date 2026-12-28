import jsQR from "jsqr";
import qrcode from "qrcode-generator";

/** QR code como SVG que escala sozinho. Correção L: o texto é longo e a tela é nítida. */
export function qrSvg(text: string): string {
  const q = qrcode(0, "L");
  q.addData(text, "Byte");
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}

interface Detector {
  detect(src: CanvasImageSource): Promise<{ rawValue: string }[]>;
}

/**
 * Lê QR pela câmera de trás. Usa o leitor do próprio navegador quando existe (Chrome no Android)
 * e o jsQR nos outros (Safari no iPhone). Resolve com o texto do primeiro QR em que `accept` diz sim.
 */
export class QrScanner {
  private stream: MediaStream | null = null;
  private stopped = false;

  constructor(private video: HTMLVideoElement) {}

  async scan(accept: (text: string) => boolean): Promise<string> {
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false,
    });
    this.video.srcObject = this.stream;
    this.video.setAttribute("playsinline", "");
    this.video.muted = true;
    await this.video.play();
    const Native = (window as unknown as { BarcodeDetector?: new (o: object) => Detector }).BarcodeDetector;
    const native = Native ? new Native({ formats: ["qr_code"] }) : null;
    const canvas = document.createElement("canvas");
    const g = canvas.getContext("2d", { willReadFrequently: true })!;
    return new Promise((resolve, reject) => {
      const tick = async () => {
        if (this.stopped) return reject(new Error("stopped"));
        const v = this.video;
        if (v.videoWidth) {
          let text: string | null = null;
          if (native) {
            try {
              text = (await native.detect(v))[0]?.rawValue ?? null;
            } catch {
              text = null;
            }
          } else {
            const scale = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
            canvas.width = Math.round(v.videoWidth * scale);
            canvas.height = Math.round(v.videoHeight * scale);
            g.drawImage(v, 0, 0, canvas.width, canvas.height);
            const img = g.getImageData(0, 0, canvas.width, canvas.height);
            text = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" })?.data ?? null;
          }
          if (text && accept(text)) {
            this.stop();
            return resolve(text);
          }
        }
        setTimeout(() => void tick(), 120);
      };
      void tick();
    });
  }

  stop(): void {
    this.stopped = true;
    for (const tr of this.stream?.getTracks() ?? []) tr.stop();
    this.stream = null;
    this.video.srcObject = null;
  }
}

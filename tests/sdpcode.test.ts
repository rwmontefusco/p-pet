import { describe, expect, it } from "vitest";
import { joinFromHash } from "../src/net/lobby";
import { normalizeCode, randomCode } from "../src/net/room";
import { packSdp, unpackSdp } from "../src/net/sdpcode";

const SDP = [
  "v=0",
  "o=- 4611731400430051336 2 IN IP4 127.0.0.1",
  "s=-",
  "t=0 0",
  "a=group:BUNDLE 0",
  "a=extmap-allow-mixed",
  "a=msid-semantic: WMS",
  "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
  "c=IN IP4 0.0.0.0",
  "a=candidate:1 1 udp 2113937151 3f2b1c4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f.local 54321 typ host generation 0 network-cost 999",
  "a=ice-ufrag:abcd",
  "a=ice-pwd:0123456789abcdefghijklmn",
  "a=fingerprint:sha-256 AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99",
  "a=setup:actpass",
  "a=mid:0",
  "a=sctp-port:5000",
  "a=max-message-size:262144",
  "",
].join("\r\n");

describe("código do QR", () => {
  it("empacota e desempacota a descrição WebRTC, menor que o original", async () => {
    const code = await packSdp("offer", SDP);
    expect(code).toMatch(/^[zp][A-Za-z0-9_-]+$/);
    expect(code.length).toBeLessThan(SDP.length);
    const back = await unpackSdp(code);
    expect(back.kind).toBe("offer");
    expect(back.sdp).toContain("a=ice-pwd:0123456789abcdefghijklmn");
    expect(back.sdp).not.toContain("extmap-allow-mixed");
  });

  it("recusa lixo", async () => {
    await expect(unpackSdp("zzzz")).rejects.toThrow();
    await expect(unpackSdp("hello")).rejects.toThrow();
  });

  it("lê o link do QR e normaliza o código da sala", () => {
    expect(joinFromHash("#join=zAbc_-9")).toBe("zAbc_-9");
    expect(joinFromHash("#petisco")).toBeNull();
    expect(normalizeCode(" bc-d f9x ")).toBe("BCDF");
    expect(randomCode()).toMatch(/^[BCDFGHJKLMNPQRSTVWXZ]{4}$/);
  });
});

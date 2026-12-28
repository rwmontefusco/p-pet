const mk = (id) => new Promise((res, rej) => {
  const ws = new WebSocket(`wss://0.peerjs.com/peerjs?key=peerjs&id=${id}&token=${Math.random().toString(36).slice(2)}&version=1.5.5`);
  ws.onmessage = (e) => { const m = JSON.parse(e.data); console.log(id, "got", m.type, m.src ?? "", JSON.stringify(m.payload ?? {})); if (m.type === "OPEN") res(ws); };
  ws.onerror = (e) => rej(new Error("ws error " + id));
});
const a = "projetopet-diag-a" + Date.now(), b = "projetopet-diag-b" + Date.now();
const wa = await mk(a); const wb = await mk(b);
wb.send(JSON.stringify({ type: "OFFER", dst: a, payload: { hello: 1 } }));
wb.send(JSON.stringify({ type: "OFFER", dst: a, payload: { sdp: "x", type: "data", connectionId: "dc_1" } }));
setInterval(() => { wa.send('{"type":"HEARTBEAT"}'); wb.send('{"type":"HEARTBEAT"}'); }, 4000);
setTimeout(() => process.exit(0), 15000);

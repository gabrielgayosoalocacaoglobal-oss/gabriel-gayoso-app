// Abre o programa gerado e confere se a tela carrega. Se não carregar, a versão não é publicada.
import { spawn } from "node:child_process";

const p = spawn("dist/win-unpacked/Gabriel Gayoso.exe", ["--remote-debugging-port=9222"], { stdio: "ignore" });
let saiu = false;
p.on("exit", () => (saiu = true));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function ler() {
  const abas = await (await fetch("http://127.0.0.1:9222/json")).json();
  const aba = abas.find((a) => a.type === "page" && a.url.startsWith("app://local/"));
  if (!aba) return null;
  const ws = new WebSocket(aba.webSocketDebuggerUrl);
  await new Promise((ok, erro) => ((ws.onopen = ok), (ws.onerror = erro)));
  const texto = await new Promise((ok) => {
    ws.onmessage = (m) => ok(JSON.parse(m.data).result?.result?.value ?? "");
    ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: "document.body.innerText", returnByValue: true } }));
  });
  ws.close();
  return { url: aba.url, texto };
}

let r = null;
for (let i = 0; i < 45 && !saiu; i++) {
  await espera(2000);
  r = await ler().catch(() => null);
  if (/Gabriel Gayoso/.test(r?.texto ?? "")) break;
}
p.kill();
if (saiu || !r || !/Gabriel Gayoso/.test(r.texto)) throw new Error(`O programa não abriu direito. Fechou sozinho: ${saiu}. Tela: ${JSON.stringify(r)}`);
if (/tela falhou|algo deu errado|application error/i.test(r.texto)) throw new Error("O programa abriu com erro: " + r.texto.slice(0, 300));
console.log("Abriu em", r.url, "|", r.texto.trim().slice(0, 200).replace(/\n+/g, " | "));
process.exit(0);

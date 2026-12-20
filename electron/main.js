const { app, BrowserWindow, protocol, net, shell, dialog, ipcMain, globalShortcut, Tray, Menu, nativeImage, safeStorage } = require("electron");
const fs = require("fs");
const { autoUpdater } = require("electron-updater");
const path = require("path");
const { pathToFileURL } = require("url");

const OUT = path.join(__dirname, "..", "out");
const ICONE = path.join(__dirname, "..", "build", "icon.png");
const ATALHO_CAPTURA = "CommandOrControl+Shift+Space";

// necessário para as notificações do Windows aparecerem com o nome do app
app.setAppUserModelId("br.dbv.gabrielgayoso");

// uma instância só: abrir o atalho de novo foca a janela existente
if (!app.requestSingleInstanceLock()) app.quit();

protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

// backgroundThrottling desligado: escondido na bandeja, o app continua conferindo os lembretes de 15 minutos na hora certa
const web = () => ({ contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, preload: path.join(__dirname, "preload.js") });
let win;
let janelaCaptura = null;
let janelaFoco = null;
let tray = null;
let saindo = false;

function mostrar() {
  if (!win || win.isDestroyed()) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: "#0B1524",
    title: "Gabriel Gayoso",
    icon: ICONE,
    autoHideMenuBar: true,
    show: !process.argv.includes("--oculto"), // aberto junto com o Windows: começa na bandeja
    webPreferences: web(),
  });
  win.loadURL("app://local/");
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });
  // fechar a janela esconde o app na bandeja (captura e lembretes continuam); "Sair" fica no menu da bandeja
  win.on("close", (e) => {
    if (saindo) return;
    e.preventDefault();
    win.hide();
    const aviso = path.join(app.getPath("userData"), "aviso-bandeja");
    if (!fs.existsSync(aviso) && tray) {
      fs.writeFileSync(aviso, "1");
      tray.displayBalloon?.({
        title: "Gabriel Gayoso continua na bandeja",
        content: "Capture de qualquer lugar com Ctrl+Shift+Espaço. Para sair de vez, use o ícone da bandeja.",
      });
    }
  });
}

// Captura rápida: janela pequena sobre qualquer programa, grava direto na Inbox
function abrirCaptura() {
  if (janelaCaptura && !janelaCaptura.isDestroyed()) {
    janelaCaptura.show();
    janelaCaptura.focus();
    return;
  }
  janelaCaptura = new BrowserWindow({
    width: 560,
    height: 132,
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    center: true,
    backgroundColor: "#0B1524",
    webPreferences: web(),
  });
  janelaCaptura.loadURL("app://local/captura");
  janelaCaptura.once("ready-to-show", () => {
    janelaCaptura.show();
    janelaCaptura.focus();
  });
  janelaCaptura.on("blur", () => janelaCaptura && !janelaCaptura.isDestroyed() && janelaCaptura.close());
  janelaCaptura.on("closed", () => (janelaCaptura = null));
}

// Modo foco: janelinha sempre por cima de qualquer programa, no canto inferior direito, com o bloco ou a tarefa em curso
function abrirFoco() {
  if (janelaFoco && !janelaFoco.isDestroyed()) {
    janelaFoco.show();
    janelaFoco.focus();
    return;
  }
  const { screen } = require("electron");
  const area = screen.getPrimaryDisplay().workArea;
  const largura = 360;
  const altura = 176;
  janelaFoco = new BrowserWindow({
    width: largura,
    height: altura,
    minWidth: 280,
    minHeight: 140,
    x: area.x + area.width - largura - 16,
    y: area.y + area.height - altura - 16,
    frame: false,
    resizable: true,
    alwaysOnTop: true,
    skipTaskbar: false,
    show: false,
    title: "Modo foco",
    icon: ICONE,
    backgroundColor: "#0B1524",
    webPreferences: web(),
  });
  janelaFoco.setAlwaysOnTop(true, "floating");
  janelaFoco.loadURL("app://local/foco");
  janelaFoco.once("ready-to-show", () => janelaFoco.show());
  janelaFoco.on("closed", () => (janelaFoco = null));
}

function criarBandeja() {
  const img = nativeImage.createFromPath(ICONE).resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip("Gabriel Gayoso");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Abrir Gabriel Gayoso", click: mostrar },
      { label: "Captura rápida  (Ctrl+Shift+Espaço)", click: abrirCaptura },
      { label: "Modo foco", click: abrirFoco },
      { type: "separator" },
      {
        label: "Sair",
        click: () => {
          saindo = true;
          app.quit();
        },
      },
    ]),
  );
  tray.on("click", mostrar);
}

function atualizacoes() {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true; // se você ignorar o aviso, instala ao fechar
  autoUpdater.on("update-downloaded", async (info) => {
    const r = await dialog.showMessageBox(win, {
      type: "info",
      buttons: ["Reiniciar agora", "Depois"],
      defaultId: 0,
      title: "Atualização pronta",
      message: `A versão ${info.version} já foi baixada.`,
      detail: "Reinicie para usar a versão nova. Se escolher Depois, ela é instalada quando você sair do app pela bandeja.",
    });
    if (r.response === 0) {
      saindo = true;
      autoUpdater.quitAndInstall();
    }
  });
  autoUpdater.on("error", () => {}); // sem internet ou sem release: ignora em silêncio
  const checar = () => autoUpdater.checkForUpdates().catch(() => {});
  checar();
  setInterval(checar, 60 * 60 * 1000); // a cada hora
}

// Backups: arquivos JSON na pasta Documentos, em "Backup Gabriel Gayoso"; ficam os 30 mais recentes
const PASTA = () => path.join(app.getPath("documents"), "Backup Gabriel Gayoso");
const listar = () => {
  try {
    return fs
      .readdirSync(PASTA())
      .filter((f) => /^backup-\d{4}-\d{2}-\d{2}\.json$/.test(f))
      .map((f) => ({ f, t: fs.statSync(path.join(PASTA(), f)).mtimeMs }))
      .sort((a, b) => b.t - a.t);
  } catch {
    return [];
  }
};
ipcMain.handle("backup:salvar", (_e, nome, json) => {
  // diário (backup-AAAA-MM-DD.json, fica entre os 30 mais recentes) ou o de antes de Recomeçar do zero (nunca é apagado)
  if (!/^backup-(recomecar-\d{4}-\d{2}-\d{2}-\d{4}|\d{4}-\d{2}-\d{2})\.json$/.test(nome) || typeof json !== "string") throw new Error("backup inválido");
  fs.mkdirSync(PASTA(), { recursive: true });
  const arquivo = path.join(PASTA(), nome);
  fs.writeFileSync(arquivo + ".tmp", json, "utf8");
  fs.renameSync(arquivo + ".tmp", arquivo);
  for (const x of listar().slice(30)) fs.rmSync(path.join(PASTA(), x.f), { force: true });
  return { arquivo, quando: Date.now() };
});
// Senha do backup: guardada cifrada pelo Windows (safeStorage), só para este usuário do computador
const ARQ_SENHA = () => path.join(app.getPath("userData"), "backup-senha.bin");
ipcMain.handle("backup:senha:definir", (_e, senha) => {
  if (!senha) {
    fs.rmSync(ARQ_SENHA(), { force: true });
    return false;
  }
  if (typeof senha !== "string" || senha.length < 8 || !safeStorage.isEncryptionAvailable()) throw new Error("senha inválida");
  fs.writeFileSync(ARQ_SENHA(), safeStorage.encryptString(senha));
  return true;
});
ipcMain.handle("backup:senha:ler", () => {
  try {
    return safeStorage.decryptString(fs.readFileSync(ARQ_SENHA()));
  } catch {
    return null;
  }
});
ipcMain.handle("backup:ultimo", () => {
  const u = listar()[0];
  return u ? { arquivo: path.join(PASTA(), u.f), quando: u.t } : null;
});

// Captura: fecha a janelinha e avisa a janela principal para recarregar a Inbox
ipcMain.handle("captura:abrir", () => abrirCaptura());
ipcMain.handle("janela:mostrar", () => mostrar());
ipcMain.handle("foco:abrir", () => abrirFoco());
ipcMain.handle("foco:fechar", () => janelaFoco && !janelaFoco.isDestroyed() && janelaFoco.close());
ipcMain.handle("captura:salva", () => {
  if (janelaCaptura && !janelaCaptura.isDestroyed()) janelaCaptura.close();
  if (win && !win.isDestroyed()) win.webContents.send("captura:salva");
});
ipcMain.handle("captura:cancelar", () => janelaCaptura && !janelaCaptura.isDestroyed() && janelaCaptura.close());

// Abrir junto com o Windows: só liga se você escolher em Ajustes
ipcMain.handle("sistema:abrirComWindows:ler", () => app.getLoginItemSettings().openAtLogin);
ipcMain.handle("sistema:abrirComWindows:definir", (_e, ligar) => {
  app.setLoginItemSettings({ openAtLogin: !!ligar, args: ["--oculto"] });
  return app.getLoginItemSettings().openAtLogin;
});

app.whenReady().then(() => {
  protocol.handle("app", (req) => {
    let p = decodeURIComponent(new URL(req.url).pathname);
    if (p.endsWith("/")) p += "index.html";
    let file = path.normalize(path.join(OUT, p));
    if (!file.startsWith(OUT)) return new Response("forbidden", { status: 403 });
    if (!path.extname(file)) file += ".html";
    // endereço que não existe (rota antiga): a página 404 leva para Hoje
    if (!fs.existsSync(file)) file = path.join(OUT, "404.html");
    return net.fetch(pathToFileURL(file).toString());
  });
  createWindow();
  criarBandeja();
  globalShortcut.register(ATALHO_CAPTURA, abrirCaptura);
  atualizacoes();
  app.on("activate", mostrar);
});

app.on("second-instance", mostrar);
app.on("before-quit", () => (saindo = true));
app.on("will-quit", () => globalShortcut.unregisterAll());
// a janela só é escondida, então o app não encerra sozinho
app.on("window-all-closed", () => {});

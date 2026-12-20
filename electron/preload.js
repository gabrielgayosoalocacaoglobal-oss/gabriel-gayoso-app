const { contextBridge, ipcRenderer } = require("electron");

// Única ponte entre a página e o computador: backups, captura rápida e abrir com o Windows.
contextBridge.exposeInMainWorld("desktop", {
  salvarBackup: (nome, json) => ipcRenderer.invoke("backup:salvar", nome, json),
  definirSenhaBackup: (senha) => ipcRenderer.invoke("backup:senha:definir", senha),
  lerSenhaBackup: () => ipcRenderer.invoke("backup:senha:ler"),
  ultimoBackup: () => ipcRenderer.invoke("backup:ultimo"),
  abrirCaptura: () => ipcRenderer.invoke("captura:abrir"),
  capturaSalva: () => ipcRenderer.invoke("captura:salva"),
  cancelarCaptura: () => ipcRenderer.invoke("captura:cancelar"),
  aoSalvarCaptura: (cb) => {
    const f = () => cb();
    ipcRenderer.on("captura:salva", f);
    return () => ipcRenderer.removeListener("captura:salva", f);
  },
  abrirComWindows: () => ipcRenderer.invoke("sistema:abrirComWindows:ler"),
  definirAbrirComWindows: (ligar) => ipcRenderer.invoke("sistema:abrirComWindows:definir", !!ligar),
  mostrarJanela: () => ipcRenderer.invoke("janela:mostrar"),
  abrirFoco: () => ipcRenderer.invoke("foco:abrir"),
  fecharFoco: () => ipcRenderer.invoke("foco:fechar"),
});

// Desktop PM4: embute o servidor (API + painel) e abre a janela administrativa.
// O servidor continua acessível na rede local para o app iOS dos funcionários.
const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const path = require('node:path');

const PORT = Number(process.env.PORT) || 3000;
const serverEntry = app.isPackaged
  ? path.join(process.resourcesPath, 'server', 'src', 'index.js')
  : path.join(__dirname, '..', 'server', 'src', 'index.js');

let win;
let running;

async function boot() {
  // Dados ficam fora do app (sobrevivem a atualizações): ~/.config/PM4 Cleaning/data etc.
  const dataDir = process.env.PM4_DATA_DIR || path.join(app.getPath('userData'), 'data');
  running = await require(serverEntry).start({ dataDir, port: PORT });
  const port = running.server.address().port;

  win = new BrowserWindow({ width: 1320, height: 860, title: 'PM4 Cleaning', webPreferences: { contextIsolation: true } });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.loadURL(`http://localhost:${port}`);
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'PM4', submenu: [
      { label: 'Abrir pasta de dados', click: () => shell.openPath(dataDir) },
      { label: 'Endereço para o app iOS', click: () => dialog.showMessageBox(win, { message: 'No app iOS, informe o endereço do servidor:', detail: `http://<IP-desta-máquina>:${port}\n\nOs IPs da rede local aparecem no log do servidor.` }) },
      { type: 'separator' }, { role: 'quit', label: 'Sair' }] },
    { label: 'Editar', submenu: [{ role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'Exibir', submenu: [{ role: 'reload' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }] },
  ]));
}

app.whenReady().then(() => boot().catch((e) => { dialog.showErrorBox('PM4 Cleaning', String(e.stack || e)); app.quit(); }));
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => running?.server.close());

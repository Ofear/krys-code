// A second app with one text field, for the focus tests. Writes what was typed into the file given as its argument.
const { app, BrowserWindow } = require('electron'), file = process.argv[2];
app.whenReady().then(() => {
  const w = new BrowserWindow({ x: 20, y: 20, width: 600, height: 420, title: 'Other app', webPreferences: { nodeIntegration: true, contextIsolation: false } });
  w.loadURL('data:text/html,' + encodeURIComponent(`<title>Other app</title><textarea id=i autofocus style="width:90%;height:300px;font-size:24px"></textarea><script>document.getElementById('i').oninput = e => require('fs').writeFileSync(${JSON.stringify(file)}, e.target.value)</script>`));
});
app.on('window-all-closed', () => app.quit());

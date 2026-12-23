const { app, BrowserWindow, shell } = require('electron')
const path = require('node:path')

const PROTOCOL = 'travelbeaver'

// Single-instance lock for handling deep-link OAuth callbacks (travelbeaver://auth?token=...)
const gotTheLock = app.requestSingleInstanceLock()
if (!gotTheLock) {
  app.quit()
}

let mainWindow = null

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    title: '海狸旅行 TravelBeaver',
    backgroundColor: '#F4F6F5',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  // Open external http(s) links (Google Maps, OAuth, GitHub) in system browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url)
      return { action: 'deny' }
    }
    return { action: 'allow' }
  })

  mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

function handleDeepLink(urlStr) {
  if (!urlStr || !mainWindow) return
  try {
    const parsed = new URL(urlStr)
    const token = parsed.searchParams.get('token')
    if (token) {
      mainWindow.webContents.executeJavaScript(
        `localStorage.setItem('travelbeaver_cloud_token', ${JSON.stringify(token)}); window.location.reload();`,
      )
    }
  } catch {
    // ignore malformed URL
  }
}

app.setAsDefaultProtocolClient(PROTOCOL)

app.on('second-instance', (_event, argv) => {
  const url = argv.find((a) => a.startsWith(`${PROTOCOL}://`))
  if (url) handleDeepLink(url)
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  }
})

app.on('open-url', (event, url) => {
  event.preventDefault()
  handleDeepLink(url)
})

app.whenReady().then(() => {
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

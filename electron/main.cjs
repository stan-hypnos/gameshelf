const {
  app,
  BrowserWindow,
  ipcMain,
  protocol,
  net,
  dialog,
  shell,
  Menu,
  nativeImage,
  nativeTheme,
} = require('electron')
const path = require('path')
const fs = require('fs')
const { pathToFileURL } = require('url')

const baidu = require('./baidu.cjs')

app.setName('GameShelf')
nativeTheme.themeSource = 'dark'

// 自动化测试时使用隔离的数据目录（正常运行不会触发）
if (process.env.GS_E2E_USER_DATA) {
  app.setPath('userData', process.env.GS_E2E_USER_DATA)
}

const DIST = path.join(__dirname, '..', 'dist')
const RENDERER_URL = 'app://gameshelf/index.html'

let mainWindow = null
let baiduPageWindow = null
/** 百度窗口挑好、但主窗口还没收下的底图（表单没开着时靠它补上） */
let pendingPick = null

// ---------- 自定义 app:// 协议：让 IndexedDB 等按安全来源正常工作 ----------
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
])

const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}

function coversDir() {
  return path.join(app.getPath('userData'), 'covers')
}

function safeJoin(root, rel) {
  const target = path.resolve(root, '.' + path.sep + rel.replace(/^[\/\\]+/, ''))
  if (!target.startsWith(path.resolve(root) + path.sep) && target !== path.resolve(root)) return null
  return target
}

/** 封面文件名白名单：必须是普通文件名，明确挡掉 . / .. / 带路径分隔符的东西 */
function isSafeCoverName(name) {
  if (typeof name !== 'string' || !name) return false
  if (name === '.' || name === '..' || name.includes('..')) return false
  return /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(name) && !/[\\/]/.test(name)
}

function registerAppProtocol() {
  protocol.handle('app', async (req) => {
    const url = new URL(req.url)
    let rel = decodeURIComponent(url.pathname)
    if (!rel || rel === '/') rel = '/index.html'
    if (rel === '/index.html') rel = '/index.html'

    if (rel.startsWith('/covers/')) {
      const file = safeJoin(coversDir(), rel.replace('/covers/', ''))
      if (!file || !fs.existsSync(file)) return new Response('Not Found', { status: 404 })
      const ext = path.extname(file).toLowerCase()
      const res = await net.fetch(pathToFileURL(file).toString())
      const headers = new Headers(res.headers)
      headers.set(
        'Content-Type',
        ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg',
      )
      return new Response(res.body, { status: res.status, headers })
    }

    const file = safeJoin(DIST, rel)
    if (!file || !fs.existsSync(file)) {
      // SPA 兜底
      const index = path.join(DIST, 'index.html')
      if (fs.existsSync(index)) return net.fetch(pathToFileURL(index).toString())
      return new Response('Not Found', { status: 404 })
    }
    const res = await net.fetch(pathToFileURL(file).toString())
    const ext = path.extname(file).toLowerCase()
    if (MIME[ext]) {
      const headers = new Headers(res.headers)
      headers.set('Content-Type', MIME[ext])
      return new Response(res.body, { status: res.status, headers })
    }
    return res
  })
}

function createMainWindow() {
  const win = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 980,
    minHeight: 660,
    show: false,
    backgroundColor: '#0a0a0c',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 18, y: 20 },
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  })

  win.once('ready-to-show', () => win.show())
  win.loadURL(process.env.VITE_DEV_SERVER_URL || RENDERER_URL)

  // 渲染进程崩溃时留一个纯黑窗口是最糟的体验：自动重载，连续崩才停下报错
  let crashCount = 0
  win.webContents.on('did-finish-load', () => {
    setTimeout(() => {
      crashCount = 0
    }, 20000)
  })
  win.webContents.on('render-process-gone', (_e, details) => {
    console.error('[main] renderer gone:', details && details.reason)
    if (win.isDestroyed()) return
    crashCount += 1
    if (crashCount <= 3) {
      setTimeout(() => {
        if (!win.isDestroyed()) win.reload()
      }, 300)
    } else {
      dialog.showMessageBox(win, {
        type: 'error',
        title: 'GameShelf 界面反复崩溃',
        message: '界面已经连续崩溃多次，数据仍然在本地数据库里。',
        detail: '可以先重新打开应用；如果反复出现，请到数据目录备份后反馈。',
        buttons: ['确定'],
      })
      crashCount = 0
    }
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.on('closed', () => {
    mainWindow = null
    // 主窗口关掉就代表退出应用；百度图片那个独立窗口必须一起关，
    // 否则它会独自把进程续命，下次双击只会命中单实例锁、什么都不显示。
    if (baiduPageWindow && !baiduPageWindow.isDestroyed()) baiduPageWindow.destroy()
    baiduPageWindow = null
  })
  return win
}

// ---------- 封面：百度搜索 ----------
ipcMain.handle('cover:search', async (_e, { keyword, page }) => {
  return baidu.searchBaiduImages(keyword, page)
})

ipcMain.handle('image:proxy', async (_e, url) => {
  const dataUrl = await baidu.proxyThumb(url)
  return { dataUrl }
})

ipcMain.handle('cover:saveFromUrl', async (_e, url) => {
  try {
    const file = await baidu.downloadAndSaveCover(url, coversDir())
    return { file }
  } catch (e) {
    return { error: String((e && e.message) || e) }
  }
})

ipcMain.handle('cover:saveDataUrl', async (_e, dataUrl) => {
  try {
    const file = await baidu.saveDataUrlCover(dataUrl, coversDir())
    return { file }
  } catch (e) {
    return { error: String((e && e.message) || e) }
  }
})

// 裁剪编辑器用的底图：解码后缩到最长边 1600，只承担预览与导出，不做任何裁剪
function toCropDataUrl(buf, maxSide = 1600) {
  const img = nativeImage.createFromBuffer(buf)
  if (img.isEmpty()) throw new Error('无法解析图片')
  const s = img.getSize()
  let out = img
  if (Math.max(s.width, s.height) > maxSide) {
    out = s.width >= s.height ? img.resize({ width: maxSide }) : img.resize({ height: maxSide })
  }
  return 'data:image/jpeg;base64,' + out.toJPEG(92).toString('base64')
}

ipcMain.handle('cover:readImage', async (_e, url) => {
  try {
    const buf = await baidu.fetchBinary(url)
    return { dataUrl: toCropDataUrl(buf) }
  } catch (e) {
    return { dataUrl: null, error: String((e && e.message) || e) }
  }
})

// 本地图片同样先交给裁剪编辑器，不再直接居中裁死
ipcMain.handle('cover:pickLocal', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: '选择本地封面图片',
    properties: ['openFile'],
    filters: [{ name: '图片', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'] }],
  })
  if (res.canceled || !res.filePaths.length) return { canceled: true }
  try {
    const buf = fs.readFileSync(res.filePaths[0])
    return { dataUrl: toCropDataUrl(buf) }
  } catch (e) {
    return { error: '图片读取失败：' + String((e && e.message) || e) }
  }
})

ipcMain.handle('cover:upload', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: '选择本地封面图片',
    properties: ['openFile'],
    filters: [{ name: '图片', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'] }],
  })
  if (res.canceled || !res.filePaths.length) return { canceled: true }
  try {
    const buf = fs.readFileSync(res.filePaths[0])
    const jpeg = await baidu.normalizeImage(buf)
    const file = baidu.saveCoverBuffer(jpeg, coversDir())
    return { file }
  } catch (e) {
    return { error: '图片读取失败：' + String((e && e.message) || e) }
  }
})

ipcMain.handle('cover:delete', async (_e, file) => {
  try {
    if (!isSafeCoverName(file)) return { ok: false }
    const p = path.join(coversDir(), file)
    if (fs.existsSync(p)) fs.unlinkSync(p)
    return { ok: true }
  } catch {
    return { ok: false }
  }
})

ipcMain.handle('cover:readMany', async (_e, files) => {
  const out = {}
  for (const f of Array.isArray(files) ? files : []) {
    if (!isSafeCoverName(f)) continue
    try {
      const p = path.join(coversDir(), f)
      if (!fs.existsSync(p)) continue
      const buf = fs.readFileSync(p)
      const ext = path.extname(f).toLowerCase()
      const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg'
      out[f] = `data:${mime};base64,${buf.toString('base64')}`
    } catch {
      /* 忽略单张失败 */
    }
  }
  return out
})

// ---------- 百度图片网页窗口（真实页面 + 悬停「设为封面」按钮） ----------
function openBaiduPage(keyword) {
  const kw = String(keyword || '').trim()
  const targetUrl = `https://image.baidu.com/search/index?tn=baiduimage&word=${encodeURIComponent(kw)}`
  if (baiduPageWindow && !baiduPageWindow.isDestroyed()) {
    baiduPageWindow.focus()
    baiduPageWindow.loadURL(targetUrl)
    return
  }
  const win = new BrowserWindow({
    width: 1240,
    height: 860,
    title: `百度图片 - ${kw}`,
    backgroundColor: '#ffffff',
    webPreferences: {
      preload: path.join(__dirname, 'preload-baidu.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      images: true,
    },
  })
  baiduPageWindow = win
  win.on('closed', () => {
    baiduPageWindow = null
  })
  win.webContents.on('did-finish-load', () => {
    if (process.env.GS_DEBUG_BAIDU) console.log('[baidupage] loaded', kw)
    injectBaiduBanner(win, kw)
    injectBaiduPicker(win)
    if (process.env.GS_DEBUG_BAIDU) {
      win.webContents
        .executeJavaScript('typeof window.gsBaiduPick + "|" + typeof window.__gsPickerReady')
        .then((v) => console.log('[baidupage] state', v))
        .catch((e) => console.log('[baidupage] state err', e && e.message))
    }
  })
  win.webContents.on('preload-error', (_e, p, err) => {
    console.log('[baidupage] preload error', p, err && err.message)
  })
  win.webContents.on('console-message', (event, level, message) => {
    if (!process.env.GS_DEBUG_BAIDU) return
    const text = (event && event.message) || (typeof message === 'string' ? message : '')
    if (text && String(text).startsWith('[gs]')) console.log('[baidupage][console]', String(text))
  })
  win.loadURL(targetUrl)
}

function injectBaiduBanner(win, kw) {
  const bannerText = `鼠标移到图片上 → 点「设为封面」，一次完成（${kw}）`
  win.webContents
    .executeJavaScript(
      `(function(){
        window.__gsBaiduPage = true;
        var old = document.getElementById('__gs_banner');
        if (old) old.remove();
        var bar = document.createElement('div');
        bar.id = '__gs_banner';
        bar.textContent = ${JSON.stringify(bannerText)};
        bar.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:18px;z-index:2147483647;' +
          'background:rgba(17,17,20,.92);color:#f3e6c8;border:1px solid rgba(233,196,106,.5);' +
          'padding:8px 16px;border-radius:999px;font:13px/1.4 -apple-system,"PingFang SC",sans-serif;' +
          'box-shadow:0 6px 24px rgba(0,0,0,.35);pointer-events:none;';
        document.documentElement.appendChild(bar);
        setTimeout(function(){ if (bar && bar.parentNode) bar.parentNode.removeChild(bar); }, 9000);
      })();`,
      true
    )
    .catch(() => {})
}

// 鼠标悬停在任意图片上时，在这张图右上角浮出「设为封面」按钮；
// 点一下即通过 preload 通道把图片地址回传主进程，不需要右键、也没有弹出菜单。
function injectBaiduPicker(win) {
  if (win.isDestroyed()) return
  win.webContents
    .executeJavaScript(
      `(function(){
        if (window.__gsPickerReady) return;
        window.__gsPickerReady = true;
        var btn = document.createElement('button');
        btn.id = '__gs_pick_btn';
        btn.type = 'button';
        btn.textContent = '设为封面';
        btn.style.cssText = 'position:fixed;display:none;z-index:2147483647;padding:7px 14px;border:0;border-radius:9px;' +
          'background:#e9c46a;color:#15130c;font:600 13px/1 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif;' +
          'box-shadow:0 8px 24px rgba(0,0,0,.45);cursor:pointer;white-space:nowrap;';
        document.documentElement.appendChild(btn);
        var src = '';
        var busy = false;
        btn.addEventListener('click', function(ev){
          ev.preventDefault();
          ev.stopPropagation();
          console.log('[gs] click-attempt src=' + (src ? src.slice(0, 40) : 'EMPTY'));
          if (!src || busy) return;
          busy = true;
          console.log('[gs] click ' + src.slice(0, 60));
          try { if (window.gsBaiduPick) window.gsBaiduPick(src); } catch (err) {}
          btn.textContent = '已设为封面 ✓';
          setTimeout(function(){ busy = false; btn.textContent = '设为封面'; btn.style.display = 'none'; }, 900);
        }, true);
        function hideNow(){ clearTimeout(softTimer); btn.style.display = 'none'; src = ''; }
        var softTimer = null;
        function softHide(){ clearTimeout(softTimer); softTimer = setTimeout(hideNow, 420); }
        function keepOpen(){ clearTimeout(softTimer); }
        function place(img){
          var r = img.getBoundingClientRect();
          if (r.width < 90 || r.height < 90 || r.bottom < 0 || r.top > window.innerHeight) { softHide(); return; }
          var s = img.getAttribute('data-imgurl') || img.currentSrc || img.src || '';
          if (!s || s.indexOf('data:') === 0) { softHide(); return; }
          keepOpen();
          src = s;
          btn.style.display = 'block';
          btn.style.visibility = 'hidden';
          var bw = btn.offsetWidth || 96;
          var left = Math.min(Math.max(8, r.right - bw - 8), window.innerWidth - bw - 8);
          var top = Math.min(Math.max(8, r.bottom - 40), window.innerHeight - 44);
          btn.style.left = left + 'px';
          btn.style.top = top + 'px';
          btn.style.visibility = 'visible';
        }
        document.addEventListener('mousemove', function(ev){
          var t = ev.target;
          if (t && t.id === '__gs_pick_btn') { keepOpen(); return; }
          var img = t && t.closest ? t.closest('img') : null;
          if (img) place(img); else softHide();
        }, true);
        window.addEventListener('scroll', hideNow, true);
        document.addEventListener('mouseout', function(ev){
          if (!ev.target || ev.target.tagName !== 'IMG') return;
          if (ev.relatedTarget && ev.relatedTarget.id === '__gs_pick_btn') { keepOpen(); return; }
          softHide();
        }, true);
      })();`,
      true
    )
    .catch(() => {})
}

async function handleBaiduPick(win, url) {
  try {
    // 只取回底图，实际裁剪交给主窗口的编辑器，用户才能拖动位置和缩放
    const buf = await baidu.fetchBinary(url)
    const dataUrl = toCropDataUrl(buf)
    if (process.env.GS_DEBUG_BAIDU) console.log('[baidupage] picked', String(dataUrl).slice(0, 60))
    // 先存一份待取：万一主窗口那边表单没开着，图也不会白丢
    pendingPick = { dataUrl, at: Date.now() }
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('cover:picked', { dataUrl })
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
    toastInBaiduWindow(win, '已发回主窗口，拖动调整裁剪后保存', 'background:#e9c46a;color:#141414')
  } catch (e) {
    if (process.env.GS_DEBUG_BAIDU) console.log('[baidupage] pick error', e && e.message)
    toastInBaiduWindow(win, '这张图取不回来，换一张试试', 'background:#3a1a1d;color:#f0b1ab')
  }
}

ipcMain.handle('cover:takePending', async () => {
  const p = pendingPick
  pendingPick = null
  if (!p || Date.now() - p.at > 10 * 60 * 1000) return { dataUrl: null }
  return { dataUrl: p.dataUrl }
})

ipcMain.handle('cover:clearPending', async () => {
  pendingPick = null
  return { ok: true }
})

function toastInBaiduWindow(win, text, style) {
  if (win.isDestroyed()) return
  win.webContents
    .executeJavaScript(
      `(function(){
        var b = document.createElement('div');
        b.textContent = ${JSON.stringify(text)};
        b.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:32px;z-index:2147483647;' +
          ${JSON.stringify(style)} + ';padding:10px 20px;border-radius:10px;' +
          'font:600 14px -apple-system,"PingFang SC",sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.3);';
        document.documentElement.appendChild(b);
        setTimeout(function(){ b.remove() }, 1800);
      })();`,
      true
    )
    .catch(() => {})
}

// 百度窗口里的悬浮按钮 → preload → 这里收图并落盘
ipcMain.on('baidu:pick', (e, src) => {
  const win = BrowserWindow.fromWebContents(e.sender)
  if (!win || win.isDestroyed() || !src) return
  if (process.env.GS_DEBUG_BAIDU) console.log('[baidupage] pick', String(src).slice(0, 120))
  handleBaiduPick(win, String(src))
})

ipcMain.handle('cover:openBaiduPage', async (_e, keyword) => {
  if (process.env.GS_DEBUG_BAIDU) console.log('[baidupage] open', keyword)
  openBaiduPage(keyword)
  return { ok: true }
})

// ---------- 文件导入导出 ----------
ipcMain.handle('file:export', async (_e, { defaultName, content, encoding, filters }) => {
  const buf =
    encoding === 'base64'
      ? Buffer.from(String(content), 'base64')
      : Buffer.from(String(content), 'utf8')

  // 自动化测试：跳过系统保存对话框，直接写入指定目录
  if (process.env.GS_E2E_EXPORT_DIR) {
    const dir = process.env.GS_E2E_EXPORT_DIR
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, defaultName || 'export')
    fs.writeFileSync(file, buf)
    return { path: file }
  }

  const res = await dialog.showSaveDialog(mainWindow, {
    title: '保存文件',
    defaultPath: path.join(app.getPath('downloads'), defaultName || 'gameshelf-export'),
    filters: filters || [{ name: '所有文件', extensions: ['*'] }],
  })
  if (res.canceled || !res.filePath) return { canceled: true }
  try {
    fs.writeFileSync(res.filePath, buf)
    return { path: res.filePath }
  } catch (e) {
    return { error: String((e && e.message) || e) }
  }
})

ipcMain.handle('file:importJson', async () => {
  // 自动化测试：直接读取指定文件
  if (process.env.GS_E2E_IMPORT_FILE) {
    try {
      const file = process.env.GS_E2E_IMPORT_FILE
      return { path: file, text: fs.readFileSync(file, 'utf8') }
    } catch (e) {
      return { error: '文件读取失败：' + String((e && e.message) || e) }
    }
  }
  const res = await dialog.showOpenDialog(mainWindow, {
    title: '选择 JSON 备份文件',
    properties: ['openFile'],
    filters: [{ name: 'JSON 备份', extensions: ['json'] }],
  })
  if (res.canceled || !res.filePaths.length) return { canceled: true }
  try {
    const text = fs.readFileSync(res.filePaths[0], 'utf8')
    return { path: res.filePaths[0], text }
  } catch (e) {
    return { error: '文件读取失败：' + String((e && e.message) || e) }
  }
})

ipcMain.handle('app:info', async () => {
  const dir = app.getPath('userData')
  let coverCount = 0
  try {
    coverCount = fs.readdirSync(coversDir()).filter((f) => /\.(jpg|jpeg|png|webp)$/i.test(f)).length
  } catch {}
  return {
    userData: dir,
    coversDir: coversDir(),
    coverCount,
    version: app.getVersion(),
    platform: process.platform,
  }
})

ipcMain.handle('app:openPath', async (_e, p) => {
  const target = p === 'covers' ? coversDir() : app.getPath('userData')
  fs.mkdirSync(target, { recursive: true })
  return shell.openPath(target)
})

// ---------- 应用生命周期 ----------
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    // 已有实例可能只剩后台进程（窗口已关），这时必须把窗口重新建出来，
    // 而不是对着 null 什么都不做，让用户以为程序"点不开"。
    if (!mainWindow || mainWindow.isDestroyed()) {
      if (app.isReady()) {
        mainWindow = createMainWindow()
      } else {
        app.once('ready', () => {
          mainWindow = createMainWindow()
        })
      }
      return
    }
    if (mainWindow.isMinimized()) mainWindow.restore()
    if (!mainWindow.isVisible()) mainWindow.show()
    mainWindow.focus()
  })

  app.whenReady().then(() => {
    registerAppProtocol()
    fs.mkdirSync(coversDir(), { recursive: true })
    Menu.setApplicationMenu(buildMenu())
    mainWindow = createMainWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) mainWindow = createMainWindow()
    })
  })

  app.on('window-all-closed', () => {
    // 清理引擎抛错也不能吞掉 app.quit()，否则进程会变成没有窗口的僵尸
    try {
      baidu.disposeEngine()
    } catch (err) {
      console.error('[quit] disposeEngine failed', err)
    }
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('before-quit', () => {
    try {
      baidu.disposeEngine()
    } catch (err) {
      console.error('[quit] disposeEngine failed', err)
    }
  })
}

function buildMenu() {
  if (process.platform !== 'darwin') return null
  return Menu.buildFromTemplate([
    {
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' },
      ],
    },
    {
      label: '窗口',
      submenu: [
        { role: 'minimize', label: '最小化' },
        { role: 'zoom', label: '缩放' },
        { type: 'separator' },
        { role: 'reload', label: '重新加载' },
        { role: 'toggleDevTools', label: '开发者工具' },
      ],
    },
  ])
}

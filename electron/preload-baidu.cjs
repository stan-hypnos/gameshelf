const { contextBridge, ipcRenderer } = require('electron')

// 百度图片挑选窗口专用：只暴露一个最小接口，用来把选中的图片地址回传给主进程
contextBridge.exposeInMainWorld('gsBaiduPick', (src) => {
  if (typeof src === 'string' && src) ipcRenderer.send('baidu:pick', src)
})

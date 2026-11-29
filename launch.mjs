import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { createServer } from 'node:net'
const probe = createServer()
probe.listen(0, '127.0.0.1', () => {
  const port = probe.address().port
  probe.close(() => {
    const child = spawn(process.execPath, ['server.ts'], {
      env: { ...process.env, PORT: String(port) }, stdio: ['inherit','pipe','inherit']
    })
    child.stdout.pipe(process.stdout)
    child.stdout.once('data', () => {
      const url = 'http://127.0.0.1:' + port
      const chrome = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]
        .filter(Boolean).map(root => join(root,'Google','Chrome','Application','chrome.exe')).find(p=>existsSync(p))
      const viewer = chrome ? spawn(chrome,[url],{detached:true,stdio:'ignore'}) : spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{stdio:'ignore'})
      viewer.on('error', () => console.log('Open this address in Chrome: ' + url))
      viewer.unref()
      console.log('Keep this window open while you use ShiftRelay.')
    })
    child.on('exit', code => {process.exitCode = code ?? 1})
  })
})

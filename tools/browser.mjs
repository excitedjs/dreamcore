import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import path from 'node:path'
import fs from 'node:fs'

async function launchBrowser({channel,headless,args}){
  const executablePath=channel==='msedge'&&process.env.EDGE_PATH?process.env.EDGE_PATH:
    channel==='chrome'&&process.env.CHROME_PATH?process.env.CHROME_PATH:undefined
  if(executablePath)return chromium.launch({executablePath,headless,args})
  try{
    return await chromium.launch({...(channel?{channel}:{}),headless,args})
  }catch(error){
    if(channel==='chrome'&&/not found|Executable doesn't exist|Failed to launch|Cannot find/i.test(error.message)){
      console.warn('System Chrome unavailable, falling back to bundled Chromium')
      return chromium.launch({headless,args})
    }
    throw error
  }
}

export async function browserTest(fn,{channel='chrome',width=1440,height=810,touch=false,headless=true,prod=false,file=null,optional=false,args=[]}={}){
 const launchArgs=process.platform==='darwin'
  ? [...args.filter(arg=>!arg.startsWith('--use-angle=')),'--use-angle=metal']
  : process.platform==='linux'
  ? args.filter(arg=>!arg.startsWith('--use-angle=d3d11'))
  : args
 let browser
 try{
  browser=await launchBrowser({channel,headless,args:launchArgs})
 }catch(error){
  if(optional){console.warn(`Skipping optional ${channel} check:`,error.message.split('\n')[0]);return}
  throw error
 }
 const p=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,acceptDownloads:true})
 try{
  const net=[],errors=[],logs=[]
  p.on('console',m=>{
    if(m.type()==='error'||/GL_INVALID_|WebGL: INVALID_|Framebuffer is incomplete/.test(m.text()))errors.push(m.text().slice(0,3000))
    else logs.push(m.text().slice(0,800))
    if(!process.env.QUIET)console.log(m.type(),m.text().slice(0,1200))
  })
  p.on('pageerror',e=>{console.error('pageerror',e);errors.push(e.message)})
  p.on('request',r=>{if(!/^(data:|blob:|file:)/.test(r.url()))net.push(r.url().slice(0,176))})
  await p.context().setOffline(true)
  const start=Date.now()
  const target=file??(prod?'dist/夏日回声.html':'work/test.html')
  await p.goto(pathToFileURL(path.resolve(target)).href)
  await p.waitForFunction(()=>document.getElementById('loading').matches('.ready,.error'),null,{timeout:45000})
  await p.waitForTimeout(590)
  const status=await p.evaluate(()=>{
    const gl=document.querySelector('canvas').getContext('webgl2')
    const e=gl?.getExtension('WEBGL_debug_renderer_info')
    return [document.getElementById('loading').className,e&&gl.getParameter(e.UNMASKED_RENDERER_WEBGL),gl?.getError(),window.__tour?.view.tick]
  })
  console.log('opened',channel,Date.now()-start,'ms',status)
  if(status[0].includes('error'))throw Error('failed to load')
  await fn(p,{errors,logs,net})
  if(net.length)throw Error('network requests '+net)
  if(errors.length)throw Error(errors.join('\n'))
 }finally{await browser.close()}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 await browserTest(async p=>{
   const shot=async name=>p.screenshot({path:'work/'+name+'.jpg',quality:94})
   await shot('landing')
   await p.click('#options')
   await shot('config')
   await p.click('#mapLink')
   await shot('landmap')
   await p.click('#map button:nth-of-type(9)')
   await p.waitForTimeout(450)
   await shot('wash-stand')
   await p.keyboard.press('KeyH')
   await p.waitForTimeout(2500)
   console.log(await p.evaluate(()=>[document.querySelector('#perf').textContent,window.__tour?.view.tick]))
 },{channel:process.env.BROWSER||'chrome',touch:!!process.env.TOUCH,width:+process.env.WIDTH||1440,height:+process.env.HEIGHT||810,prod:!!process.env.PROD})
}

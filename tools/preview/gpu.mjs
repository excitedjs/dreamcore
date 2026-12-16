// ANGLE backends are platform-specific; leave Linux to Chromium's default.
export function gpuArgs(){
  const backend=process.platform==='darwin'?'metal':process.platform==='win32'?'d3d11':null
  return ['--enable-gpu','--enable-webgl',...(backend?[`--use-angle=${backend}`]:[]),
    '--force_high_performance_gpu','--ignore-gpu-blocklist']
}

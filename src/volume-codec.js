// Store a channel at a time, coding only the residual from the two previous
// neighbours. Integer addition wraps in Uint8Array, so the transform is exact.
// Compressor and decoder share the dimensions and predictor.
const layouts={cloudvolume:[96,2],irradiance:[164,4]}
export function volumeLayout(name){return layouts[name]}

export function transformVolume(name,input,encoding=false){
  const [width,channels]=layouts[name]
  const n=input.length/channels
  if(!Number.isInteger(n)||n%width)throw Error('体积纹理尺寸错误')
  const out=new Uint8Array(input.length),field=encoding?input:out
  const row=width*channels
  for(let c=0;c<channels;c++){
    let k=n*c
    for(let i=c;i<field.length;i+=channels,k++){
      const a=i>=channels?field[i-channels]:0
      const b=i>=row?field[i-row]:0
      const d=i>=row+channels?field[i-row-channels]:0
      const prediction=a+b-d
      if(encoding)out[k]=field[i]-prediction
      else out[i]=input[k]+prediction
    }
  }
  return out
}

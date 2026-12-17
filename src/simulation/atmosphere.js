import {key,stream} from '../world/world-seed.js'
import * as T from 'three'
export const weatherNames=['晴朗','多云','夏雨','薄雾']
const targets=[[.016,0,.015,.019],[.725,.0,.076,.31],[.984,1,.171,1],[.324,.0,.715,.558]]
export const clamp=(p,a=0,b=1)=>Math.max(a,Math.min(b,p))
const ramp=(v,a,b)=>{const k=clamp((v-a)/(b-a));return k*k*(3-2*k)}
const mix=(a,b,k)=>a*(1-k)+b*k
const TAU=2*Math.PI
const moonFill=new T.Vector3(.023,.038,.064)
const nightAir=new T.Vector3(.018,.035,.069)
export function clockText(h){
  const n=((Math.floor(h*60)%1440)+1440)%1440
  return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
}
// The authored courtyard has its own fixed cycle. Each seeded weather front
// has a coherent build-up and clearing, with independently timed stages.
const fronts=[[0,1,2,3],[0,3,1,2,1],[0,1,3],[0,3,1,2,3,1]]
function forecast(climate,index){
  const front=key(climate,'front/'+index)
  return fronts[key(front,'order')%fronts.length].map((weather,i)=>({
    weather,seconds:[113,43,65,77][weather]*stream(key(front,'duration/'+i))(.72,1.29)
  }))
}
export class Atmosphere{
  constructor(seed=null){
    this.time=0;this.hour=13.5;this.cycle=true;this.period=720
    this.nightGain=1
    this.autoWeather=true;this.weather=0;this.nextWeather=111;this.weatherIndex=0
    if(seed!==null){
      this.climate=key(seed,'climate')
      this.front=0
      this.forecast=forecast(this.climate,0)
      this.nextWeather=this.forecast[0].seconds
    }
    this.cloud=.059;this.rain=0;this.mist=.021;this.wet=.60
    this.sun=new T.Vector3();this.moon=new T.Vector3()
    this.light=new T.Vector3();this.key=new T.Vector3();this.fill=new T.Vector3();this.haze=new T.Vector3()
    this.update(0)
  }
  changeWeather(v,immediate=false){
    if(v===-1){this.autoWeather=true;this.nextWeather=this.time+38;return}
    this.autoWeather=false;this.weather=v
    if(immediate)[this.cloud,this.rain,this.mist,this.wet]=targets[this.weather]
    this.update(0)
  }
  setHour(v){this.hour=((v%24)+24)%24;this.update(0)}
  update(dt){
    this.time+=dt
    if(this.cycle)this.hour=(this.hour+dt*24/this.period)%24
    if(this.autoWeather&&this.time>=this.nextWeather){
      if(this.forecast){
        // Anchor each stage to the previous deadline, independent of frame rate.
        while(this.time>=this.nextWeather){
          if(++this.weatherIndex===this.forecast.length){
            this.forecast=forecast(this.climate,++this.front)
            this.weatherIndex=0
          }
          const stage=this.forecast[this.weatherIndex]
          this.weather=stage.weather
          this.nextWeather+=stage.seconds
        }
      }else{
        const order=[0,1,2,3,0,3,1,2]
        this.weatherIndex=(this.weatherIndex+1)%order.length
        this.weather=order[this.weatherIndex]
        this.nextWeather=this.time+[113,43,65,77][this.weather]
      }
    }
    const [cloud,rain,mist,wet]=targets[this.weather]
    const k=1-Math.exp(-dt*(this.autoWeather?.16:1.48))
    this.cloud=mix(this.cloud,cloud,k)
    this.rain=mix(this.rain,rain,k)
    this.mist=mix(this.mist,mist,k)
    this.wet=mix(this.wet,wet,1-Math.exp(-dt/(wet>this.wet?4.2:this.autoWeather?205:31)))
    // A continuous solar arc and an independent low moon over the district.
    const phase=TAU*(this.hour-6)/24
    this.sun.set(Math.cos(phase)*.536,Math.sin(phase)*1.137,-.884).normalize()
    this.moon.set(.37*Math.cos(phase+.98)+.187,.432+.144*Math.cos(phase*2+.34),-1).normalize()
    const alt=this.sun.y
    const day=this.day=ramp(alt,-.263,.123)
    const dusk=this.dusk=(1-ramp(alt,.045,.43))*ramp(alt,-.276,.052)
    const lamps=this.lamps=Math.max(1-ramp(alt,-.043,.333),this.rain*.49*this.cloud)
    const grey=this.cloud
    // Both direct sources fall to zero when the shadow camera switches sides.
    // The remaining twilight comes from the sky, not a below-horizon sun.
    const elevation=ramp(alt,0,.088)
    if(alt>0.)this.light.copy(this.sun)
    else this.light.copy(this.moon)
    this.light.y=Math.max(.083,this.light.y);this.light.normalize()
    const solar=(1-grey*.947)*(1-this.mist*.6)*elevation
    const night=(1-day)*(1-ramp(alt,-.19,0))*(1-.9*grey)*(1-.72*this.mist)
    this.key.set((2.64+.18*dusk)*solar+.039*night,(2.304-.72*dusk)*solar+.055*night,(2.02-.91*dusk)*solar+.094*night)
    const daylight=day*(.58+.42*day)
    this.fill.set(.392+grey*.041+.018*dusk,.529-.086*grey,.716-.206*grey-.12*dusk)
      .multiplyScalar(.86*daylight*(1-.224*grey-.081*this.rain))
    this.fill.addScaledVector(moonFill,(1-daylight)*(1-.24*grey))
    this.haze.set(.55+.13*dusk-.25*grey,.657-.135*dusk-.20*grey,.766-.25*dusk-.17*grey).multiplyScalar(daylight)
    this.haze.addScaledVector(nightAir,(1-daylight)*(1-.22*grey))
  }
}

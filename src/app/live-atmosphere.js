import {Atmosphere} from '../simulation/atmosphere.js'
import {createSurvey} from '../world/v3/county.js'
import {world} from '../world/v3/seed.js'

function orientDirection(direction,[eastX,eastZ,northX,northZ]){
  const {x,z}=direction
  direction.x=eastX*x+northX*z
  direction.z=eastZ*x+northZ*z
}

class SurveyAtmosphere extends Atmosphere{
  constructor(seed){
    super(seed)
    const {frame}=createSurvey(seed,world(seed))
    // The shared sky arc uses +X for morning east and -Z for south.
    // In the survey those directions are +U and +V.
    this.celestialBasis=[...frame.vecToDisplay(1,0),...frame.vecToDisplay(0,-1)]
    this.orientCelestialDirections()
  }
  update(dt){
    super.update(dt)
    // Atmosphere calls update while its constructor is still running.
    if(this.celestialBasis)this.orientCelestialDirections()
  }
  orientCelestialDirections(){
    const basis=this.celestialBasis
    orientDirection(this.sun,basis)
    orientDirection(this.moon,basis)
    orientDirection(this.light,basis)
  }
}

export function createLiveAtmosphere(seed,gen){
  return seed!==null&&gen==='v3'?new SurveyAtmosphere(seed):new Atmosphere(seed)
}

import {key, stream} from '../world/world-seed.js'

const RATE = 24000
const TAU = Math.PI * 2
const clamp = (x, low = 0, high = 1) => Math.max(low, Math.min(high, x))
// Each role owns an instance-local stream, so movement cannot change
// weather or animal calls. Legacy scenes get a fresh seed per instance.
const soundStream = (seed, role) => stream(key(seed, 'sound/' + role))

// Trees along the avenue and the two residential lanes.
const GROVES = [[-3.39, 22.72], [-21.04, -2.76], [21.29, 25.56]]

function fade(low, high, value) {
  const t = clamp((value - low) / (high - low))
  return t * t * (3 - 2 * t)
}

function distanceGain(point, x, z, falloff) {
  return 1 / (1 + ((point[0] - x) ** 2 + (point[1] - z) ** 2) / falloff ** 2)
}

function panTo(point, x, z, yaw = 0) {
  const dx = point[0] - x, dz = point[1] - z
  const lateral = dx * Math.cos(yaw) - dz * Math.sin(yaw)
  return clamp(lateral / 40, -1, 1) * 0.42
}

function filter(context, type, frequency, q = 0.707) {
  const node = context.createBiquadFilter()
  node.type = type
  node.frequency.value = frequency
  node.Q.value = q
  return node
}

function loopNoise(context, destination, duration, low, high, random) {
  const buffer = context.createBuffer(2, Math.ceil(RATE * duration), RATE)
  const left = buffer.getChannelData(0)
  const right = buffer.getChannelData(1)
  for (let i = 0; i < left.length; i++) {
    const shared = random(-0.75, 0.75)
    left[i] = shared + random(-0.25, 0.25)
    right[i] = shared + random(-0.25, 0.25)
  }

  const source = context.createBufferSource()
  source.buffer = buffer
  source.loop = true
  const highpass = filter(context, 'highpass', low)
  const lowpass = filter(context, 'lowpass', high)
  const level = context.createGain()
  level.gain.value = 0
  source.connect(highpass).connect(lowpass).connect(level).connect(destination)
  source.start(0, random(0, duration))
  return { source, level: level.gain, cutoff: lowpass.frequency }
}

function clip(context, seconds, sample) {
  const buffer = context.createBuffer(1, Math.ceil(RATE * seconds), RATE)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = sample(i / RATE)
  return buffer
}

function cicada(context, random, length, pitch, trill) {
  let phase = 0
  return clip(context, length, (t) => {
    phase += TAU * (pitch + 39 * Math.sin(t * 12.1) + 15 * Math.sin(t * 37.4)) / RATE
    const rattle = (0.5 + 0.5 * Math.sin(TAU * trill * t + 0.31 * Math.sin(t * 9))) ** 2
    const swell = fade(0, 0.38, t) * (1 - fade(length - 0.57, length, t))
    const phrase = 0.62 + 0.38 * Math.sin(TAU * 2.25 * t + 0.6 * Math.sin(t * 5)) ** 2
    const buzz = 0.18 * Math.sin(phase) + 0.13 * Math.sin(phase * 1.26) + random(-0.58, 0.58)
    return swell * phrase * (0.15 + 0.85 * rattle) * buzz
  })
}

function cricket(context, pitch, count, interval) {
  const pulse = interval * 0.63
  return clip(context, count * interval, (t) => {
    const n = Math.floor(t / interval)
    const within = t - n * interval
    const envelope = Math.sin(Math.PI * clamp(within / pulse)) ** 2
    const phase = TAU * (pitch + n * 23 - within * 800) * within
    const ripple = 0.69 + 0.31 * Math.sin(TAU * 96 * within)
    return envelope * ripple * (0.35 * Math.sin(phase) + 0.09 * Math.sin(phase * 1.39)) * (1 - 0.1 * n)
  })
}

function bird(context, random, notes) {
  return clip(context, 0.94, (t) => {
    let value = 0
    for (const [start, length, pitch, slide, level] of notes) {
      const dt = t - start
      if (dt <= 0 || dt >= length) continue
      const envelope = Math.sin(Math.PI * dt / length) ** 1.7
      const phase = TAU * (pitch * dt + 0.5 * slide * dt * dt / length) + 0.64 * Math.sin(TAU * 25 * dt)
      value += level * envelope * (0.67 * Math.sin(phase) + 0.22 * Math.sin(phase * 2.03) + random(-0.09, 0.09))
    }
    return value
  })
}

function droplet(context, random, pitch, decay) {
  return clip(context, 0.09, (t) => {
    const ring = Math.sin(TAU * (0.68 * pitch * t + 0.32 * pitch * (1 - Math.exp(-t * 95)) / 95))
    const impact = random(-1, 1) * Math.exp(-t * 270)
    return fade(0, 0.0025, t) * (1 - fade(0.067, 0.09, t)) * Math.exp(-t / decay) * (0.45 * impact + 0.45 * ring)
  })
}

function footstep(context, random) {
  const toe = random(0.027, 0.059)
  const weight = random(99, 136)
  let grit = 0
  return clip(context, 0.19, (t) => {
    const noise = random(-1, 1)
    grit += (noise - grit) * 0.16
    const heel = fade(0, 0.007, t) * Math.exp(-t * 54)
    const brush = fade(toe, toe + 0.012, t) * Math.exp(-Math.max(0, t - toe) * 39)
    const thud = Math.sin(TAU * (weight * t - 174 * t * t)) * heel
    return (0.46 * thud + grit * (0.88 * heel + 0.75 * brush) + 0.11 * noise * brush) * (1 - fade(0.12, 0.19, t))
  })
}

export class Soundscape {
  constructor(seed = null) {
    const soundSeed = seed == null ? Math.floor(Math.random() * 4294967296) : seed
    this.weatherRandom = soundStream(soundSeed, 'weather')
    this.wildlifeRandom = soundStream(soundSeed, 'wildlife')
    this.footstepRandom = soundStream(soundSeed, 'footsteps')
    this.context = null
    this.enabled = false
    this.toggleId = 0
    this.lastTime = undefined
    this.stepTravel = 0
    this.stepSide = 1
    this.strideScale = 1
  }

  async setEnabled(enabled) {
    const toggleId = ++this.toggleId
    this.enabled = Boolean(enabled)
    clearTimeout(this.suspendTimer)

    if (!this.enabled) {
      this.lastTime = undefined
      this.stepTravel = 0
      this.fadeOut()
      return false
    }

    try {
      if (!this.context) {
        const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext
        if (!AudioContext) {
          this.enabled = false
          return false
        }
        const context = new AudioContext()
        try {
          this.initialize(context)
        } catch (error) {
          context.close().catch(() => {})
          throw error
        }
        this.context = context
      }
      await this.context.resume()
      if (this.toggleId === toggleId) {
        if (this.context.state === 'running') {
          const now = this.context.currentTime
          this.master.gain.cancelScheduledValues?.(now)
          this.master.gain.setTargetAtTime(0.75, now, 0.085)
        } else {
          this.enabled = false
        }
      } else if (!this.enabled) {
        this.fadeOut()
      }
    } catch {
      if (this.toggleId === toggleId) this.enabled = false
    }
    return this.enabled && this.context?.state === 'running'
  }

  fadeOut() {
    const context = this.context
    if (!context || context.state === 'closed') return
    const now = context.currentTime
    this.master.gain.cancelScheduledValues?.(now)
    this.master.gain.setTargetAtTime(0, now, 0.055)
    clearTimeout(this.suspendTimer)
    this.suspendTimer = setTimeout(() => {
      if (!this.enabled && context.state === 'running') context.suspend().catch(() => {})
    }, 360)
  }

  dispose() {
    clearTimeout(this.suspendTimer)
    this.enabled = false
    try { this.wind?.source?.stop() } catch {}
    try { this.rain?.source?.stop() } catch {}
    if (this.context && this.context.state !== 'closed') this.context.close().catch(() => {})
    this.context = null
  }

  initialize(context) {
    const weather = this.weatherRandom, wildlife = this.wildlifeRandom, footsteps = this.footstepRandom
    this.master = context.createGain()
    this.master.gain.value = 0
    this.master.connect(filter(context, 'highpass', 55)).connect(context.destination)
    this.outside = filter(context, 'lowpass', 7400)
    this.outside.connect(this.master)
    this.wind = loopNoise(context, this.outside, 9.37, 135, 570, weather)
    this.rain = loopNoise(context, this.outside, 12.71, 410, 3200, weather)
    this.cicadaLevel = context.createGain()
    this.cicadaLevel.gain.value = 0
    this.cicadaLevel.connect(filter(context, 'bandpass', 2860, 0.95)).connect(this.outside)
    this.sole = filter(context, 'lowpass', 2000)
    this.sole.connect(this.master)

    this.cicadas = [[3.64, 2390, 84], [4.73, 2720, 111], [2.91, 3040, 93]].map((args) => cicada(context, wildlife, ...args))
    this.crickets = [[3510, 3, 0.095], [3860, 4, 0.074], [3220, 3, 0.12]].map((args) => cricket(context, ...args))
    this.birds = [
      bird(context, wildlife, [[0, 0.12, 1920, 770, 0.53], [0.18, 0.19, 2480, -700, 0.62], [0.44, 0.12, 1900, -560, 0.34]]),
      bird(context, wildlife, [[0, 0.21, 1560, -250, 0.62], [0.29, 0.24, 1430, 110, 0.53]])
    ]
    this.drops = [[740, 0.022], [1090, 0.012], [1520, 0.016], [1770, 0.01]].map((args) => droplet(context, weather, ...args))
    this.steps = Array.from({ length: 7 }, () => footstep(context, footsteps))

    const now = context.currentTime
    this.nextControl = now
    this.nextCicada = GROVES.map(() => now + wildlife(0.2, 3.7))
    this.nextCricket = GROVES.map(() => now + wildlife(0.5, 2.6))
    this.nextBird = now + wildlife(5, 12)
    this.nextDrop = now
  }

  play(buffer, now, destination, level, pan, rate = 1) {
    const context = this.context
    const source = context.createBufferSource()
    const gain = context.createGain()
    source.buffer = buffer
    source.playbackRate.value = rate
    gain.gain.value = level
    source.connect(gain)

    const stereo = context.createStereoPanner?.()
    if (stereo) {
      stereo.pan.value = pan
      gain.connect(stereo).connect(destination)
    } else {
      gain.connect(destination)
    }
    source.onended = () => {
      source.disconnect()
      gain.disconnect()
      stereo?.disconnect()
    }
    source.start(now)
  }

  update({ time, hour, rain = 0, cloud = 0, mist = 0, speed = 0, flying = false, indoor = 0, x = 0, z = 0, yaw = 0, groves = null, seeded = false }) {
    if (!this.enabled || this.context?.state !== 'running') return

    const weather = this.weatherRandom, wildlife = this.wildlifeRandom, footsteps = this.footstepRandom
    const now = this.context.currentTime
    const clock = Number.isFinite(time) ? time : now
    const dt = this.lastTime === undefined ? 0 : clamp(clock - this.lastTime, 0, 0.11)
    this.lastTime = clock
    const h = Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 14
    rain = clamp(rain)
    cloud = clamp(cloud)
    mist = clamp(mist)
    indoor = clamp(indoor)
    const exposure = 1 - 0.83 * indoor

    if (flying || speed < 0.17) {
      this.stepTravel = 0
    } else {
      this.stepTravel += Math.min(speed, 4) * dt
      const stride = (0.52 + 0.105 * Math.min(speed, 4)) * this.strideScale
      if (this.stepTravel >= stride) {
        this.stepTravel -= stride
        this.stepSide *= -1
        this.strideScale = footsteps(0.91, 1.09)
        const softGround = seeded ? 0.35 * (1 - indoor) : fade(5, 13, Math.abs(x)) * (1 - indoor)
        this.sole.frequency.setTargetAtTime(1850 - 460 * softGround + 520 * rain + 550 * indoor, now, 0.04)
        const level = (0.043 + 0.018 * fade(1, 3.5, speed)) * (1 - 0.16 * softGround)
        this.play(footsteps.pick(this.steps), now, this.sole, level * footsteps(0.79, 1.13), this.stepSide * 0.13, footsteps(0.84, 1.18))
      }
    }

    if (rain > 0.025 && indoor < 0.88 && now >= this.nextDrop) {
      this.nextDrop = now + weather(0.45, 1.65) / (1.7 + 11 * rain)
      const level = fade(0.025, 0.18, rain) * (0.031 - 0.013 * rain) * exposure
      this.play(weather.pick(this.drops), now, this.outside, level * weather(0.42, 1), weather(-0.58, 0.58), weather(0.74, 1.19))
    }

    if (now < this.nextControl) return
    this.nextControl = now + 0.095
    const gust = 0.5 + 0.25 * Math.sin(now * 0.31) + 0.18 * Math.sin(now * 0.73 + 1.6) + 0.07 * Math.sin(now * 1.57 + 0.4)
    this.outside.frequency.setTargetAtTime(7400 * 0.145 ** indoor * (1 - 0.2 * mist), now, 0.23)
    this.wind.level.setTargetAtTime((0.036 + 0.105 * gust ** 2) * exposure * (1 - 0.35 * rain), now, 0.65)
    this.wind.cutoff.setTargetAtTime(460 + 460 * gust + 250 * rain, now, 0.7)
    this.rain.level.setTargetAtTime(0.27 * rain ** 0.84 * (0.34 + 0.66 * exposure), now, 0.42)
    this.rain.cutoff.setTargetAtTime(2340 + 1570 * rain, now, 0.45)

    const heat = fade(6.5, 9.1, h) * (1 - fade(17.4, 19.6, h))
    const darkness = 1 - fade(4.9, 6.4, h) * (1 - fade(18.2, 20.4, h))
    const cicadas = heat * exposure * (1 - 0.5 * cloud) * (1 - 0.96 * rain) ** 1.45
    const crickets = darkness * exposure * (1 - 0.93 * rain) ** 1.4
    this.cicadaLevel.gain.setTargetAtTime(cicadas, now, 0.38)

    const sites = groves?.length ? groves : GROVES
    for (let i = 0; i < Math.min(sites.length, this.nextCicada.length); i++) {
      const grove = sites[i]
      const proximity = distanceGain(grove, x, z, 33)
      const pan = panTo(grove, x, z, yaw)
      if (now >= this.nextCicada[i]) {
        this.nextCicada[i] = now + wildlife(0.45, 2.3)
        if (cicadas > 0.04) {
          const call = wildlife.pick(this.cicadas)
          const rate = wildlife(0.9, 1.09)
          this.nextCicada[i] = now + call.duration / rate + wildlife(1.1, 6.5) / (0.4 + heat)
          this.play(call, now, this.cicadaLevel, 0.14 * proximity * wildlife(0.64, 1), pan, rate)
        }
      }
      if (now >= this.nextCricket[i]) {
        this.nextCricket[i] = now + wildlife(0.72, 3.3) / (0.4 + 0.6 * crickets)
        if (crickets > 0.055) {
          this.play(wildlife.pick(this.crickets), now, this.outside, 0.035 * crickets * proximity * wildlife(0.42, 1), pan, wildlife(0.91, 1.05))
        }
      }
    }

    const daylight = fade(5.25, 6.05, h) * (1 - fade(18.4, 19.55, h))
    if (daylight > 0.2 && rain < 0.47 && indoor < 0.83 && now >= this.nextBird) {
      const midday = fade(7.1, 11, h) * (1 - fade(15.8, 18, h))
      this.nextBird = now + wildlife(13, 31) * (1 + 0.72 * midday + cloud)
      const grove = wildlife.pick(sites)
      const level = 0.068 * daylight * exposure * (1 - 0.86 * rain) * distanceGain(grove, x, z, 52)
      this.play(wildlife.pick(this.birds), now, this.outside, level, panTo(grove, x, z, yaw), wildlife(0.88, 1.08))
    }
  }
}

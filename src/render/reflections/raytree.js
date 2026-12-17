const WIDTH = 2048
const MAX_HEIGHT = 2048
// Guaranteed safe ceiling for 2048x2048 RGBA32UI: worst-case 2-record leaves
// take 2 node texels + 4 record texels per primitive (680k * 6 = 4.08M < 4.19M).
export const MAX_PRIMITIVES = 680_000
const MAX_DEPTH = 27
const LEAF_SIZE = 4
const LEAF_FLAG = 0x80000000
const BIN_COUNT = 12

const WORDS_PER_TEXEL = 4
const NODE_TEXELS = 2
const NODE_WORDS = NODE_TEXELS * WORDS_PER_TEXEL
const RECORD_WORDS = 16
const RECORD_TEXELS = RECORD_WORDS / WORDS_PER_TEXEL
const BOUNDS_FLOATS = 6

function binIndex(center, origin, scale) {
  return Math.min(BIN_COUNT - 1, Math.floor((center - origin) * scale))
}

/**
 * Build a binary BVH in row-padded RGBA32UI data. The root is at texel 0.
 * Each node has two texels with min.xyz and max.xyz as Float32 bit patterns.
 * For a branch, the two .w words hold absolute left and right texel addresses.
 * For a leaf, they hold the first record address and LEAF_FLAG | record count.
 * The nodes are followed by the opaque records in leaf order, four texels each.
 */
export function buildRayTree(records, bounds, count) {
  if (!Number.isInteger(count) || count < 1 || count > MAX_PRIMITIVES) {
    throw new RangeError(`Ray tree requires 1 to ${MAX_PRIMITIVES} primitives`)
  }
  if (!(records instanceof Uint32Array) || !(bounds instanceof Float32Array)) {
    throw new TypeError('Ray tree requires Uint32Array records and Float32Array bounds')
  }
  if (records.length < count * RECORD_WORDS || bounds.length < count * BOUNDS_FLOATS) {
    throw new RangeError('Ray tree input is shorter than the active primitive count')
  }

  const order = new Uint32Array(count)
  for (let i = 0, offset = 0; i < count; i++, offset += BOUNDS_FLOATS) {
    const minX = bounds[offset], maxX = bounds[offset + 3]
    const minY = bounds[offset + 1], maxY = bounds[offset + 4]
    const minZ = bounds[offset + 2], maxZ = bounds[offset + 5]
    // A sum of finite Float32 bounds cannot overflow a JavaScript Number.
    if (!(minX <= maxX && minY <= maxY && minZ <= maxZ) ||
        !Number.isFinite(minX + minY + minZ + maxX + maxY + maxZ)) {
      throw new RangeError(`Invalid bounds for ray tree primitive ${i}`)
    }
    order[i] = i
  }

  // Every split gives each child at least two records. Apart from a singleton
  // root, there are at most floor(count / 2) leaves and one fewer branch.
  const nodeCapacity = count <= LEAF_SIZE ? 1 : 2 * Math.floor(count / 2) - 1
  const nodeWords = new Uint32Array(nodeCapacity * NODE_WORDS)
  const nodeFloats = new Float32Array(nodeWords.buffer)
  let nodeCount = 0
  let maxDepth = 0

  // A split finishes using this scratch space before either child is built.
  const axisOrigin = new Float64Array(3)
  const axisScale = new Float64Array(3)
  const binCounts = new Uint32Array(3 * BIN_COUNT)
  const binBounds = new Float64Array(binCounts.length * BOUNDS_FLOATS)
  const leftCosts = new Float64Array(BIN_COUNT)
  const rightCosts = new Float64Array(BIN_COUNT)

  function addToBin(bin, minX, minY, minZ, maxX, maxY, maxZ) {
    const offset = bin * BOUNDS_FLOATS
    if (binCounts[bin]++ === 0) {
      binBounds[offset] = minX
      binBounds[offset + 1] = minY
      binBounds[offset + 2] = minZ
      binBounds[offset + 3] = maxX
      binBounds[offset + 4] = maxY
      binBounds[offset + 5] = maxZ
      return
    }
    binBounds[offset] = Math.min(binBounds[offset], minX)
    binBounds[offset + 1] = Math.min(binBounds[offset + 1], minY)
    binBounds[offset + 2] = Math.min(binBounds[offset + 2], minZ)
    binBounds[offset + 3] = Math.max(binBounds[offset + 3], maxX)
    binBounds[offset + 4] = Math.max(binBounds[offset + 4], maxY)
    binBounds[offset + 5] = Math.max(binBounds[offset + 5], maxZ)
  }

  function accumulateCosts(base, step, costs) {
    let minX = Infinity, minY = Infinity, minZ = Infinity
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
    let size = 0
    let cost = 0
    let bin = step === 1 ? 0 : BIN_COUNT - 1
    for (let i = 0; i < BIN_COUNT; i++, bin += step) {
      const binSize = binCounts[base + bin]
      if (binSize !== 0) {
        const offset = (base + bin) * BOUNDS_FLOATS
        minX = Math.min(minX, binBounds[offset])
        minY = Math.min(minY, binBounds[offset + 1])
        minZ = Math.min(minZ, binBounds[offset + 2])
        maxX = Math.max(maxX, binBounds[offset + 3])
        maxY = Math.max(maxY, binBounds[offset + 4])
        maxZ = Math.max(maxZ, binBounds[offset + 5])
        size += binSize
        const x = maxX - minX, y = maxY - minY, z = maxZ - minZ
        // Half the surface area suffices for comparing candidate splits.
        cost = size * (x * y + y * z + z * x)
      }
      costs[bin] = cost
    }
  }

  function splitRange(first, end, minChildSize) {
    const size = end - first
    const middle = first + Math.floor(size / 2)
    const scaleX = axisScale[0], scaleY = axisScale[1], scaleZ = axisScale[2]
    if (scaleX === 0 && scaleY === 0 && scaleZ === 0) return middle

    const originX = axisOrigin[0], originY = axisOrigin[1], originZ = axisOrigin[2]
    binCounts.fill(0)
    for (let i = first; i < end; i++) {
      const offset = order[i] * BOUNDS_FLOATS
      const minX = bounds[offset], maxX = bounds[offset + 3]
      const minY = bounds[offset + 1], maxY = bounds[offset + 4]
      const minZ = bounds[offset + 2], maxZ = bounds[offset + 5]
      if (scaleX !== 0) {
        const bin = binIndex(minX + maxX, originX, scaleX)
        addToBin(bin, minX, minY, minZ, maxX, maxY, maxZ)
      }
      if (scaleY !== 0) {
        const bin = BIN_COUNT + binIndex(minY + maxY, originY, scaleY)
        addToBin(bin, minX, minY, minZ, maxX, maxY, maxZ)
      }
      if (scaleZ !== 0) {
        const bin = 2 * BIN_COUNT + binIndex(minZ + maxZ, originZ, scaleZ)
        addToBin(bin, minX, minY, minZ, maxX, maxY, maxZ)
      }
    }

    let bestAxis = -1
    let bestBin = 0
    let bestCost = Infinity
    let bestImbalance = Infinity
    for (let axis = 0; axis < 3; axis++) {
      if (axisScale[axis] === 0) continue
      const base = axis * BIN_COUNT
      accumulateCosts(base, 1, leftCosts)
      accumulateCosts(base, -1, rightCosts)
      let leftSize = 0
      for (let bin = 0; bin < BIN_COUNT - 1; bin++) {
        leftSize += binCounts[base + bin]
        const rightSize = size - leftSize
        if (leftSize < minChildSize || rightSize < minChildSize) continue
        const cost = leftCosts[bin] + rightCosts[bin + 1]
        const imbalance = Math.abs(leftSize - rightSize)
        if (cost < bestCost || (cost === bestCost && imbalance < bestImbalance)) {
          bestAxis = axis
          bestBin = bin
          bestCost = cost
          bestImbalance = imbalance
        }
      }
    }
    if (bestAxis === -1) return middle

    const origin = axisOrigin[bestAxis], scale = axisScale[bestAxis]
    let left = first, right = end
    while (left < right) {
      const primitive = order[left]
      const offset = primitive * BOUNDS_FLOATS + bestAxis
      const center = bounds[offset] + bounds[offset + 3]
      if (binIndex(center, origin, scale) <= bestBin) {
        left++
      } else {
        right--
        order[left] = order[right]
        order[right] = primitive
      }
    }
    return left
  }

  function buildNode(first, end, depth) {
    const node = nodeCount++
    const word = node * NODE_WORDS
    const size = end - first
    const isLeaf = size <= LEAF_SIZE
    let minX = Infinity, minY = Infinity, minZ = Infinity
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
    let centerMinX = Infinity, centerMinY = Infinity, centerMinZ = Infinity
    let centerMaxX = -Infinity, centerMaxY = -Infinity, centerMaxZ = -Infinity
    for (let i = first; i < end; i++) {
      const offset = order[i] * BOUNDS_FLOATS
      const loX = bounds[offset], hiX = bounds[offset + 3]
      const loY = bounds[offset + 1], hiY = bounds[offset + 4]
      const loZ = bounds[offset + 2], hiZ = bounds[offset + 5]
      minX = Math.min(minX, loX)
      minY = Math.min(minY, loY)
      minZ = Math.min(minZ, loZ)
      maxX = Math.max(maxX, hiX)
      maxY = Math.max(maxY, hiY)
      maxZ = Math.max(maxZ, hiZ)
      if (!isLeaf) {
        // Twice the centroid, kept in Number precision for binning.
        const x = loX + hiX, y = loY + hiY, z = loZ + hiZ
        centerMinX = Math.min(centerMinX, x)
        centerMinY = Math.min(centerMinY, y)
        centerMinZ = Math.min(centerMinZ, z)
        centerMaxX = Math.max(centerMaxX, x)
        centerMaxY = Math.max(centerMaxY, y)
        centerMaxZ = Math.max(centerMaxZ, z)
      }
    }
    nodeFloats[word] = minX
    nodeFloats[word + 1] = minY
    nodeFloats[word + 2] = minZ
    nodeFloats[word + 4] = maxX
    nodeFloats[word + 5] = maxY
    nodeFloats[word + 6] = maxZ

    if (isLeaf) {
      nodeWords[word + 3] = first * RECORD_TEXELS
      nodeWords[word + 7] = LEAF_FLAG | size
      maxDepth = Math.max(maxDepth, depth)
      return node
    }

    axisOrigin[0] = centerMinX
    axisOrigin[1] = centerMinY
    axisOrigin[2] = centerMinZ
    axisScale[0] = centerMaxX > centerMinX ? BIN_COUNT / (centerMaxX - centerMinX) : 0
    axisScale[1] = centerMaxY > centerMinY ? BIN_COUNT / (centerMaxY - centerMinY) : 0
    axisScale[2] = centerMaxZ > centerMinZ ? BIN_COUNT / (centerMaxZ - centerMinZ) : 0

    // A child must fit the leaves at its remaining depth. Midpoint splitting
    // always fits this budget when no binned split qualifies.
    const childDepth = depth + 1
    const childCapacity = LEAF_SIZE * 2 ** (MAX_DEPTH - childDepth)
    const minChildSize = Math.max(2, size - childCapacity)
    const middle = splitRange(first, end, minChildSize)
    nodeWords[word + 3] = buildNode(first, middle, childDepth) * NODE_TEXELS
    nodeWords[word + 7] = buildNode(middle, end, childDepth) * NODE_TEXELS
    return node
  }

  buildNode(0, count, 0)
  // Align each four-texel record to a 64-byte boundary.
  const recordBase = Math.ceil(nodeCount * NODE_TEXELS / RECORD_TEXELS) * RECORD_TEXELS
  const height = Math.ceil((recordBase + count * RECORD_TEXELS) / WIDTH)
  if (height > MAX_HEIGHT) throw new RangeError('Ray tree exceeds the texture height limit')
  const data = new Uint32Array(WIDTH * height * WORDS_PER_TEXEL)
  const nodeEnd = nodeCount * NODE_WORDS
  data.set(nodeWords.subarray(0, nodeEnd))
  for (let word = 0; word < nodeEnd; word += NODE_WORDS) {
    if (data[word + 7] & LEAF_FLAG) data[word + 3] += recordBase
  }
  let dest = recordBase * WORDS_PER_TEXEL
  for (let i = 0; i < count; i++) {
    const source = order[i] * RECORD_WORDS
    for (let word = 0; word < RECORD_WORDS; word++) {
      data[dest++] = records[source + word]
    }
  }
  return { data, width: WIDTH, height, nodeCount, maxDepth }
}

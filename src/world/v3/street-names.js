// Enamel street blades attached to the existing grounded traffic-signal arm.
// Chinese glyph outlines below were derived from Droid Sans Fallback, copyright
// 2006–2010 Google Inc., licensed under the Apache License 2.0:
// https://www.apache.org/licenses/LICENSE-2.0 . The letters are geometrically
// flattened and triangulated at authoring time; no runtime font is required.
import {local,lod,quad,triangle,M} from '../geometry.js'
import {countyNode} from './county.js'
import {bits} from './seed.js'
import {townPlan} from './plan.js'
import {BASIN_PITCH} from './limits.js'

export const STREET_NAMES=Object.freeze(['人民路','建设路','解放路','新华路','工农路','文化路','和平路','向阳路'])

// Flat 2D glyph meshes (vertices, triangle indexes), normalized to one em.
const GLYPHS={"人":[[[-0.051,0.246],[-0.101,0.005],[-0.251,-0.21],[-0.5,-0.4],[-0.453,-0.481],[-0.243,-0.334],[-0.09,-0.162],[0.004,0.036],[0.107,-0.175],[0.257,-0.347],[0.453,-0.481],[0.5,-0.391],[0.342,-0.293],[0.221,-0.182],[0.137,-0.058],[0.082,0.063],[0.049,0.165],[0.038,0.246],[0.038,0.481],[-0.051,0.481]],[[18,19,0],[2,3,4],[4,5,6],[7,8,9],[9,10,11],[17,18,0],[2,4,6],[9,11,12],[16,17,0],[1,2,6],[9,12,13],[15,16,0],[0,1,6],[7,9,13],[14,15,0],[0,6,7],[7,13,14],[14,0,7]]],"农":[[[0.067,0.363],[0.101,0.466],[0.015,0.5],[-0.028,0.363],[-0.427,0.363],[-0.427,0.118],[-0.341,0.118],[-0.341,0.281],[-0.062,0.281],[-0.172,0.087],[-0.318,-0.066],[-0.5,-0.178],[-0.457,-0.264],[-0.379,-0.221],[-0.304,-0.17],[-0.234,-0.114],[-0.234,-0.453],[-0.187,-0.5],[0.058,-0.367],[0.036,-0.294],[-0.139,-0.38],[-0.139,-0.024],[-0.108,0.015],[-0.075,0.064],[-0.041,0.122],[0.08,-0.11],[0.238,-0.309],[0.431,-0.474],[0.5,-0.388],[0.382,-0.308],[0.281,-0.221],[0.195,-0.127],[0.265,-0.076],[0.327,-0.02],[0.38,0.041],[0.307,0.097],[0.265,0.04],[0.213,-0.014],[0.152,-0.067],[0.1,0.018],[0.053,0.113],[0.011,0.217],[0.036,0.281],[0.345,0.281],[0.345,0.127],[0.431,0.127],[0.431,0.363]],[[0,1,2],[4,5,6],[10,11,12],[12,13,14],[15,16,17],[17,18,19],[21,22,23],[24,25,26],[26,27,28],[31,32,33],[33,34,35],[43,44,45],[0,2,3],[4,6,7],[9,10,12],[12,14,15],[17,19,20],[21,23,24],[26,28,29],[31,33,35],[43,45,46],[3,4,7],[9,12,15],[15,17,20],[26,29,30],[31,35,36],[42,43,46],[0,3,7],[8,9,15],[15,20,21],[24,26,30],[31,36,37],[42,46,0],[0,7,8],[8,15,21],[24,30,31],[31,37,38],[41,42,0],[0,8,21],[24,31,38],[41,0,21],[24,38,39],[41,21,24],[24,39,40],[40,41,24]]],"化":[[[-0.302,0.339],[-0.389,0.188],[-0.5,0.043],[-0.457,-0.043],[-0.35,0.086],[-0.35,-0.494],[-0.264,-0.494],[-0.264,0.223],[-0.152,0.468],[-0.238,0.494],[0.006,0.043],[-0.148,-0.047],[-0.105,-0.12],[0.006,-0.06],[0.006,-0.373],[0.01,-0.407],[0.019,-0.433],[0.034,-0.453],[0.061,-0.466],[0.103,-0.474],[0.161,-0.476],[0.305,-0.472],[0.401,-0.46],[0.448,-0.44],[0.469,-0.399],[0.487,-0.325],[0.5,-0.219],[0.41,-0.18],[0.406,-0.258],[0.399,-0.314],[0.391,-0.348],[0.377,-0.367],[0.356,-0.378],[0.328,-0.382],[0.313,-0.387],[0.271,-0.39],[0.204,-0.391],[0.159,-0.389],[0.129,-0.386],[0.112,-0.38],[0.103,-0.371],[0.098,-0.357],[0.097,-0.339],[0.097,-0.004],[0.226,0.094],[0.345,0.207],[0.453,0.335],[0.388,0.386],[0.299,0.285],[0.201,0.192],[0.097,0.107],[0.097,0.472],[0.006,0.472]],[[8,9,0],[1,2,3],[4,5,6],[7,8,0],[0,1,3],[4,6,7],[7,0,3],[3,4,7],[51,52,10],[10,11,12],[13,14,15],[15,16,17],[17,18,19],[19,20,21],[21,22,23],[23,24,25],[25,26,27],[32,33,34],[43,44,45],[45,46,47],[50,51,10],[10,12,13],[13,15,17],[17,19,21],[21,23,25],[25,27,28],[43,45,47],[50,10,13],[25,28,29],[43,47,48],[49,50,13],[25,29,30],[43,48,49],[21,25,30],[43,49,13],[21,30,31],[42,43,13],[21,31,32],[41,42,13],[17,21,32],[41,13,17],[17,32,34],[40,41,17],[17,34,35],[39,40,17],[17,35,36],[38,39,17],[17,36,37],[37,38,17]]],"华":[[[-0.31,-0.071],[-0.223,-0.071],[-0.223,0.288],[-0.115,0.457],[-0.193,0.5],[-0.266,0.385],[-0.36,0.277],[-0.474,0.175],[-0.418,0.102],[-0.31,0.193],[0.015,0.236],[-0.132,0.175],[-0.089,0.102],[0.015,0.141],[0.018,0.056],[0.025,-0.001],[0.037,-0.03],[0.057,-0.044],[0.089,-0.051],[0.132,-0.054],[0.28,-0.051],[0.378,-0.042],[0.426,-0.026],[0.448,0.004],[0.465,0.057],[0.478,0.132],[0.387,0.171],[0.381,0.122],[0.374,0.085],[0.366,0.061],[0.337,0.045],[0.27,0.036],[0.162,0.032],[0.145,0.033],[0.132,0.036],[0.123,0.041],[0.114,0.046],[0.108,0.06],[0.106,0.084],[0.106,0.184],[0.214,0.245],[0.312,0.311],[0.4,0.383],[0.331,0.439],[0.272,0.391],[0.196,0.339],[0.106,0.284],[0.106,0.496],[0.015,0.496],[-0.478,-0.249],[-0.05,-0.249],[-0.05,-0.5],[0.037,-0.5],[0.037,-0.249],[0.474,-0.249],[0.474,-0.167],[0.037,-0.167],[0.037,-0.054],[-0.05,-0.054],[-0.05,-0.167],[-0.478,-0.167]],[[9,0,1],[2,3,4],[6,7,8],[9,1,2],[2,4,5],[5,6,8],[8,9,2],[2,5,8],[47,48,10],[10,11,12],[13,14,15],[15,16,17],[17,18,19],[19,20,21],[21,22,23],[23,24,25],[25,26,27],[39,40,41],[41,42,43],[46,47,10],[10,12,13],[13,15,17],[17,19,21],[21,23,25],[25,27,28],[39,41,43],[46,10,13],[21,25,28],[39,43,44],[45,46,13],[21,28,29],[39,44,45],[21,29,30],[39,45,13],[17,21,30],[38,39,13],[17,30,31],[37,38,13],[17,31,32],[36,37,13],[17,32,33],[36,13,17],[17,33,34],[35,36,17],[17,34,35],[59,60,49],[50,51,52],[53,54,55],[56,57,58],[59,49,50],[50,52,53],[53,55,56],[56,58,59],[59,50,53],[53,56,59]]],"向":[[[-0.134,0.442],[-0.159,0.39],[-0.186,0.344],[-0.433,0.344],[-0.433,-0.5],[-0.342,-0.5],[-0.342,0.262],[0.342,0.262],[0.342,-0.366],[0.339,-0.39],[0.329,-0.404],[0.312,-0.409],[0.169,-0.396],[0.186,-0.483],[0.316,-0.496],[0.381,-0.484],[0.42,-0.448],[0.433,-0.387],[0.433,0.344],[-0.082,0.344],[-0.009,0.47],[-0.113,0.5],[-0.216,-0.253],[0.212,-0.253],[0.212,0.119],[-0.216,0.119],[-0.134,0.041],[0.134,0.041],[0.134,-0.175],[-0.134,-0.175]],[[20,21,0],[3,4,5],[11,12,13],[13,14,15],[15,16,17],[19,20,0],[3,5,6],[10,11,13],[13,15,17],[19,0,1],[2,3,6],[10,13,17],[19,1,2],[2,6,7],[9,10,17],[19,2,7],[8,9,17],[18,19,7],[7,8,17],[17,18,7],[22,29,26],[28,29,22],[25,22,26],[28,22,23],[24,25,26],[27,28,23],[24,26,27],[27,23,24]]],"和":[[[-0.163,0.463],[-0.316,0.433],[-0.478,0.409],[-0.448,0.327],[-0.249,0.361],[-0.249,0.197],[-0.465,0.197],[-0.465,0.115],[-0.258,0.115],[-0.316,-0.018],[-0.392,-0.139],[-0.487,-0.249],[-0.435,-0.318],[-0.364,-0.234],[-0.302,-0.143],[-0.249,-0.045],[-0.249,-0.5],[-0.162,-0.5],[-0.162,-0.019],[-0.019,-0.184],[0.032,-0.106],[-0.162,0.084],[-0.162,0.115],[0.024,0.115],[0.024,0.197],[-0.162,0.197],[-0.162,0.379],[0.019,0.422],[-0.019,0.5],[0.093,0.405],[0.093,-0.444],[0.175,-0.444],[0.175,-0.366],[0.405,-0.366],[0.405,-0.439],[0.487,-0.439],[0.487,0.405],[0.175,0.327],[0.405,0.327],[0.405,-0.288],[0.175,-0.288]],[[27,28,0],[1,2,3],[5,6,7],[10,11,12],[12,13,14],[15,16,17],[18,19,20],[22,23,24],[26,27,0],[0,1,3],[5,7,8],[9,10,12],[12,14,15],[15,17,18],[18,20,21],[22,24,25],[25,26,0],[0,3,4],[8,9,12],[15,18,21],[22,25,0],[0,4,5],[8,12,15],[15,21,22],[22,0,5],[5,8,15],[15,22,5],[30,40,37],[30,31,32],[33,34,35],[29,30,37],[40,30,32],[33,35,36],[36,29,37],[39,40,32],[36,37,38],[39,32,33],[36,38,39],[39,33,36]]],"工":[[[-0.456,0.376],[-0.049,0.376],[-0.049,-0.376],[-0.5,-0.376],[-0.5,-0.46],[0.5,-0.46],[0.5,-0.376],[0.04,-0.376],[0.04,0.376],[0.456,0.376],[0.456,0.46],[-0.456,0.46]],[[10,11,0],[2,3,4],[4,5,6],[8,9,10],[10,0,1],[4,6,7],[8,10,1],[2,4,7],[7,8,1],[1,2,7]]],"平":[[[-0.446,0.404],[-0.04,0.404],[-0.04,-0.042],[-0.5,-0.042],[-0.5,-0.127],[-0.04,-0.127],[-0.04,-0.489],[0.049,-0.489],[0.049,-0.127],[0.5,-0.127],[0.5,-0.042],[0.049,-0.042],[0.049,0.404],[0.442,0.404],[0.442,0.489],[-0.446,0.489],[0.26,0.254],[0.217,0.156],[0.165,0.056],[0.254,0.007],[0.303,0.099],[0.348,0.203],[0.388,0.319],[0.295,0.35],[-0.402,0.297],[-0.351,0.207],[-0.307,0.11],[-0.268,0.007],[-0.174,0.047],[-0.216,0.151],[-0.263,0.247],[-0.317,0.337]],[[14,15,0],[2,3,4],[5,6,7],[8,9,10],[12,13,14],[14,0,1],[2,4,5],[5,7,8],[8,10,11],[12,14,1],[2,5,8],[11,12,1],[1,2,8],[8,11,1],[22,23,16],[17,18,19],[19,20,21],[21,22,16],[16,17,19],[19,21,16],[30,31,24],[26,27,28],[28,29,30],[30,24,25],[25,26,28],[28,30,25]]],"建":[[[-0.474,-0.069],[-0.448,-0.156],[-0.414,-0.231],[-0.374,-0.294],[-0.411,-0.342],[-0.453,-0.387],[-0.5,-0.429],[-0.452,-0.498],[-0.403,-0.456],[-0.358,-0.409],[-0.318,-0.359],[-0.209,-0.424],[-0.045,-0.463],[0.175,-0.476],[0.47,-0.476],[0.5,-0.39],[0.171,-0.39],[-0.038,-0.376],[-0.185,-0.342],[-0.271,-0.286],[-0.223,-0.172],[-0.192,-0.032],[-0.175,0.134],[-0.331,0.134],[-0.184,0.359],[-0.184,0.442],[-0.496,0.442],[-0.496,0.355],[-0.284,0.355],[-0.439,0.13],[-0.431,0.056],[-0.258,0.056],[-0.277,-0.051],[-0.3,-0.14],[-0.327,-0.212],[-0.354,-0.162],[-0.379,-0.104],[-0.4,-0.039],[-0.097,0.346],[0.093,0.346],[0.093,0.273],[-0.18,0.273],[-0.18,0.195],[0.093,0.195],[0.093,0.121],[-0.102,0.121],[-0.102,0.048],[0.093,0.048],[0.093,-0.026],[-0.141,-0.026],[-0.141,-0.1],[0.093,-0.1],[0.093,-0.177],[-0.193,-0.177],[-0.193,-0.26],[0.093,-0.26],[0.093,-0.351],[0.175,-0.351],[0.175,-0.26],[0.483,-0.26],[0.483,-0.177],[0.175,-0.177],[0.175,-0.1],[0.422,-0.1],[0.422,-0.026],[0.175,-0.026],[0.175,0.048],[0.413,0.048],[0.413,0.195],[0.483,0.195],[0.483,0.273],[0.413,0.273],[0.413,0.42],[0.175,0.42],[0.175,0.498],[0.093,0.498],[0.093,0.42],[-0.097,0.42],[0.331,0.346],[0.331,0.273],[0.175,0.273],[0.175,0.346],[0.331,0.195],[0.331,0.121],[0.175,0.121],[0.175,0.195]],[[36,37,0],[0,1,2],[5,6,7],[7,8,9],[10,11,12],[12,13,14],[14,15,16],[19,20,21],[23,24,25],[25,26,27],[28,29,30],[35,36,0],[0,2,3],[4,5,7],[7,9,10],[10,12,14],[14,16,17],[19,21,22],[25,27,28],[34,35,0],[3,4,7],[10,14,17],[23,25,28],[34,0,3],[3,7,10],[10,17,18],[23,28,30],[34,3,10],[10,18,19],[22,23,30],[33,34,10],[10,19,22],[22,30,31],[32,33,10],[10,22,31],[31,32,10],[40,80,81],[79,41,42],[43,44,84],[83,45,46],[48,49,50],[52,53,54],[55,56,57],[58,59,60],[62,63,64],[68,69,70],[73,74,75],[76,77,38],[39,40,81],[79,42,43],[43,84,85],[83,46,47],[48,50,51],[52,54,55],[55,57,58],[58,60,61],[62,64,65],[68,70,71],[73,75,76],[76,38,39],[79,43,85],[52,55,58],[73,76,39],[79,85,82],[51,52,58],[72,73,39],[48,51,58],[72,39,81],[47,48,58],[72,81,78],[47,58,61],[71,72,78],[47,61,62],[68,71,78],[47,62,65],[67,68,78],[47,65,66],[67,78,79],[83,47,66],[67,79,82],[83,66,67],[67,82,83]]],"放":[[[-0.321,0.468],[-0.274,0.327],[-0.491,0.327],[-0.491,0.246],[-0.35,0.246],[-0.369,-0.013],[-0.419,-0.242],[-0.5,-0.442],[-0.419,-0.489],[-0.356,-0.331],[-0.309,-0.159],[-0.278,0.028],[-0.124,0.028],[-0.131,-0.163],[-0.139,-0.29],[-0.15,-0.355],[-0.164,-0.382],[-0.184,-0.398],[-0.209,-0.404],[-0.303,-0.387],[-0.286,-0.472],[-0.197,-0.489],[-0.143,-0.48],[-0.103,-0.453],[-0.075,-0.408],[-0.057,-0.315],[-0.046,-0.142],[-0.043,0.109],[-0.274,0.109],[-0.265,0.246],[0,0.246],[0,0.327],[-0.184,0.327],[-0.239,0.494],[0.222,0.468],[0.137,0.494],[0.099,0.316],[0.047,0.15],[-0.017,-0.006],[0.051,-0.058],[0.085,0.015],[0.197,-0.216],[0.135,-0.293],[0.064,-0.36],[-0.017,-0.417],[0.043,-0.494],[0.121,-0.436],[0.191,-0.37],[0.252,-0.297],[0.311,-0.368],[0.372,-0.432],[0.436,-0.489],[0.5,-0.408],[0.425,-0.349],[0.359,-0.287],[0.303,-0.22],[0.358,-0.101],[0.398,0.05],[0.423,0.233],[0.47,0.233],[0.47,0.314],[0.184,0.314],[0.329,0.165],[0.329,0.16],[0.309,0.052],[0.282,-0.045],[0.248,-0.13],[0.207,-0.052],[0.168,0.037],[0.132,0.135],[0.162,0.233],[0.338,0.233]],[[32,33,0],[1,2,3],[6,7,8],[8,9,10],[18,19,20],[20,21,22],[22,23,24],[24,25,26],[29,30,31],[32,0,1],[1,3,4],[5,6,8],[8,10,11],[17,18,20],[20,22,24],[24,26,27],[29,31,32],[32,1,4],[5,8,11],[17,20,24],[29,32,4],[4,5,11],[16,17,24],[28,29,4],[15,16,24],[28,4,11],[14,15,24],[27,28,11],[13,14,24],[27,11,12],[12,13,24],[24,27,12],[38,69,70],[71,62,63],[68,69,38],[38,39,40],[43,44,45],[45,46,47],[48,49,50],[50,51,52],[55,56,57],[58,59,60],[61,34,35],[37,38,70],[68,38,40],[42,43,45],[45,47,48],[48,50,52],[55,57,58],[58,60,61],[61,35,36],[36,37,70],[67,68,40],[41,42,45],[48,52,53],[58,61,36],[36,70,71],[66,67,40],[41,45,48],[48,53,54],[58,36,71],[66,40,41],[41,48,54],[55,58,71],[41,54,55],[55,71,63],[66,41,55],[55,63,64],[65,66,55],[55,64,65]]],"文":[[[-0.474,0.24],[-0.314,0.24],[-0.253,0.074],[-0.17,-0.071],[-0.063,-0.197],[-0.19,-0.277],[-0.336,-0.349],[-0.5,-0.413],[-0.439,-0.496],[-0.27,-0.425],[-0.12,-0.348],[0.011,-0.262],[0.146,-0.358],[0.292,-0.437],[0.448,-0.5],[0.5,-0.405],[0.341,-0.341],[0.204,-0.272],[0.089,-0.197],[0.126,-0.167],[0.169,-0.116],[0.216,-0.045],[0.262,0.04],[0.299,0.135],[0.327,0.24],[0.496,0.24],[0.496,0.323],[0.076,0.323],[0.042,0.386],[0.005,0.446],[-0.037,0.5],[-0.11,0.448],[-0.028,0.323],[-0.474,0.323],[0.232,0.24],[0.183,0.093],[0.11,-0.033],[0.015,-0.136],[-0.082,-0.031],[-0.16,0.095],[-0.219,0.24]],[[33,0,34],[39,40,1],[1,2,3],[6,7,8],[8,9,10],[11,12,13],[13,14,15],[18,19,20],[20,21,22],[22,23,24],[24,25,26],[27,28,29],[29,30,31],[32,33,34],[38,39,1],[1,3,4],[5,6,8],[8,10,11],[11,13,15],[18,20,22],[24,26,27],[27,29,31],[38,1,4],[4,5,8],[11,15,16],[18,22,24],[27,31,32],[37,38,4],[4,8,11],[11,16,17],[24,27,32],[37,4,11],[11,17,18],[24,32,34],[36,37,11],[11,18,24],[24,34,35],[35,36,11],[11,24,35]]],"新":[[[-0.453,0.323],[-0.388,0.323],[-0.332,0.147],[-0.478,0.147],[-0.478,0.073],[-0.267,0.073],[-0.267,-0.034],[-0.457,-0.034],[-0.457,-0.108],[-0.267,-0.108],[-0.267,-0.384],[-0.27,-0.405],[-0.277,-0.418],[-0.289,-0.422],[-0.32,-0.42],[-0.352,-0.415],[-0.384,-0.405],[-0.366,-0.487],[-0.342,-0.494],[-0.317,-0.499],[-0.289,-0.5],[-0.231,-0.491],[-0.195,-0.464],[-0.181,-0.418],[-0.181,-0.108],[0,-0.108],[0,-0.034],[-0.181,-0.034],[-0.181,0.073],[0.03,0.073],[0.03,0.147],[-0.103,0.147],[-0.026,0.323],[0.022,0.323],[0.022,0.397],[-0.172,0.397],[-0.233,0.5],[-0.31,0.478],[-0.263,0.397],[-0.453,0.397],[-0.306,0.323],[-0.116,0.323],[-0.181,0.147],[-0.254,0.147],[-0.41,-0.222],[-0.452,-0.284],[-0.5,-0.341],[-0.44,-0.392],[-0.392,-0.339],[-0.348,-0.272],[-0.306,-0.19],[-0.375,-0.155],[-0.155,-0.198],[-0.118,-0.245],[-0.086,-0.294],[-0.06,-0.345],[0.009,-0.306],[-0.02,-0.255],[-0.053,-0.206],[-0.091,-0.159],[0.348,0.448],[0.223,0.426],[0.078,0.409],[0.075,0.108],[0.067,-0.106],[0.054,-0.233],[0.034,-0.311],[0.006,-0.38],[-0.03,-0.44],[0.039,-0.496],[0.075,-0.436],[0.105,-0.37],[0.127,-0.3],[0.143,-0.21],[0.154,-0.087],[0.159,0.069],[0.319,0.069],[0.319,-0.487],[0.397,-0.487],[0.397,0.069],[0.5,0.069],[0.5,0.142],[0.159,0.142],[0.159,0.341],[0.283,0.357],[0.395,0.377],[0.496,0.401],[0.453,0.474]],[[39,0,41],[43,40,1],[2,3,4],[6,7,8],[15,16,17],[17,18,19],[19,20,21],[21,22,23],[24,25,26],[28,29,30],[32,33,34],[35,36,37],[38,39,41],[43,1,2],[2,4,5],[6,8,9],[14,15,17],[17,19,21],[21,23,24],[24,26,27],[28,30,31],[32,34,35],[35,37,38],[43,2,5],[13,14,17],[21,24,27],[28,31,32],[32,35,38],[42,43,5],[12,13,17],[21,27,28],[32,38,41],[42,5,6],[12,17,21],[28,32,41],[42,6,9],[11,12,21],[28,41,42],[42,9,10],[10,11,21],[21,28,42],[42,10,21],[50,51,44],[45,46,47],[47,48,49],[49,50,44],[44,45,47],[47,49,44],[58,59,52],[54,55,56],[56,57,58],[58,52,53],[53,54,56],[56,58,53],[86,87,60],[67,68,69],[69,70,71],[71,72,73],[73,74,75],[76,77,78],[79,80,81],[83,84,85],[85,86,60],[66,67,69],[69,71,73],[76,78,79],[79,81,82],[83,85,60],[65,66,69],[69,73,75],[76,79,82],[83,60,61],[64,65,69],[75,76,82],[83,61,62],[64,69,75],[82,83,62],[63,64,75],[75,82,62],[62,63,75]]],"民":[[[-0.468,0.5],[-0.468,-0.428],[-0.428,-0.473],[-0.034,-0.378],[-0.052,-0.292],[-0.378,-0.369],[-0.378,-0.075],[0.007,-0.075],[0.046,-0.202],[0.096,-0.308],[0.158,-0.391],[0.222,-0.452],[0.279,-0.488],[0.328,-0.5],[0.4,-0.477],[0.447,-0.407],[0.468,-0.292],[0.373,-0.269],[0.366,-0.34],[0.351,-0.382],[0.328,-0.396],[0.297,-0.387],[0.26,-0.359],[0.215,-0.312],[0.17,-0.249],[0.132,-0.169],[0.102,-0.075],[0.428,-0.075],[0.428,0.011],[0.084,0.011],[0.066,0.161],[0.378,0.161],[0.378,0.5],[0.287,0.414],[0.287,0.247],[-0.378,0.247],[-0.378,0.414],[-0.378,0.011],[-0.378,0.161],[-0.029,0.161],[-0.011,0.011]],[[1,35,36],[1,37,38],[37,1,2],[2,3,4],[7,8,9],[9,10,11],[11,12,13],[13,14,15],[15,16,17],[26,27,28],[0,1,36],[35,1,38],[2,4,5],[7,9,11],[11,13,15],[15,17,18],[26,28,29],[32,0,36],[34,35,38],[2,5,6],[15,18,19],[32,36,33],[34,38,39],[37,2,6],[15,19,20],[31,32,33],[40,37,6],[11,15,20],[31,33,34],[40,6,7],[11,20,21],[30,31,34],[39,40,7],[11,21,22],[30,34,39],[39,7,11],[11,22,23],[29,30,39],[11,23,24],[26,29,39],[39,11,24],[25,26,39],[39,24,25]]],"解":[[[-0.352,0.409],[-0.417,0.32],[-0.498,0.233],[-0.455,0.155],[-0.42,0.185],[-0.42,-0.155],[-0.426,-0.28],[-0.445,-0.385],[-0.476,-0.47],[-0.394,-0.5],[-0.365,-0.425],[-0.347,-0.331],[-0.338,-0.22],[-0.252,-0.22],[-0.252,-0.375],[-0.175,-0.375],[-0.175,-0.22],[-0.088,-0.22],[-0.088,-0.392],[-0.091,-0.407],[-0.098,-0.415],[-0.11,-0.418],[-0.209,-0.409],[-0.192,-0.491],[-0.088,-0.5],[-0.043,-0.489],[-0.016,-0.458],[-0.006,-0.405],[-0.006,0.241],[-0.119,0.241],[-0.067,0.341],[-0.067,0.414],[-0.252,0.414],[-0.222,0.474],[-0.304,0.5],[-0.3,0.336],[-0.157,0.336],[-0.213,0.241],[-0.369,0.241],[-0.338,0.164],[-0.252,0.164],[-0.252,0.047],[-0.338,0.047],[-0.088,0.164],[-0.088,0.047],[-0.175,0.047],[-0.175,0.164],[-0.338,-0.026],[-0.252,-0.026],[-0.252,-0.142],[-0.338,-0.142],[-0.088,-0.026],[-0.088,-0.142],[-0.175,-0.142],[-0.175,-0.026],[0.028,0.375],[0.153,0.375],[0.126,0.289],[0.08,0.222],[0.015,0.172],[0.067,0.103],[0.146,0.168],[0.201,0.259],[0.231,0.375],[0.39,0.375],[0.387,0.301],[0.383,0.25],[0.379,0.224],[0.373,0.212],[0.364,0.205],[0.351,0.203],[0.235,0.216],[0.252,0.138],[0.36,0.125],[0.401,0.13],[0.432,0.145],[0.453,0.17],[0.466,0.221],[0.474,0.314],[0.476,0.448],[0.028,0.448],[0.095,0.023],[0.058,-0.057],[0.011,-0.134],[0.075,-0.181],[0.131,-0.086],[0.244,-0.086],[0.244,-0.207],[0.032,-0.207],[0.032,-0.284],[0.244,-0.284],[0.244,-0.496],[0.325,-0.496],[0.325,-0.284],[0.498,-0.284],[0.498,-0.207],[0.325,-0.207],[0.325,-0.086],[0.476,-0.086],[0.476,-0.009],[0.325,-0.009],[0.325,0.103],[0.244,0.103],[0.244,-0.009],[0.162,-0.009],[0.192,0.086],[0.123,0.108]],[[41,45,46],[5,50,47],[48,49,53],[52,50,5],[7,8,9],[9,10,11],[13,14,15],[21,22,23],[23,24,25],[25,26,27],[29,30,31],[32,33,34],[1,2,38],[37,38,2],[2,3,4],[4,5,42],[40,41,46],[42,5,47],[48,53,54],[6,7,9],[9,11,12],[13,15,16],[20,21,23],[23,25,27],[32,34,0],[0,1,38],[37,2,4],[4,42,39],[44,42,47],[5,6,9],[20,23,27],[31,32,0],[0,38,35],[37,4,39],[44,47,48],[5,9,12],[19,20,27],[31,0,35],[37,39,40],[44,48,54],[52,5,12],[18,19,27],[31,35,36],[36,37,40],[44,54,51],[52,12,13],[17,18,27],[29,31,36],[36,40,46],[52,13,16],[17,27,28],[29,36,46],[52,16,17],[28,29,46],[52,17,28],[28,46,43],[51,52,28],[28,43,44],[44,51,28],[79,80,55],[58,59,60],[60,61,62],[70,71,72],[72,73,74],[74,75,76],[76,77,78],[79,55,56],[57,58,60],[60,62,63],[69,70,72],[72,74,76],[76,78,79],[57,60,63],[69,72,76],[56,57,63],[68,69,76],[79,56,63],[67,68,76],[79,63,64],[66,67,76],[76,79,64],[65,66,76],[76,64,65],[105,106,81],[82,83,84],[87,88,89],[90,91,92],[93,94,95],[97,98,99],[100,101,102],[104,105,81],[81,82,84],[87,89,90],[90,92,93],[93,95,96],[97,99,100],[100,102,103],[104,81,84],[87,90,93],[97,100,103],[104,84,85],[86,87,93],[96,97,103],[103,104,85],[86,93,96],[103,85,86],[86,96,103]]],"设":[[[-0.407,0.452],[-0.361,0.393],[-0.321,0.332],[-0.289,0.27],[-0.207,0.317],[-0.241,0.38],[-0.282,0.441],[-0.328,0.5],[-0.493,0.1],[-0.341,0.1],[-0.341,-0.387],[-0.276,-0.443],[-0.211,-0.388],[-0.156,-0.333],[-0.111,-0.278],[-0.167,-0.226],[-0.259,-0.326],[-0.259,0.178],[-0.493,0.178],[0.002,0.465],[-0.003,0.359],[-0.013,0.28],[-0.028,0.226],[-0.051,0.187],[-0.084,0.151],[-0.128,0.117],[-0.072,0.052],[-0.024,0.086],[0.013,0.124],[0.041,0.165],[0.061,0.218],[0.074,0.291],[0.08,0.383],[0.272,0.383],[0.272,0.17],[0.282,0.121],[0.314,0.092],[0.367,0.083],[0.489,0.083],[0.489,0.157],[0.389,0.157],[0.372,0.162],[0.362,0.178],[0.359,0.204],[0.359,0.465],[0.01,-0.139],[0.055,-0.22],[0.111,-0.291],[0.03,-0.34],[-0.063,-0.38],[-0.167,-0.413],[-0.12,-0.5],[-0.011,-0.465],[0.089,-0.417],[0.18,-0.357],[0.262,-0.413],[0.35,-0.461],[0.446,-0.5],[0.493,-0.413],[0.407,-0.381],[0.325,-0.342],[0.25,-0.296],[0.316,-0.224],[0.374,-0.135],[0.424,-0.03],[0.424,0.03],[-0.08,0.03],[-0.08,-0.048],[-0.024,-0.048],[0.133,-0.183],[0.093,-0.119],[0.063,-0.048],[0.315,-0.048],[0.279,-0.117],[0.234,-0.181],[0.18,-0.239]],[[6,7,0],[2,3,4],[4,5,6],[6,0,1],[1,2,4],[4,6,1],[17,18,8],[9,10,11],[11,12,13],[13,14,15],[17,8,9],[11,13,15],[16,17,9],[11,15,16],[16,9,11],[44,19,20],[24,25,26],[26,27,28],[28,29,30],[30,31,32],[33,34,35],[35,36,37],[37,38,39],[23,24,26],[26,28,30],[33,35,37],[37,39,40],[22,23,26],[26,30,32],[37,40,41],[21,22,26],[37,41,42],[21,26,32],[33,37,42],[20,21,32],[33,42,43],[44,20,32],[33,43,44],[44,32,33],[66,67,72],[70,71,68],[68,45,46],[49,50,51],[51,52,53],[54,55,56],[56,57,58],[61,62,63],[63,64,65],[65,66,72],[69,70,68],[68,46,47],[48,49,51],[51,53,54],[54,56,58],[61,63,65],[65,72,73],[75,69,68],[47,48,51],[54,58,59],[61,65,73],[75,68,47],[47,51,54],[54,59,60],[61,73,74],[75,47,54],[54,60,61],[61,74,75],[75,54,61]]],"路":[[[-0.436,0.096],[-0.279,0.096],[-0.279,-0.343],[-0.355,-0.36],[-0.355,-0.002],[-0.436,-0.002],[-0.436,-0.377],[-0.5,-0.389],[-0.47,-0.474],[-0.322,-0.439],[-0.183,-0.401],[-0.053,-0.36],[-0.066,-0.287],[-0.202,-0.321],[-0.202,-0.113],[-0.087,-0.113],[-0.087,-0.036],[-0.202,-0.036],[-0.202,0.096],[-0.087,0.096],[-0.087,0.436],[-0.436,0.436],[-0.355,0.36],[-0.172,0.36],[-0.172,0.172],[-0.355,0.172],[0.055,0.384],[0.001,0.287],[-0.066,0.202],[-0.015,0.143],[0.053,0.215],[0.147,0.091],[0.083,0.052],[0.013,0.018],[-0.066,-0.011],[-0.036,-0.087],[0.06,-0.053],[0.143,-0.012],[0.215,0.036],[0.291,-0.013],[0.374,-0.055],[0.462,-0.087],[0.5,-0.006],[0.422,0.022],[0.349,0.056],[0.279,0.096],[0.335,0.158],[0.385,0.23],[0.428,0.313],[0.428,0.389],[0.151,0.389],[0.181,0.47],[0.096,0.491],[0.117,0.313],[0.33,0.313],[0.298,0.255],[0.258,0.199],[0.211,0.147],[0.17,0.188],[0.131,0.234],[0.096,0.283],[-0.006,-0.1],[-0.006,-0.491],[0.07,-0.491],[0.07,-0.432],[0.343,-0.432],[0.343,-0.491],[0.423,-0.491],[0.423,-0.1],[0.07,-0.172],[0.343,-0.172],[0.343,-0.355],[0.07,-0.355]],[[0,25,22],[24,25,0],[3,4,5],[6,7,8],[8,9,10],[10,11,12],[14,15,16],[21,0,22],[24,0,1],[3,5,6],[6,8,10],[10,12,13],[14,16,17],[20,21,22],[3,6,10],[20,22,23],[2,3,10],[19,20,23],[2,10,13],[19,23,24],[1,2,13],[18,19,24],[1,13,14],[18,24,1],[1,14,17],[17,18,1],[28,60,53],[59,60,28],[28,29,30],[33,34,35],[35,36,37],[38,39,40],[40,41,42],[45,46,47],[47,48,49],[50,51,52],[27,28,53],[59,28,30],[32,33,35],[35,37,38],[38,40,42],[45,47,49],[50,52,26],[26,27,53],[58,59,30],[31,32,35],[38,42,43],[49,50,26],[26,53,54],[57,58,30],[31,35,38],[38,43,44],[49,26,54],[57,30,31],[31,38,44],[45,49,54],[31,44,45],[45,54,55],[57,31,45],[45,55,56],[56,57,45],[62,72,69],[62,63,64],[65,66,67],[61,62,69],[72,62,64],[65,67,68],[68,61,69],[71,72,64],[68,69,70],[71,64,65],[68,70,71],[71,65,68]]],"阳":[[[-0.018,0.478],[-0.018,-0.496],[0.072,-0.496],[0.072,-0.419],[0.395,-0.419],[0.395,-0.496],[0.484,-0.496],[0.484,0.478],[0.072,0.392],[0.395,0.392],[0.395,0.07],[0.072,0.07],[0.072,-0.016],[0.395,-0.016],[0.395,-0.334],[0.072,-0.334],[-0.484,0.5],[-0.484,-0.5],[-0.399,-0.5],[-0.399,0.41],[-0.202,0.41],[-0.327,0.146],[-0.268,0.074],[-0.232,0.002],[-0.22,-0.07],[-0.227,-0.122],[-0.248,-0.153],[-0.283,-0.164],[-0.368,-0.15],[-0.35,-0.244],[-0.283,-0.253],[-0.198,-0.233],[-0.147,-0.172],[-0.13,-0.07],[-0.141,0.008],[-0.172,0.084],[-0.224,0.159],[-0.103,0.41],[-0.103,0.5]],[[1,11,8],[1,15,12],[1,2,3],[4,5,6],[0,1,8],[11,1,12],[15,1,3],[4,6,7],[7,0,8],[10,11,12],[14,15,3],[7,8,9],[10,12,13],[14,3,4],[7,9,10],[14,4,7],[7,10,13],[13,14,7],[37,38,16],[16,17,18],[20,21,22],[27,28,29],[29,30,31],[31,32,33],[33,34,35],[16,18,19],[26,27,29],[29,31,33],[33,35,36],[16,19,20],[26,29,33],[37,16,20],[25,26,33],[36,37,20],[24,25,33],[36,20,22],[23,24,33],[33,36,22],[22,23,33]]]}

// Stable, distinct corridor names within a settlement, shared by every
// intersection on that corridor. Offsets come from the actual town plan.
export function streetName(root,k,j,offset=120){
  const plan=townPlan(root,k,j)
  if(plan.rank==='village')return null
  const streets=plan.streets.slice().sort((a,b)=>a.v-b.v)
  const index=streets.findIndex(s=>s.v===offset&&s.hi>s.lo)
  if(index<0)return null
  const base=bits(countyNode(root,k,j),'streetNames')%STREET_NAMES.length
  return STREET_NAMES[(base+index)%STREET_NAMES.length]
}

// Only real urban junctions on the main street receive a sign. Selection is
// tied to the junction (not its two signal heads), so both sides agree.
export function streetNameForJunction(root,j,u){
  const k=Math.round(u/BASIN_PITCH),plan=townPlan(root,k,j)
  if(plan.rank==='village'||!plan.crossings.some(c=>!c.bridge&&
    ((c.from===120&&Math.abs(c.u-u)<1e-6)||(c.to===120&&Math.abs((c.endU??c.u)-u)<1e-6))))return null
  if(bits(countyNode(root,k,j),'streetNameJunction',Math.round(u*1024))%3===0)return null
  return streetName(root,k,j,120)
}

// Called inside the existing traffic light's local frame. It overlays only
// the decorative blade (x=.60..1.76, y=4.65..4.99), never the signal head;
// the post already owns grounding, collision and sidewalk reservation.
export function emitStreetNamePlate(name,full=true){
  if(!full||!STREET_NAMES.includes(name))return
  lod(1,()=>local(1.18,4.82,0,0,()=>{
    for(const side of [-1,1])local(0,0,side*.034,side<0?Math.PI:0,()=>{
      const z=.001,blue=0x274d84,white=0xe7e3d2
      // Opaque enamel covers the signal's generic painted bars while keeping
      // the original steel frame and white border visible.
      quad([-.50,-.116,0],[.50,-.116,0],[.50,.116,0],[-.50,.116,0],blue,M.paint)
      const size=.190,spacing=.238
      for(let i=0;i<name.length;i++){
        const [verts,tris]=GLYPHS[name[i]],x=(i-(name.length-1)*.5)*spacing
        for(const [a,b,c] of tris){
          const point=n=>[x+verts[n][0]*size,verts[n][1]*size,z]
          triangle(point(a),point(b),point(c),white,M.paint)
        }
      }
    })
  }))
}

/*
The following license applies to the embedded Droid Sans Fallback-derived glyphs.

                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "[]"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright [yyyy] [name of copyright owner]

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.

*/

import sharp from 'sharp'
const names=process.argv.slice(2)
const width=+(process.env.SHEET||616),height=Math.round(width*9/16),cols=+(process.env.COLS||2)
const groups=await Promise.all(names.map(async(name,i)=>({left:(width+4)*(i%cols),top:(height+4)*Math.floor(i/cols),input:await sharp('work/'+name+'.jpg').resize(width,height,{fit:'contain'}).jpeg({quality:94}).toBuffer()})))
await sharp({create:{width:(width+4)*cols,height:(height+4)*Math.ceil(names.length/cols),channels:3,background:'#15222a'}}).composite(groups).jpeg({quality:93}).toFile('work/board.jpg')

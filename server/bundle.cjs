// Copy only the two runtime libraries. A distributed copy needs Node, never npm.
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname,'..')
const dest = path.join(root,'vendor')
const dep = name => path.join(root,'node_modules',name)
fs.mkdirSync(path.join(dest,'ws'),{recursive:true})
for(const item of ['index.js','lib','LICENSE']){
  fs.cpSync(dep('ws/'+item),path.join(dest,'ws',item),{recursive:true})
}
fs.copyFileSync(dep('qrcode-generator/dist/qrcode.js'),path.join(dest,'qrcode.js'))
const mit = fs.readFileSync(dep('ws/LICENSE'),'utf8')
fs.writeFileSync(path.join(dest,'qrcode-LICENSE'), 'Copyright (c) 2009 Kazuhiko Arase\n\n'+mit.slice(mit.indexOf('Permission is hereby granted')))

var path = require('path')
  , fs = require('fs')

var certs = require('./certs')

module.exports = loadCA

// reads the certificate authority kept in `dir`, creating one if there is none
// or it has expired
function loadCA(dir) {
  var keyPath = path.join(dir, 'ca-key.pem')
    , certPath = path.join(dir, 'ca.pem')
    , created = false
    , ca

  if(fs.existsSync(keyPath) && fs.existsSync(certPath)) {
    ca = {
        key: fs.readFileSync(keyPath, 'utf8')
      , cert: fs.readFileSync(certPath, 'utf8')
    }
  }

  if(!ca || certs.isExpired(ca.cert)) {
    ca = certs.createCA()
    created = true

    fs.mkdirSync(dir, {recursive: true, mode: 0o700})
    // `mode` only applies to new files, so never reuse an existing one
    fs.rmSync(keyPath, {force: true})
    fs.writeFileSync(keyPath, ca.key, {mode: 0o600, flag: 'wx'})
    fs.writeFileSync(certPath, ca.cert)
  }

  return {key: ca.key, cert: ca.cert, certPath: certPath, created: created}
}

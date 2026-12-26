var crypto = require('crypto')
  , net = require('net')
  , tls = require('tls')

var forge = require('node-forge')

var DAY = 24 * 60 * 60 * 1000
  , CA_DAYS = 2 * 365
  , HOST_DAYS = 365
  , MAX_CACHED = 1000

module.exports.createCA = createCA
module.exports.issuer = issuer
module.exports.isExpired = isExpired

// returns a new, self-signed certificate authority as {key: pem, cert: pem}
function createCA() {
  var keys = createKeys()
    , cert = createCert(keys.publicKey, CA_DAYS)
    // tell authorities apart if one is ever replaced
    , name = 'peabody proxy CA ' + crypto.randomBytes(4).toString('hex')
    , subject = [{name: 'commonName', value: name}]

  cert.setSubject(subject)
  cert.setIssuer(subject)
  cert.setExtensions([
      {name: 'basicConstraints', critical: true, cA: true, pathLenConstraint: 0}
    , {name: 'keyUsage', critical: true, keyCertSign: true, cRLSign: true}
    , {name: 'subjectKeyIdentifier'}
  ])
  cert.sign(keys.privateKey, forge.md.sha256.create())

  return {
      key: forge.pki.privateKeyToPem(keys.privateKey)
    , cert: forge.pki.certificateToPem(cert)
  }
}

// returns a function to get a tls context for a host, signed by `ca`
function issuer(ca) {
  var caKey = forge.pki.privateKeyFromPem(ca.key)
    , caCert = forge.pki.certificateFromPem(ca.cert)
    , keys = createKeys()
    , keyPem = forge.pki.privateKeyToPem(keys.privateKey)
    , contexts = new Map()

  return contextFor

  function contextFor(host) {
    var cached = contexts.get(host)

    if(cached && cached.expires > Date.now()) return cached.context

    if(contexts.size >= MAX_CACHED) contexts.clear()

    var cert = createCert(keys.publicKey, HOST_DAYS)

    cert.setSubject([{name: 'commonName', value: 'peabody'}])
    cert.setIssuer(caCert.subject.attributes)
    cert.setExtensions([
        {name: 'basicConstraints', critical: true, cA: false}
      , {
            name: 'keyUsage'
          , critical: true
          , digitalSignature: true
          , keyEncipherment: true
        }
      , {name: 'extKeyUsage', serverAuth: true}
      , {
            name: 'subjectAltName'
          , altNames: [net.isIP(host) ? {type: 7, ip: host} : {type: 2, value: host}]
        }
      , {
            name: 'authorityKeyIdentifier'
          , keyIdentifier: caCert.generateSubjectKeyIdentifier().getBytes()
        }
    ])
    cert.sign(caKey, forge.md.sha256.create())

    var context = tls.createSecureContext({
        key: keyPem
      , cert: forge.pki.certificateToPem(cert)
    })

    contexts.set(host, {
        context: context
      , expires: cert.validity.notAfter.getTime() - DAY
    })

    return context
  }
}

function isExpired(certPem) {
  return forge.pki.certificateFromPem(certPem).validity.notAfter < new Date()
}

function createCert(publicKey, days) {
  var cert = forge.pki.createCertificate()

  cert.publicKey = publicKey
  // the leading byte keeps the serial number positive
  cert.serialNumber = '01' + crypto.randomBytes(15).toString('hex')
  // backdated in case of clock skew
  cert.validity.notBefore = new Date(Date.now() - DAY)
  cert.validity.notAfter = new Date(Date.now() + days * DAY)

  return cert
}

// node generates keys far faster than forge does
function createKeys() {
  var pair = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048
    , publicKeyEncoding: {type: 'spki', format: 'pem'}
    , privateKeyEncoding: {type: 'pkcs1', format: 'pem'}
  })

  return {
      publicKey: forge.pki.publicKeyFromPem(pair.publicKey)
    , privateKey: forge.pki.privateKeyFromPem(pair.privateKey)
  }
}

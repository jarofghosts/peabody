var http = require('http')
  , net = require('net')
  , tls = require('tls')

var issuer = require('./certs').issuer

var isTarget = /^(?:\[([\da-f:.]+)\]|([\w.-]+)):(\d+)$/i

module.exports = tunnel

// handles CONNECT by answering as the requested host, using a certificate
// signed by `ca`, and passing the decrypted requests on to `handler`
function tunnel(ca, handler) {
  var contextFor = issuer(ca)
    , origins = new WeakMap()
    // never listens, only parses requests from decrypted sockets
    , server = http.createServer(onRequest)

  return onConnect

  function onConnect(req, socket, head) {
    var target = parse(req.url)
      , secure

    socket.on('error', function() { socket.destroy() })

    if(!target) return socket.end('HTTP/1.1 400 Bad Request\r\n\r\n')

    socket.write('HTTP/1.1 200 Connection Established\r\n\r\n')

    if(head.length) socket.unshift(head)

    secure = new tls.TLSSocket(socket, {
        isServer: true
      , secureContext: contextFor(target.host)
    })

    // such as when the client does not trust the certificate
    secure.on('error', function() { socket.destroy() })

    origins.set(secure, target.origin)
    server.emit('connection', secure)
  }

  function onRequest(req, res) {
    if(req.url[0] === '/') req.url = origins.get(req.socket) + req.url

    handler(req, res)
  }
}

function parse(str) {
  var match = isTarget.exec(str)

  if(!match || (match[1] && !net.isIPv6(match[1]))) return null

  var name = match[1] ? '[' + match[1] + ']' : match[2]
    , port = match[3] === '443' ? '' : ':' + match[3]

  return {
      host: (match[1] || match[2]).toLowerCase()
    , origin: 'https://' + name + port
  }
}

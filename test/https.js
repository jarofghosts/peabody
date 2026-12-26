var http = require('http')
  , https = require('https')
  , tls = require('tls')

var test = require('tape')

// stand in for memento-client so that lookups never touch the network
var mementoPath = require.resolve('memento-client')
  , lookup

require(mementoPath)
require.cache[mementoPath].exports = function(url, timestamp, cb) {
  process.nextTick(function() {
    lookup(url, timestamp, cb)
  })
}

var createCA = require('../lib/certs').createCA
  , peabody = require('../')

var ASSET = '/web/20030101000000/'
  , TIMEOUT = {timeout: 5000}
  , ca = createCA()

test('serves https pages with a trusted certificate', TIMEOUT, function(t) {
  setup(t, ca, function(port, host) {
    var urls = []

    lookup = function(url, timestamp, cb) {
      urls.push(url)
      cb(null, [{
          rel: 'memento'
        , href: 'http://' + host + '/page'
        , datetime: 'Wed, 01 Jan 2003 00:00:00 GMT'
      }])
    }

    get(port, 'a.com:443', '/b?c=1', ca, function(err, res, body) {
      t.error(err)
      t.equal(body, '/page')

      get(port, 'a.com:8443', '/', ca, function(err) {
        t.error(err)
        t.deepEqual(urls, ['https://a.com/b?c=1', 'https://a.com:8443/'])
        t.end()
      })
    })
  })
})

test('serves https assets', TIMEOUT, function(t) {
  setup(t, ca, function(port) {
    get(port, 'a.com:443', ASSET + 'http://a.com/?x=1', ca, check)
  })

  function check(err, res, body) {
    t.error(err)
    t.equal(body, ASSET + 'http://a.com/?x=1')
    t.end()
  }
})

test('supports ip addresses', TIMEOUT, function(t) {
  setup(t, ca, function(port) {
    get(port, '10.0.0.1:443', ASSET, ca, function(err) {
      t.error(err)

      get(port, '[::1]:443', ASSET, ca, function(err) {
        t.error(err)
        t.end()
      })
    })
  })
})

test('survives a client that does not trust it', TIMEOUT, function(t) {
  setup(t, ca, function(port) {
    get(port, 'a.com:443', ASSET, createCA(), function(err) {
      t.ok(/certificate/.test(err && err.message), 'certificate is rejected')

      get(port, 'a.com:443', ASSET, ca, function(err) {
        t.error(err)
        t.end()
      })
    })
  })
})

test('drops headers that outlive the proxy', TIMEOUT, function(t) {
  setup(t, ca, function(port) {
    get(port, 'a.com:443', ASSET, ca, function(err, res) {
      t.error(err)
      t.notOk(res.headers['strict-transport-security'])
      t.notOk(res.headers['alt-svc'])
      t.equal(res.headers['x-kept'], 'yes')
      t.end()
    })
  })
})

test('rejects malformed targets', TIMEOUT, function(t) {
  setup(t, ca, function(port) {
    connect(port, 'a.com/evil:443', function(err, status) {
      t.equal(status, 400)
      t.end()
    })
  })
})

test('refuses https without a ca', TIMEOUT, function(t) {
  setup(t, null, function(port) {
    connect(port, 'a.com:443', function(err) {
      t.ok(err)
      t.end()
    })
  })
})

function setup(t, ca, ready) {
  var upstream = http.createServer(function(req, res) {
    res.setHeader('strict-transport-security', 'max-age=31536000')
    res.setHeader('alt-svc', 'h3=":443"')
    res.setHeader('x-kept', 'yes')
    res.end(req.url)
  })

  upstream.listen(0, '127.0.0.1', function() {
    var host = '127.0.0.1:' + upstream.address().port
      , proxy = peabody('2003', null, host, null, ca)

    proxy.listen(0, '127.0.0.1', function() {
      t.on('end', function() {
        proxy.close()
        upstream.close()
      })

      ready(proxy.address().port, host)
    })
  })
}

function connect(port, target, cb) {
  http.request({
      host: '127.0.0.1'
    , port: port
    , method: 'CONNECT'
    , path: target
    , agent: false
  }).on('connect', function(res, socket) {
    if(res.statusCode !== 200) socket.destroy()

    cb(null, res.statusCode, socket)
  }).on('error', cb).end()
}

function get(port, target, path, ca, cb) {
  var name = target.replace(/:\d+$/, '').replace(/[[\]]/g, '')

  connect(port, target, function(err, status, socket) {
    if(err) return cb(err)

    https.get({
        host: name
      , path: path
        // setting `agent`, even to false, would bypass `createConnection`
      , createConnection: function() {
          return tls.connect({
              socket: socket
            , host: name
            , servername: /^[\d.:]+$/.test(name) ? '' : name
            , ca: ca.cert
          })
        }
    }, function(res) {
      var body = ''

      res.on('data', function(chunk) { body += chunk })
      res.on('end', function() { cb(null, res, body) })
    }).on('error', cb)
  })
}

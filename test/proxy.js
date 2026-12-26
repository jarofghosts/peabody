var http = require('http')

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

var peabody = require('../')

var ASSET = '/web/20030101000000/'
  , TIMEOUT = {timeout: 5000}

test('serves a page when only one memento is returned', TIMEOUT, function(t) {
  setup(t, '2003', reply(200, 'page'), function(get, host) {
    lookup = found([memento(host, '/only', '2003-02-01')])

    get('http://a.com/', function(err, res, body) {
      t.equal(res.statusCode, 200)
      t.equal(body, 'page')
      t.end()
    })
  })
})

test('picks the closest memento, ignoring other links', TIMEOUT, function(t) {
  setup(t, '2003', echo, function(get, host) {
    lookup = found([
        {rel: 'timegate', href: 'http://' + host + '/gate'}
      , memento(host, '/first', '1999-01-01', 'first memento')
      , memento(host, '/near', '2003-01-05')
      , memento(host, '/last', '2020-01-01', 'last memento')
    ])

    get('http://a.com/', function(err, res, body) {
      t.equal(body, '/near')
      t.end()
    })
  })
})

test('404s if the closest memento is too far away', TIMEOUT, function(t) {
  setup(t, '2003', echo, function(get, host) {
    lookup = found([memento(host, '/far', '2010-01-01')])

    get('http://a.com/', function(err, res) {
      t.equal(res.statusCode, 404)
      t.end()
    })
  })
})

test('404s if there are no mementos', TIMEOUT, function(t) {
  setup(t, '2003', echo, function(get) {
    lookup = found([])

    get('http://a.com/', function(err, res) {
      t.equal(res.statusCode, 404)
      t.end()
    })
  })
})

test('survives a failed lookup', TIMEOUT, function(t) {
  setup(t, '2003', echo, function(get) {
    lookup = function(url, timestamp, cb) {
      cb(new Error('lookup failed'))
      cb(new Error('lookup failed again'))
    }

    get('http://a.com/', function(err, res) {
      t.equal(res.statusCode, 404)
      t.end()
    })
  })
})

test('preserves asset query strings', TIMEOUT, function(t) {
  setup(t, '2003', echo, function(get) {
    get(ASSET + 'http://a.com/?x=1&y=2', function(err, res, body) {
      t.equal(body, ASSET + 'http://a.com/?x=1&y=2')
      t.end()
    })
  })
})

test('follows absolute and relative asset redirects', TIMEOUT, function(t) {
  var target = ASSET + 'http://a.com/real?x=1'

  setup(t, '2003', upstream, function(get) {
    get(ASSET + 'absolute', function(err, res, body) {
      t.equal(body, target)

      get(ASSET + 'relative', function(err, res, body) {
        t.equal(body, target)
        t.end()
      })
    })
  })

  function upstream(req, res) {
    if(req.url === ASSET + 'absolute') {
      return redirect(res, 301, 'http://' + req.headers.host + target)
    }

    if(req.url === ASSET + 'relative') return redirect(res, 302, target)

    echo(req, res)
  }
})

test('escapes raw bytes in redirect locations', TIMEOUT, function(t) {
  setup(t, '2003', upstream, function(get) {
    get(ASSET + 'start', function(err, res, body) {
      t.equal(body, ASSET + 'caf%c3%a9')
      t.end()
    })
  })

  function upstream(req, res) {
    if(req.url === ASSET + 'start') {
      return redirect(res, 302, ASSET + 'caf\u00c3\u00a9')
    }

    echo(req, res)
  }
})

test('gives up on redirect loops', TIMEOUT, function(t) {
  var hits = 0

  setup(t, '2003', upstream, function(get) {
    get(ASSET + 'loop', function(err, res) {
      t.equal(res.statusCode, 404)
      t.equal(hits, 11)
      t.end()
    })
  })

  function upstream(req, res) {
    hits++
    redirect(res, 302, req.url)
  }
})

test('passes along redirects without a location', TIMEOUT, function(t) {
  setup(t, '2003', reply(302, 'nowhere'), function(get) {
    get(ASSET + 'a', function(err, res, body) {
      t.equal(res.statusCode, 302)
      t.equal(body, 'nowhere')
      t.end()
    })
  })
})

test('passes along asset error bodies', TIMEOUT, function(t) {
  setup(t, '2003', reply(404, 'not found'), function(get) {
    get(ASSET + 'missing', function(err, res, body) {
      t.error(err)
      t.equal(res.statusCode, 404)
      t.equal(body, 'not found')
      t.end()
    })
  })
})

test('disconnects client if upstream dies mid-body', TIMEOUT, function(t) {
  setup(t, '2003', upstream, function(get, host) {
    lookup = found([memento(host, '/page', '2003-01-01')])

    get(ASSET + 'a', function(err) {
      t.ok(err, 'asset response is aborted')

      get('http://a.com/', function(err) {
        t.ok(err, 'page response is aborted')
        t.end()
      })
    })
  })

  function upstream(req, res) {
    res.writeHead(200, {'content-length': 100})
    res.write('partial')
    setTimeout(function() {
      req.socket.destroy()
    }, 50)
  }
})

test('504s if a lookup never finishes', TIMEOUT, function(t) {
  setup(t, '2003', echo, function(get) {
    lookup = function() {}

    get('http://a.com/', function(err, res) {
      t.equal(res.statusCode, 504)
      t.end()
    })
  }, 200)
})

test('504s if upstream never responds', TIMEOUT, function(t) {
  var dropped = 0

  setup(t, '2003', upstream, function(get, host) {
    lookup = found([memento(host, '/page', '2003-01-01')])

    get(ASSET + 'a', function(err, res) {
      t.equal(res.statusCode, 504, 'asset times out')

      get('http://a.com/', function(err, res) {
        t.equal(res.statusCode, 504, 'page times out')

        setTimeout(function() {
          t.equal(dropped, 2, 'upstream requests are dropped')
          t.end()
        }, 100)
      })
    })
  }, 200)

  function upstream(req) {
    req.socket.on('close', function() { dropped++ })
  }
})

test('disconnects client if upstream stalls mid-body', TIMEOUT, function(t) {
  setup(t, '2003', upstream, function(get) {
    get(ASSET + 'a', function(err) {
      t.ok(err)
      t.end()
    })
  }, 200)

  function upstream(req, res) {
    res.writeHead(200, {'content-length': 100})
    res.write('partial')
  }
})

test('allows slow responses that keep moving', TIMEOUT, function(t) {
  setup(t, '2003', upstream, function(get) {
    get(ASSET + 'a', function(err, res, body) {
      t.error(err)
      t.equal(body, '.....')
      t.end()
    })
  }, 400)

  function upstream(req, res) {
    var sent = 0
      , timer = setInterval(function() {
          res.write('.')

          if(++sent === 5) {
            clearInterval(timer)
            res.end()
          }
        }, 150)
  }
})

function setup(t, timestamp, handler, ready, timeout) {
  var upstream = http.createServer(handler)

  upstream.listen(0, '127.0.0.1', function() {
    var host = '127.0.0.1:' + upstream.address().port
      , proxy = peabody(timestamp, null, host, timeout)

    proxy.listen(0, '127.0.0.1', function() {
      t.on('end', function() {
        proxy.close()
        upstream.close()
      })

      ready(get, host)
    })

    function get(path, cb) {
      var options = {
          host: '127.0.0.1'
        , port: proxy.address().port
        , path: path
        , agent: false
      }

      http.get(options, function(res) {
        var body = ''
          , done = false

        res.on('data', function(chunk) { body += chunk })
        res.on('end', finish)
        res.on('error', finish)
        res.on('aborted', function() { finish(new Error('aborted')) })

        function finish(err) {
          if(done) return

          done = true
          cb(err, res, body)
        }
      }).on('error', cb)
    }
  })
}

function found(sites) {
  return function(url, timestamp, cb) {
    cb(null, sites)
  }
}

function memento(host, path, date, rel) {
  return {
      rel: rel || 'memento'
    , href: 'http://' + host + path
    , datetime: new Date(date).toUTCString()
  }
}

function reply(status, body) {
  return function(req, res) {
    res.writeHead(status, {'content-length': body.length})
    res.end(body)
  }
}

function redirect(res, status, location) {
  res.writeHead(status, {location: location})
  res.end()
}

function echo(req, res) {
  res.end(req.url)
}

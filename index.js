var http = require('http')
  , url = require('url')

var memento = require('memento-client')
  , request = require('hyperquest')

var timeNear = require('./lib/time-near')
  , tunnel = require('./lib/tunnel')

var WAYBACK_HOST = 'web.archive.org'
  , MAX_REDIRECTS = 10
  , TIMEOUT = 60 * 1000
  , isAsset = /\/web\/\d{14}/
  , isMemento = /(^|\s)memento(\s|$)/

module.exports = peabody

function peabody(timestamp, fuzz, _host, _timeout, ca) {
  var host = _host || WAYBACK_HOST
    , timeout = _timeout || TIMEOUT
    , server = http.createServer(handler)

  if(ca) server.on('connect', tunnel(ca, handler))

  return server

  function handler(req, res) {
    if(!isAsset.test(req.url)) {
      return memento(req.url, timestamp, limit(checkSites, timeout))
    }

    getAsset('http://' + host + url.parse(req.url).path, 0)

    function checkSites(err, sites) {
      if(err) {
        return fail(err, res)
      }

      var site = closest(sites, timestamp)

      if(!site || !timeNear(site.datetime, timestamp, fuzz)) {
        return notFound(res)
      }

      fetch(site.href, timeout, respond)
    }

    function respond(err, response) {
      if(err) {
        return fail(err, res)
      }

      send(response, res, timeout)
    }

    function getAsset(assetUrl, redirects) {
      fetch(assetUrl, timeout, assetRespond)

      function assetRespond(err, response) {
        if(err) {
          return fail(err, res)
        }

        if(!isRedirect(response)) {
          return send(response, res, timeout)
        }

        if(redirects >= MAX_REDIRECTS) {
          return notFound(res)
        }

        getAsset(
            url.resolve(assetUrl, escapeBytes(response.headers.location))
          , redirects + 1
        )
      }
    }
  }
}

function closest(sites, timestamp) {
  return sites.filter(function(site) {
    return isMemento.test(site.rel) && !isNaN(Date.parse(site.datetime))
  }).sort(function(a, b) {
    return timeNear.distance(a.datetime, timestamp) -
      timeNear.distance(b.datetime, timestamp)
  })[0]
}

function isRedirect(response) {
  return [301, 302, 303, 307, 308].indexOf(response.statusCode) > -1 &&
    !!response.headers.location
}

// node decodes headers as latin1, so each character here is a single byte.
// left unescaped, non-ascii bytes would make the next request throw.
function escapeBytes(str) {
  return str.replace(/[^\x21-\x7e]/g, function(chr) {
    return '%' + ('0' + chr.charCodeAt(0).toString(16)).slice(-2)
  })
}

function fetch(uri, timeout, cb) {
  var req = request.get(uri, limit(function(err, response) {
    if(err && err.timeout) req.destroy()

    cb(err, response)
  }, timeout))
}

function send(response, res, timeout) {
  // if upstream dies mid-body, `end` never fires, so drop the client as well
  response.on('close', function() {
    if(!response.complete) res.destroy()
  })

  // a stalled upstream is dead, but one paused by a slow client is not
  response.setTimeout(timeout, function() {
    if(!res.writableNeedDrain) response.destroy()
  })

  // browsers would remember these for the real site, long after the proxy is off
  delete response.headers['strict-transport-security']
  delete response.headers['alt-svc']

  res.writeHead(response.statusCode, response.headers)
  response.pipe(res)
}

// calls `fn` exactly once, with an error if nothing happens within `timeout`.
// hyperquest can call back with an error after it has already responded
function limit(fn, timeout) {
  var called = false
    , timer = setTimeout(expire, timeout)

  return done

  function done() {
    if(called) return

    called = true
    clearTimeout(timer)
    fn.apply(null, arguments)
  }

  function expire() {
    var err = new Error('upstream timed out')

    err.timeout = true
    done(err)
  }
}

function fail(err, res) {
  if(!err.timeout) return notFound(res)

  res.writeHead(504, {'content-type': 'text/plain'})

  res.end('Archive timed out')
}

function notFound(res) {
  res.writeHead(404, {'content-type': 'text/plain'})

  res.end('Site not available')
}

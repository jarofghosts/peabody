var http = require('http')
  , url = require('url')

var memento = require('memento-client')
  , request = require('hyperquest')

var timeNear = require('./lib/time-near')

var WAYBACK_HOST = 'web.archive.org'
  , MAX_REDIRECTS = 10
  , isAsset = /\/web\/\d{14}/
  , isMemento = /(^|\s)memento(\s|$)/

module.exports = peabody

function peabody(timestamp, fuzz, _host) {
  var host = _host || WAYBACK_HOST

  return http.createServer(handler)

  function handler(req, res) {
    if(!isAsset.test(req.url)) {
      return memento(req.url, timestamp, once(checkSites))
    }

    getAsset('http://' + host + url.parse(req.url).path, 0)

    function checkSites(err, sites) {
      var site = !err && closest(sites, timestamp)

      if(!site || !timeNear(site.datetime, timestamp, fuzz)) {
        return notFound(res)
      }

      request.get(site.href, once(respond))
    }

    function respond(err, response) {
      if(err) {
        return notFound(res)
      }

      send(response, res)
    }

    function getAsset(assetUrl, redirects) {
      request.get(assetUrl, once(assetRespond))

      function assetRespond(err, response) {
        if(err) {
          return notFound(res)
        }

        if(!isRedirect(response)) {
          return send(response, res)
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

function send(response, res) {
  // if upstream dies mid-body, `end` never fires, so drop the client as well
  response.on('close', function() {
    if(!response.complete) res.destroy()
  })

  res.writeHead(response.statusCode, response.headers)
  response.pipe(res)
}

// hyperquest can call back with an error after it has already responded
function once(fn) {
  var called = false

  return function() {
    if(called) return

    called = true
    fn.apply(null, arguments)
  }
}

function notFound(res) {
  res.writeHead(404, {'content-type': 'text/plain'})

  res.end('Site not available')
}

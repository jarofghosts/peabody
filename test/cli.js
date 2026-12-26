var spawn = require('child_process').spawn
  , path = require('path')
  , net = require('net')
  , fs = require('fs')
  , os = require('os')

var test = require('tape')

var BIN = path.join(__dirname, '..', 'bin', 'peabody.js')
  , TIMEOUT = {timeout: 10000}

test('--version prints only the version', TIMEOUT, function(t) {
  run(['--version'], function(code, stderr) {
    t.equal(code, 0)
    t.ok(/^peabody version \S+\n$/.test(stderr))
    t.end()
  })
})

test('prints help with --help or no time', TIMEOUT, function(t) {
  run(['--help'], function(code, stderr) {
    t.ok(/Usage: peabody/.test(stderr))

    run([], function(code, stderr) {
      t.ok(/Usage: peabody/.test(stderr))
      t.end()
    })
  })
})

rejects('time', ['notadate'])
rejects('time', ['20030429'])
rejects('port', ['--port', 'abc', '2003'])
rejects('port', ['--port', '70000', '2003'])
rejects('port', ['2003', '--port'])
rejects('fuzz', ['--fuzz', 'abc', '2003'])
rejects('fuzz', ['2003', '--fuzz'])
rejects('address', ['2003', '--address'])

accepts(['2003'])
accepts(['29', 'Apr', '2003'])
accepts(['2003-04-29'])
accepts(['1051598414000'])
accepts(['--fuzz', '0', '2003'])
accepts(['--address', '0.0.0.0', '2003'])

test('only listens on 127.0.0.1 by default', TIMEOUT, function(t) {
  start(['2003'], function(port, stop) {
    // linux routes all of 127.0.0.0/8 to loopback, so this would connect if
    // listening on every interface
    connects(port, '127.0.0.2', function(connected) {
      t.ok(!connected)
      stop()
      t.end()
    })
  }, t)
})

test('--https creates a private ca, then reuses it', TIMEOUT, function(t) {
  var home = fs.mkdtempSync(path.join(os.tmpdir(), 'peabody-test-'))
    , env = Object.assign({}, process.env, {HOME: home, USERPROFILE: home})
    , keyPath = path.join(home, '.peabody', 'ca-key.pem')
    , certPath = path.join(home, '.peabody', 'ca.pem')

  t.on('end', function() { fs.rmSync(home, {recursive: true}) })

  start(['--https', '2003'], function(port, stop) {
    var key = fs.readFileSync(keyPath, 'utf8')
      , cert = fs.readFileSync(certPath, 'utf8')

    stop()

    if(process.platform !== 'win32') {
      t.equal(fs.statSync(keyPath).mode & 0o777, 0o600)
    }

    start(['--https', '2003'], function(port, stop) {
      t.equal(fs.readFileSync(keyPath, 'utf8'), key)
      t.equal(fs.readFileSync(certPath, 'utf8'), cert)
      stop()
      t.end()
    }, t, env)
  }, t, env)
})

function rejects(name, args) {
  test('rejects: peabody ' + args.join(' '), TIMEOUT, function(t) {
    run(args, function(code, stderr) {
      t.equal(code, 1)
      t.equal(stderr.indexOf('invalid ' + name + ': '), 0)
      t.end()
    })
  })
}

function accepts(args) {
  test('accepts: peabody ' + args.join(' '), TIMEOUT, function(t) {
    start(args, function(port, stop) {
      connects(port, '127.0.0.1', function(connected) {
        t.ok(connected)
        stop()
        t.end()
      })
    }, t)
  })
}

function run(args, cb) {
  var child = spawn(process.execPath, ['--no-deprecation', BIN].concat(args))
    , stderr = ''
      // a server that should not have started would otherwise run forever
    , timer = setTimeout(function() { child.kill() }, 3000)

  child.stderr.on('data', function(chunk) { stderr += chunk })
  child.on('close', function(code) {
    clearTimeout(timer)
    cb(code, stderr)
  })
}

function start(args, cb, t, env) {
  var child = spawn(process.execPath, [BIN, '--port', '0'].concat(args), {
        env: env || process.env
    })
    , stdout = ''
    , started = false

  t.on('end', stop)
  child.stdout.on('data', function(chunk) {
    stdout += chunk

    var match = /port (\d+)\n/.exec(stdout)

    if(!match || started) return

    started = true
    cb(+match[1], stop)
  })

  function stop() {
    child.kill()
  }
}

function connects(port, host, cb) {
  var socket = net.connect(port, host)

  socket.on('connect', function() {
    socket.destroy()
    cb(true)
  })
  socket.on('error', function() { cb(false) })
}

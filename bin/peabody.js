#!/usr/bin/env node

var path = require('path')
  , fs = require('fs')

var argParser = require('minimist')

var toMs = require('../lib/time-near').toMs
  , peabody = require('../')

var package = require('../package.json')

var DAY = 24 * 60 * 60 * 1000

var options = argParser(process.argv.slice(2))
  , port = options.port === undefined ? 7183 : options.port
  , address = options.address === undefined ? '127.0.0.1' : options.address
  , time = options._.join(' ')
  , fuzz

if(options.version) return version()
if(!options._.length || options.help) return help()

if(!isTime(time)) return invalid('time', time)

if(!isNumber(port) || port % 1 || port > 65535) return invalid('port', port)

if(!address || typeof address !== 'string') return invalid('address', address)

if(options.fuzz !== undefined) {
  if(!isNumber(options.fuzz)) return invalid('fuzz', options.fuzz)

  fuzz = options.fuzz * DAY
}

var server = peabody(toMs(time), fuzz)

server.listen(port, address, function() {
  console.log('Mr. Peabody listening on port ' + server.address().port)
})

// digits alone must be a year or a millisecond timestamp. others, such as
// 20030429, would be silently misread as milliseconds
function isTime(str) {
  if(/^\d+$/.test(str) && !/^(\d{4}|\d{12,13})$/.test(str)) return false

  return !isNaN(toMs(str))
}

function isNumber(x) {
  return typeof x === 'number' && x >= 0
}

function invalid(name, value) {
  console.error('invalid ' + name + ': ' + value)
  process.exitCode = 1
}

function version() {
  console.error('peabody version ' + package.version)
}

function help() {
  version()
  fs.createReadStream(
      path.join(__dirname, '..', 'help.txt')
  ).pipe(process.stderr)
}

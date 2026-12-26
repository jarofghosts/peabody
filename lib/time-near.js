var FUZZINESS = 150 * 24 * 60 * 60 * 1000
  , isYear = /^\d{4}$/

module.exports = timeNear
module.exports.distance = distance
module.exports.toMs = toMs

function timeNear(t1, t2, _fuzz) {
  var fuzz = _fuzz == null ? FUZZINESS : _fuzz

  return distance(t1, t2) <= fuzz
}

function distance(t1, t2) {
  return Math.abs(toMs(t1) - toMs(t2))
}

function toMs(time) {
  // a bare year is numeric, but is not a count of milliseconds
  if(isNaN(time) || isYear.test(time)) return Date.parse(time)

  return +time
}

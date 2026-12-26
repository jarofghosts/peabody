var test = require('tape')

var timeNear = require('../lib/time-near')

test('returns true if time is within 150 days', function(t) {
  t.plan(2)

  t.ok(timeNear(Date.now(), Date.now() + days(149)))
  t.ok(timeNear('' + new Date(), '' + new Date(Date.now() + days(149))))
})

test('returns false if time is not within 150 days', function(t) {
  t.plan(2)

  t.ok(!timeNear(Date.now(), Date.now() + days(151)))
  t.ok(!timeNear('' + new Date(), '' + new Date(Date.now() + days(151))))
})

test('allows override of fuzziness', function(t) {
  t.plan(2)

  t.ok(timeNear(Date.now(), Date.now() + days(151), days(200)))
  t.ok(!timeNear(Date.now(), Date.now() + days(149), days(100)))
})

test('allows zero fuzziness', function(t) {
  t.plan(2)

  t.ok(timeNear(5000, 5000, 0))
  t.ok(!timeNear(5000, 6000, 0))
})

test('understands a bare year', function(t) {
  t.plan(2)

  t.ok(timeNear('Wed, 01 Jan 2003 00:00:00 GMT', '2003'))
  t.ok(!timeNear('Fri, 01 Jan 2010 00:00:00 GMT', '2003'))
})

function days(x) {
  return x * 24 * 60 * 60 * 1000
}

peabody
=======

[![Build Status](http://img.shields.io/travis/jarofghosts/peabody.svg?style=flat)](https://travis-ci.org/jarofghosts/peabody)
[![npm install](http://img.shields.io/npm/dm/peabody.svg?style=flat)](https://www.npmjs.org/package/peabody)

your [wayback machine](https://archive.org) proxy

## installation

`npm install -g peabody`

## why?

it's like LARPing for internet browsing

## usage

`peabody [options] <time>`

* `<time>` is any piece of a timestamp

then just set your browser's proxy to `localhost:7183` and start browsing the
internet of `<time>`!

### options

* `--fuzz <days>` - Allow `<days>` fuzziness in time travel
* `--port <port>` - Listen on port `<port>`, default 7183
* `--address <address>` - Listen on `<address>`, default 127.0.0.1. Use `0.0.0.0`
  to let other machines connect
* `--https` - Support `https://` addresses, see below
* `--version` - Print version information
* `--help` - Print help text

### https

browsers encrypt `https://` traffic, so for peabody to answer it has to pose as
each site, with a certificate your browser trusts. `peabody --https <time>` makes
a certificate authority for this the first time you use it, in `~/.peabody`:

* `ca.pem` is the certificate your browser needs to trust
* `ca-key.pem` is its private key. **never share it**, anyone who has it can
  impersonate any site to a browser that trusts `ca.pem`

peabody never changes what your browser or system trusts, so you need to import
`ca.pem` yourself. use a separate browser profile just for peabody if you can. in
firefox each profile has its own list, under settings > privacy & security >
certificates > view certificates > authorities > import.

the certificate authority lasts two years, then peabody makes a new one to
import. when you are done with peabody, remove it from your browser and delete
`~/.peabody`.

## license

MIT

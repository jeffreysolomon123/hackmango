// Runs after `npm i -g hackmango` to show the welcome screen. Never fails the install:
// in this repo before a build, dist-server/ is missing and this does nothing.
import('../dist-server/postinstall.js').catch(function () {})

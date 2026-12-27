'use strict';
const NEWS = require('../ui/news.json'), TOLD = 3;
/** Tells Krys which version it is and what changed, so "what's new?" is not taken for a question about the AI model. The same on the phone, in News.java. */
function aboutVersion(version) {
  const changes = NEWS.slice(0, TOLD).map(([v, day, list]) => `${v} (${day}): ${list.join('. ')}.`).join('\n');
  return ` You are the app Krys, version ${version}; the AI model is only what you think with, and has its own versions. When the user asks what is new, what changed, or about "this version" or "the update", they mean you, the app, unless they name the model. Answer from this list, in your own words, and don't search the web for it. Older changes are in the settings, under About Krys.\n\nWHAT CHANGED IN YOU, newest first:\n${changes}\n\n`;
}
module.exports = { NEWS, aboutVersion };

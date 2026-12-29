'use strict';
/** Runs in Krys' own browser before a page's own scripts: a page there has no printer to ask for. */
const { webFrame } = require('electron');
webFrame.executeJavaScript('window.print = () => {};');

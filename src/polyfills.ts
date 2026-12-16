/* eslint-disable no-undef */
import 'react-native-get-random-values';

// Fill missing UTF-8 codecs for Neon without replacing native implementations.
import 'fast-text-encoding';

// Polyfill Buffer if needed (standard in Expo but good to be safe for some libs)
if (typeof Buffer === 'undefined') {
  global.Buffer = require('buffer').Buffer;
}

console.log('Polyfills loaded: TextEncoder is ' + typeof global.TextEncoder);

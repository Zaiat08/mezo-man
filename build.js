const fs = require('fs');
const path = require('path');

// When deploying on Vercel, generate firebase-config.js from Environment Variables.
if (process.env.FIREBASE_API_KEY) {
  const cfg = {
    apiKey: process.env.FIREBASE_API_KEY,
    authDomain: process.env.FIREBASE_AUTH_DOMAIN || 'mezo-man.firebaseapp.com',
    projectId: process.env.FIREBASE_PROJECT_ID || 'mezo-man',
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || 'mezo-man.firebasestorage.app',
    messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || '',
    appId: process.env.FIREBASE_APP_ID || '',
    measurementId: process.env.FIREBASE_MEASUREMENT_ID || ''
  };
  const out = `window.MEZO_FIREBASE_CONFIG = ${JSON.stringify(cfg, null, 2)};\n`;
  fs.writeFileSync(path.join(__dirname, 'firebase-config.js'), out, 'utf8');
  console.log('Generated firebase-config.js from Vercel environment variables.');
} else {
  console.log('No FIREBASE_API_KEY env var found; keeping existing local firebase-config.js.');
}

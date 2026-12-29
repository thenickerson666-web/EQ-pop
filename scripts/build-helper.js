// compiles the audio capture helper, so that a fresh clone can build the installer straight away
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const csc = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
fs.mkdirSync(path.join(root, 'bin'), { recursive: true });
execFileSync(csc, ['/nologo', '/optimize', `/out:${path.join(root, 'bin', 'loopback.exe')}`, path.join(root, 'native', 'loopback.cs')], { stdio: 'inherit' });

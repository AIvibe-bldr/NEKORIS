// Recreate the phone projects from this directory and the game's runtime files.
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const platforms = process.argv.slice(2);
if (platforms.length === 0) platforms.push('android', 'ios');
if (platforms.some(p => !['android', 'ios'].includes(p))) throw Error('Use android or ios');
function cap(...args) {
  execFileSync(process.execPath, ['node_modules/@capacitor/cli/bin/capacitor', ...args], { stdio: 'inherit' });
}
mkdirSync('www', {recursive: true});
for (const name of ['assets', 'icons', 'src', 'vendor']) {
  cpSync('../' + name, 'www/' + name, {recursive: true});
}
for (const name of ['index.html', 'manifest.json']) copyFileSync('../' + name, 'www/' + name);

const svg = readFileSync('../icons/icon.svg', 'utf8');
function icon(size) {
  return new Resvg(svg, {fitTo: {mode: 'width', value: size}}).render().asPng();
}
function splash(size) {
  const art = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1536 1536">' +
    '<rect width="1536" height="1536" fill="#202542"/>' +
    svg.replace('<svg ', '<svg x="512" y="512" width="512" height="512" ') + '</svg>';
  return new Resvg(art, {fitTo: {mode: 'width', value: size}}).render().asPng();
}
for (const platform of platforms) {
  if (!existsSync(platform)) cap('add', platform);
  if (platform === 'android') {
    const base = 'android/app/src/main/';
    const file = base + 'AndroidManifest.xml';
    const manifest = readFileSync(file, 'utf8');
    if (!manifest.includes('android:screenOrientation=')) {
      writeFileSync(file, manifest.replace('<activity', '<activity android:screenOrientation="sensorLandscape"'));
    }
    const resources = base + 'res/';
    for (const [dpi, scale] of Object.entries({mdpi:1, hdpi:1.5, xhdpi:2, xxhdpi:3, xxxhdpi:4})) {
      const dir = resources + 'mipmap-' + dpi;
      for (const suffix of ['', '_round', '_foreground']) {
        writeFileSync(dir + '/ic_launcher' + suffix + '.png', icon(scale * (suffix === '_foreground' ? 108 : 48)));
      }
    }
    for (const dir of readdirSync(resources)) {
      const target = resources + dir + '/splash.png';
      if (existsSync(target)) writeFileSync(target, splash(768));
    }
  } else {
    const file = 'ios/App/App/Info.plist';
    // Scope to iPhone. iPad keeps all orientations for multitasking.
    const plist = readFileSync(file, 'utf8').replace(
      /(<key>UISupportedInterfaceOrientations<\/key>\s*<array>)[\s\S]*?<\/array>/,
      '$1\n\t\t<string>UIInterfaceOrientationLandscapeLeft</string>\n' +
      '\t\t<string>UIInterfaceOrientationLandscapeRight</string>\n\t</array>'
    );
    writeFileSync(file, plist);
    const assets = 'ios/App/App/Assets.xcassets/';
    writeFileSync(assets + 'AppIcon.appiconset/AppIcon-512@2x.png', icon(1024));
    const dir = assets + 'Splash.imageset/';
    for (const name of readdirSync(dir)) if (name.endsWith('.png')) writeFileSync(dir + name, splash(1536));
  }
  cap('sync', platform);
}

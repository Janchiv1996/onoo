// makes the Microsoft Store package; the three names in store.json come from Partner Center → Product identity
import { build, Platform, Arch } from 'electron-builder'; import fs from 'fs';
const id = JSON.parse(fs.readFileSync('store.json', 'utf8')), pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
await build({ targets: Platform.WINDOWS.createTarget('appx', Arch.x64), publish: 'never', config: { ...pkg.build, directories: { output: 'out-store', buildResources: 'build' },
  appx: { ...id, applicationId: 'Oroltsoo', displayName: 'Оролцооны оноо', languages: ['mn-MN', 'en-US'], backgroundColor: '#1d2150', minVersion: '10.0.17763.0', maxVersionTested: '10.0.26100.0', artifactName: 'Oroltsoo-Store.appx' } } });

// Runs a command against the local Firebase Emulator Suite using the
// reserved "demo-" project, which can never reach real Google services.
import { spawn } from 'node:child_process';

const env = {
  ...process.env,
  NEXT_PUBLIC_USE_FIREBASE_EMULATORS: 'true',
  NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
  NEXT_PUBLIC_FIREBASE_API_KEY: 'demo-api-key',
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: 'demo-chatwhisper.firebaseapp.com',
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'demo-chatwhisper',
  NEXT_PUBLIC_FIREBASE_APP_ID: 'demo-app-id',
  NEXT_PUBLIC_FIREBASE_DATABASE_URL: 'http://127.0.0.1:9000?ns=demo-chatwhisper-default-rtdb',
  FIREBASE_ADMIN_PROJECT_ID: 'demo-chatwhisper',
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
  FIREBASE_DATABASE_EMULATOR_HOST: '127.0.0.1:9000',
};

const [command, ...args] = process.argv.slice(2);
if (!command) {
  console.error('Usage: node scripts/with-emulator-env.mjs <command> [...args]');
  process.exit(1);
}
// Quote arguments that contain spaces so nested commands survive the shell.
const quoted = args.map((a) => (/\s/.test(a) ? JSON.stringify(a) : a));
const child = spawn(command, quoted, { stdio: 'inherit', env, shell: true });
child.on('exit', (code) => process.exit(code ?? 1));

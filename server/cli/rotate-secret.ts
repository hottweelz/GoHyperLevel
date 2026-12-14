/**
 * Rotate stored secrets with the server stopped:
 *
 *   npm run rotate-secret
 *   npm run rotate-secret -- --dry-run
 *   npm run rotate-secret -- --signing
 *
 * With PGHL_DATA_KEY, first provision an owner-only replacement key file outside PGHL_DATA_DIR.
 * Persist PGHL_DATA_KEY_NEXT_FILE in the deployment and mount that same immutable file for the
 * CLI and server. It is verified before COMMIT and loaded as a fallback on restart. After success,
 * promote its value through the deployment's secret manager, retain old keys in
 * PGHL_DATA_KEY_PREVIOUS, and only then clear PGHL_DATA_KEY_NEXT_FILE. Never pass key values in argv.
 */
import { resolve } from 'node:path';
import { loadConfig } from '../config.js';
import { rotateDataKey, rotateSigningSecret } from '../services/key-rotation.js';

function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const signing = args.includes('--signing');
  // Reject legacy raw keys without echoing arguments or a stack trace.
  if (args.some((a) => a !== '--dry-run' && a !== '--signing' && !a.startsWith('--key-file='))) {
    throw new Error('Use --dry-run, --signing, or --key-file only. Provision keys through protected files; never pass key values in arguments.');
  }
  const keyFile = process.env.PGHL_DATA_KEY_NEXT_FILE;
  const fileArg = args.find((a) => a.startsWith('--key-file='))?.slice(11);
  if (fileArg !== undefined && (!keyFile || resolve(fileArg) !== resolve(keyFile))) {
    throw new Error('--key-file must match the persistent PGHL_DATA_KEY_NEXT_FILE deployment setting.');
  }
  const cfg = loadConfig();
  const keysFromEnv = !!process.env.PGHL_DATA_KEY?.trim();
  if (fileArg !== undefined && !keysFromEnv) throw new Error('--key-file requires an environment-backed PGHL_DATA_KEY.');
  const r = rotateDataKey({ dataDir: cfg.dataDir, dbFile: cfg.dbFile, secret: cfg.secret, dataKey: cfg.dataKey, previousDataKeys: cfg.previousDataKeys, newKeyFile: keyFile, dryRun, keysFromEnv });
  console.log(`${r.values} versiegelte Werte in ${r.rows} Zeilen (${r.tables.join(', ') || '–'})`);
  if (r.failed.length) {
    console.error(`Abbruch – ${r.failed.length} Werte ließen sich mit den bekannten Schlüsseln nicht öffnen:\n  ${r.failed.slice(0, 20).join('\n  ')}`);
    console.error('Fehlt ein alter Schlüssel? In data.key.previous (eine Zeile je Schlüssel) oder PGHL_DATA_KEY_PREVIOUS eintragen.');
    process.exitCode = 1;
    return;
  }
  if (dryRun) return;
  if (keysFromEnv) {
    console.log(`Data re-sealed (key ID ${r.kid}). The protected PGHL_DATA_KEY_NEXT_FILE remains required for recovery.`);
    console.log('Promote the staged key through your deployment secret manager, retain prior keys in PGHL_DATA_KEY_PREVIOUS, then clear PGHL_DATA_KEY_NEXT_FILE and restart.');
  } else console.log(`Neuer Datenschlüssel aktiv (ID ${r.kid}). Gespeichert in ${cfg.dataDir}/data.key (alter Schlüssel in data.key.previous).`);
  if (signing) {
    if (process.env.PGHL_SECRET) console.log('\nPGHL_SECRET kommt aus der Umgebung: neuen Wert selbst setzen (z. B. openssl rand -hex 32).');
    else {
      const s = rotateSigningSecret(cfg.dataDir);
      console.log(`\nNeues Signatur-Geheimnis in ${s.file} (Sicherung: ${s.backup}). Alte Abmelde-, Umfrage- und Tracking-Links funktionieren nicht mehr.`);
    }
  }
}

try { main(); }
catch (error) {
  console.error(error instanceof Error ? error.message : 'Key rotation failed.');
  process.exitCode = 1;
}

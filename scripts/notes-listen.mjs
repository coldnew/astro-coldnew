// @ts-check
import { parseArgs } from 'node:util';

/** CLI overrides env; bare --host means all IPv4 interfaces, like the dev server. */
export function notesListenOptions(
  args = process.argv.slice(2),
  env = process.env
) {
  const normalized = args.flatMap((arg, index) =>
    arg === '--host' && (!args[index + 1] || args[index + 1].startsWith('-'))
      ? [arg, '0.0.0.0']
      : [arg]
  );
  const { values } = parseArgs({
    args: normalized,
    options: {
      host: { type: 'string' },
      port: { type: 'string' },
    },
  });
  const host = values.host ?? env.NOTES_HOST ?? env.HOST ?? '127.0.0.1';
  const rawPort = values.port ?? env.NOTES_PORT ?? '4324';
  const port = Number(rawPort);
  if (!host.trim()) throw new Error('Notes host must not be empty');
  if (
    !/^\d+$/.test(rawPort) ||
    !Number.isSafeInteger(port) ||
    port < 0 ||
    port > 65535
  )
    throw new Error('Notes port must be an integer from 0 to 65535');
  return { host, port };
}

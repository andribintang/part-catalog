import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const MINUTE = 60_000;

/** Menjalankan program sistem tanpa shell, dengan batas waktu supaya file bermasalah tidak menahan worker. */
export async function runTool(command: string, args: string[], { timeoutMinutes = 10, okCodes = [0] } = {}) {
  try {
    const { stdout } = await exec(command, args, { timeout: timeoutMinutes * MINUTE, killSignal: 'SIGKILL', maxBuffer: 256 * 1024 * 1024 });
    return stdout;
  } catch (error) {
    const e = error as { code?: number | string; stdout?: string };
    if (typeof e.code === 'number' && okCodes.includes(e.code)) return e.stdout ?? '';
    throw error;
  }
}

let ocr: Promise<boolean> | undefined;
export const isOcrAvailable = () =>
  (ocr ??= runTool('ocrmypdf', ['--version'], { timeoutMinutes: 1 }).then(
    () => true,
    () => false,
  ));

import { mkdtemp, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from 'vitest';
import {
  cleanTtsUrl,
  readTtsSettings,
  synthesizeSpeech,
  writeTtsSettings,
} from './companion-tts.mjs';

function wav() {
  const samples = 160;
  const data = Buffer.alloc(44 + samples * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(36 + samples * 2, 4);
  data.write('WAVE', 8);
  data.write('fmt ', 12);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(8000, 24);
  data.writeUInt32LE(16000, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(samples * 2, 40);
  return data;
}

test('custom TTS stays on a private URL and speaks through that server', async () => {
  expect(cleanTtsUrl('')).toBe('');
  expect(() => cleanTtsUrl('https://api.openai.com/v1/audio/speech')).toThrow(
    /本機或內網/
  );
  expect(() => cleanTtsUrl('http://127.0.0.1:9880/tts?x=1')).toThrow(
    /查詢參數/
  );

  const root = await mkdtemp(path.join(os.tmpdir(), 'companion-tts-'));
  expect(await readTtsSettings(root)).toEqual({ url: '', refAudio: '' });

  const asked: unknown[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(chunk as Buffer));
    req.on('end', () => {
      asked.push(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      res.writeHead(200, { 'Content-Type': 'audio/wav' });
      res.end(wav());
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('no port');
  try {
    const saved = await writeTtsSettings(root, {
      url: `http://127.0.0.1:${address.port}/tts`,
      refAudio: '/voices/her.wav',
    });
    expect(saved.refAudio).toBe('/voices/her.wav');
    expect(
      JSON.parse(await readFile(path.join(root, 'tts.json'), 'utf8'))
    ).toEqual(saved);
    const spoken = await synthesizeSpeech(root, '今天過得好嗎？');
    expect(spoken.type).toBe('audio/wav');
    expect(spoken.audio.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(asked).toEqual([
      {
        text: '今天過得好嗎？',
        text_lang: 'zh',
        prompt_lang: 'zh',
        media_type: 'wav',
        streaming_mode: false,
        ref_audio_path: '/voices/her.wav',
      },
    ]);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  }
});

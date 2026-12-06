import type { FileHandle } from 'node:fs/promises';
import { setImmediate as yieldToServer } from 'node:timers/promises';
import { createMp3Encoder } from 'wasm-media-encoders';

/** Stream PCM windows into LAME; neither the full master nor decoded PCM is retained. */
export async function encodeBeatPreview(input: FileHandle, output: FileHandle, budgetMs = 90_000) {
  const { size } = await input.stat();
  const header = Buffer.alloc(40);
  await input.read(header, 0, 12, 0);
  if (header.toString('ascii', 0, 4) !== 'RIFF' || header.toString('ascii', 8, 12) !== 'WAVE') throw Error('A PCM WAV master is required.');
  let offset = 12, format = 0, channels = 0, rate = 0, bits = 0, align = 0, start = 0, length = 0;
  for (let chunk = 0; chunk < 1024 && offset + 8 <= size; chunk++) {
    if ((await input.read(header, 0, 8, offset)).bytesRead !== 8) throw Error('Incomplete WAV header.');
    const name = header.toString('ascii', 0, 4), bytes = header.readUInt32LE(4);
    if (offset + 8 + bytes > size) throw Error('Truncated WAV chunk.');
    if (name === 'fmt ') {
      if (bytes < 16) throw Error('Incomplete WAV format.');
      await input.read(header, 0, Math.min(bytes, 40), offset + 8);
      format = header.readUInt16LE(0); channels = header.readUInt16LE(2); rate = header.readUInt32LE(4);
      align = header.readUInt16LE(12); bits = header.readUInt16LE(14);
      if (format === 0xfffe && bytes >= 40) format = header.readUInt16LE(24);
    }
    if (name === 'data') { start = offset + 8; length = bytes; break; }
    offset += 8 + bytes + bytes % 2;
  }
  if (![1, 3].includes(format) || ![8, 16, 24, 32].includes(bits) || (format === 3 && bits !== 32)
    || ![1, 2].includes(channels) || rate < 8000 || rate > 192000 || align !== channels * bits / 8
    || !length || length % align || length / align / rate > 1800) throw Error('Unsupported WAV preview format.');
  const encoder = await createMp3Encoder();
  encoder.configure({ sampleRate: rate, channels: channels as 1 | 2, bitrate: 128, outputSampleRate: 44100 });
  const buffer = Buffer.alloc(8192 * align), deadline = Date.now() + budgetMs;
  const write = async (bytes: Uint8Array) => {
    for (let position = 0; position < bytes.length;) {
      const result = await output.write(bytes, position, bytes.length - position);
      if (!result.bytesWritten) throw Error("Preview output could not be written.");
      position += result.bytesWritten;
    }
  };
  {
    for (let position = 0; position < length;) {
      if (Date.now() > deadline) throw Error('Preview preparation timed out.');
      const wanted = Math.min(buffer.length, length - position);
      const { bytesRead } = await input.read(buffer, 0, wanted, start + position);
      if (bytesRead !== wanted) throw Error('Incomplete WAV audio.');
      const frames = bytesRead / align;
      const samples = Array.from({ length: channels }, () => new Float32Array(frames));
      for (let frame = 0; frame < frames; frame++) for (let channel = 0; channel < channels; channel++) {
        const byte = frame * align + channel * bits / 8;
        const sample = format === 3 ? buffer.readFloatLE(byte) : bits === 8 ? (buffer[byte] - 128) / 128
          : bits === 16 ? buffer.readInt16LE(byte) / 32768 : bits === 24 ? buffer.readIntLE(byte, 3) / 8388608 : buffer.readInt32LE(byte) / 2147483648;
        samples[channel][frame] = Number.isFinite(sample) ? Math.max(-1, Math.min(1, sample)) : 0;
      }
      const encoded = encoder.encode(samples);
      if (encoded.length) await write(encoded);
      position += bytesRead;
      await yieldToServer();
    }
    const final = encoder.finalize();
    if (final.length) await write(final);
    await output.sync();
  }
}

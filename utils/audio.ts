/**
 * Converts a Blob to a base64 string.
 */
export const blobToBase64 = (blob: Blob): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        const base64String = reader.result.split(',')[1];
        resolve(base64String);
      } else {
        reject(new Error('Failed to convert blob to base64'));
      }
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
};

/**
 * Decodes audio data from a Blob into an AudioBuffer.
 */
export const decodeAudio = async (audioBlob: Blob): Promise<AudioBuffer> => {
  const arrayBuffer = await audioBlob.arrayBuffer();
  const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
  return await audioContext.decodeAudioData(arrayBuffer);
};

/**
 * Slices specific time ranges from an AudioBuffer and merges them into a single buffer.
 */
export const extractAndMergeSegments = async (
  originalBuffer: AudioBuffer,
  ranges: { start: number; end: number }[]
): Promise<AudioBuffer | null> => {
  if (ranges.length === 0) return null;

  const sampleRate = originalBuffer.sampleRate;
  let totalLength = 0;

  // Calculate total duration in samples
  for (const range of ranges) {
    const startSample = Math.floor(range.start * sampleRate);
    const endSample = Math.floor(range.end * sampleRate);
    totalLength += (endSample - startSample);
  }

  if (totalLength <= 0) return null;

  const numberOfChannels = originalBuffer.numberOfChannels;
  const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
  const newBuffer = audioContext.createBuffer(numberOfChannels, totalLength, sampleRate);

  for (let channel = 0; channel < numberOfChannels; channel++) {
    const oldData = originalBuffer.getChannelData(channel);
    const newData = newBuffer.getChannelData(channel);
    let offset = 0;

    for (const range of ranges) {
      const startSample = Math.floor(Math.max(0, range.start) * sampleRate);
      const endSample = Math.floor(Math.min(originalBuffer.length, range.end * sampleRate));
      const length = endSample - startSample;

      if (length > 0) {
        // Copy the segment
        for (let i = 0; i < length; i++) {
          newData[offset + i] = oldData[startSample + i];
        }
        offset += length;
      }
    }
  }

  return newBuffer;
};

/**
 * Encodes an AudioBuffer to a WAV Blob.
 */
export const audioBufferToWav = (buffer: AudioBuffer): Blob => {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
  const bitDepth = 16;

  const resultBuffer = createWavBuffer(buffer, numChannels, sampleRate, format, bitDepth);
  return new Blob([resultBuffer], { type: 'audio/wav' });
};

function createWavBuffer(
  buffer: AudioBuffer,
  numChannels: number,
  sampleRate: number,
  format: number,
  bitDepth: number
): ArrayBuffer {
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  const length = buffer.length * blockAlign;
  const bufferLength = 44 + length;
  const arrayBuffer = new ArrayBuffer(bufferLength);
  const view = new DataView(arrayBuffer);

  // RIFF identifier
  writeString(view, 0, 'RIFF');
  // RIFF chunk length
  view.setUint32(4, 36 + length, true);
  // RIFF type
  writeString(view, 8, 'WAVE');
  // format chunk identifier
  writeString(view, 12, 'fmt ');
  // format chunk length
  view.setUint32(16, 16, true);
  // sample format (raw)
  view.setUint16(20, format, true);
  // channel count
  view.setUint16(22, numChannels, true);
  // sample rate
  view.setUint32(24, sampleRate, true);
  // byte rate (sample rate * block align)
  view.setUint32(28, sampleRate * blockAlign, true);
  // block align (channel count * bytes per sample)
  view.setUint16(32, blockAlign, true);
  // bits per sample
  view.setUint16(34, bitDepth, true);
  // data chunk identifier
  writeString(view, 36, 'data');
  // data chunk length
  view.setUint32(40, length, true);

  // Write interleaved data
  const channels = [];
  for (let i = 0; i < numChannels; i++) {
    channels.push(buffer.getChannelData(i));
  }

  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let channel = 0; channel < numChannels; channel++) {
      let sample = channels[channel][i];
      // Clip sample to [-1, 1]
      sample = Math.max(-1, Math.min(1, sample));
      // Scale to 16-bit integer range
      sample = sample < 0 ? sample * 0x8000 : sample * 0x7FFF;
      view.setInt16(offset, sample, true);
      offset += 2;
    }
  }

  return arrayBuffer;
}

function writeString(view: DataView, offset: number, string: string) {
  for (let i = 0; i < string.length; i++) {
    view.setUint8(offset + i, string.charCodeAt(i));
  }
}

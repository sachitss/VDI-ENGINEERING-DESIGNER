import { ArrayBufferTarget as Mp4Target, Muxer as Mp4 } from 'mp4-muxer';
import { ArrayBufferTarget as WebmTarget, Muxer as Webm } from 'webm-muxer';

/** Writes a film picture by picture. It takes as long as it takes, so the film runs smoothly also from a slow computer. */
export interface Film { data: ArrayBuffer; type: 'mp4' | 'webm'; width: number; height: number; seconds: number }
interface Way { codec: string; type: 'mp4' | 'webm'; name: 'avc' | 'V_VP9' | 'V_VP8' }

/** First coding that this computer offers. H.264 in MP4 plays everywhere, also in PowerPoint; the others are WebM. */
export async function wayFor(width: number, height: number, fps: number): Promise<(Way & { config: VideoEncoderConfig }) | null> {
  if (typeof VideoEncoder === 'undefined') return null;
  const big = width * height > 1920 * 1088;
  const ways: Way[] = [
    ...(big ? ['avc1.640033', 'avc1.640034'] : ['avc1.640028', 'avc1.64002a', 'avc1.4d0028', 'avc1.42e028']).map((codec): Way => ({ codec, type: 'mp4', name: 'avc' })),
    { codec: big ? 'vp09.00.51.08' : 'vp09.00.41.08', type: 'webm', name: 'V_VP9' }, { codec: 'vp8', type: 'webm', name: 'V_VP8' },
  ];
  // Enough for smooth walls without steps in the colour.
  const bitrate = Math.round(width * height * fps * 0.16);
  for (const w of ways) {
    const config: VideoEncoderConfig = { codec: w.codec, width, height, bitrate, framerate: fps, latencyMode: 'quality', ...(w.name === 'avc' && { avc: { format: 'avc' as const } }) };
    try { if ((await VideoEncoder.isConfigSupported(config)).supported) return { ...w, config }; } catch { /* next one */ }
  }
  return null;
}

export async function record(o: { canvas: HTMLCanvasElement; seconds: number; fps: number; draw: (second: number) => void; progress: (share: number) => void; signal: AbortSignal }): Promise<Film> {
  const { canvas, fps, signal } = o;
  const [width, height] = [canvas.width, canvas.height];
  const way = await wayFor(width, height, fps);
  if (!way) throw new Error('no-encoder');
  const target = way.type === 'mp4' ? new Mp4Target() : new WebmTarget();
  const muxer = way.type === 'mp4'
    ? new Mp4({ target: target as Mp4Target, video: { codec: 'avc', width, height, frameRate: fps }, fastStart: 'in-memory' })
    : new Webm({ target: target as WebmTarget, video: { codec: way.name, width, height, frameRate: fps } });
  let bad: Error | null = null;
  const encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { bad = e; } });
  encoder.configure(way.config);
  const all = Math.max(1, Math.round(o.seconds * fps));
  try {
    for (let i = 0; i < all; i++) {
      if (bad) throw bad;
      signal.throwIfAborted();
      o.draw(i / fps);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      frame.close();
      o.progress((i + 1) / all);
      // The window stays usable, and the encoder is not flooded.
      do await new Promise((r) => setTimeout(r, 0)); while (encoder.encodeQueueSize > 3 && !bad && !signal.aborted);
    }
    await encoder.flush();
    if (bad) throw bad;
  } finally { if (encoder.state !== 'closed') encoder.close(); }
  muxer.finalize();
  return { data: (target as { buffer: ArrayBuffer }).buffer, type: way.type, width, height, seconds: all / fps };
}

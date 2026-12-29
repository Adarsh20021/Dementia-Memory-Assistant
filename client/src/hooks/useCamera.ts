/**
 * Webcam via getUserMedia. Frames are captured to in-memory JPEG blobs and
 * sent straight to the API; nothing is saved on the device.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { localPref } from './useDraft';

export type CameraStatus = 'idle' | 'starting' | 'ready' | 'denied' | 'unavailable' | 'error';

export type Facing = 'user' | 'environment';

const readFacing = (key: string | undefined, fallback: Facing): Facing => {
  const saved = key ? localPref.read(key) : null;
  return saved === 'user' || saved === 'environment' ? saved : fallback;
};

/**
 * `defaultFacing` picks the camera on phones and tablets: 'environment' is the
 * back camera. A laptop with one webcam uses it either way. With `prefKey`,
 * the last choice is remembered on this device.
 */
export function useCamera(defaultFacing: Facing = 'user', prefKey?: string) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<CameraStatus>('idle');
  const [initialFacing] = useState<Facing>(() => readFacing(prefKey, defaultFacing));
  const facingRef = useRef<Facing>(initialFacing);
  /** The preview is mirrored unless the browser says this is the back camera. */
  const [mirrored, setMirrored] = useState(true);
  /** Bumped by every start/stop, so a slow, outdated request is thrown away. */
  const requestRef = useRef(0);

  const stop = useCallback(() => {
    requestRef.current += 1;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setStatus('idle');
  }, []);

  const start = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('unavailable');
      return;
    }
    stop();
    const request = requestRef.current;
    setStatus('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facingRef.current }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      if (request !== requestRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      // Taken away while we are on screen (another app, unplugged webcam): try once to reopen.
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (streamRef.current === stream && document.visibilityState === 'visible') void start();
      });
      setMirrored(stream.getVideoTracks()[0]?.getSettings().facingMode !== 'environment');
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setStatus('ready');
    } catch (err) {
      if (request !== requestRef.current) return;
      const name = (err as DOMException).name;
      setStatus(
        name === 'NotAllowedError' || name === 'SecurityError'
          ? 'denied'
          : name === 'NotFoundError'
            ? 'unavailable'
            : 'error',
      );
    }
  }, [stop]);

  /** Switches between the front and back camera, and reopens a running camera. */
  const flip = useCallback(() => {
    facingRef.current = facingRef.current === 'user' ? 'environment' : 'user';
    if (prefKey) localPref.write(prefKey, facingRef.current);
    if (streamRef.current) void start();
  }, [prefKey, start]);

  // Phones take the camera away when the screen locks or another app opens.
  // Coming back, reopen it if it died, or un-freeze the picture if it is still alive.
  useEffect(() => {
    const onBack = () => {
      if (document.visibilityState !== 'visible' || !streamRef.current) return;
      const track = streamRef.current.getVideoTracks()[0];
      if (!track || track.readyState === 'ended') void start();
      else void videoRef.current?.play().catch(() => undefined);
    };
    document.addEventListener('visibilitychange', onBack);
    window.addEventListener('pageshow', onBack);
    return () => {
      document.removeEventListener('visibilitychange', onBack);
      window.removeEventListener('pageshow', onBack);
    };
  }, [start]);

  useEffect(() => () => stop(), [stop]);

  /** One JPEG of the current frame, at most `maxWidth` wide. */
  const snapshot = useCallback(async (maxWidth = 640, quality = 0.85): Promise<Blob | null> => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return null;
    const scale = Math.min(1, maxWidth / video.videoWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height);
    return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', quality));
  }, []);

  /** `count` frames spaced `intervalMs` apart (gives the liveness check head movement to see). */
  const captureFrames = useCallback(
    async (count: number, intervalMs: number): Promise<Blob[]> => {
      const frames: Blob[] = [];
      for (let i = 0; i < count; i++) {
        const b = await snapshot();
        if (b) frames.push(b);
        if (i < count - 1) await new Promise((r) => setTimeout(r, intervalMs));
      }
      return frames;
    },
    [snapshot],
  );

  return { videoRef, status, mirrored, flip, start, stop, snapshot, captureFrames };
}

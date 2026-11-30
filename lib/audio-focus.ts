/** Coordinate HYMN-owned native players without interpreting third-party listening activity. */
let current: HTMLMediaElement | null = null;
let wasConnected = false;
export function claimAudio(element: HTMLMediaElement) {
  if (current && current !== element) current.pause();
  current = element;
  wasConnected = element.isConnected;
}
export function releaseAudio(element: HTMLMediaElement) {
  if (current === element) { current = null; wasConnected = false; }
}

/** Detached programmatic Beatstore previews remain eligible; removed DOM players do not. */
export function releaseDetachedAudio() {
  if (current && wasConnected && !current.isConnected) {
    const element=current;
    element.pause(); element.removeAttribute('src'); element.load();
    releaseAudio(element);
  }
}

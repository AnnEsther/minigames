/** After this long without a touch, the player has probably put the game down. */
const IDLE = 60_000;
/** Seconds played between saves. A browser closing the page leaves no time to save at the end. */
const KEEP = 3;

/** Time spent playing. It counts only while the page is visible, no dialog is open and someone is there. */
export class PlayClock {
  private readonly timer: number;
  private last = performance.now();
  private touched = this.last;
  private kept: number;

  /** `keep` is called every few seconds of play, to save the time. */
  constructor(private spent: number, private readonly counting: () => boolean, private readonly show: (seconds: number) => void, private readonly keep: () => void) {
    this.kept = spent;
    this.timer = window.setInterval(this.tick, 500);
    for (const kind of ['pointerdown', 'pointermove', 'keydown']) window.addEventListener(kind, this.touch, true);
    show(this.seconds);
  }

  get seconds(): number {
    this.count();
    return Math.floor(this.spent);
  }

  reset(): void {
    this.count();
    this.spent = this.kept = 0;
    this.show(0);
  }

  stop(): void {
    clearInterval(this.timer);
    for (const kind of ['pointerdown', 'pointermove', 'keydown']) window.removeEventListener(kind, this.touch, true);
  }

  private readonly touch = (): void => {
    this.touched = performance.now();
  };

  private readonly tick = (): void => {
    this.show(this.seconds);
    if (this.spent - this.kept < KEEP) return;
    this.kept = this.spent;
    this.keep();
  };

  private count(): void {
    const now = performance.now();
    // A long gap means the page was asleep, not played.
    const passed = Math.min(1500, now - this.last);
    this.last = now;
    if (!document.hidden && now - this.touched < IDLE && !document.querySelector('dialog[open]') && this.counting()) this.spent += passed / 1000;
  }
}

/** 75 as 1:15, 3700 as 1:01:40. */
export function formatTime(seconds: number): string {
  const s = Math.floor(seconds);
  const minutes = Math.floor(s / 60) % 60;
  const hours = Math.floor(s / 3600);
  const two = (n: number): string => String(n).padStart(2, '0');
  return hours ? `${hours}:${two(minutes)}:${two(s % 60)}` : `${minutes}:${two(s % 60)}`;
}

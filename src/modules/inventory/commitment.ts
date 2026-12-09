/**
 * The full period an asset is unavailable for one rental (spec §36, §55):
 * preparation + outbound transit + customer usage + return transit + turnaround
 * (cleaning and inspection). The database reservation stores this whole window.
 */

export interface CommitmentInput {
  usageStart: Date;
  usageEnd: Date;
  prepLeadMinutes: number;
  turnaroundMinutes: number;
  outboundTransitMinutes?: number;
  returnTransitMinutes?: number;
}

export interface CommitmentWindow {
  start: Date;
  end: Date;
}

const MINUTE = 60_000;

export function commitmentWindow(input: CommitmentInput): CommitmentWindow {
  if (input.usageEnd <= input.usageStart) throw new Error("usage window must end after it starts");
  const before = input.prepLeadMinutes + (input.outboundTransitMinutes ?? 0);
  const after = input.turnaroundMinutes + (input.returnTransitMinutes ?? 0);
  return {
    start: new Date(input.usageStart.getTime() - before * MINUTE),
    end: new Date(input.usageEnd.getTime() + after * MINUTE),
  };
}

/** Postgres tstzrange literal, lower inclusive and upper exclusive. */
export function toTstzRange(w: CommitmentWindow): string {
  return `[${w.start.toISOString()},${w.end.toISOString()})`;
}

export function windowsOverlap(a: CommitmentWindow, b: CommitmentWindow): boolean {
  return a.start < b.end && b.start < a.end;
}

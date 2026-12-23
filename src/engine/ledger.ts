import type { Policy } from "./types";

export interface Release {
  policy: Policy;
  note: string;
  authorId: string;
  approverId: string;
  at: string;
  parent: string;
  hash: string;
}

async function digest(r: Omit<Release, "hash">): Promise<string> {
  const text = JSON.stringify([r.parent, r.policy, r.note, r.authorId, r.approverId, r.at]);
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Append a release. Each one carries the hash of the one before it. */
export async function append(ledger: Release[], entry: Omit<Release, "hash" | "parent">): Promise<Release[]> {
  if (entry.authorId === entry.approverId) throw new Error("The author of a change cannot approve it");
  const body = { ...entry, parent: ledger.at(-1)?.hash ?? "" };
  return [...ledger, { ...body, hash: await digest(body) }];
}

/** Index of the first altered entry, or -1 if the chain is intact. */
export async function firstTampered(ledger: Release[]): Promise<number> {
  for (const [i, { hash, ...body }] of ledger.entries())
    if (body.parent !== (ledger[i - 1]?.hash ?? "") || (await digest(body)) !== hash) return i;
  return -1;
}

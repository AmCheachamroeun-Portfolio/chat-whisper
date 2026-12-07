/** A stand-in for Firestore timestamps that keeps track of the moment it stands for. */
export const stamp = (ms: number) => ({ toMillis: () => ms });

export const Timestamp = { fromMillis: stamp, now: () => stamp(Date.now()) };

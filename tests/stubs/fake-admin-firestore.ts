/**
 * A tiny in-memory stand-in for the parts of the Admin Firestore API that the
 * server services use. It checks service logic, not Firestore behaviour; the
 * emulator tests cover the latter.
 */
export const documents = new Map<string, Record<string, unknown>>();

type Data = Record<string, unknown>;
type Sentinel = { sentinel: 'now' | 'increment' | 'remove' | 'delete'; value?: unknown };

export const FieldValue = {
  serverTimestamp: (): Sentinel => ({ sentinel: 'now' }),
  increment: (value: number): Sentinel => ({ sentinel: 'increment', value }),
  arrayRemove: (value: unknown): Sentinel => ({ sentinel: 'remove', value }),
  delete: (): Sentinel => ({ sentinel: 'delete' }),
};

function apply(target: Data, patch: Data) {
  const next = structuredClone(target);
  for (const [path, raw] of Object.entries(patch)) {
    const keys = path.split('.');
    const leaf = keys.pop()!;
    let node = next;
    for (const key of keys) node = (node[key] ??= {}) as Data;
    const sentinel = (raw as Sentinel | null)?.sentinel;
    if (sentinel === 'now') node[leaf] = 'now';
    else if (sentinel === 'increment') node[leaf] = ((node[leaf] as number) ?? 0) + ((raw as Sentinel).value as number);
    else if (sentinel === 'remove') node[leaf] = (node[leaf] as unknown[]).filter((v) => v !== (raw as Sentinel).value);
    else if (sentinel === 'delete') delete node[leaf];
    else node[leaf] = raw;
  }
  return next;
}

const read = (data: Data | undefined, path: string) =>
  path.split('.').reduce<unknown>((node, key) => (node as Data | null | undefined)?.[key], data);

let generated = 0;

type Snapshot = { id: string; ref: Ref; exists: boolean; data: () => Data | undefined };

interface Ref {
  path: string;
  id: string;
  get: () => Promise<Snapshot>;
  set: (data: Data) => Promise<void>;
  update: (patch: Data) => Promise<void>;
  delete: () => Promise<void>;
  collection: (name: string) => ReturnType<typeof collectionRef>;
}

function docRef(path: string): Ref {
  // Like a real snapshot, this keeps what was there at the moment of reading.
  const snapshot = (): Snapshot => {
    const data = documents.get(path);
    return { id: path.split('/').pop()!, ref: docRef(path), exists: data !== undefined, data: () => data };
  };
  return {
    path,
    id: path.split('/').pop()!,
    get: async () => snapshot(),
    set: async (data: Data) => { documents.set(path, apply({}, data)); },
    update: async (patch: Data) => { documents.set(path, apply(documents.get(path)!, patch)); },
    delete: async () => { documents.delete(path); },
    collection: (name: string) => collectionRef(`${path}/${name}`),
  };
}

interface Query {
  get: () => Promise<{ docs: Snapshot[]; size: number; empty: boolean }>;
  where: (field: string, op: '==', value: unknown) => Query;
  limit: (count: number) => Query;
}

interface Collection extends Query {
  doc: (id?: string) => Ref;
}

function collectionRef(path: string): Collection {
  const children = () => [...documents.keys()]
    .filter((key) => key.startsWith(`${path}/`) && !key.slice(path.length + 1).includes('/'));
  const query = (filter: (data: Data) => boolean, max = Infinity): Query => ({
    get: async () => {
      const docs = await Promise.all(children().filter((k) => filter(documents.get(k)!)).slice(0, max).map((k) => docRef(k).get()));
      return { docs, size: docs.length, empty: docs.length === 0 };
    },
    where: (field: string, _op: '==', value: unknown) => query((data) => filter(data) && read(data, field) === value, max),
    limit: (count: number) => query(filter, count),
  });
  return { doc: (id?: string) => docRef(`${path}/${id ?? `generated-${(generated += 1)}`}`), ...query(() => true) };
}

function writer() {
  return {
    set: (ref: Ref, data: Data) => void documents.set(ref.path, apply({}, data)),
    create: (ref: Ref, data: Data) => void documents.set(ref.path, apply({}, data)),
    update: (ref: Ref, patch: Data) => void documents.set(ref.path, apply(documents.get(ref.path)!, patch)),
    delete: (ref: Ref) => void documents.delete(ref.path),
  };
}

export const fakeDb = {
  collection: collectionRef,
  getAll: (...refs: Ref[]) => Promise.all(refs.map((r) => r.get())),
  batch: () => ({ ...writer(), commit: async () => {} }),
  runTransaction: <T>(work: (tx: unknown) => Promise<T>) =>
    work({ ...writer(), get: (ref: Ref) => ref.get(), getAll: (...refs: Ref[]) => Promise.all(refs.map((r) => r.get())) }),
  recursiveDelete: async () => {},
};

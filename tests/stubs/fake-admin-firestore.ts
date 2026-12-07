/**
 * A tiny in-memory stand-in for the parts of the Admin Firestore API that the
 * server services use. It checks service logic, not Firestore behaviour; the
 * emulator tests cover the latter.
 */
export const documents = new Map<string, Record<string, unknown>>();

type Data = Record<string, unknown>;
type Sentinel = { sentinel: 'now' | 'increment' | 'remove' | 'union' | 'delete'; value?: unknown };

export const FieldValue = {
  serverTimestamp: (): Sentinel => ({ sentinel: 'now' }),
  increment: (value: number): Sentinel => ({ sentinel: 'increment', value }),
  arrayRemove: (value: unknown): Sentinel => ({ sentinel: 'remove', value }),
  arrayUnion: (...value: unknown[]): Sentinel => ({ sentinel: 'union', value }),
  delete: (): Sentinel => ({ sentinel: 'delete' }),
};

/** Copies plain data. Anything else, such as a stand-in timestamp, is kept as it is. */
const copy = <T>(value: T): T => {
  if (Array.isArray(value)) return value.map(copy) as T;
  if (value && Object.getPrototypeOf(value) === Object.prototype && !Object.values(value).some((v) => typeof v === 'function')) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, copy(v)])) as T;
  }
  return value;
};

function apply(target: Data, patch: Data) {
  const next = copy(target);
  for (const [path, raw] of Object.entries(patch)) {
    const keys = path.split('.');
    const leaf = keys.pop()!;
    let node = next;
    for (const key of keys) node = (node[key] ??= {}) as Data;
    const sentinel = (raw as Sentinel | null)?.sentinel;
    if (sentinel === 'now') node[leaf] = 'now';
    else if (sentinel === 'increment') node[leaf] = ((node[leaf] as number) ?? 0) + ((raw as Sentinel).value as number);
    else if (sentinel === 'remove') node[leaf] = (node[leaf] as unknown[]).filter((v) => v !== (raw as Sentinel).value);
    else if (sentinel === 'union') node[leaf] = [...new Set([...((node[leaf] as unknown[]) ?? []), ...((raw as Sentinel).value as unknown[])])];
    else if (sentinel === 'delete') delete node[leaf];
    else node[leaf] = raw;
  }
  return next;
}

const read = (data: Data | undefined, path: string) =>
  path.split('.').reduce<unknown>((node, key) => (node as Data | null | undefined)?.[key], data);

let generated = 0;

type Snapshot = { id: string; ref: Ref; exists: boolean; data: () => Data | undefined };

type SetOptions = { merge?: boolean };

const store = (path: string, data: Data, options?: SetOptions) =>
  void documents.set(path, apply(options?.merge ? documents.get(path) ?? {} : {}, data));

interface Ref {
  path: string;
  id: string;
  get: () => Promise<Snapshot>;
  create: (data: Data) => Promise<void>;
  set: (data: Data, options?: SetOptions) => Promise<void>;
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
    create: async (data: Data) => {
      // The code the real service uses for "already exists".
      if (documents.has(path)) throw Object.assign(new Error('Already exists.'), { code: 6 });
      store(path, data);
    },
    set: async (data: Data, options?: SetOptions) => store(path, data, options),
    update: async (patch: Data) => {
      if (!documents.has(path)) throw new Error(`No document to update: ${path}`);
      documents.set(path, apply(documents.get(path)!, patch));
    },
    delete: async () => { documents.delete(path); },
    collection: (name: string) => collectionRef(`${path}/${name}`),
  };
}

type Operator = '==' | '<' | '>' | 'in' | 'array-contains';

/** Timestamps are compared by the moment they stand for. */
const comparable = (value: unknown) => (value as { toMillis?: () => number } | null)?.toMillis?.() ?? (value as number);

const matches = (found: unknown, op: Operator, value: unknown) =>
  op === '==' ? found === value
    : op === '<' ? comparable(found) < comparable(value)
    : op === '>' ? comparable(found) > comparable(value)
    : op === 'in' ? (value as unknown[]).includes(found)
    : Array.isArray(found) && found.includes(value);

interface Plan { filters: Array<(data: Data) => boolean>; order?: string; after?: unknown; max: number }

interface Query {
  get: () => Promise<{ docs: Snapshot[]; size: number; empty: boolean }>;
  where: (field: string, op: Operator, value: unknown) => Query;
  orderBy: (field: string, direction?: 'asc' | 'desc') => Query;
  startAfter: (from: unknown) => Query;
  limit: (count: number) => Query;
}

interface Collection extends Query {
  doc: (id?: string) => Ref;
}

function collectionRef(path: string): Collection {
  const children = () => [...documents.keys()]
    .filter((key) => key.startsWith(`${path}/`) && !key.slice(path.length + 1).includes('/'))
    .sort();
  const run = ({ filters, order, after, max }: Plan) => {
    let keys = children().filter((k) => filters.every((f) => f(documents.get(k)!)));
    const position = (k: string) => comparable(read(documents.get(k), order!));
    if (order) keys.sort((a, b) => position(a) - position(b) || a.localeCompare(b));
    if (after !== undefined) {
      const from = after as { ref?: Ref; data?: () => Data };
      if (!from.ref) keys = keys.filter((k) => position(k) > comparable(after));
      else if (!order) keys = keys.filter((k) => k > from.ref!.path);
      else {
        const mark = comparable(read(from.data!(), order));
        keys = keys.filter((k) => position(k) > mark || (position(k) === mark && k > from.ref!.path));
      }
    }
    return keys.slice(0, max);
  };
  const query = (plan: Plan): Query => ({
    get: async () => {
      const docs = await Promise.all(run(plan).map((k) => docRef(k).get()));
      return { docs, size: docs.length, empty: docs.length === 0 };
    },
    where: (field, op, value) => query({ ...plan, filters: [...plan.filters, (data) => matches(read(data, field), op, value)] }),
    // Descending order is not needed by anything tested with this stand-in.
    orderBy: (field, direction) => query({ ...plan, order: direction === 'desc' ? plan.order : field }),
    startAfter: (from) => query({ ...plan, after: from }),
    limit: (count) => query({ ...plan, max: count }),
  });
  return { doc: (id?: string) => docRef(`${path}/${id ?? `generated-${(generated += 1)}`}`), ...query({ filters: [], max: Infinity }) };
}

function writer() {
  return {
    set: (ref: Ref, data: Data, options?: SetOptions) => store(ref.path, data, options),
    create: (ref: Ref, data: Data) => store(ref.path, data),
    update: (ref: Ref, patch: Data) => void documents.set(ref.path, apply(documents.get(ref.path)!, patch)),
    delete: (ref: Ref) => void documents.delete(ref.path),
  };
}

type Readable = { get: () => Promise<unknown> };

/** Lets a test stop the server right after a transaction has been saved. */
export const interruptions = { afterNextCommit: false };

export const fakeDb = {
  collection: collectionRef,
  getAll: (...refs: Ref[]) => Promise.all(refs.map((r) => r.get())),
  batch: () => ({ ...writer(), commit: async () => {} }),
  runTransaction: async <T>(work: (tx: unknown) => Promise<T>) => {
    const result = await work({ ...writer(), get: (target: Readable) => target.get(), getAll: (...refs: Ref[]) => Promise.all(refs.map((r) => r.get())) });
    if (interruptions.afterNextCommit) {
      interruptions.afterNextCommit = false;
      throw new Error('The server stopped here.');
    }
    return result;
  },
  recursiveDelete: async (ref: { path: string }) => {
    for (const key of [...documents.keys()]) if (key === ref.path || key.startsWith(`${ref.path}/`)) documents.delete(key);
  },
};

// What the site keeps for a visitor, in their own browser: the files the editor would write, and fonts they chose.
// Keys are paths, so a font's files are those under "<id>/".

const memory = new Map<string, unknown>();
let db: IDBDatabase | null = null;
let stopped = false;

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((ok, fail) => {
    request.onsuccess = () => ok(request.result);
    request.onerror = () => fail(request.error);
  });

/** False when this browser keeps nothing, and everything lasts only as long as the page. */
export async function open(): Promise<boolean> {
  try {
    const request = indexedDB.open("moji-editor", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("files");
    db = await done(request);
    return true;
  } catch {
    return false;
  }
}

const store = (mode: IDBTransactionMode) => (db as IDBDatabase).transaction("files", mode).objectStore("files");

export async function get<T>(key: string): Promise<T | undefined> {
  return (db ? await done(store("readonly").get(key)) : memory.get(key)) as T | undefined;
}

/** Resolves once the change is written, not merely asked for. */
function change(apply: (files: IDBObjectStore) => void): Promise<void> {
  const files = store("readwrite");
  apply(files);
  return new Promise((ok, fail) => {
    files.transaction.oncomplete = () => ok();
    files.transaction.onabort = () => fail(files.transaction.error ?? new Error("this browser would not keep the change"));
  });
}

export async function set(key: string, value: unknown): Promise<void> {
  if (stopped) return;
  if (db) return change((files) => files.put(value, key));
  memory.set(key, value);
}

export async function remove(key: string): Promise<void> {
  if (stopped) return;
  if (db) return change((files) => files.delete(key));
  memory.delete(key);
}

/** Both halves of a letter are kept or removed in one transaction. */
export async function glyphs(paths: string[], values?: unknown[]) {
  if (stopped) return;
  const texts = paths.map((_, i) => (values ? `${JSON.stringify(values[i], null, 2)}\n` : null));
  if (db)
    return change((files) => {
      paths.forEach((path, i) => {
        const text = texts[i];
        if (text === null) files.delete(path);
        else files.put(text, path);
      });
    });
  paths.forEach((path, i) => {
    const text = texts[i];
    if (text === null) memory.delete(path);
    else memory.set(path, text);
  });
}

export async function keys(prefix: string): Promise<string[]> {
  const all = db ? ((await done(store("readonly").getAllKeys())) as string[]) : [...memory.keys()];
  return all.filter((k) => k.startsWith(prefix)).sort();
}

/** Forget everything, and keep nothing the open page still tries to save on its way out. */
export async function clear(): Promise<void> {
  stopped = true;
  if (db) return change((files) => files.clear());
  memory.clear();
}

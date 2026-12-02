// Live data for the tabs: refetch when `version` bumps, and work out which rows/cells changed.
import { useEffect, useRef, useState } from "react";
import { api, errorMessage } from "./api";

export function useLiveData<T>(name: "products" | "orders" | "billing", version: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    api
      .data<T>(name)
      .then((d) => { if (!cancelled) { setData(d); setError(""); } })
      .catch((e) => { if (!cancelled) setError(errorMessage(e)); });
    return () => { cancelled = true; };
  }, [name, version]);

  return { data, error };
}

/** row key → changed field names ("*" = new row). Empty on first load; entries clear after a few seconds. */
export type Changes = Map<string, Set<string>>;

const FLASH_MS = 3500;

export function useChanges<R extends Record<string, unknown>>(
  rows: R[] | undefined,
  keyOf: (r: R) => string | number,
  onChanged?: () => void,
): Changes {
  const prev = useRef<Map<string, R> | null>(null);
  const [changes, setChanges] = useState<Changes>(new Map());
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;

  useEffect(() => {
    if (!rows) return;
    const next = new Map(rows.map((r) => [String(keyOf(r)), r]));
    const before = prev.current;
    prev.current = next;
    if (!before) return; // first load: nothing to compare against

    const found: Changes = new Map();
    for (const [k, row] of next) {
      const old = before.get(k);
      if (!old) { found.set(k, new Set(["*"])); continue; }
      const fields = Object.keys(row).filter((f) => JSON.stringify(row[f]) !== JSON.stringify(old[f]));
      if (fields.length) found.set(k, new Set(fields));
    }
    if (!found.size) return;

    setChanges(found);
    onChangedRef.current?.();
    const t = setTimeout(() => setChanges(new Map()), FLASH_MS);
    return () => clearTimeout(t);
    // keyOf is a stable inline accessor; rows identity changes on every fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);

  return changes;
}

import type { ReactNode } from "react";
import type { Changes } from "../live";

export interface Column<R> {
  key: keyof R & string;
  label: string;
  align?: "right";
  render?: (row: R) => ReactNode;
}

export function DataTable<R extends Record<string, unknown>>({
  columns,
  rows,
  rowKey,
  changes,
  empty = "Nothing here yet.",
}: {
  columns: Column<R>[];
  rows: R[];
  rowKey: (r: R) => string | number;
  changes: Changes;
  empty?: string;
}) {
  if (!rows.length) return <p className="muted empty">{empty}</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>{columns.map((c) => <th key={c.key} className={c.align}>{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const changed = changes.get(String(rowKey(r)));
            const isNew = changed?.has("*");
            return (
              <tr key={rowKey(r)} className={changed ? (isNew ? "flash new" : "flash") : undefined}>
                {columns.map((c) => (
                  <td key={c.key} className={[c.align, changed?.has(c.key) ? "cell-changed" : ""].join(" ").trim() || undefined}>
                    {c.render ? c.render(r) : String(r[c.key] ?? "—")}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export const money = (n: unknown) => (typeof n === "number" ? `$${n.toFixed(2)}` : "—");
export const day = (s: unknown) =>
  typeof s === "string" ? new Date(s.length === 10 ? s + "T12:00:00" : s).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—";
export const badge = (s: unknown) => <span className={`badge b-${String(s)}`}>{String(s).replace("_", " ")}</span>;

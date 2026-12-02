import { useChanges, useLiveData } from "../live";
import { badge, DataTable, day, money } from "./DataTable";

type Order = {
  id: number; product: string; quantity: number; total: number; status: string;
  carrier: string | null; tracking_number: string | null; eta: string | null; created_at: string;
};

export function OrdersTab({ version, onChanged }: { version: number; onChanged: () => void }) {
  const { data, error } = useLiveData<Order[]>("orders", version);
  const changes = useChanges(data ?? undefined, (r) => r.id, onChanged);

  return (
    <>
      <h2>Orders &amp; Shipping</h2>
      {error && <div className="error">{error}</div>}
      {data && (
        <DataTable
          rows={data}
          rowKey={(r) => r.id}
          changes={changes}
          empty="No orders yet."
          columns={[
            { key: "id", label: "Order" },
            { key: "product", label: "Product" },
            { key: "quantity", label: "Qty", align: "right" },
            { key: "total", label: "Total", align: "right", render: (r) => money(r.total) },
            { key: "status", label: "Status", render: (r) => badge(r.status) },
            { key: "carrier", label: "Carrier", render: (r) => r.carrier ?? "—" },
            { key: "tracking_number", label: "Tracking", render: (r) => (r.tracking_number ? <code>{r.tracking_number}</code> : "—") },
            { key: "eta", label: "ETA", render: (r) => day(r.eta) },
            { key: "created_at", label: "Ordered", render: (r) => day(r.created_at) },
          ]}
        />
      )}
    </>
  );
}

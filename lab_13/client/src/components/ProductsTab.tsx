import { useChanges, useLiveData } from "../live";
import { DataTable, money } from "./DataTable";

type Product = { id: number; name: string; description: string; price: number; stock: number };

export function ProductsTab({ version, onChanged }: { version: number; onChanged: () => void }) {
  const { data, error } = useLiveData<Product[]>("products", version);
  const changes = useChanges(data ?? undefined, (r) => r.id, onChanged);

  return (
    <>
      <h2>Products</h2>
      {error && <div className="error">{error}</div>}
      {data && (
        <DataTable
          rows={data}
          rowKey={(r) => r.id}
          changes={changes}
          columns={[
            { key: "id", label: "#" },
            { key: "name", label: "Product" },
            { key: "description", label: "Description" },
            { key: "price", label: "Price", align: "right", render: (r) => money(r.price) },
            {
              key: "stock",
              label: "Stock",
              align: "right",
              render: (r) => (r.stock === 0 ? <span className="badge b-out">out</span> : r.stock),
            },
          ]}
        />
      )}
    </>
  );
}

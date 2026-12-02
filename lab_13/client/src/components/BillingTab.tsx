import { useMemo } from "react";
import { useChanges, useLiveData } from "../live";
import { badge, DataTable, day, money } from "./DataTable";

type Payment = { id: number; order_id: number; product: string; amount: number; method: string; status: string; paid_at: string };
type Account = { holder_name: string; bank_name: string; account_number: string; updated_at: string };
type Refund = { id: number; payment_id: number; amount: number; reason: string; created_at: string };
type Billing = { payments: Payment[]; refundAccount: Account | null; refunds: Refund[] };

const mask = (n: string) => `•••• ${n.replace(/\W/g, "").slice(-4)}`;

export function BillingTab({ version, onChanged }: { version: number; onChanged: () => void }) {
  const { data, error } = useLiveData<Billing>("billing", version);
  const payChanges = useChanges(data?.payments, (r) => r.id, onChanged);
  const refundChanges = useChanges(data?.refunds, (r) => r.id, onChanged);
  // Memoised: a new array every render would restart the flash timer.
  const accountRows = useMemo(() => (data ? (data.refundAccount ? [data.refundAccount] : []) : undefined), [data]);
  const accountChanges = useChanges(accountRows, () => "account", onChanged);

  return (
    <>
      <h2>Billing &amp; Refunds</h2>
      {error && <div className="error">{error}</div>}
      {data && (
        <>
          <h3>Payments</h3>
          <DataTable
            rows={data.payments}
            rowKey={(r) => r.id}
            changes={payChanges}
            empty="No payments."
            columns={[
              { key: "id", label: "Payment" },
              { key: "order_id", label: "Order" },
              { key: "product", label: "Product" },
              { key: "amount", label: "Amount", align: "right", render: (r) => money(r.amount) },
              { key: "method", label: "Method" },
              { key: "status", label: "Status", render: (r) => badge(r.status) },
              { key: "paid_at", label: "Date", render: (r) => day(r.paid_at) },
            ]}
          />

          <h3>Refund account</h3>
          <DataTable
            rows={accountRows ?? []}
            rowKey={() => "account"}
            changes={accountChanges}
            empty="No refund account on file. The billing agent will ask for one."
            columns={[
              { key: "holder_name", label: "Holder" },
              { key: "bank_name", label: "Bank" },
              { key: "account_number", label: "Account", render: (r) => <code>{mask(r.account_number)}</code> },
              { key: "updated_at", label: "Updated", render: (r) => day(r.updated_at) },
            ]}
          />

          <h3>Refunds</h3>
          <DataTable
            rows={data.refunds}
            rowKey={(r) => r.id}
            changes={refundChanges}
            empty="No refunds yet."
            columns={[
              { key: "id", label: "Refund" },
              { key: "payment_id", label: "Payment" },
              { key: "amount", label: "Amount", align: "right", render: (r) => money(r.amount) },
              { key: "reason", label: "Reason" },
              { key: "created_at", label: "Date", render: (r) => day(r.created_at) },
            ]}
          />
        </>
      )}
    </>
  );
}

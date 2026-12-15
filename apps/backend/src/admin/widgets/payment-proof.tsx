import { defineWidgetConfig } from "@medusajs/admin-sdk";
import { useState } from "react";

type OrderLike = {
  id: string;
  metadata?: Record<string, unknown> | null;
};

const PaymentProofWidget = ({ data }: { data: OrderLike }) => {
  const metadata = (data.metadata ?? {}) as Record<string, unknown>;
  const entries = Object.entries(metadata).filter(([key]) =>
    /proof|bukti/i.test(key),
  );
  const status = String(metadata.payment_proof_status ?? "");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const submit = async (action: "approve" | "reject") => {
    if (action === "reject" && !note.trim()) {
      setError("Isi alasan penolakan dulu.");
      return;
    }
    if (
      action === "approve" &&
      !window.confirm("Terima bukti dan tandai pembayaran lunas?")
    ) {
      return;
    }
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/admin/orders/${data.id}/payment-proof`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, note }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.message ?? `Gagal (${response.status})`);
      }
      window.location.reload();
    } catch (e: any) {
      setError(e.message);
      setLoading(false);
    }
  };

  return (
    <div className="bg-ui-bg-base shadow-elevation-card-rest rounded-lg divide-y">
      <div className="px-6 py-4">
        <h2 className="font-sans font-medium h2-core">Bukti Transfer</h2>
      </div>
      <div className="flex flex-col gap-3 px-6 py-4">
        {entries.length === 0 && (
          <p className="text-ui-fg-subtle txt-small">
            Belum ada bukti yang diunggah.
          </p>
        )}
        {entries.map(([key, value]) => {
          const text = String(value);
          const isUrl = /^https?:\/\//.test(text) || text.startsWith("/");
          return (
            <div key={key} className="flex flex-col gap-2">
              <p className="txt-small font-medium">{key}</p>
              {isUrl ? (
                <>
                  <a href={text} target="_blank" rel="noreferrer">
                    <img
                      src={text}
                      alt="Bukti transfer"
                      style={{ maxWidth: "100%", borderRadius: 8 }}
                    />
                  </a>
                  <a
                    href={text}
                    target="_blank"
                    rel="noreferrer"
                    className="txt-small"
                  >
                    Buka file asli
                  </a>
                </>
              ) : (
                <p className="txt-small">{text}</p>
              )}
            </div>
          );
        })}

        {status === "pending" && (
          <div className="flex flex-col gap-2 pt-2">
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Alasan penolakan (wajib kalau ditolak)"
              rows={2}
              className="txt-small w-full rounded-md border p-2"
            />
            <div className="flex gap-2">
              <button
                disabled={loading}
                onClick={() => submit("approve")}
                className="txt-small rounded-md bg-ui-button-inverted px-3 py-1.5 text-ui-fg-on-inverted"
              >
                Terima
              </button>
              <button
                disabled={loading}
                onClick={() => submit("reject")}
                className="txt-small rounded-md border px-3 py-1.5"
              >
                Tolak
              </button>
            </div>
            {error && <p className="txt-small text-ui-fg-error">{error}</p>}
          </div>
        )}
      </div>
    </div>
  );
};

export const config = defineWidgetConfig({
  zone: "order.details.side.after",
});

export default PaymentProofWidget;

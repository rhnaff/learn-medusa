const key = (process.env.BITESHIP_API_KEY || "").trim();
const asal = Number(process.env.BITESHIP_ORIGIN_POSTAL_CODE || 0);
const tujuan = Number(process.argv[2] || 65145);
const kurir = process.argv[3] || "jne";

console.log("asal:", asal, "| tujuan:", tujuan, "| kurir:", kurir);

const res = await fetch("https://api.biteship.com/v1/rates/couriers", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    origin_postal_code: asal,
    destination_postal_code: tujuan,
    couriers: kurir,
    items: [{ name: "Tes", value: 50000, weight: 500, quantity: 1 }],
  }),
});

const json = await res.json().catch(() => ({}));

console.log("status HTTP:", res.status, "| success:", json.success);
console.log("pesan:", json.message ?? json.error);
console.log(
  "jumlah tarif:",
  Array.isArray(json.pricing) ? json.pricing.length : "tidak ada",
);

for (const p of json.pricing ?? []) {
  console.log(p.courier_code, "|", p.courier_service_code, "|", p.price);
}

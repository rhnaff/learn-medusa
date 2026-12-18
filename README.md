# VELORA — Toko Online Fashion

Toko online fashion (Women/Men) berbasis Medusa v2 dan Next.js, harga dalam Rupiah (IDR), dengan pembayaran dan pengiriman untuk Indonesia. Dibuat sebagai proyek PKL.

Proyek ini dibangun di atas [Medusa DTC Starter](https://github.com/medusajs/dtc-starter) (lisensi MIT). Lisensi repo ini: MIT (lihat file `LICENSE`).

## Fitur

- Katalog produk dengan kategori Wanita/Pria, varian, dan keranjang
- Region Indonesia (IDR), storefront berbahasa Indonesia
- Pembayaran: transfer bank manual (upload bukti, verifikasi admin, auto-cancel), QRIS (Midtrans, sandbox), COD (batas nilai Rp1.000.000)
- Pengiriman: ongkir real-time lewat Biteship (JNE, J&T, SiCepat), dengan ongkir cadangan Rp15.000
- Status order versi pelanggan (Menunggu Pembayaran, Diproses, Dikirim, Selesai, Dibatalkan)
- Panel Admin Medusa untuk produk, order, dan verifikasi pembayaran

## Struktur

my-medusa-store/apps/backend/ (Medusa v2: API, workflow, ekstensi admin, modul)
my-medusa-store/apps/storefront (Next.js)
my-medusa-store/docs/riset (Dokumentasi riset)


## Menjalankan di lokal

Prasyarat: Node.js 22+, PostgreSQL 15+, npm.

1. Install dependensi dari root: `npm install`
2. Salin environment:
   - `apps/backend/.env.template` menjadi `apps/backend/.env`
   - `apps/storefront/.env.template` menjadi `apps/storefront/.env.local`
3. Isi `DATABASE_URL` di `apps/backend/.env`, pastikan database sudah dibuat.
4. Migrasi database: `cd apps/backend` lalu `npx medusa db:migrate`
5. Seed data Indonesia: [ISI SESUAI KODE: perintah menjalankan `seed-indonesia.ts`]
6. Buat admin: `npx medusa user -e admin@contoh.com -p passwordkuat`
7. Jalankan backend (port 9000): `npm run dev`
8. Buka `http://localhost:9000/app`, ambil publishable API key di Settings, isi ke `NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY` di `.env.local` storefront.
9. Jalankan storefront (port 8000): `cd apps/storefront` lalu `npm run dev`

## Environment penting

| Variabel | Letak | Keterangan |
|---|---|---|
| `NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY` | storefront | Publishable key dari Admin |
| `NEXT_PUBLIC_MEDUSA_BACKEND_URL` | storefront | URL backend (`http://localhost:9000`) |
| `NEXT_PUBLIC_DEFAULT_REGION` | storefront | Kode negara region default (Indonesia) |
| [ISI SESUAI .env.template] | backend | Kunci Midtrans (sandbox) |
| [ISI SESUAI .env.template] | backend | Kunci Biteship dan kode pos asal gudang |
| [ISI SESUAI .env.template] | backend | Batas nilai COD (1000000) dan batas waktu auto-cancel |

Jangan pernah commit file `.env` atau kunci rahasia. Hanya `.env.template` tanpa nilai yang masuk repo.

## Dokumentasi riset

- [Pembayaran](docs/riset/pembayaran.md)
- [Pengiriman](docs/riset/pengiriman.md)
- [Status order](docs/riset/status-order.md)
- [Retur, refund, dan komplain](docs/riset/retur-refund-komplain.md)
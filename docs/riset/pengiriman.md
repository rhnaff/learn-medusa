Riset Pengiriman

1. Agregator ongkir

| | Biteship | RajaOngkir | Shipper |

| Cek tarif multi-kurir | Ya | Ya | Ya |
| Buat pengiriman dan resi | Ya | [VERIFIKASI] | Ya |
| Pelacakan | Ya | [VERIFIKASI] | Ya |
| COD | Ya (JNE, SiCepat, AnterAja, SAP, TIKI, ID Express) | [VERIFIKASI] | [VERIFIKASI] |

Kolom RajaOngkir dan Shipper perlu dicek di dokumentasi resmi masing-masing sebelum laporan final. Pemahaman awal: RajaOngkir lebih fokus ke cek tarif.

Keputusan: Biteship, karena tarif, pembuatan pengiriman, pelacakan, dan COD tersedia dalam satu API.

2. Status implementasi

| Item | Status |

| Ongkir flat seed Eropa (10) | Diganti |
| Ongkir cadangan "Pengiriman Standar" | Rp15.000 untuk Indonesia (IDR) |
| Tarif real-time Biteship | Berjalan (JNE, J&T, SiCepat aktif di dashboard Biteship) |
| Validasi kode pos tujuan | Kode pos ditolak Biteship: kurir tampil "-", Pengiriman Standar tetap bisa dipilih |
| Ganti alamat setelah memilih kurir | Kurir dikembalikan ke Pengiriman Standar |
| Pembuatan pengiriman dan resi otomatis (tahap 2) | Belum, rencana lanjutan |

Catatan: key Biteship jenis TEST memberi tarif asli tetapi tidak membuat pengiriman sungguhan.

3. Lokasi gudang

- Saat ini satu gudang, kode pos asal 12130 (Jakarta) sebagai lokasi contoh demo.
- Multi-gudang belum diperlukan untuk skala toko ini. Manfaatnya jika kelak dibutuhkan: ongkir lebih murah dari gudang terdekat dan stok per lokasi. Di Medusa caranya dengan menambah Stock Location dan mengaitkannya ke sales channel.

4. Alur teknis singkat

1. Pembeli mengisi alamat, backend meminta tarif ke Biteship berdasarkan kode pos asal, kode pos tujuan, dan berat.
2. Opsi kurir tampil di checkout. Jika Biteship gagal, ongkir cadangan dipakai.
3. Lokasi kode: [ISI SESUAI KODE: path file provider fulfillment Biteship dan `cart.ts`].

5. Environment

Lihat `apps/backend/.env.template`: [ISI SESUAI KODE: nama variabel Biteship dan kode pos asal].
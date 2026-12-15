import {
  AbstractFulfillmentProviderService,
  MedusaError,
} from "@medusajs/framework/utils";
import type { FulfillmentOption, Logger } from "@medusajs/framework/types";

type InjectedDependencies = {
  logger: Logger;
};

type Options = {
  apiKey: string;
  originPostalCode: string;
  originContactName?: string;
  originContactPhone?: string;
  originAddress?: string;
  defaultWeightGrams?: number;
  fallbackPrice?: number;
};

type RateItem = {
  name: string;
  value: number;
  weight: number;
  quantity: number;
};

type Rate = { price: number; service: string };

const BASE_URL = "https://api.biteship.com";
const CACHE_TTL_MS = 10 * 60 * 1000;

// Kode kurir mengikuti contoh di dokumentasi Biteship.
// Starter hanya mengizinkan 3 kurir aktif, jadi mulai dengan tiga ini.
const COURIERS = [
  { code: "jne", name: "JNE" },
  { code: "jnt", name: "J&T Express" },
  { code: "sicepat", name: "SiCepat" },
];

const isPostalCode = (value: unknown): value is string =>
  typeof value === "string" && /^\d{5}$/.test(value.trim());

// Angka dari Medusa bisa berupa number atau objek BigNumber ({ value })
const toNumber = (value: any): number => {
  if (value && typeof value === "object" && "value" in value) {
    return Number(value.value);
  }
  return Number(value);
};

// Error dari Biteship. useFallback = true hanya kalau Biteship tidak bisa
// dihubungi atau sedang bermasalah (bukan karena data kita salah).
class BiteshipError extends Error {
  useFallback: boolean;

  constructor(message: string, useFallback = false) {
    super(message);
    this.useFallback = useFallback;
  }
}

class BiteshipFulfillmentProviderService extends AbstractFulfillmentProviderService {
  static identifier = "biteship";

  protected logger_: Logger;
  protected options_: Options;
  // Cache supaya tarif yang sama tidak diminta berulang (tiap request rates berbayar).
  protected cache_ = new Map<string, { rate: Rate; expires: number }>();

  constructor({ logger }: InjectedDependencies, options: Options) {
    super();
    this.logger_ = logger;
    this.options_ = options;

    logger.info(
      `[biteship] provider dimuat | apiKey terisi: ${Boolean(
        options?.apiKey,
      )} | asal: ${options?.originPostalCode} | pengirim terisi: ${Boolean(
        options?.originContactName &&
          options?.originContactPhone &&
          options?.originAddress,
      )}`,
    );
  }

  async getFulfillmentOptions(): Promise<FulfillmentOption[]> {
    return COURIERS.map((courier) => ({
      id: `biteship-${courier.code}`,
      name: `${courier.name} (Biteship)`,
      courier: courier.code,
      is_return: false,
    }));
  }

  async canCalculate(): Promise<boolean> {
    return true;
  }

  async validateOption(): Promise<boolean> {
    return true;
  }

  async validateFulfillmentData(
    optionData: any,
    data: any,
    context: any,
  ): Promise<any> {
    return { ...(data ?? {}), courier: this.courierFrom(optionData) };
  }

  async calculatePrice(
    optionData: any,
    data: any,
    context: any,
  ): Promise<{
    calculated_amount: number;
    is_calculated_price_tax_inclusive: boolean;
  }> {
    const fallback = Number(this.options_.fallbackPrice ?? 20000);

    try {
      const price = await this.fetchPrice(optionData, context);

      return {
        calculated_amount: price,
        is_calculated_price_tax_inclusive: true,
      };
    } catch (e: any) {
      // Biteship tidak bisa dihubungi / error server: pakai harga cadangan
      if (e instanceof BiteshipError && e.useFallback) {
        this.logger_.warn(
          `[biteship] Biteship bermasalah, memakai harga cadangan Rp${fallback}: ${e.message}`,
        );

        return {
          calculated_amount: fallback,
          is_calculated_price_tax_inclusive: true,
        };
      }

      // Data bermasalah (kode pos ditolak, kurir belum aktif, dst.):
      // opsi ini dinonaktifkan di checkout, tidak diberi harga palsu.
      this.logger_.warn(
        `[biteship] tarif ${this.courierFrom(optionData)} tidak tersedia: ${e?.message}`,
      );

      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Tarif tidak tersedia: ${e?.message}`,
      );
    }
  }

  // Dipanggil saat admin menekan "Create Fulfillment": membuat pesanan
  // pengiriman di Biteship (resi dan pickup).
  async createFulfillment(
    data: any,
    items: any,
    order: any,
    fulfillment: any,
  ): Promise<any> {
    const courier = String(data?.courier ?? "");
    if (!courier) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Kode kurir tidak ditemukan pada metode pengiriman.",
      );
    }

    const o = this.options_;
    const originName = String(o.originContactName ?? "").trim();
    const originPhone = String(o.originContactPhone ?? "").replace(/\D/g, "");
    const originAddress = String(o.originAddress ?? "").trim();
    const origin = String(o.originPostalCode ?? "").trim();

    if (!originName || !originPhone || !originAddress || !isPostalCode(origin)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Data toko pengirim belum lengkap (BITESHIP_ORIGIN_CONTACT_NAME, BITESHIP_ORIGIN_CONTACT_PHONE, BITESHIP_ORIGIN_ADDRESS, BITESHIP_ORIGIN_POSTAL_CODE).",
      );
    }

    const address = order?.shipping_address;
    const destination = String(address?.postal_code ?? "").trim();
    if (!isPostalCode(destination)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Kode pos tujuan tidak valid (${destination || "kosong"}).`,
      );
    }

    const destinationPhone = String(address?.phone ?? "").replace(/\D/g, "");
    if (destinationPhone.length < 8) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Nomor telepon pembeli belum valid, pengiriman tidak bisa dibuat.",
      );
    }

    const destinationName =
      `${address?.first_name ?? ""} ${address?.last_name ?? ""}`.trim() ||
      "Pembeli";

    const destinationAddress = [address?.address_1, address?.city]
      .filter(Boolean)
      .join(", ");

    const defaultWeight = Number(o.defaultWeightGrams ?? 500);
    const sourceItems: any[] =
      Array.isArray(order?.items) && order.items.length > 0
        ? order.items
        : (items ?? []);

    const rateItems: RateItem[] = sourceItems.map((item: any) => {
      const quantity = Math.max(1, toNumber(item?.quantity ?? 1) || 1);
      const weight =
        toNumber(item?.variant?.weight ?? item?.product?.weight ?? 0) ||
        defaultWeight;
      const value = Math.max(
        1,
        Math.round(toNumber(item?.unit_price ?? 0) || 0),
      );

      return {
        name: String(item?.title ?? item?.product_title ?? "Produk"),
        value,
        weight,
        quantity,
      };
    });

    if (rateItems.length === 0) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Tidak ada item yang perlu dikirim.",
      );
    }

    // Layanan kurir (misalnya reg) = yang termurah, sama seperti saat checkout
    let rate: Rate;
    try {
      rate = await this.requestRate(courier, origin, destination, rateItems);
    } catch (e: any) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Layanan kurir tidak ditemukan: ${e?.message}`,
      );
    }

    const metadata: any = order?.metadata ?? {};
    const isCod = metadata.payment_choice === "cod";
    const total = Math.round(toNumber(order?.total ?? 0) || 0);

    this.logger_.info(
      `[biteship] membuat pengiriman | kurir: ${courier}/${rate.service} | tujuan: ${destination} | COD: ${isCod} | total: ${total} | kunci order: ${Object.keys(
        order ?? {},
      ).join(",")}`,
    );

    const payload: Record<string, unknown> = {
      reference_id: order?.display_id ? `VLR-${order.display_id}` : undefined,
      origin_contact_name: originName,
      origin_contact_phone: originPhone,
      origin_address: originAddress,
      origin_postal_code: Number(origin),
      destination_contact_name: destinationName,
      destination_contact_phone: destinationPhone,
      destination_contact_email: order?.email || undefined,
      destination_address: destinationAddress || "Alamat pembeli",
      destination_postal_code: Number(destination),
      courier_company: courier,
      courier_type: rate.service,
      delivery_type: "now",
      items: rateItems.map((item) => ({
        name: item.name,
        description: item.name,
        category: "fashion",
        value: item.value,
        quantity: item.quantity,
        weight: item.weight,
      })),
    };

    if (isCod) {
      payload.destination_cash_on_delivery = total;
      payload.destination_cash_on_delivery_type = "7_days";
    }

    let response: Response;
    try {
      response = await fetch(`${BASE_URL}/v1/orders`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${o.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
    } catch (e: any) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `Biteship tidak dapat dihubungi: ${e?.message}`,
      );
    }

    const body: any = await response.json().catch(() => ({}));

    if (!response.ok || body?.success === false) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Biteship menolak pengiriman (${response.status}): ${
          body?.error ?? body?.message ?? "error"
        }`,
      );
    }

    const waybill = body?.courier?.waybill_id;
    const trackingLink = body?.courier?.link;

    this.logger_.info(
      `[biteship] pengiriman dibuat | id: ${body?.id} | status: ${body?.status} | resi: ${waybill ?? "belum ada"}`,
    );

    return {
      data: {
        biteship_order_id: body?.id ?? null,
        biteship_status: body?.status ?? null,
        waybill_id: waybill ?? null,
        courier: courier,
        courier_service: rate.service,
        cash_on_delivery: isCod ? total : null,
      },
      labels: waybill
        ? [
            {
              tracking_number: String(waybill),
              tracking_url: String(trackingLink ?? ""),
              label_url: "",
            },
          ]
        : [],
    };
  }

  async cancelFulfillment(): Promise<any> {
    return {};
  }

  async createReturnFulfillment(): Promise<any> {
    return { data: {}, labels: [] };
  }

  async getFulfillmentDocuments(): Promise<any> {
    return [];
  }

  async getReturnDocuments(): Promise<any> {
    return [];
  }

  async getShipmentDocuments(): Promise<any> {
    return [];
  }

  async retrieveDocuments(): Promise<any> {
    return;
  }

  // ---------- helper ----------

  protected courierFrom(optionData: any): string {
    return String(
      optionData?.courier ??
        String(optionData?.id ?? "").replace("biteship-", ""),
    );
  }

  // Tarif untuk checkout (dari data cart)
  protected async fetchPrice(optionData: any, context: any): Promise<number> {
    const courier = this.courierFrom(optionData);
    if (!courier)
      throw new BiteshipError("kode kurir tidak ditemukan pada shipping option");

    const destination = context?.shipping_address?.postal_code;
    if (!isPostalCode(destination)) {
      throw new BiteshipError(
        `kode pos tujuan tidak valid (${String(destination)})`,
      );
    }

    const fromLocation = context?.from_location?.address?.postal_code;
    const origin = isPostalCode(fromLocation)
      ? fromLocation.trim()
      : String(this.options_.originPostalCode ?? "");
    if (!isPostalCode(origin)) {
      throw new BiteshipError(
        "kode pos asal belum diisi (BITESHIP_ORIGIN_POSTAL_CODE)",
      );
    }

    const defaultWeight = Number(this.options_.defaultWeightGrams ?? 500);
    const items: RateItem[] = (context?.items ?? [])
      .filter((item: any) => item?.requires_shipping !== false)
      .map((item: any) => {
        const quantity = Math.max(1, Number(item?.quantity ?? 1));
        const weight =
          Number(item?.variant?.weight ?? item?.product?.weight ?? 0) ||
          defaultWeight;
        return {
          name: String(item?.title ?? "Produk"),
          value: Math.round(Number(item?.unit_price ?? 0)),
          weight,
          quantity,
        };
      });

    if (items.length === 0)
      throw new BiteshipError("tidak ada item yang perlu dikirim");

    const rate = await this.requestRate(
      courier,
      origin,
      destination.trim(),
      items,
    );

    return rate.price;
  }

  // Minta tarif ke Biteship dan ambil layanan termurah dari kurir itu
  protected async requestRate(
    courier: string,
    origin: string,
    destination: string,
    items: RateItem[],
  ): Promise<Rate> {
    const cacheKey = JSON.stringify([courier, origin, destination, items]);
    const cached = this.cache_.get(cacheKey);
    if (cached && cached.expires > Date.now()) return cached.rate;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    let response: Response;
    try {
      response = await fetch(`${BASE_URL}/v1/rates/couriers`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.options_.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          origin_postal_code: Number(origin),
          destination_postal_code: Number(destination),
          couriers: courier,
          items,
        }),
        signal: controller.signal,
      });
    } catch (e: any) {
      // Jaringan putus atau timeout: boleh pakai harga cadangan
      throw new BiteshipError(
        `Biteship tidak dapat dihubungi: ${e?.message}`,
        true,
      );
    } finally {
      clearTimeout(timer);
    }

    const body: any = await response.json().catch(() => ({}));

    if (!response.ok) {
      const serverProblem = response.status >= 500 || response.status === 429;

      throw new BiteshipError(
        `Biteship ${response.status}: ${body?.error ?? body?.message ?? "error"}`,
        serverProblem,
      );
    }

    const pricing: any[] = Array.isArray(body?.pricing) ? body.pricing : [];
    const forCourier = pricing
      .filter(
        (p) =>
          String(p?.courier_code ?? p?.company ?? "").toLowerCase() === courier,
      )
      .map((p) => ({
        price: Number(p?.price),
        service: String(p?.courier_service_code ?? p?.type ?? ""),
      }))
      .filter((p) => Number.isFinite(p.price) && p.price > 0 && p.service);

    if (forCourier.length === 0) {
      throw new BiteshipError(
        `tidak ada tarif untuk kurir ${courier} pada rute ini`,
      );
    }

    // Sementara: ambil layanan termurah dari kurir itu.
    const rate = forCourier.reduce((a, b) => (b.price < a.price ? b : a));

    this.cache_.set(cacheKey, { rate, expires: Date.now() + CACHE_TTL_MS });
    return rate;
  }
}

export default BiteshipFulfillmentProviderService;
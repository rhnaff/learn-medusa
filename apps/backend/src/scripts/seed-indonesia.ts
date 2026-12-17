/**
 * Seed data dasar toko VELORA untuk Indonesia.
 *
 *   npx medusa exec ./src/scripts/seed-indonesia.ts
 *
 * Membuat (bila belum ada): sales channel, mata uang IDR, region Indonesia,
 * PPN 11% (harga sudah termasuk pajak), gudang, shipping profile,
 * fulfillment set, opsi pengiriman (Pengiriman Standar dan kurir Biteship),
 * publishable API key, dan opsi produk bersama (Size, Color).
 *
 * Aman dijalankan berulang: setiap langkah memeriksa data yang sudah ada.
 * Jalankan lagi setelah seed-demo-products.ts supaya stok produk terisi.
 */
import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  createApiKeysWorkflow,
  createInventoryLevelsWorkflow,
  createProductOptionsWorkflow,
  createRegionsWorkflow,
  createSalesChannelsWorkflow,
  createShippingOptionsWorkflow,
  createShippingProfilesWorkflow,
  createStockLocationsWorkflow,
  createTaxRegionsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
} from "@medusajs/medusa/core-flows"

const CURRENCY = "idr"
const COUNTRY = "id"
const SALES_CHANNEL_NAME = "Default Sales Channel"
const LOCATION_NAME = "Gudang Utama"
const FULFILLMENT_SET_NAME = "Pengiriman Standar"
const FLAT_SHIPPING_PRICE = 15000
const INITIAL_STOCK = 1000

// Alamat gudang contoh (samakan dengan BITESHIP_ORIGIN_* di .env)
const LOCATION_ADDRESS = {
  address_1: "Jl. Contoh No. 1, Kebayoran Baru",
  city: "Jakarta Selatan",
  country_code: "ID",
  postal_code: "12130",
}

// Opsi kurir Biteship. "id" harus sama dengan id di getFulfillmentOptions()
// pada src/modules/biteship/service.ts.
const BITESHIP_OPTIONS = [
  { name: "JNE", optionId: "biteship-jne" },
  { name: "J&T Express", optionId: "biteship-jnt" },
  { name: "SiCepat", optionId: "biteship-sicepat" },
]

const SHARED_OPTIONS = [
  { title: "Size", values: ["S", "M", "L", "XL"] },
  { title: "Color", values: ["Hitam", "Putih", "Abu-abu", "Krem"] },
]

export default async function seedIndonesia({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const link = container.resolve(ContainerRegistrationKeys.LINK)
  const fulfillmentModule = container.resolve(Modules.FULFILLMENT)
  const salesChannelModule = container.resolve(Modules.SALES_CHANNEL)
  const storeModule = container.resolve(Modules.STORE)
  const pricingModule: any = container.resolve(Modules.PRICING)

  // Link bisa gagal bila sudah pernah dibuat, jadi dibungkus agar tidak berhenti
  const safeLink = async (data: Record<string, any>, label: string) => {
    try {
      await link.create(data as never)
      logger.info(`Tautan dibuat: ${label}`)
    } catch {
      logger.info(`Tautan sudah ada: ${label}`)
    }
  }

  // ---- 1. Sales channel ----------------------------------------------------

  let [salesChannel]: any[] = await salesChannelModule.listSalesChannels({
    name: SALES_CHANNEL_NAME,
  })

  if (!salesChannel) {
    const { result } = await createSalesChannelsWorkflow(container).run({
      input: { salesChannelsData: [{ name: SALES_CHANNEL_NAME }] },
    })
    salesChannel = result[0]
    logger.info(`Sales channel dibuat: ${SALES_CHANNEL_NAME}`)
  }

  // ---- 2. Store: mata uang IDR sebagai default -------------------------------

  const {
    data: [store],
  }: any = await query.graph({
    entity: "store",
    fields: [
      "id",
      "supported_currencies.currency_code",
      "supported_currencies.is_default",
    ],
  })

  // Mata uang lama dipertahankan, IDR ditambahkan dan dijadikan default
  const otherCurrencies = (store.supported_currencies ?? [])
    .filter((c: any) => c.currency_code !== CURRENCY)
    .map((c: any) => ({ currency_code: c.currency_code, is_default: false }))

  await storeModule.updateStores(store.id, {
    supported_currencies: [
      ...otherCurrencies,
      { currency_code: CURRENCY, is_default: true },
    ],
    default_sales_channel_id: salesChannel.id,
  })
  logger.info("Store: IDR menjadi mata uang default")

  // ---- 3. Region Indonesia -------------------------------------------------

  const { data: regions }: any = await query.graph({
    entity: "region",
    fields: ["id", "name", "currency_code", "countries.iso_2"],
  })

  let region = regions.find((r: any) =>
    (r.countries ?? []).some((c: any) => c.iso_2 === COUNTRY)
  )

  if (!region) {
    const { result } = await createRegionsWorkflow(container).run({
      input: {
        regions: [
          {
            name: "Indonesia",
            currency_code: CURRENCY,
            countries: [COUNTRY],
            payment_providers: ["pp_system_default"],
          },
        ],
      },
    })
    region = result[0]
    logger.info("Region Indonesia dibuat")
  } else {
    logger.info("Region Indonesia sudah ada")
  }

  // Harga produk dan ongkir sudah termasuk pajak
  try {
    const existing = await pricingModule.listPricePreferences({
      attribute: "region_id",
      value: region.id,
    })

    if (!existing.length) {
      await pricingModule.createPricePreferences([
        {
          attribute: "region_id",
          value: region.id,
          is_tax_inclusive: true,
        },
      ])
      logger.info("Harga region Indonesia diatur sudah termasuk pajak")
    }
  } catch (e: any) {
    logger.warn(
      `Pengaturan harga termasuk pajak gagal, atur manual di Admin (Settings > Regions): ${e?.message}`
    )
  }

  // ---- 4. Pajak PPN 11% ----------------------------------------------------

  const { data: taxRegions }: any = await query.graph({
    entity: "tax_region",
    fields: ["id", "country_code"],
    filters: { country_code: COUNTRY },
  })

  if (!taxRegions.length) {
    await createTaxRegionsWorkflow(container).run({
      input: [
        {
          country_code: COUNTRY,
          provider_id: "tp_system",
          default_tax_rate: { rate: 11, code: "ppn", name: "PPN 11%" },
        },
      ],
    })
    logger.info("Wilayah pajak Indonesia (PPN 11%) dibuat")
  } else {
    logger.info("Wilayah pajak Indonesia sudah ada")
  }

  // ---- 5. Gudang -----------------------------------------------------------

  const { data: locations }: any = await query.graph({
    entity: "stock_location",
    fields: ["id", "name"],
    filters: { name: LOCATION_NAME },
  })

  let stockLocation = locations[0]

  if (!stockLocation) {
    const { result } = await createStockLocationsWorkflow(container).run({
      input: {
        locations: [{ name: LOCATION_NAME, address: LOCATION_ADDRESS }],
      },
    })
    stockLocation = result[0]
    logger.info(`Gudang dibuat: ${LOCATION_NAME}`)
  } else {
    logger.info(`Gudang sudah ada: ${LOCATION_NAME}`)
  }

  try {
    await linkSalesChannelsToStockLocationWorkflow(container).run({
      input: { id: stockLocation.id, add: [salesChannel.id] },
    })
  } catch {
    logger.info("Sales channel sudah terhubung ke gudang")
  }

  // ---- 6. Provider fulfillment (manual dan Biteship) ------------------------

  const providers: any[] = await fulfillmentModule.listFulfillmentProviders()
  const manualProvider = providers.find((p) => p.id === "manual_manual")
  const biteshipProvider = providers.find((p) =>
    String(p.id).startsWith("biteship_")
  )

  logger.info(
    `Provider fulfillment terdeteksi: ${providers.map((p) => p.id).join(", ")}`
  )

  for (const provider of [manualProvider, biteshipProvider]) {
    if (!provider) continue

    await safeLink(
      {
        [Modules.STOCK_LOCATION]: { stock_location_id: stockLocation.id },
        [Modules.FULFILLMENT]: { fulfillment_provider_id: provider.id },
      },
      `gudang dan provider ${provider.id}`
    )
  }

  // ---- 7. Shipping profile dan fulfillment set -------------------------------

  const { data: profiles }: any = await query.graph({
    entity: "shipping_profile",
    fields: ["id", "name"],
  })

  let shippingProfile = profiles[0]

  if (!shippingProfile) {
    const { result } = await createShippingProfilesWorkflow(container).run({
      input: { data: [{ name: "Default Shipping Profile", type: "default" }] },
    })
    shippingProfile = result[0]
    logger.info("Shipping profile dibuat")
  }

  const { data: sets }: any = await query.graph({
    entity: "fulfillment_set",
    fields: ["id", "name", "service_zones.id", "service_zones.name"],
    filters: { name: FULFILLMENT_SET_NAME },
  })

  let fulfillmentSet = sets[0]

  if (!fulfillmentSet) {
    fulfillmentSet = await fulfillmentModule.createFulfillmentSets({
      name: FULFILLMENT_SET_NAME,
      type: "shipping",
      service_zones: [
        {
          name: "Indonesia",
          geo_zones: [{ country_code: COUNTRY, type: "country" }],
        },
      ],
    } as never)

    await safeLink(
      {
        [Modules.STOCK_LOCATION]: { stock_location_id: stockLocation.id },
        [Modules.FULFILLMENT]: { fulfillment_set_id: fulfillmentSet.id },
      },
      `gudang dan fulfillment set ${FULFILLMENT_SET_NAME}`
    )
    logger.info(`Fulfillment set dibuat: ${FULFILLMENT_SET_NAME}`)
  }

  const serviceZoneId = fulfillmentSet.service_zones?.[0]?.id

  if (!serviceZoneId) {
    throw new Error("Service zone tidak ditemukan pada fulfillment set.")
  }

  // ---- 8. Opsi pengiriman ----------------------------------------------------

  const { data: existingOptions }: any = await query.graph({
    entity: "shipping_option",
    fields: ["id", "name"],
  })
  const existingNames = new Set(existingOptions.map((o: any) => o.name))

  const common = {
    service_zone_id: serviceZoneId,
    shipping_profile_id: shippingProfile.id,
    type: {
      label: "Standard",
      description: "Pengiriman reguler",
      code: "standard",
    },
    rules: [
      { attribute: "enabled_in_store", value: "true", operator: "eq" },
      { attribute: "is_return", value: "false", operator: "eq" },
    ],
  }

  const optionsToCreate: any[] = []

  if (manualProvider && !existingNames.has("Pengiriman Standar")) {
    optionsToCreate.push({
      ...common,
      name: "Pengiriman Standar",
      price_type: "flat",
      provider_id: manualProvider.id,
      prices: [
        { currency_code: CURRENCY, amount: FLAT_SHIPPING_PRICE },
        { region_id: region.id, amount: FLAT_SHIPPING_PRICE },
      ],
    })
  }

  if (biteshipProvider) {
    for (const courier of BITESHIP_OPTIONS) {
      if (existingNames.has(courier.name)) continue

      optionsToCreate.push({
        ...common,
        name: courier.name,
        price_type: "calculated",
        provider_id: biteshipProvider.id,
        data: { id: courier.optionId },
      })
    }
  } else {
    logger.warn(
      "Provider Biteship tidak terdeteksi. Periksa medusa-config.ts dan .env, lalu jalankan ulang."
    )
  }

  if (optionsToCreate.length) {
    await createShippingOptionsWorkflow(container).run({
      input: optionsToCreate,
    })
    logger.info(
      `Opsi pengiriman dibuat: ${optionsToCreate.map((o) => o.name).join(", ")}`
    )
  } else {
    logger.info("Semua opsi pengiriman sudah ada")
  }

  // ---- 9. Publishable API key ------------------------------------------------

  const { data: keys }: any = await query.graph({
    entity: "api_key",
    fields: ["id", "title", "token", "type"],
    filters: { type: "publishable" },
  })

  let publishableKey = keys[0]

  if (!publishableKey) {
    const { result } = await createApiKeysWorkflow(container).run({
      input: {
        api_keys: [
          { title: "Storefront VELORA", type: "publishable", created_by: "" },
        ],
      },
    })
    publishableKey = result[0]
    logger.info("Publishable API key dibuat")
  }

  try {
    await linkSalesChannelsToApiKeyWorkflow(container).run({
      input: { id: publishableKey.id, add: [salesChannel.id] },
    })
  } catch {
    logger.info("Sales channel sudah terhubung ke API key")
  }

  // ---- 10. Opsi produk bersama (dipakai seed-demo-products) -------------------

  const { data: productOptions }: any = await query.graph({
    entity: "product_option",
    fields: ["id", "title"],
    filters: { is_exclusive: false },
  })

  const missingOptions = SHARED_OPTIONS.filter(
    (option) => !productOptions.some((o: any) => o.title === option.title)
  )

  if (missingOptions.length) {
    await createProductOptionsWorkflow(container).run({
      input: { product_options: missingOptions },
    })
    logger.info(
      `Opsi produk dibuat: ${missingOptions.map((o) => o.title).join(", ")}`
    )
  }

  // ---- 11. Stok awal untuk produk yang belum punya stok di gudang --------------

  const { data: inventoryItems }: any = await query.graph({
    entity: "inventory_item",
    fields: ["id"],
  })
  const { data: levels }: any = await query.graph({
    entity: "inventory_level",
    fields: ["inventory_item_id", "location_id"],
    filters: { location_id: stockLocation.id },
  })

  const stocked = new Set(levels.map((l: any) => l.inventory_item_id))
  const newLevels = inventoryItems
    .filter((item: any) => !stocked.has(item.id))
    .map((item: any) => ({
      location_id: stockLocation.id,
      inventory_item_id: item.id,
      stocked_quantity: INITIAL_STOCK,
    }))

  if (newLevels.length) {
    await createInventoryLevelsWorkflow(container).run({
      input: { inventory_levels: newLevels },
    })
    logger.info(`Stok awal dibuat untuk ${newLevels.length} item`)
  }

  // ---- Selesai ---------------------------------------------------------------

  logger.info("Seed Indonesia selesai.")
  logger.info(
    `Publishable API key untuk storefront (NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY): ${publishableKey.token ?? "(lihat di Admin > Settings > Publishable API Keys)"}`
  )
}
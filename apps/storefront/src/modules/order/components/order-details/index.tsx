import { HttpTypes } from "@medusajs/types"
import { Text } from "@modules/common/components/ui"
import { orderStatus } from "@lib/util/order-status"

type OrderDetailsProps = {
  order: HttpTypes.StoreOrder
  showStatus?: boolean
  paymentInfo?: Record<string, unknown>
}

const OrderDetails = ({
  order,
  showStatus,
  paymentInfo,
}: OrderDetailsProps) => {
  const status = orderStatus(order, paymentInfo)

  return (
    <div>
      <Text>
        Kami telah mengirimkan detail konfirmasi pesanan ke{" "}
        <span
          className="text-ui-fg-medium-plus font-semibold"
          data-testid="order-email"
        >
          {order.email}
        </span>
        .
      </Text>
      <Text className="mt-2">
        Tanggal pesanan:{" "}
        <span data-testid="order-date">
          {new Date(order.created_at).toDateString()}
        </span>
      </Text>
      <Text className="mt-2 text-ui-fg-interactive">
        Nomor Pesanan: <span data-testid="order-id">{order.display_id}</span>
      </Text>

      {showStatus && (
        <div className="flex flex-col text-compact-small gap-y-1 mt-4">
          <Text>
            Status Pesanan:{" "}
            <span className="text-ui-fg-subtle " data-testid="order-status">
              {status.label}
            </span>
          </Text>
          {status.hint && (
            <Text className="text-ui-fg-subtle" data-testid="order-status-hint">
              {status.hint}
            </Text>
          )}
        </div>
      )}
    </div>
  )
}

export default OrderDetails

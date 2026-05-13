"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Select } from "@/components/ui/select";
import { useUiConfig } from "@/components/ui-config-provider";

export type IncomingTicketFilterValue =
  | "OPEN"
  | "ALL"
  | "NEW"
  | "ON_APPROVAL"
  | "APPROVED"
  | "IN_PROGRESS"
  | "WAITING"
  | "RESOLVED"
  | "CLOSED"
  | "REJECTED";

export function IncomingTicketFilter({
  value,
}: {
  value: IncomingTicketFilterValue;
}) {
  const { labels } = useUiConfig();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  return (
    <div className="flex items-center gap-3">
      <label htmlFor="incoming-ticket-filter" className="text-sm font-medium text-foreground">
        Görev filtresi
      </label>
      <Select
        id="incoming-ticket-filter"
        value={value}
        onChange={(event) => {
          const params = new URLSearchParams(searchParams.toString());
          params.delete("ticket");

          if (event.target.value === "OPEN") {
            params.delete("filter");
          } else {
            params.set("filter", event.target.value);
          }

          const query = params.toString();
          router.push(query ? `${pathname}?${query}` : pathname);
        }}
        className="min-w-[220px]"
      >
        <option value="OPEN">Açık işler</option>
        <option value="ALL">Tüm kayıtlar</option>
        <option value="NEW">{labels.ticketStatus.NEW}</option>
        <option value="ON_APPROVAL">{labels.ticketStatus.ON_APPROVAL}</option>
        <option value="APPROVED">{labels.ticketStatus.APPROVED}</option>
        <option value="IN_PROGRESS">{labels.ticketStatus.IN_PROGRESS}</option>
        <option value="WAITING">{labels.ticketStatus.WAITING}</option>
        <option value="RESOLVED">{labels.ticketStatus.RESOLVED}</option>
        <option value="CLOSED">{labels.ticketStatus.CLOSED}</option>
        <option value="REJECTED">{labels.ticketStatus.REJECTED}</option>
      </Select>
    </div>
  );
}

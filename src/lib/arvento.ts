import { prisma } from "@/lib/prisma";

export type ArventoSettings = {
  enabled: boolean;
  apiUrl: string;
  username: string;
  pin1: string;
  pin2: string;
  language: string;
};

export type ArventoVehicle = {
  node: string;
  licensePlate?: string;
  driverName?: string;
  address?: string;
  speed?: number;
  odometerKm?: number;
  lastSeenAt?: string;
  label: string;
};

export type ArventoVehicleStatus = {
  node: string;
  licensePlate?: string;
  driverName?: string;
  address?: string;
  speed?: number;
  odometerKm?: number;
  lastSeenAt?: string;
  label: string;
};

export async function getArventoSettings(): Promise<ArventoSettings | null> {
  const settings = await prisma.appSettings.findUnique({
    where: { key: "global" },
    select: {
      arventoEnabled: true,
      arventoApiUrl: true,
      arventoUsername: true,
      arventoPin1: true,
      arventoPin2: true,
      arventoLanguage: true,
    },
  });

  if (!settings?.arventoEnabled) return null;

  return {
    enabled: settings.arventoEnabled,
    apiUrl: settings.arventoApiUrl || "https://ws.arvento.com/v1/report.asmx",
    username: settings.arventoUsername || "",
    pin1: settings.arventoPin1 || "",
    pin2: settings.arventoPin2 || "",
    language: settings.arventoLanguage || "tr",
  };
}

function decodeXmlValue(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"');
}

function getXmlTagValue(xml: string, tag: string): string {
  const regex = new RegExp(`<(?:\\w+:)?${tag}>([\\s\\S]*?)<\\/(?:\\w+:)?${tag}>`, "i");
  const match = regex.exec(xml);
  return match?.[1] ? decodeXmlValue(match[1].trim()) : "";
}

function parseArventoLastPackets(xml: string) {
  const packetRegex = /<(?:\w+:)?LastPacket>([\s\S]*?)<\/(?:\w+:)?LastPacket>/gi;
  const packets: Array<{
    node: string;
    licensePlate?: string;
    driverName?: string;
    address?: string;
    speed?: number;
    odometerKm?: number;
    lastSeenAt?: string;
  }> = [];

  for (const match of xml.matchAll(packetRegex)) {
    const packetXml = match[1];
    const node = getXmlTagValue(packetXml, "strNode");
    if (!node) {
      continue;
    }

    const licensePlate = getXmlTagValue(packetXml, "strLicensePlate");
    const driverName = getXmlTagValue(packetXml, "strDriver");
    const address = getXmlTagValue(packetXml, "strAddress");
    const speedText = getXmlTagValue(packetXml, "dSpeed");
    const odometerText = getXmlTagValue(packetXml, "dOdometer");
    const lastSeenAt = getXmlTagValue(packetXml, "dtGMTDateTime");

    packets.push({
      node,
      licensePlate: licensePlate || undefined,
      driverName: driverName || undefined,
      address: address || undefined,
      speed: speedText ? Number(speedText) : undefined,
      odometerKm: odometerText ? Number(odometerText) : undefined,
      lastSeenAt: lastSeenAt || undefined,
    });
  }

  return packets;
}

function buildArventoSoapRequest(username: string, pin1: string, pin2: string, node: string, language: string) {
  return `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <GetVehicleStatusByNodeV3 xmlns="http://www.arvento.com/">
      <Username>${username}</Username>
      <PIN1>${pin1}</PIN1>
      <PIN2>${pin2}</PIN2>
      <Node>${node}</Node>
      <Language>${language}</Language>
    </GetVehicleStatusByNodeV3>
  </soap:Body>
</soap:Envelope>`;
}

export async function listArventoVehicles(settings: ArventoSettings): Promise<ArventoVehicle[]> {
  const requestBody = buildArventoSoapRequest(settings.username, settings.pin1, settings.pin2, "", settings.language);
  const response = await fetch(settings.apiUrl, {
    method: "POST",
    headers: {
      "Content-Type": "text/xml; charset=utf-8",
      SOAPAction: "http://www.arvento.com/GetVehicleStatusByNodeV3",
    },
    body: requestBody,
  });

  const responseText = await response.text();
  if (!response.ok) {
    throw new Error(`Arvento HTTP ${response.status}: ${responseText}`);
  }

  const faultString = getXmlTagValue(responseText, "faultstring");
  if (faultString) {
    throw new Error(`Arvento fault: ${faultString}`);
  }

  const entries = parseArventoLastPackets(responseText);
  return entries.map((entry) => ({
    ...entry,
    label:
      [entry.licensePlate || entry.node, entry.driverName]
        .filter(Boolean)
        .join(" • ") || entry.node,
  }));
}

export async function getArventoVehicleStatus(settings: ArventoSettings, node: string): Promise<ArventoVehicleStatus | null> {
  const requestBody = buildArventoSoapRequest(settings.username, settings.pin1, settings.pin2, node, settings.language);
  const response = await fetch(settings.apiUrl, {
    method: "POST",
    headers: {
      "Content-Type": "text/xml; charset=utf-8",
      SOAPAction: "http://www.arvento.com/GetVehicleStatusByNodeV3",
    },
    body: requestBody,
  });

  const responseText = await response.text();
  if (!response.ok) {
    throw new Error(`Arvento HTTP ${response.status}: ${responseText}`);
  }

  const faultString = getXmlTagValue(responseText, "faultstring");
  if (faultString) {
    throw new Error(`Arvento fault: ${faultString}`);
  }

  const entries = parseArventoLastPackets(responseText);
  const entry = entries.find((item) => item.node === node) ?? entries[0] ?? null;
  return entry
    ? {
        ...entry,
        label:
          [entry.licensePlate || entry.node, entry.driverName]
            .filter(Boolean)
            .join(" • ") || entry.node,
      }
    : null;
}

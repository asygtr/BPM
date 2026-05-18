// Global SSE connection store — process lifetime boyunca yaşar
const connections = new Map<string, Set<ReadableStreamDefaultController>>();

export function addConnection(userId: string, controller: ReadableStreamDefaultController) {
  if (!connections.has(userId)) {
    connections.set(userId, new Set());
  }
  connections.get(userId)!.add(controller);
}

export function removeConnection(userId: string, controller: ReadableStreamDefaultController) {
  connections.get(userId)?.delete(controller);
  if (connections.get(userId)?.size === 0) {
    connections.delete(userId);
  }
}

export function pushNotificationToUser(userId: string) {
  const userConnections = connections.get(userId);
  if (!userConnections) return;

  const data = `data: ping\n\n`;
  const encoded = new TextEncoder().encode(data);

  for (const controller of userConnections) {
    try {
      controller.enqueue(encoded);
    } catch {
      userConnections.delete(controller);
    }
  }
}

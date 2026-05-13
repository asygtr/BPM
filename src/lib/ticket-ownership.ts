export const TICKET_OWNERSHIP_COOLDOWN_MINUTES = 20;

export function getOwnershipCooldownExpiresAt(lastActionAt: Date) {
  return new Date(lastActionAt.getTime() + TICKET_OWNERSHIP_COOLDOWN_MINUTES * 60 * 1000);
}

export function getOwnershipCooldownState(lastActionAt: Date | null | undefined, now = new Date()) {
  if (!lastActionAt) {
    return {
      active: false,
      expiresAt: null,
      remainingMs: 0,
    };
  }

  const expiresAt = getOwnershipCooldownExpiresAt(lastActionAt);
  const remainingMs = expiresAt.getTime() - now.getTime();

  return {
    active: remainingMs > 0,
    expiresAt,
    remainingMs: Math.max(remainingMs, 0),
  };
}

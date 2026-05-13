function readPath(source: Record<string, unknown>, path: string) {
  return path.split(".").reduce<unknown>((current, key) => {
    if (!current || typeof current !== "object" || Array.isArray(current)) {
      return undefined;
    }

    return (current as Record<string, unknown>)[key];
  }, source);
}

function parseLiteral(raw: string): unknown {
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (raw === "null") return null;
  if (/^-?\d+(\.\d+)?$/.test(raw)) return Number(raw);
  return raw.replace(/^["']|["']$/g, "");
}

function evaluateComparison(
  expression: string,
  source: Record<string, unknown>,
  prefixes: string[],
) {
  const normalized = expression.trim();
  const operatorMatch = normalized.match(/(==|!=|>=|<=|>|<)/);
  if (!operatorMatch) {
    return false;
  }

  const operator = operatorMatch[0];
  const [leftRaw, rightRaw] = normalized.split(operator).map((part) => part.trim());
  const leftPath = prefixes.reduce((current, prefix) => current.replace(prefix, ""), leftRaw);
  const leftValue = readPath(source, leftPath);
  const rightValue = parseLiteral(rightRaw);

  switch (operator) {
    case "==":
      return leftValue === rightValue;
    case "!=":
      return leftValue !== rightValue;
    case ">":
      return typeof leftValue === "number" && typeof rightValue === "number" && leftValue > rightValue;
    case "<":
      return typeof leftValue === "number" && typeof rightValue === "number" && leftValue < rightValue;
    case ">=":
      return typeof leftValue === "number" && typeof rightValue === "number" && leftValue >= rightValue;
    case "<=":
      return typeof leftValue === "number" && typeof rightValue === "number" && leftValue <= rightValue;
    default:
      return false;
  }
}

export function evaluateConditionExpression(
  expression: string | null | undefined,
  source: Record<string, unknown>,
  options?: {
    prefixes?: string[];
  },
) {
  const normalized = expression?.trim();
  if (!normalized) {
    return true;
  }

  const prefixes = options?.prefixes ?? [];
  const orGroups = normalized.split(/\s+OR\s+/i);
  return orGroups.some((group) =>
    group
      .split(/\s+AND\s+/i)
      .every((clause) => evaluateComparison(clause, source, prefixes)),
  );
}

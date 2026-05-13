type ClassValue =
  | string
  | number
  | null
  | undefined
  | boolean
  | ClassDictionary
  | ClassArray;

type ClassDictionary = Record<string, boolean | null | undefined>;
type ClassArray = ClassValue[];

function toClassName(value: ClassValue): string[] {
  if (!value) {
    return [];
  }

  if (typeof value === "string" || typeof value === "number") {
    return [String(value)];
  }

  if (Array.isArray(value)) {
    return value.flatMap(toClassName);
  }

  if (typeof value === "object") {
    return Object.entries(value)
      .filter(([, isActive]) => Boolean(isActive))
      .map(([className]) => className);
  }

  return [];
}

export function cn(...classes: ClassValue[]): string {
  return classes.flatMap(toClassName).join(" ");
}

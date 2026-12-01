export const roundCurrency = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

export const roundCost = (value: number): number =>
  Math.round((value + Number.EPSILON) * 10000) / 10000;

export const computeWeightedAverageCost = (
  currentQty: number,
  currentAvgCost: number,
  incomingQty: number,
  incomingUnitCost: number
): number => {
  const totalQty = currentQty + incomingQty;
  if (totalQty <= 0) return roundCost(incomingUnitCost);
  const currentValue = currentQty * currentAvgCost;
  const incomingValue = incomingQty * incomingUnitCost;
  return roundCost((currentValue + incomingValue) / totalQty);
};

export const isValidSku = (sku: string): boolean => /^[A-Z0-9-]{3,40}$/.test(sku.trim());
export const isValidBarcode = (code: string): boolean => /^[0-9A-Za-z-]{4,32}$/.test(code.trim());


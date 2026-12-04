export function formatWeightKg(weightKg: number): string {
  const scaled = Math.abs(weightKg) * 10;
  const rounded = Math.round(scaled + Number.EPSILON * scaled) / 10;
  return (Math.sign(weightKg) * rounded).toFixed(1);
}

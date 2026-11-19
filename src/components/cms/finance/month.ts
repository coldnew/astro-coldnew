export const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split('-').map(Number);
  const at = new Date(y, m - 1 + by, 1);
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}`;
};

/** 大きさ（「6.2 × 4.4 × 2.7 cm」） */
export const sizeText = (size: readonly number[]): string => `${size.map((mm) => (mm / 10).toFixed(1)).join(' × ')} cm`;

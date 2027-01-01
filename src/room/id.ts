/** 新しい物の番号（32 けたの16進）。サーバーの番号と同じ形 */
export const newId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');

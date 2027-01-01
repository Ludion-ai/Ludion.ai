// 形のファイル（.shape。gzip した glb など）を読む。配る側は、形のファイルを縮めてくれないので、先に縮めてある。

/** 中身を戻して返す。置き場が先に戻していたら、そのまま返す */
export async function readShape(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`形のファイルが ${response.status}`);
  const packed = await response.arrayBuffer();
  const [first, second] = new Uint8Array(packed, 0, 2);
  if (first !== 0x1f || second !== 0x8b) return packed;
  return new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
